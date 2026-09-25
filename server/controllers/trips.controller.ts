import { TripDetailsError } from "../models/trip-details.js";
import crypto from "node:crypto";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/requireAuth.js";
import { TripModel, TripValidationError } from "../models/trip.model.js";
import type { Plan } from "../types.js";
import { planView, tripView } from "../views/trip.view.js";

async function loadCurrentTrip(request: AuthenticatedRequest, response: Response) {
  const trip = await TripModel.findLatestForEmail(request.user.email);
  if (!trip) {
    response.status(404).json({ error: "Trip not found." });
    return null;
  }
  return trip;
}

export const TripsController = {
  async create(request: AuthenticatedRequest, response: Response) {
    try {
      const trip = await TripModel.createForUser(request.user, request.body);
      response.status(201).json({ trip: tripView(trip, request.user.email) });
    } catch (error) {
      if (error instanceof TripValidationError || error instanceof TripDetailsError) {
        response.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
  },

  async details(request: AuthenticatedRequest, response: Response) {
    try {
      const slug = String(request.params.slug);
      const trip = request.method === "PATCH"
        ? await TripModel.updateDetails(slug, request.user.email, request.body)
        : await TripModel.findForMember(slug, request.user.email);
      response.json({ trip: tripView(trip, request.user.email) });
    } catch (error) {
      if (error instanceof TripDetailsError) {
        response.status(error.status).json({ error: error.message });
        return;
      }
      throw error;
    }
  },

  async current(request: AuthenticatedRequest, response: Response) {
    const trip = await loadCurrentTrip(request, response);
    if (!trip) return;
    response.json({ trip: tripView(trip, request.user.email) });
  },

  async addPlan(request: AuthenticatedRequest, response: Response) {
    const title = typeof request.body.title === "string" ? request.body.title.trim() : "";
    const time = typeof request.body.time === "string" ? request.body.time : "";
    const note = typeof request.body.note === "string" ? request.body.note.trim() : "";
    if (!title || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      response.status(400).json({ error: "Add a plan name and valid time." });
      return;
    }
    const trip = await loadCurrentTrip(request, response);
    if (!trip) return;
    const plan: Plan = {
      id: crypto.randomUUID(),
      time,
      title: title.slice(0, 100),
      note: (note || `Added by ${request.user.name}`).slice(0, 180),
      tone: "blue",
      status: "New",
      statusClass: "saved",
    };
    await TripModel.addPlan(trip, plan);
    response.status(201).json(planView(plan));
  },

  async vote(request: AuthenticatedRequest, response: Response) {
    const choice = typeof request.body.choice === "string" ? request.body.choice : "";
    const trip = await loadCurrentTrip(request, response);
    if (!trip) return;
    try {
      await TripModel.setVote(trip, request.user.email, choice);
    } catch (error) {
      if (error instanceof TripValidationError) {
        response.status(400).json({ error: error.message });
        return;
      }
      throw error;
    }
    const updated = await TripModel.findLatestForEmail(request.user.email);
    response.json({ trip: tripView(updated as typeof trip, request.user.email) });
  },

  async destroy(request: AuthenticatedRequest, response: Response) {
    const trip = await loadCurrentTrip(request, response);
    if (!trip) return;
    await TripModel.delete(trip);
    response.status(204).end();
  },
};
