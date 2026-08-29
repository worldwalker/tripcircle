import "dotenv/config";

import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type Request, type Response } from "express";
import { client, connectDb, getDb } from "./db.js";
import { SESSION_COOKIE, authenticate, createSession, hashToken, publicUser } from "./lib/auth.js";
import { TripModel } from "./models/trip.model.js";
import { tripsRouter } from "./routes/trips.routes.js";

const API_PORT = Number(process.env.API_PORT ?? 4000);
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

async function ensureIndexes() {
  await Promise.all([
    getDb().collection("users").createIndex({ email: 1 }, { unique: true }),
    getDb().collection("sessions").createIndex({ tokenHash: 1 }, { unique: true }),
    getDb().collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    TripModel.ensureIndexes(),
  ]);
}

async function start() {
  await connectDb();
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
    const user = await getDb().collection("users").findOne({ email });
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
      await getDb().collection("users").insertOne(user);
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
        response.status(409).json({ error: "An account with that email already exists." });
        return;
      }
      throw error;
    }

    try {
      await TripModel.createDefaultForSignup({ email, name });
    } catch (error) {
      await getDb().collection("users").deleteOne({ email });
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
    if (token) await getDb().collection("sessions").deleteOne({ tokenHash: hashToken(token) });
    response.clearCookie(SESSION_COOKIE, { path: "/" });
    response.status(204).end();
  });

  app.use("/api/trips", tripsRouter);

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
