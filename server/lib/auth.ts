import crypto from "node:crypto";
import type { Request, Response } from "express";
import { getDb } from "../db.js";
import type { AuthUser } from "../types.js";

export const SESSION_COOKIE = "tripcircle_session";
const SESSION_DAYS = 7;

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function publicUser(user: AuthUser) {
  return { email: user.email, name: user.name };
}

export async function createSession(email: string, response: Response) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await getDb().collection("sessions").insertOne({
    tokenHash: hashToken(token),
    email,
    expiresAt,
    createdAt: new Date(),
  });
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    expires: expiresAt,
    path: "/",
  });
}

export async function authenticate(request: Request, response: Response): Promise<AuthUser | null> {
  const token = request.cookies[SESSION_COOKIE];
  if (!token) {
    response.status(401).json({ error: "Sign in to continue." });
    return null;
  }

  const session = await getDb().collection("sessions").findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!session) {
    response.clearCookie(SESSION_COOKIE);
    response.status(401).json({ error: "Your session has expired." });
    return null;
  }

  const user = await getDb().collection("users").findOne({ email: session.email });
  if (!user) {
    response.status(401).json({ error: "Account not found." });
    return null;
  }

  return { email: String(user.email), name: String(user.name) };
}
