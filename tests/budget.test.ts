import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import cookieParser from "cookie-parser";
import { MongoMemoryServer } from "mongodb-memory-server";

import { budgetView } from "../server/views/budget.view.js";
import type { BudgetLedger } from "../server/shared/budget.js";

// Start a disposable database before importing any application database modules.
const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri("budget_tests");
const { applyBudgetAction, BudgetError, parseExpense } = await import("../server/models/budget.model.js");

const empty = (): BudgetLedger => ({ currency: "USD", targetMinor: null, revision: 0, expenses: [] });
const expense = () => ({ id: randomUUID(), title: "Train", amountMinor: 1050, category: "transport", date: "2026-09-20", note: "", currency: "USD" });

test("validation rejects invalid money, dates, categories and whitespace", () => {
  for (const patch of [{ title: "   " }, { amountMinor: 0 }, { amountMinor: -1 }, { amountMinor: 1.2 }, { amountMinor: Number.MAX_SAFE_INTEGER }, { date: "2026-02-30" }, { category: "invalid" }, { note: "a".repeat(501) }]) {
    assert.throws(() => parseExpense({ ...expense(), ...patch }), BudgetError);
  }
  assert.equal(parseExpense({ ...expense(), title: " Train " }).title, "Train");
});

test("totals, idempotency, stale edits, deletion and currency locking", () => {
  const body = expense();
  let ledger = applyBudgetAction(empty(), "add", body);
  assert.equal(budgetView(ledger).totalMinor, 1050);
  assert.equal(applyBudgetAction(ledger, "add", body), ledger);
  assert.throws(() => applyBudgetAction(ledger, "add", { ...body, amountMinor: 42 }), BudgetError);
  ledger = applyBudgetAction(ledger, "edit", { ...body, amountMinor: 2050, version: 0 }, body.id);
  assert.throws(() => applyBudgetAction(ledger, "edit", { ...body, version: 0 }, body.id), BudgetError);
  assert.equal(budgetView(ledger).categoryTotals.transport, 2050);
  ledger = applyBudgetAction(ledger, "delete", { version: 1 }, body.id);
  const view = budgetView(ledger);
  assert.equal(view.totalMinor, 0);
  assert.deepEqual(view.expenses, []);
  assert.equal(view.currencyLocked, true);
  assert.equal(applyBudgetAction(ledger, "add", body), ledger);
  assert.throws(() => applyBudgetAction(ledger, "settings", { currency: "UZS", targetMinor: null, revision: ledger.revision }), BudgetError);
});

test("zero and missing targets remain distinct and stale settings are rejected", () => {
  const zero = applyBudgetAction(empty(), "settings", { currency: "UZS", targetMinor: 0, revision: 0 });
  assert.equal(zero.targetMinor, 0);
  assert.throws(() => applyBudgetAction(zero, "settings", { currency: "USD", targetMinor: null, revision: 0 }), BudgetError);
  assert.equal(applyBudgetAction(zero, "settings", { currency: "UZS", targetMinor: null, revision: 1 }).targetMinor, null);
});

