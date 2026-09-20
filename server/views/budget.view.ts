import { categories, type BudgetLedger, type BudgetSummary, type Category } from "../shared/budget.js";
export function budgetView(ledger: BudgetLedger): BudgetSummary {
  const categoryTotals = Object.fromEntries(categories.map(c => [c, 0])) as Record<Category, number>;
  const expenses = ledger.expenses.filter(e => !e.deleted).map(e => ({
    id: e.id, title: e.title, amountMinor: e.amountMinor, category: e.category,
    date: e.date, note: e.note, version: e.version,
  }));
  for (const expense of expenses) categoryTotals[expense.category] += expense.amountMinor;
  return { currencyLocked: ledger.expenses.length > 0, currency: ledger.currency, targetMinor: ledger.targetMinor, revision: ledger.revision,
    expenses: expenses.sort((a, b) => b.date.localeCompare(a.date)), categoryTotals,
    totalMinor: expenses.reduce((sum, e) => sum + e.amountMinor, 0) };
}
