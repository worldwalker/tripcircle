import type { NextFunction, Request, Response } from "express";
import { authenticate } from "../lib/auth.js";
import type { AuthUser } from "../types.js";

export type AuthenticatedRequest = Request & { user: AuthUser };

export async function requireAuth(request: Request, response: Response, next: NextFunction) {
  const user = await authenticate(request, response);
  if (!user) return;
  (request as AuthenticatedRequest).user = user;
  next();
}