// Isolated, disposable database. Never loads the project's .env or uses its database.
let dbModule: typeof import("../server/db.js");
let server: ReturnType<express.Express["listen"]>;
let base: string;
let slug: string;
before(async () => {
  dbModule = await import("../server/db.js");
  await dbModule.connectDb();
  const { hashToken } = await import("../server/lib/auth.js");
  await dbModule.getDb().collection("users").insertMany([{ email: "member@test", name: "Member" }, { email: "other@test", name: "Other" }]);
  await dbModule.getDb().collection("sessions").insertMany(["member", "other"].map(token => ({ email: `${token}@test`, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 60000) })));
  const { TripModel } = await import("../server/models/trip.model.js");
  slug = (await TripModel.createForUser({ email: "member@test", name: "Member" }, { name: "Budget test" })).slug;
  const { tripsRouter } = await import("../server/routes/trips.routes.js");
  const app = express(); app.use(express.json()); app.use(cookieParser()); app.use("/trips", tripsRouter);
  server = app.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert.ok(address && typeof address !== "string");
  base = `http://127.0.0.1:${address.port}/trips`;
});
after(async () => { if (server) await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); await dbModule?.client.close(); await mongo?.stop(); });
async function request(path: string, method = "GET", body?: object, token = "member") {
  return fetch(`${base}/${path}`, { method, headers: { "Content-Type": "application/json", Cookie: token ? `tripcircle_session=${token}` : "" }, body: body ? JSON.stringify(body) : undefined });
}
test("HTTP authentication and membership protect every budget operation", async () => {
  for (const [path, method] of [[`${slug}/budget`, "GET"], [`${slug}/budget`, "PATCH"], [`${slug}/expenses`, "POST"], [`${slug}/expenses/id`, "PATCH"], [`${slug}/expenses/id`, "DELETE"]]) {
    assert.equal((await request(path, method, method === "GET" ? undefined : expense(), "")).status, 401);
    assert.equal((await request(path, method, method === "GET" ? undefined : expense(), "other")).status, 404);
  }
  assert.equal((await request("missing/budget")).status, 404);
});
test("parallel additions and duplicate retries preserve totals without exposing internals", async () => {
  const bodies = Array.from({ length: 4 }, expense);
  const responses = await Promise.all(bodies.map(body => request(`${slug}/expenses`, "POST", body)));
  for (const response of responses) assert.equal(response.status, 201);
  const retries = await Promise.all([request(`${slug}/expenses`, "POST", bodies[0]), request(`${slug}/expenses`, "POST", bodies[0])]);
  for (const response of retries) assert.equal(response.status, 201);
  const { budget } = await (await request(`${slug}/budget`)).json();
  assert.equal(budget.expenses.length, 4); assert.equal(budget.totalMinor, 4200);
  assert.equal(JSON.stringify(budget).includes("creationPayload"), false);
  assert.equal(JSON.stringify(budget).includes("member@test"), false);
  const edits = await Promise.all([1100, 1200].map(amountMinor => request(`${slug}/expenses/${bodies[0].id}`, "PATCH", { ...bodies[0], amountMinor, version: 0 })));
  assert.deepEqual(edits.map(r => r.status).sort(), [200, 409]);
  const newer = await (await request(`${slug}/budget`)).json();
  assert.equal(newer.budget.expenses.length, 4);
  const deleted = await request(`${slug}/expenses/${bodies[0].id}`, "DELETE", { version: 1 });
  assert.equal(deleted.status, 200);
  assert.equal((await deleted.json()).budget.totalMinor, 3150);
});

test("settings API handles currency, zero limits, stale writes and missing expenses", async () => {
  const { TripModel } = await import("../server/models/trip.model.js");
  const trip = await TripModel.createForUser({ email: "member@test", name: "Member" }, { name: "Settings test" });
  const path = `${trip.slug}/budget`;
  const settings = await request(path, "PATCH", { revision: 0, currency: "UZS", targetMinor: 0 });
  assert.equal(settings.status, 200);
  assert.equal((await settings.json()).budget.targetMinor, 0);
  assert.equal((await request(path, "PATCH", { revision: 0, currency: "USD", targetMinor: 1 })).status, 409);
  assert.equal((await request(`${trip.slug}/expenses`, "POST", expense())).status, 409);
  assert.equal((await request(`${trip.slug}/expenses/missing`, "DELETE", { version: 0 })).status, 404);
  assert.equal((await request(`${trip.slug}/expenses`, "POST", { ...expense(), currency: "UZS", amountMinor: -1 })).status, 400);
  assert.equal((await request(`${trip.slug}/expenses`, "POST", { ...expense(), currency: "UZS" })).status, 201);
  assert.equal((await request(path, "PATCH", { revision: 2, currency: "USD", targetMinor: null })).status, 409);
});

