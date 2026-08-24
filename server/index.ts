import "dotenv/config";

import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import cors from "cors";
import crypto from "node:crypto";
import express, { type Request, type Response } from "express";
import { MongoClient, type Db } from "mongodb";

const API_PORT = Number(process.env.API_PORT ?? 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";
const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/tripcircle";
const SESSION_COOKIE = "tripcircle_session";
const SESSION_DAYS = 7;

type Plan = {
  id: string;
  time: string;
  title: string;
  note: string;
  tone: "coral" | "blue" | "yellow";
  status: string;
  statusClass: string;
};

type Vote = { email: string; choice: string };

const client = new MongoClient(MONGODB_URI);
let db: Db;

function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function publicUser(user: { email: string; name: string }) {
  return { email: user.email, name: user.name };
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "ME";
}

async function createSession(email: string, response: Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await db.collection("sessions").insertOne({ tokenHash: hashToken(token), email, expiresAt, createdAt: new Date() });
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    expires: expiresAt,
    path: "/",
  });
}

async function authenticate(request: Request, response: Response) {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) {
    response.status(401).json({ error: "Sign in to continue." });
    return null;
  }

  const session = await db.collection("sessions").findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) {
    response.clearCookie(SESSION_COOKIE);
    response.status(401).json({ error: "Your session has expired." });
    return null;
  }

  const user = await db.collection("users").findOne({ email: session.email });
  if (!user) {
    response.status(401).json({ error: "Account not found." });
    return null;
  }

  return { email: String(user.email), name: String(user.name) };
}

function tripPayload(trip: Record<string, unknown>, email: string) {
  const plans = [...((trip.plans as Plan[]) ?? [])].sort((a, b) => a.time.localeCompare(b.time));
  const votes = (trip.votes as Vote[]) ?? [];
  const options = (trip.voteOptions as string[]) ?? ["Gion", "Kawaramachi", "Kyoto Station"];
  const ownVote = votes.find((vote) => vote.email === email);
  const totals = votes.reduce<Record<string, number>>((result, vote) => {
    result[vote.choice] = (result[vote.choice] ?? 0) + 1;
    return result;
  }, {});
  const winningChoice = Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] ?? options[0];

  return {
    slug: trip.slug,
    name: trip.name,
    dates: trip.dates,
    destinations: trip.destinations,
    travelers: trip.travelers,
    budget: trip.budget,
    plans,
    vote: {
      question: trip.voteQuestion ?? "Where should we stay in Kyoto?",
      options,
      descriptions: trip.voteDescriptions ?? [
        "Historic streets and quiet mornings",
        "Central, lively, and easy to walk",
        "Best transport connections",
      ],
      count: votes.length,
      totalTravelers: Array.isArray(trip.travelers) ? trip.travelers.length : 5,
      hasVoted: Boolean(ownVote),
      selectedChoice: ownVote?.choice ?? winningChoice,
      winningChoice,
    },
  };
}

async function getTripFor(email: string) {
  return db.collection("trips").findOne({ memberEmails: email }, { sort: { createdAt: -1 } });
}

async function ensureIndexes() {
  await Promise.all([
    db.collection("users").createIndex({ email: 1 }, { unique: true }),
    db.collection("sessions").createIndex({ tokenHash: 1 }, { unique: true }),
    db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection("trips").createIndex({ slug: 1 }, { unique: true }),
  ]);
}

