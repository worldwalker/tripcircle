# TripCircle

A collaborative group travel planner with a vinext client, Express API, and MongoDB database.

## Local setup

Requirements:

- Node.js 22.13 or newer
- A MongoDB connection

Copy the environment file and set `MONGODB_URI` to your MongoDB connection string:

```bash
cp .env.example .env
```

Then start the API and client together:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The API runs at [http://localhost:4000](http://localhost:4000).

Create an account in the app. Registration creates an empty personal trip board and signs you in. The API does not seed users, trips, plans, or votes.

## Data and authentication

Express owns the login session and stores a hashed session token in MongoDB. The browser receives an HTTP-only cookie. MongoDB stores users, sessions, trip details, itinerary plans, and votes.

Useful endpoints:

- `POST /api/auth/login`
- `POST /api/auth/signup`
- `GET /api/auth/session`
- `DELETE /api/auth/session`
- `GET /api/trips/current`
- `POST /api/trips/current/plans`
- `POST /api/trips/current/vote`

Run `npm run build` to compile both the client and API.

## Trip budget

The budget card tracks spending for the whole group. Set a limit and choose USD,
UZS, or EUR, then add, edit, or delete expenses. Leaving the limit blank removes
it; a zero limit means no spending is allowed. Currency is locked after the first
expense, even if that expense is later deleted. This version does not split
expenses between travelers or calculate debts.

Budget routes use the trip slug and require authenticated membership:

- `GET /api/trips/:slug/budget`
- `PATCH /api/trips/:slug/budget` with `currency`, `targetMinor`, and `revision`
- `POST /api/trips/:slug/expenses` with a UUID `id`, `currency`, `title`,
  `amountMinor`, `category`, `date`, and optional `note`
- `PATCH /api/trips/:slug/expenses/:expenseId` with expense fields and `version`
- `DELETE /api/trips/:slug/expenses/:expenseId` with `version`

Amounts are integer minor units, with 100 minor units per currency unit for the
supported currencies. Totals are calculated on the server. Stale changes return
409; refresh before editing again. Retrying an identical creation ID does not
add another expense. Each trip supports 1,000 expense records, including deleted
records retained to prevent duplicate retries. Existing budget amounts appear as
opening entries and are persisted into the ledger on the first budget write.

Run `npm run test:budget` for validation and HTTP integration tests against a
separate disposable MongoDB instance. The first run may download a MongoDB test
binary; the tests do not load `.env` or connect to the project database.

Trip responses expose both `budgetSummary` in integer minor units and `budget`
in currency units. Both are derived from the same ledger. `budget.currency`
identifies the currency; `budget.target` is `null` when no limit is set and `0`
when the limit is zero. Clients must use the returned currency rather than a
fixed dollar sign. `budget.plansAndFood` combines food, activities, and other
expenses. The stored legacy `budget` is only a fallback for trips without a
ledger and is not updated alongside it.