test("legacy budgets retain their opening amounts during the first write", async () => {
  const { TripModel } = await import("../server/models/trip.model.js");
  const trip = await TripModel.createForUser({ email: "member@test", name: "Member" }, { name: "Legacy budget" });
  await dbModule.getDb().collection("trips").updateOne({ slug: trip.slug }, {
    $unset: { budgetLedger: "" }, $set: { budget: { total: 100, target: 200, transport: 30, stays: 50, plansAndFood: 20 } },
  });
  const original = await (await request(`${trip.slug}/budget`)).json();
  assert.equal(original.budget.totalMinor, 10000);
  assert.equal(original.budget.targetMinor, 20000);
  assert.equal((await request(`${trip.slug}/expenses`, "POST", expense())).status, 201);
  const updated = await (await request(`${trip.slug}/budget`)).json();
  assert.equal(updated.budget.totalMinor, 11050);
  assert.equal(updated.budget.expenses.length, 4);
});

test("trip API derives both budget formats from the ledger after every mutation", async () => {
  const created = await request("", "POST", { name: "Budget contract" });
  assert.equal(created.status, 201);
  const { trip: initial } = await created.json();
  assert.deepEqual(initial.budget, { currency: "USD", total: 0, target: null, transport: 0, stays: 0, plansAndFood: 0 });
  const path = `${initial.slug}/budget`;
  const current = async () => {
    const response = await request("current");
    assert.equal(response.status, 200);
    const { trip } = await response.json();
    assert.equal(trip.slug, initial.slug);
    assert.equal(trip.budget.currency, trip.budgetSummary.currency);
    assert.equal(trip.budget.total, trip.budgetSummary.totalMinor / 100);
    assert.equal(trip.budget.target, trip.budgetSummary.targetMinor === null ? null : trip.budgetSummary.targetMinor / 100);
    assert.equal(trip.budget.transport, trip.budgetSummary.categoryTotals.transport / 100);
    assert.equal(trip.budget.stays, trip.budgetSummary.categoryTotals.stays / 100);
    assert.equal(trip.budget.plansAndFood, (trip.budgetSummary.categoryTotals.food + trip.budgetSummary.categoryTotals.activities + trip.budgetSummary.categoryTotals.other) / 100);
    assert.equal(JSON.stringify(trip).includes("creationPayload"), false);
    return trip;
  };
  assert.equal((await request(path, "PATCH", { revision: 0, currency: "UZS", targetMinor: 50000 })).status, 200);
  assert.deepEqual((await current()).budget, { currency: "UZS", total: 0, target: 500, transport: 0, stays: 0, plansAndFood: 0 });
  const bodies = ["transport", "stays", "food", "activities", "other"].map(category => ({ ...expense(), currency: "UZS", category, amountMinor: 1001 }));
  for (const body of bodies) {
    assert.equal((await request(`${initial.slug}/expenses`, "POST", body)).status, 201);
    await current();
  }
  assert.deepEqual((await current()).budget, { currency: "UZS", total: 50.05, target: 500, transport: 10.01, stays: 10.01, plansAndFood: 30.03 });
  assert.equal((await request(`${initial.slug}/expenses/${bodies[0].id}`, "PATCH", { ...bodies[0], amountMinor: 2002, category: "food", version: 0 })).status, 200);
  assert.deepEqual((await current()).budget, { currency: "UZS", total: 60.06, target: 500, transport: 0, stays: 10.01, plansAndFood: 50.05 });
  assert.equal((await request(`${initial.slug}/expenses/${bodies[0].id}`, "DELETE", { version: 1 })).status, 200);
  assert.equal((await current()).budget.total, 40.04);
  for (const targetMinor of [0, null]) {
    const trip = await current();
    assert.equal((await request(path, "PATCH", { revision: trip.budgetSummary.revision, currency: "UZS", targetMinor })).status, 200);
    assert.equal((await current()).budget.target, targetMinor);
  }
  // Legacy storage deliberately stays unchanged: API reads must not use it.
  const stored = await dbModule.getDb().collection("trips").findOne({ slug: initial.slug });
  assert.equal(stored?.budget.total, 0);
  assert.equal(stored?.budget.target, 2000);
});