async function start() {
  await client.connect();
  db = client.db();
  await ensureIndexes();

  const app = express();
  const allowedOrigins = new Set([CLIENT_ORIGIN, "http://127.0.0.1:3000"]);
  app.use(cors({
    credentials: true,
    origin(origin, callback) {
      callback(null, !origin || allowedOrigins.has(origin));
    },
  }));
  app.use(express.json({ limit: "64kb" }));
  app.use(cookieParser());

  app.get("/api/health", (_request, response) => {
    response.json({ ok: true, database: "connected" });
  });

  app.post("/api/auth/login", async (request, response) => {
    const email = typeof request.body.email === "string" ? request.body.email.trim().toLowerCase() : "";
    const password = typeof request.body.password === "string" ? request.body.password : "";
    const user = await db.collection("users").findOne({ email });
    const valid = user && await bcrypt.compare(password, String(user.passwordHash));

    if (!valid) {
      response.status(401).json({ error: "That email and password do not match." });
      return;
    }

    await createSession(email, response);
    response.json({ user: publicUser({ email, name: String(user.name) }) });
  });

  app.post("/api/auth/signup", async (request, response) => {
    const name = typeof request.body.name === "string" ? request.body.name.trim() : "";
    const email = typeof request.body.email === "string" ? request.body.email.trim().toLowerCase() : "";
    const password = typeof request.body.password === "string" ? request.body.password : "";
    const passwordBytes = Buffer.byteLength(password, "utf8");

    if (name.length < 2 || name.length > 80) {
      response.status(400).json({ error: "Enter a name between 2 and 80 characters." });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      response.status(400).json({ error: "Enter a valid email address." });
      return;
    }
    if (passwordBytes < 8 || passwordBytes > 72) {
      response.status(400).json({ error: "Use a password between 8 and 72 characters." });
      return;
    }

    const user = {
      email,
      name,
      passwordHash: await bcrypt.hash(password, 12),
      createdAt: new Date(),
    };

    try {
      await db.collection("users").insertOne(user);
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        response.status(409).json({ error: "An account with that email already exists." });
        return;
      }
      throw error;
    }

    try {
      await db.collection("trips").insertOne({
        slug: `trip-${crypto.randomUUID()}`,
        name: "My first trip",
        dates: "Dates not set",
        destinations: ["Destination not set"],
        travelers: [initials(name)],
        memberEmails: [email],
        budget: { total: 0, target: 2000, transport: 0, stays: 0, plansAndFood: 0 },
        plans: [],
        voteQuestion: "What should we plan first?",
        voteOptions: ["Stay", "Transport", "Things to do"],
        voteDescriptions: [
          "Find a place for the group",
          "Choose how everyone will get around",
          "Start the shared itinerary",
        ],
        votes: [],
        createdAt: new Date(),
      });
    } catch (error) {
      await db.collection("users").deleteOne({ email });
      throw error;
    }

    await createSession(email, response);
    response.status(201).json({ user: publicUser(user) });
  });

  app.get("/api/auth/session", async (request, response) => {
    const user = await authenticate(request, response);
    if (user) response.json({ user: publicUser(user) });
  });

  app.delete("/api/auth/session", async (request, response) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await db.collection("sessions").deleteOne({ tokenHash: hashToken(token) });
    response.clearCookie(SESSION_COOKIE, { path: "/" });
    response.status(204).end();
  });

  app.get("/api/trips/current", async (request, response) => {
    const user = await authenticate(request, response);
    if (!user) return;
    const trip = await getTripFor(user.email);
    if (!trip) {
      response.status(404).json({ error: "Trip not found." });
      return;
    }
    response.json({ trip: tripPayload(trip, user.email) });
  });

  app.post("/api/trips/current/plans", async (request, response) => {
    const user = await authenticate(request, response);
    if (!user) return;
    const title = typeof request.body.title === "string" ? request.body.title.trim() : "";
    const time = typeof request.body.time === "string" ? request.body.time : "";
    const note = typeof request.body.note === "string" ? request.body.note.trim() : "";
    if (!title || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      response.status(400).json({ error: "Add a plan name and valid time." });
      return;
    }
    const plan: Plan = {
      id: crypto.randomUUID(),
      time,
      title: title.slice(0, 100),
      note: (note || `Added by ${user.name}`).slice(0, 180),
      tone: "blue",
      status: "New",
      statusClass: "saved",
    };
    const trip = await getTripFor(user.email);
    if (!trip) {
      response.status(404).json({ error: "Trip not found." });
      return;
    }
    const plans = [...((trip.plans as Plan[]) ?? []), plan];
    await db.collection("trips").updateOne({ _id: trip._id }, { $set: { plans } });
    response.status(201).json({ plan });
  });

  app.post("/api/trips/current/vote", async (request, response) => {
    const user = await authenticate(request, response);
    if (!user) return;
    const choice = typeof request.body.choice === "string" ? request.body.choice : "";
    const trip = await getTripFor(user.email);
    if (!trip) {
      response.status(404).json({ error: "Trip not found." });
      return;
    }
    const allowedChoices = (trip.voteOptions as string[]) ?? ["Gion", "Kawaramachi", "Kyoto Station"];
    if (!allowedChoices.includes(choice)) {
      response.status(400).json({ error: "Choose one of the available options." });
      return;
    }
    const votes = ((trip.votes as Vote[]) ?? []).filter((vote) => vote.email !== user.email);
    votes.push({ email: user.email, choice });
    await db.collection("trips").updateOne({ _id: trip._id }, { $set: { votes } });
    const updated = await getTripFor(user.email);
    response.json({ trip: tripPayload(updated as Record<string, unknown>, user.email) });
  });

  app.use((error: unknown, _request: Request, response: Response, _next: unknown) => {
    void _next;
    console.error(error);
    response.status(500).json({ error: "The server could not complete that request." });
  });

  app.listen(API_PORT, () => {
    console.log(`TripCircle API listening on http://localhost:${API_PORT}`);
  });
}

start().catch((error) => {
  console.error("TripCircle API failed to start", error);
  process.exitCode = 1;
});

async function shutdown() {
  await client.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
