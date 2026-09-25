import crypto from "node:crypto";
import { objectBody, parseDetails, TripDetailsError } from "./trip-details.js";
import type { WithId } from "mongodb";
import { getDb } from "../db.js";
import { initials } from "../lib/initials.js";
import type { AuthUser, Plan, TripDocument, Vote } from "../types.js";

export class TripValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TripValidationError";
  }
}

export type CreateTripBody = {
  name?: unknown;
  dates?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  destinations?: unknown;
  voteQuestion?: unknown;
  voteOptions?: unknown;
  voteDescriptions?: unknown;
};

function stringList(value: unknown, fallback: string[], maxItems: number, maxLength: number) {
  if (!Array.isArray(value)) return fallback;
  const items = value
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => item.slice(0, maxLength))
    .slice(0, maxItems);
  return items.length > 0 ? items : fallback;
}

function parseCreateBody(input: CreateTripBody) {
  const body = objectBody(input);
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new TripValidationError("Enter a trip name between 2 and 80 characters.");
  }

  const dates = typeof body.dates === "string" && body.dates.trim()
    ? body.dates.trim().slice(0, 80)
    : "Dates not set";

  const destinations = ["Destination not set"];

  const voteQuestion = typeof body.voteQuestion === "string" && body.voteQuestion.trim()
    ? body.voteQuestion.trim().slice(0, 120)
    : "What should we plan first?";

  const voteOptions = stringList(body.voteOptions, ["Stay", "Transport", "Things to do"], 6, 40);
  const voteDescriptions = stringList(
    body.voteDescriptions,
    ["Find a place for the group", "Choose how everyone will get around", "Start the shared itinerary"],
    voteOptions.length,
    120,
  );

  const structuredDates = Object.hasOwn(body, "startDate") || Object.hasOwn(body, "endDate") || !Object.hasOwn(body, "dates");
  const details = parseDetails({
    name,
    ...(Object.hasOwn(body, "destinations") ? { destinations: body.destinations } : {}),
    ...(structuredDates ? {
      startDate: Object.hasOwn(body, "startDate") ? body.startDate : null,
      endDate: Object.hasOwn(body, "endDate") ? body.endDate : null,
    } : {}),
  }, { dates: "Dates not set" });
  return { name, dates, destinations, voteQuestion, voteOptions, voteDescriptions, ...details };
}

function newTripDocument(user: AuthUser, fields: ReturnType<typeof parseCreateBody>): TripDocument {
  return {
    slug: `trip-${crypto.randomUUID()}`,
    name: fields.name,
    dates: fields.dates,
    ...(fields.startDate !== undefined ? { startDate: fields.startDate, endDate: fields.endDate ?? null } : {}),
    detailsRevision: 0,
    destinations: fields.destinations,
    travelers: [initials(user.name)],
    memberEmails: [user.email],
    budgetLedger: { currency: "USD", targetMinor: null, revision: 0, expenses: [] },
    budget: { total: 0, target: 2000, transport: 0, stays: 0, plansAndFood: 0 },
    plans: [],
    voteQuestion: fields.voteQuestion,
    voteOptions: fields.voteOptions,
    voteDescriptions: fields.voteDescriptions,
    votes: [],
    createdAt: new Date(),
  };
}

export const TripModel = {
  async ensureIndexes() {
    await getDb().collection("trips").createIndex({ slug: 1 }, { unique: true });
  },

  async findLatestForEmail(email: string) {
    return getDb().collection<TripDocument>("trips").findOne(
      { memberEmails: email },
      { sort: { createdAt: -1 } },
    );
  },

  async findForMember(slug: string, email: string) {
    const trip = await getDb().collection<TripDocument>("trips").findOne({ slug, memberEmails: email });
    if (!trip) throw new TripDetailsError(404, "Trip not found.");
    return trip;
  },

  async updateDetails(slug: string, email: string, input: unknown) {
    const trip = await this.findForMember(slug, email);
    const body = objectBody(input);
    const editable = ["name", "destinations", "startDate", "endDate"];
    if (Object.keys(body).some(key => !editable.includes(key) && key !== "detailsRevision")
      || !editable.some(key => Object.hasOwn(body, key))) {
      throw new TripDetailsError(400, "Send only trip name, destinations or dates, with detailsRevision.");
    }
    if (!Number.isSafeInteger(body.detailsRevision) || Number(body.detailsRevision) < 0) {
      throw new TripDetailsError(400, "Send a valid detailsRevision.");
    }
    const patch = parseDetails(body, trip);
    const revision = trip.detailsRevision ?? 0;
    if (body.detailsRevision !== revision) throw new TripDetailsError(409, "This trip changed. Load the latest details before saving again.");
    const updated = await getDb().collection<TripDocument>("trips").findOneAndUpdate({
      _id: trip._id, memberEmails: email,
      detailsRevision: trip.detailsRevision === undefined ? { $exists: false } : revision,
    }, { $set: { ...patch, detailsRevision: revision + 1 } }, { returnDocument: "after" });
    if (!updated) {
      await this.findForMember(slug, email);
      throw new TripDetailsError(409, "This trip changed. Load the latest details before saving again.");
    }
    return updated;
  },

  async createForUser(user: AuthUser, body: CreateTripBody) {
    const trip = newTripDocument(user, parseCreateBody(body));
    await getDb().collection<TripDocument>("trips").insertOne(trip);
    return trip;
  },

  async createDefaultForSignup(user: AuthUser) {
    return this.createForUser(user, { name: "My first trip" });
  },

  async addPlan(trip: WithId<TripDocument>, plan: Plan) {
    const plans = [...(trip.plans ?? []), plan];
    await getDb().collection("trips").updateOne({ _id: trip._id }, { $set: { plans } });
    return plan;
  },

  async setVote(trip: WithId<TripDocument>, email: string, choice: string) {
    const allowedChoices = trip.voteOptions ?? ["Gion", "Kawaramachi", "Kyoto Station"];
    if (!allowedChoices.includes(choice)) {
      throw new TripValidationError("Choose one of the available options.");
    }
    const votes: Vote[] = (trip.votes ?? []).filter((vote) => vote.email !== email);
    votes.push({ email, choice });
    await getDb().collection("trips").updateOne({ _id: trip._id }, { $set: { votes } });
  },

  async delete(trip: WithId<TripDocument>) {
    await getDb().collection("trips").deleteOne({ _id: trip._id });
  },
};
