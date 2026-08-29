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
