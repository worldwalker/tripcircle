import type { Response } from "express";
import type { AuthenticatedRequest } from "../middleware/requireAuth.js";
import { BudgetError, BudgetModel } from "../models/budget.model.js";
import { budgetView } from "../views/budget.view.js";
export const BudgetController = {
  async handle(request: AuthenticatedRequest, response: Response, action: "read" | "settings" | "add" | "edit" | "delete") {
    try {
      const slug = String(request.params.slug);
      const ledger = action === "read" ? await BudgetModel.read(slug, request.user.email)
        : await BudgetModel.mutate(slug, request.user.email, action, request.body, String(request.params.expenseId ?? ""));
      response.status(action === "add" ? 201 : 200).json({ budget: budgetView(ledger) });
    } catch (error) {
      if (error instanceof BudgetError) { response.status(error.status).json({ error: error.message }); return; }
      throw error;
    }
  },
};
