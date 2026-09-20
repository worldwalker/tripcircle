import { getDb } from "../db.js";
import type { TripDocument } from "../types.js";
import { categories, currencies, type BudgetLedger, type Expense } from "../shared/budget.js";

export class BudgetError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
const fail = (message: string): never => { throw new BudgetError(400, message); };
const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return fail("Invalid request.");
  return value as Record<string, unknown>;
};
function text(value: unknown, max: number, required = false) {
  if (typeof value !== "string") return fail("Enter valid text.");
  const result = value.trim();
  if (result.length > max || (required && !result)) return fail(`Text must contain ${required ? 1 : 0} to ${max} characters.`);
  return result;
}
function amount(value: unknown, zero = false): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < (zero ? 0 : 1) || value > 100_000_000_000) return fail("Enter a valid amount with at most two decimal places.");
  return value;
}
function version(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return fail("Invalid version.");
  return value;
}
export function parseExpense(input: unknown, trustedId?: string): Expense {
  const body = object(input);
  const id = trustedId ?? text(body.id, 36, true);
  if (trustedId === undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return fail("Invalid expense ID.");
  if (!categories.includes(body.category as Expense["category"])) return fail("Choose a valid category.");
  const date = text(body.date, 10, true);
  const parsed = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return fail("Enter a valid date.");
  return { id, title: text(body.title, 100, true), amountMinor: amount(body.amountMinor), category: body.category as Expense["category"], date, note: text(body.note ?? "", 500), version: 0 };
}
export function ledgerFor(trip: TripDocument): BudgetLedger {
  if (trip.budgetLedger) return trip.budgetLedger;
  // Preserve historical category estimates as opening entries, instead of losing them.
  const legacy = trip.budget;
  const values = [legacy.transport, legacy.stays, legacy.plansAndFood];
  const legacyCategories = ["transport", "stays", "other"] as const;
  const expenses: Expense[] = values.flatMap((value, i) => value > 0 ? [{
    id: `legacy-${i}`, title: "Opening budget amount", amountMinor: Math.round(value * 100),
    category: legacyCategories[i], date: trip.createdAt.toISOString().slice(0, 10), note: "Imported from previous budget", version: 0,
  }] : []);
  const remainder = Math.round(legacy.total * 100) - expenses.reduce((sum, e) => sum + e.amountMinor, 0);
  if (remainder > 0) expenses.push({ id: "legacy-total", title: "Opening budget amount", amountMinor: remainder, category: "other", date: trip.createdAt.toISOString().slice(0, 10), note: "Imported from previous budget", version: 0 });
  return { currency: "USD", targetMinor: legacy.target > 0 ? Math.round(legacy.target * 100) : null, revision: 0, expenses };
}
type Action = "settings" | "add" | "edit" | "delete";
export function applyBudgetAction(current: BudgetLedger, action: Action, input: unknown, id?: string): BudgetLedger {
  const body = object(input);
  const next = { ...current, expenses: [...current.expenses], revision: current.revision + 1 };
  if (action === "settings") {
    if (version(body.revision) !== current.revision) throw new BudgetError(409, "Budget changed. Refresh and try again.");
    if (!currencies.includes(body.currency as BudgetLedger["currency"])) return fail("Choose a supported currency.");
    if (body.currency !== current.currency && current.expenses.length) throw new BudgetError(409, "Currency cannot change after an expense has been recorded.");
    next.currency = body.currency as BudgetLedger["currency"];
    next.targetMinor = body.targetMinor === null ? null : amount(body.targetMinor, true);
  } else if (action === "add") {
    const expense = parseExpense(body);
    if (body.currency !== current.currency) throw new BudgetError(409, "Currency changed. Refresh and try again.");
    const existing = current.expenses.find(e => e.id === expense.id);
    if (existing) {
      if (existing.creationPayload !== JSON.stringify(expense)) throw new BudgetError(409, "This expense ID has already been used.");
      return current;
    }
    if (current.expenses.length >= 1000) throw new BudgetError(409, "This trip has reached its 1,000 expense limit.");
    next.expenses.push({ ...expense, creationPayload: JSON.stringify(expense) });
  } else {
    const index = current.expenses.findIndex(e => e.id === id && !e.deleted);
    if (index < 0) throw new BudgetError(404, "Expense not found.");
    const existing = current.expenses[index];
    if (version(body.version) !== existing.version) throw new BudgetError(409, "Expense changed. Refresh and try again.");
    next.expenses[index] = action === "delete" ? { ...existing, deleted: true, version: existing.version + 1 }
      : { ...parseExpense(body, existing.id), creationPayload: existing.creationPayload, version: existing.version + 1 };
  }
  return next;
}
export const BudgetModel = {
  async read(slug: string, email: string) {
    const trip = await getDb().collection<TripDocument>("trips").findOne({ slug, memberEmails: email });
    if (!trip) throw new BudgetError(404, "Trip not found.");
    return ledgerFor(trip);
  },
  async mutate(slug: string, email: string, action: Action, input: unknown, id?: string) {
    const collection = getDb().collection<TripDocument>("trips");
    for (let attempt = 0; attempt < 8; attempt++) {
      const trip = await collection.findOne({ slug, memberEmails: email });
      if (!trip) throw new BudgetError(404, "Trip not found.");
      const current = ledgerFor(trip);
      const next = applyBudgetAction(current, action, input, id);
      if (next === current) return current;
      const result = await collection.updateOne({ _id: trip._id, memberEmails: email,
        ...(trip.budgetLedger ? { "budgetLedger.revision": current.revision } : { budgetLedger: { $exists: false } }),
      }, { $set: { budgetLedger: next } });
      if (result.matchedCount) return next;
    }
    throw new BudgetError(409, "Budget is busy. Please try again.");
  },
};
