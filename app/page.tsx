"use client";

import BudgetPanel from "./budget-panel";
import TripDetailsDialog, { type DetailsInput, type TripDetails } from "./trip-details-dialog";
import HomeLanding from "./home-landing";
import BoardIcon from "./board-icon";
import type { BudgetSummary, Currency } from "../server/shared/budget";

import { FormEvent, useEffect, useState } from "react";

type Plan = {
  id: string;
  time: string;
  title: string;
  note: string;
  tone: "coral" | "blue" | "yellow";
  status: string;
  statusClass: string;
};

type Trip = TripDetails & {
  slug: string;
  name: string;
  dates: string;
  destinations: string[];
  travelers: string[];
  budgetSummary: BudgetSummary;
  budget: {
    currency: Currency;
    total: number;
    target: number | null;
    transport: number;
    stays: number;
    plansAndFood: number;
  };
  plans: Plan[];
  vote: {
    question: string;
    options: string[];
    descriptions: string[];
    count: number;
    totalTravelers: number;
    hasVoted: boolean;
    selectedChoice: string;
    winningChoice: string;
  };
};

type User = { email: string; name: string };

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: "Request failed." }));
    throw Object.assign(new Error(body.error ?? "Request failed."), { status: response.status });
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "ME";
}

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [loginError, setLoginError] = useState("");
  const [actionError, setActionError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [modal, setModal] = useState<"trip" | "edit-trip" | "plan" | "vote" | "mobile" | null>(null);
  const [selectedVote, setSelectedVote] = useState("Gion");
  const [shared, setShared] = useState(false);

  useEffect(() => {
    async function restoreSession() {
      try {
        const session = await apiRequest<{ user: User }>("/auth/session");
        const current = await apiRequest<{ trip: Trip }>("/trips/current");
        setUser(session.user);
        setTrip(current.trip);
        setSelectedVote(current.trip.vote.selectedChoice);
      } catch {
        setUser(null);
      } finally {
        setSessionReady(true);
      }
    }
    void restoreSession();
  }, []);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    setSubmitting(true);
    setLoginError("");
    try {
      const session = await apiRequest<{ user: User }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      const current = await apiRequest<{ trip: Trip }>("/trips/current");
      setUser(session.user);
      setTrip(current.trip);
      setSelectedVote(current.trip.vote.selectedChoice);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  }

  async function signUp(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    setSubmitting(true);
    setLoginError("");
    try {
      const session = await apiRequest<{ user: User }>("/auth/signup", {
        method: "POST",
        body: JSON.stringify({ name, email, password }),
      });
      const current = await apiRequest<{ trip: Trip }>("/trips/current");
      setUser(session.user);
      setTrip(current.trip);
      setSelectedVote(current.trip.vote.selectedChoice);
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Could not create your account.");
    } finally {
      setSubmitting(false);
    }
  }

  async function signOut() {
    await apiRequest<void>("/auth/session", { method: "DELETE" }).catch(() => undefined);
    setUser(null);
    setTrip(null);
    setModal(null);
  }

  async function saveTrip(body: DetailsInput, slug?: string) {
    const result = await apiRequest<{ trip: Trip }>(slug ? `/trips/${encodeURIComponent(slug)}` : "/trips", {
      method: slug ? "PATCH" : "POST",
      body: JSON.stringify(body),
    });
    setTrip(result.trip);
    setSelectedVote(result.trip.vote.selectedChoice);
    setModal(null);
  }

  async function reloadTrip(slug: string) {
    const result = await apiRequest<{ trip: Trip }>(`/trips/${encodeURIComponent(slug)}`);
    setTrip(result.trip);
    setSelectedVote(result.trip.vote.selectedChoice);
    return result.trip;
  }

  async function addPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") || "").trim();
    if (!title) return;
    setSubmitting(true);
    setActionError("");
    try {
      const result = await apiRequest<{ plan: Plan }>("/trips/current/plans", {
        method: "POST",
        body: JSON.stringify({ title, time: form.get("time"), note: form.get("note") }),
      });
      setTrip((current) => current ? {
        ...current,
        plans: [...current.plans, result.plan].sort((a, b) => a.time.localeCompare(b.time)),
      } : current);
      setModal(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not add that plan.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitVote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setActionError("");
    try {
      const result = await apiRequest<{ trip: Trip }>("/trips/current/vote", {
        method: "POST",
        body: JSON.stringify({ choice: selectedVote }),
      });
      setTrip(result.trip);
      setModal(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not record that vote.");
    } finally {
      setSubmitting(false);
    }
  }

  async function shareTrip() {
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // The confirmation still provides useful feedback in restricted previews.
    }
    setShared(true);
    window.setTimeout(() => setShared(false), 2200);
  }

  if (!sessionReady) {
    return <main className="auth-loading" aria-label="Loading TripCircle"><span className="brand-mark">tc</span></main>;
  }

  if (!user) {
    return (
      <HomeLanding onSignIn={() => {
        setAuthMode("login");
        setLoginError("");
        document.getElementById("account")?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        document.getElementById("account-email")?.focus({ preventScroll: true });
      }}>
          <form className="login-form" onSubmit={authMode === "signup" ? signUp : signIn}>
            <div>
              <p className="account-kicker">{authMode === "signup" ? "Room for your whole group" : "Good to see you again"}</p>
              <h2>{authMode === "signup" ? "Your next adventure?" : "Welcome back."}</h2>
              <p className="login-intro">{authMode === "signup" ? "Create an account and plan your first trip together." : "Sign in to pick up where your plans left off."}</p>
            </div>

            {authMode === "signup" && (
              <label>Your name
                <input name="name" type="text" placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} required />
              </label>
            )}
            <label>Email address
              <input id="account-email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required />
            </label>
            <label>Password
              <input name="password" type="password" placeholder={authMode === "signup" ? "At least 8 characters" : "Enter your password"} autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={authMode === "signup" ? 8 : undefined} maxLength={72} required />
            </label>
            {loginError && <p className="login-error" role="alert">{loginError}</p>}
            <button className="primary-button login-button" type="submit" disabled={submitting}>
              {submitting ? (authMode === "signup" ? "Creating account…" : "Signing in…") : (authMode === "signup" ? "Create account" : "Open my trip")}
            </button>

            <p className="auth-switch">
              {authMode === "signup" ? "Already have an account?" : "New to TripCircle?"}
              <button type="button" onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setLoginError(""); }}>
                {authMode === "signup" ? "Sign in" : "Create an account"}
              </button>
            </p>
          </form>
      </HomeLanding>
    );
  }

  if (!trip) {
    return <main className="auth-loading" aria-label="Loading trip"><span className="brand-mark">tc</span></main>;
  }

  const voted = trip.vote.hasVoted;

  return (
    <main className="app-shell trip-board">
      <aside className={`sidebar ${modal === "mobile" ? "mobile-open" : ""}`}>
        <a className="brand" href="#overview" onClick={() => setModal(null)} aria-label="TripCircle home">
          <span className="board-brand-mark"><BoardIcon name="compass" /></span>
          <span>tripcircle.</span>
        </a>
        <button className="close-menu" type="button" onClick={() => setModal(null)} aria-label="Close navigation">×</button>

        <nav className="main-nav" aria-label="Trip navigation">
          <a className="nav-item active" href="#overview" onClick={() => setModal(null)}><BoardIcon name="board" /> Trip board</a>
          <a className="nav-item" href="#itinerary" onClick={() => setModal(null)}><BoardIcon name="route" /> Itinerary</a>
          <a className="nav-item" href="#votes" onClick={() => setModal(null)}><BoardIcon name="vote" /> Votes<span className="nav-count">{Math.max(0, trip.vote.totalTravelers - trip.vote.count)}</span></a>
          <a className="nav-item" href="#expenses" onClick={() => setModal(null)}><BoardIcon name="wallet" /> Expenses</a>
        </nav>

        <div className="trip-switcher">
          <p>Your trips</p>
          <a href="#overview" className="trip-row current" onClick={() => setModal(null)}>
            <span className="trip-emoji"><BoardIcon name="compass" /></span>
            <span><strong>{trip.name}</strong><small>{trip.dates || "Dates to be decided"}</small></span>
          </a>
          <button type="button" className="new-trip" onClick={() => { setActionError(""); setModal("trip"); }}>+ Plan something new</button>
        </div>

        <div className="profile-row">
          <span className="avatar avatar-dark">{initials(user.name)}</span>
          <span><strong>{user.name}</strong><small>Trip organizer</small></span>
          <button className="sign-out-button" type="button" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <section className="workspace" id="overview">
        <header className="board-toolbar">
          <div><button className="mobile-brand" type="button" onClick={() => setModal("mobile")} aria-label="Open navigation"><BoardIcon name="board" /></button><span>Your workspace</span><span className="board-breadcrumb" aria-hidden="true">/</span><strong>Trip board</strong></div>
          <button className="secondary-button" type="button" onClick={shareTrip}>{shared ? "Link copied" : "Share trip"}</button>
        </header>

        <section className="board-trip-heading" aria-labelledby="trip-title">
          <div className="board-trip-copy">
            <p>All your people. One shared plan.</p>
            <div className="board-trip-title-row">
              <h1 id="trip-title">{trip.name}</h1>
              <button type="button" className="secondary-button" onClick={() => setModal("edit-trip")}>Edit trip</button>
            </div>
            <div className="board-trip-facts">
              <span><BoardIcon name="calendar" />{trip.dates || "Dates to be decided"}</span>
              <span><BoardIcon name="people" />{trip.travelers.length} {trip.travelers.length === 1 ? "traveler" : "travelers"}</span>
            </div>
            <div className="board-destinations" aria-label="Trip destinations">
              <BoardIcon name="route" />
              {trip.destinations.length ? trip.destinations.map((destination, index) => <span key={`${destination}-${index}`}>{index > 0 && <i aria-hidden="true" />}{destination}</span>) : <span>The destination is still open</span>}
            </div>
          </div>
          <div className="board-trip-image" role="img" aria-label="A boat on a mountain lake" />
        </section>

        <div className="board-section-bar"><div><h2>Make room for the good days.</h2><p>Your plans and group decisions, all together.</p></div><button className="primary-button" type="button" onClick={() => { setActionError(""); setModal("plan"); }}><BoardIcon name="plus" /> Add plan</button></div>
        <div className="board-columns">
        <section className="itinerary-section" id="itinerary">
          <div className="section-heading">
            <div><span className="board-panel-icon"><BoardIcon name="route" /></span><h2>Your itinerary</h2></div><span className="board-plan-count">{trip.plans.length} {trip.plans.length === 1 ? "plan" : "plans"}</span>

          </div>
          <div className="timeline" aria-live="polite">
            {trip.plans.length === 0 ? (
              <div className="empty-timeline">
                <span className="empty-plan-icon"><BoardIcon name="route" /></span><h3>A good trip starts with one plan.</h3><p>A place to visit, a meal together, a train to catch.<br />Add the first thing you want to do.</p>
                <button type="button" onClick={() => setModal("plan")}>Add the first plan</button>
              </div>
            ) : (
              trip.plans.map((plan) => (
                <article className="timeline-item" key={plan.id}>
                  <time>{plan.time}</time><span className={`timeline-dot ${plan.tone}`} />
                  <div><strong>{plan.title}</strong><p>{plan.note}</p></div>
                  <span className={`status ${plan.statusClass}`}>{plan.status}</span>
                </article>
              ))
            )}
          </div>
        </section>
        <section className="decision-grid" aria-label="Trip decisions">
          <article className={`decision-card ${voted ? "vote-complete" : ""}`} id="votes">
            <div className="card-label"><span><BoardIcon name="vote" /> Group decision</span><small>{trip.vote.count >= trip.vote.totalTravelers && trip.vote.totalTravelers > 0 ? "Everyone voted" : voted ? "Vote recorded" : "Open vote"}</small></div>
            <h2>{voted ? `You voted for ${trip.vote.selectedChoice}` : trip.vote.question}</h2>
            <p>{voted ? "Your choice is saved. Keep planning with the group." : "Choose what the group should tackle first."}</p>
            <div className="vote-progress">
              <div><strong>{trip.vote.count} of {trip.vote.totalTravelers}</strong><span>have voted</span></div>
              <div className="progress-track"><span style={{ width: `${trip.vote.totalTravelers > 0 ? Math.min(100, trip.vote.count / trip.vote.totalTravelers * 100) : 0}%` }} /></div>
            </div>
            <button type="button" className="card-button" onClick={() => setModal("vote")} disabled={voted}>{voted ? "Vote recorded" : "Cast your vote"}</button>
          </article>

          <BudgetPanel key={trip.slug} slug={trip.slug} initial={trip.budgetSummary} />
        </section>

        </div>
      </section>

      {modal === "mobile" && <button className="menu-backdrop" onClick={() => setModal(null)} aria-label="Close navigation" />}

      {(modal === "trip" || modal === "edit-trip") && (
        <TripDetailsDialog initial={modal === "edit-trip" ? trip : undefined}
          onSave={saveTrip} onReload={reloadTrip} onClose={() => setModal(null)} />
      )}

      {(modal === "plan" || modal === "vote") && (
        <div className="modal-backdrop">
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close" type="button" onClick={() => setModal(null)} aria-label="Close dialog">×</button>
            {modal === "plan" ? (
              <form onSubmit={addPlan}>
                <p className="eyebrow">ADD TO ITINERARY</p>
                <h2 id="modal-title">What should the group do?</h2>
                <label>Plan name<input name="title" placeholder="Evening walk in Ginza" required /></label>
                <div className="field-row">
                  <label>Time<input name="time" type="time" defaultValue="20:00" required /></label>
                  <label>Note<input name="note" placeholder="Optional details" /></label>
                </div>
                {actionError && <p className="login-error" role="alert">{actionError}</p>}
                <button className="primary-button modal-submit" type="submit" disabled={submitting}>{submitting ? "Adding…" : "Add to trip"}</button>
              </form>
            ) : (
              <form onSubmit={submitVote}>
                <p className="eyebrow">GROUP DECISION</p>
                <h2 id="modal-title">{trip.vote.question}</h2>
                <div className="vote-options">
                  {trip.vote.options.map((option, index) => (
                    <label className="vote-option" key={option}>
                      <input aria-label={`Vote for ${option}`} type="radio" name="neighborhood" value={option} checked={selectedVote === option} onChange={() => setSelectedVote(option)} />
                      <span><strong>{option}</strong><small>{trip.vote.descriptions[index]}</small></span>
                    </label>
                  ))}
                </div>
                {actionError && <p className="login-error" role="alert">{actionError}</p>}
                <button className="primary-button modal-submit" type="submit" disabled={submitting}>{submitting ? "Saving…" : "Submit vote"}</button>
              </form>
            )}
          </section>
        </div>
      )}

      {shared && <div className="toast" role="status">Invite link copied</div>}
    </main>
  );
}
