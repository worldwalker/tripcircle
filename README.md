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
