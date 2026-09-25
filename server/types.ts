import type { BudgetLedger } from "./shared/budget.js";
export type Plan = {
  id: string;
  time: string;
  title: string;
  note: string;
  tone: "coral" | "blue" | "yellow";
  status: string;
  statusClass: string;
};

export type Vote = { email: string; choice: string };

export type TripDocument = {
  slug: string;
  name: string;
  dates: string;
  startDate?: string | null;
  endDate?: string | null;
  detailsRevision?: number;
  destinations: string[];
  travelers: string[];
  memberEmails: string[];
  budgetLedger?: BudgetLedger;
  budget: {
    total: number;
    target: number;
    transport: number;
    stays: number;
    plansAndFood: number;
  };
  plans: Plan[];
  voteQuestion: string;
  voteOptions: string[];
  voteDescriptions: string[];
  votes: Vote[];
  createdAt: Date;
};

export type AuthUser = { email: string; name: string };
