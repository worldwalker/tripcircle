export const currencies = ["USD", "UZS", "EUR"] as const;
export const categories = ["transport", "stays", "food", "activities", "other"] as const;
export type Currency = typeof currencies[number];
export type Category = typeof categories[number];
export type Expense = {
  id: string; title: string; amountMinor: number; category: Category;
  date: string; note: string; version: number; deleted?: boolean; creationPayload?: string;
};
export type BudgetLedger = {
  currency: Currency; targetMinor: number | null; revision: number; expenses: Expense[];
};
export type BudgetSummary = BudgetLedger & {
  currencyLocked: boolean; totalMinor: number; categoryTotals: Record<Category, number>;
};
export const categoryLabels: Record<Category, string> = {
  transport: "Transport", stays: "Stays", food: "Food", activities: "Activities", other: "Other",
};
