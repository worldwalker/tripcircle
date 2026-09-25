import type { TripDocument } from "../types.js";

export class TripDetailsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = "TripDetailsError";
  }
}

export function validDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime())
    && date.toISOString().slice(0, 10) === value;
}

export function tripDates(trip: Pick<TripDocument, "dates" | "startDate" | "endDate">) {
  if (trip.startDate !== undefined || trip.endDate !== undefined) {
    return { startDate: trip.startDate ?? null, endDate: trip.endDate ?? null, legacyDates: null };
  }
  const dates = trip.dates?.trim() ?? "";
  const range = dates.split(" to ");
  if (range.length === 2 && range.every(validDate) && range[0] <= range[1]) {
    return { startDate: range[0], endDate: range[1], legacyDates: null };
  }
  if (validDate(dates)) return { startDate: dates, endDate: null, legacyDates: null };
  return { startDate: null, endDate: null, legacyDates: dates && dates !== "Dates not set" ? dates : null };
}

export function dateText(startDate: string | null, endDate: string | null) {
  return startDate && endDate ? `${startDate} to ${endDate}` : startDate || endDate || "Dates not set";
}

export function objectBody(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TripDetailsError(400, "Send a valid trip object.");
  }
  return input as Record<string, unknown>;
}

export function parseDetails(input: Record<string, unknown>, current: Pick<TripDocument, "dates" | "startDate" | "endDate">) {
  const patch: Partial<Pick<TripDocument, "name" | "destinations" | "startDate" | "endDate" | "dates">> = {};
  if (Object.hasOwn(input, "name")) {
    if (typeof input.name !== "string" || input.name.trim().length < 2 || input.name.trim().length > 80) {
      throw new TripDetailsError(400, "Enter a trip name between 2 and 80 characters.");
    }
    patch.name = input.name.trim();
  }
  if (Object.hasOwn(input, "destinations")) {
    if (!Array.isArray(input.destinations) || input.destinations.length > 12 || input.destinations.some(
      item => typeof item !== "string" || !item.trim() || item.trim().length > 80,
    )) throw new TripDetailsError(400, "Enter up to 12 destinations, each between 1 and 80 characters.");
    patch.destinations = input.destinations.map((item: string) => item.trim());
  }
  if (Object.hasOwn(input, "startDate") || Object.hasOwn(input, "endDate")) {
    const dates = tripDates(current);
    for (const field of ["startDate", "endDate"] as const) {
      const value = Object.hasOwn(input, field) ? input[field] : dates[field];
      if (value !== null && (typeof value !== "string" || !validDate(value))) {
        throw new TripDetailsError(400, "Enter valid dates in YYYY-MM-DD format, or clear them.");
      }
      patch[field] = value;
    }
    if (patch.startDate && patch.endDate && patch.endDate < patch.startDate) {
      throw new TripDetailsError(400, "End date cannot be before start date.");
    }
    patch.dates = dateText(patch.startDate ?? null, patch.endDate ?? null);
  }
  return patch;
}
