import { BudgetController } from "../controllers/budget.controller.js";
import { Router } from "express";
import { TripsController } from "../controllers/trips.controller.js";
import { requireAuth, type AuthenticatedRequest } from "../middleware/requireAuth.js";

export const tripsRouter = Router();

tripsRouter.use(requireAuth);

tripsRouter.post("/", (request, response) => (
  TripsController.create(request as AuthenticatedRequest, response)
));
tripsRouter.get("/current", (request, response) => (
  TripsController.current(request as AuthenticatedRequest, response)
));
tripsRouter.post("/current/plans", (request, response) => (
  TripsController.addPlan(request as AuthenticatedRequest, response)
));
tripsRouter.post("/current/vote", (request, response) => (
  TripsController.vote(request as AuthenticatedRequest, response)
));
tripsRouter.delete("/current", (request, response) => (
  TripsController.destroy(request as AuthenticatedRequest, response)
));

tripsRouter.get("/:slug/budget", (request, response) => BudgetController.handle(request as unknown as AuthenticatedRequest, response, "read"));

tripsRouter.patch("/:slug/budget", (request, response) => BudgetController.handle(request as unknown as AuthenticatedRequest, response, "settings"));

tripsRouter.post("/:slug/expenses", (request, response) => BudgetController.handle(request as unknown as AuthenticatedRequest, response, "add"));

tripsRouter.patch("/:slug/expenses/:expenseId", (request, response) => BudgetController.handle(request as unknown as AuthenticatedRequest, response, "edit"));

tripsRouter.delete("/:slug/expenses/:expenseId", (request, response) => BudgetController.handle(request as unknown as AuthenticatedRequest, response, "delete"));

// Keep literal /current routes above the slug route.
tripsRouter.get("/:slug", (request, response) => (
  TripsController.details(request as unknown as AuthenticatedRequest, response)
));
tripsRouter.patch("/:slug", (request, response) => (
  TripsController.details(request as unknown as AuthenticatedRequest, response)
));
