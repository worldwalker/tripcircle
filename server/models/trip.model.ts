import crypto from "node:crypto";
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

function parseCreateBody(body: CreateTripBody) {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    throw new TripValidationError("Enter a trip name between 2 and 80 characters.");
  }

  const dates = typeof body.dates === "string" && body.dates.trim()
    ? body.dates.trim().slice(0, 80)
    : "Dates not set";

  const destinations = stringList(body.destinations, ["Destination not set"], 12, 80);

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

  return { name, dates, destinations, voteQuestion, voteOptions, voteDescriptions };
}

function newTripDocument(user: AuthUser, fields: ReturnType<typeof parseCreateBody>): TripDocument {
  return {
    slug: `trip-${crypto.randomUUID()}`,
    name: fields.name,
    dates: fields.dates,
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
