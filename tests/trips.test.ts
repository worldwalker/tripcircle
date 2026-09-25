import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { once } from "node:events";
import express, { type NextFunction, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { MongoMemoryServer } from "mongodb-memory-server";

// No .env import: all writes use this disposable database.
const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri("trip_details_tests");
const { TripModel } = await import("../server/models/trip.model.js");
const dbModule = await import("../server/db.js");
const { hashToken } = await import("../server/lib/auth.js");
const { tripsRouter } = await import("../server/routes/trips.routes.js");
let server: ReturnType<express.Express["listen"]>;
let base: string;
before(async () => {
  await dbModule.connectDb();
  for (const token of ["member", "second", "other"]) {
    await dbModule.getDb().collection("users").insertOne({ email: `${token}@test`, name: token });
    await dbModule.getDb().collection("sessions").insertOne({ email: `${token}@test`, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 600_000) });
  }
  const app = express();
  app.use(express.json()); app.use(cookieParser()); app.use("/trips", tripsRouter);
  app.use((error: Error & { status?: number }, _request: Request, response: Response, next: NextFunction) => {
    if (error.status === 400) { response.status(400).json({ error: "Invalid JSON." }); return; }
    next(error);
  });
  server = app.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}/trips`;
});
after(async () => {
  if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await dbModule.client.close(); await mongo.stop();
});
const create = (body = {}) => TripModel.createForUser({ email: "member@test", name: "Member" }, { name: "Original trip", ...body });
function request(path: string, method = "GET", body?: unknown, token = "member") {
  return fetch(`${base}${path}`, { method, headers: { "Content-Type": "application/json", Cookie: token ? `tripcircle_session=${token}` : "" }, body: body === undefined ? undefined : JSON.stringify(body) });
}
const collection = () => dbModule.getDb().collection("trips");

test("read and edit require a session and membership; every member can edit", async () => {
  const trip = await create();
  for (const method of ["GET", "PATCH"]) {
    const body = method === "PATCH" ? { name: "Changed", detailsRevision: 0 } : undefined;
    assert.equal((await request(`/${trip.slug}`, method, body, "")).status, 401);
    assert.equal((await request(`/${trip.slug}`, method, body, "other")).status, 404);
    assert.equal((await request("/missing", method, body)).status, 404);
  }
  await collection().updateOne({ slug: trip.slug }, { $set: { memberEmails: ["member@test", "second@test"] } });
  assert.equal((await request(`/${trip.slug}`, "PATCH", { name: "By another member", detailsRevision: 0 }, "second")).status, 200);
});

test("partial edit targets its slug and preserves plans, votes, budget and membership", async () => {
  const trip = await create({ startDate: "2026-10-02", endDate: "2026-10-08", destinations: ["Rome"] });
  await collection().updateOne({ slug: trip.slug }, { $set: { votes: [{ email: "member@test", choice: "Stay" }], plans: [{ id: "test", time: "12:00", title: "Lunch" }] } });
  const before = await collection().findOne({ slug: trip.slug });
  const newer = await create({ name: "Other trip" });
  const response = await request(`/${trip.slug}`, "PATCH", { name: "  Updated trip  ", detailsRevision: 0 });
  assert.equal(response.status, 200);
  const { trip: view } = await response.json();
  assert.equal(view.name, "Updated trip"); assert.equal(view.detailsRevision, 1);
  assert.equal(view.startDate, "2026-10-02"); assert.deepEqual(view.destinations, ["Rome"]);
  for (const privateField of ["_id", "memberEmails", "votes", "createdAt"]) assert.equal(privateField in view, false);
  const after = await collection().findOne({ slug: trip.slug });
  for (const key of ["slug", "createdAt", "plans", "votes", "budget", "budgetLedger", "travelers", "memberEmails"]) assert.deepEqual(after?.[key], before?.[key]);
  assert.equal((await collection().findOne({ slug: newer.slug }))?.name, "Other trip");
});

test("edit rejects malformed, unknown, empty and oversized inputs without writing", async () => {
  const trip = await create();
  const invalid: unknown[] = [null, [], "text", {}, { detailsRevision: 0 }, { name: "Valid" },
    { name: "x", detailsRevision: 0 }, { name: "  ", detailsRevision: 0 }, { name: "a".repeat(81), detailsRevision: 0 },
    { name: "Valid", detailsRevision: -1 }, { name: "Valid", detailsRevision: "0" }, { name: "Valid", detailsRevision: 0.5 },
    { name: "Valid", detailsRevision: 0, memberEmails: ["other@test"] },
    ...[null, "Rome", [5], [" "], ["x".repeat(81)], Array(13).fill("Rome")].map(destinations => ({ destinations, detailsRevision: 0 })),
    ...["2026-02-30", "2026-13-01", "2026-1-01", "", 123].map(startDate => ({ startDate, detailsRevision: 0 })),
    { startDate: "2026-10-02", endDate: "2026-10-01", detailsRevision: 0 },
  ];
  for (const body of invalid) assert.equal((await request(`/${trip.slug}`, "PATCH", body)).status, 400, JSON.stringify(body));
  assert.equal((await collection().findOne({ slug: trip.slug }))?.detailsRevision, 0);
});

test("dates support one endpoint, past days, same day, clearing and partial range validation", async () => {
  const trip = await create({ startDate: "2020-02-29", endDate: "2020-02-29" });
  assert.equal((await request(`/${trip.slug}`, "PATCH", { startDate: "2020-03-01", detailsRevision: 0 })).status, 400);
  let response = await request(`/${trip.slug}`, "PATCH", { startDate: null, detailsRevision: 0 });
  let view = (await response.json()).trip;
  assert.equal(view.startDate, null); assert.equal(view.endDate, "2020-02-29");
  response = await request(`/${trip.slug}`, "PATCH", { endDate: null, destinations: [], detailsRevision: 1 });
  view = (await response.json()).trip;
  assert.equal(view.dates, "Dates not set"); assert.deepEqual(view.destinations, []);
  assert.equal(view.startDate, null); assert.equal(view.endDate, null);
});

test("legacy dates and missing revisions are read safely and migrate only when dates change", async () => {
  for (const [dates, startDate, endDate, legacyDates] of [
    ["2026-10-01 to 2026-10-03", "2026-10-01", "2026-10-03", null],
    ["2026-10-01", "2026-10-01", null, null],
    ["Dates not set", null, null, null],
    ["Next summer", null, null, "Next summer"],
    ["2026-02-30", null, null, "2026-02-30"],
  ]) {
    const trip = await create({ dates });
    await collection().updateOne({ slug: trip.slug }, { $unset: { detailsRevision: "", startDate: "", endDate: "" } });
    const view = (await (await request(`/${trip.slug}`)).json()).trip;
    assert.equal(view.startDate, startDate); assert.equal(view.endDate, endDate); assert.equal(view.legacyDates, legacyDates); assert.equal(view.detailsRevision, 0);
    const edited = await request(`/${trip.slug}`, "PATCH", { name: "New name", detailsRevision: 0 });
    assert.equal(edited.status, 200); assert.equal((await edited.json()).trip.dates, dates);
    assert.equal((await collection().findOne({ slug: trip.slug }))?.startDate, undefined);
    const cleared = await request(`/${trip.slug}`, "PATCH", { startDate: null, endDate: null, detailsRevision: 1 });
    assert.equal((await cleared.json()).trip.legacyDates, null);
    assert.equal((await collection().findOne({ slug: trip.slug }))?.startDate, null);
  }
});

test("parallel writes have one winner; reload gives the latest revision", async () => {
  const trip = await create();
  await collection().updateOne({ slug: trip.slug }, { $unset: { detailsRevision: "" } });
  const results = await Promise.all(["First edit", "Second edit"].map(name => request(`/${trip.slug}`, "PATCH", { name, detailsRevision: 0 })));
  assert.deepEqual(results.map(response => response.status).sort(), [200, 409]);
  const view = (await (await request(`/${trip.slug}`)).json()).trip;
  assert.equal(view.detailsRevision, 1);
  assert.equal((await request(`/${trip.slug}`, "PATCH", { name: "After reload", detailsRevision: view.detailsRevision })).status, 200);
});

test("create supports structured dates and legacy clients, with structured dates taking precedence", async () => {
  for (const body of [
    { name: "New trip", startDate: "2026-10-01", endDate: null, dates: "Old text", destinations: [] },
    { name: "New trip", dates: "Old text" },
    { name: "New trip", startDate: null, endDate: null, dates: "Old text" },
  ]) {
    const response = await request("", "POST", body);
    assert.equal(response.status, 201);
    const view = (await response.json()).trip;
    assert.equal(view.dates, "startDate" in body ? body.startDate || "Dates not set" : "Old text");
    assert.equal(view.detailsRevision, 0);
  }
  assert.equal((await request("", "POST", { name: "New trip", startDate: "2026-02-30" })).status, 400);
});


test("new dates never inherit endpoints from legacy create input", async () => {
  for (const [fields, expectedStart, expectedEnd] of [
    [{ startDate: "2026-10-01" }, "2026-10-01", null],
    [{ endDate: "2025-01-01" }, null, "2025-01-01"],
    [{ startDate: null }, null, null],
  ] as const) {
    const trip = await create({ dates: "2026-01-01 to 2026-01-03", ...fields });
    assert.equal(trip.startDate, expectedStart); assert.equal(trip.endDate, expectedEnd);
  }
  const undated = await create();
  assert.equal(undated.startDate, null); assert.equal(undated.endDate, null);
});
