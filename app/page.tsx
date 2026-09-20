"use client";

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

type Trip = {
  slug: string;
  name: string;
  dates: string;
  destinations: string[];
  travelers: string[];
  budget: {
    total: number;
    target: number;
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

const travelers = ["SM", "AK", "LN", "RD", "JM"];
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";

async function apiRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options?.headers },
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: "Request failed." }));
    throw new Error(body.error ?? "Request failed.");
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
  const [modal, setModal] = useState<"trip" | "plan" | "vote" | "mobile" | null>(null);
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

  async function createTrip(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") || "").trim();
    const destinations = String(form.get("destinations") || "")
      .split(",")
      .map((destination) => destination.trim())
      .filter(Boolean);
    const startDate = String(form.get("startDate") || "");
    const endDate = String(form.get("endDate") || "");
    const dates = startDate && endDate
      ? `${startDate} to ${endDate}`
      : startDate || endDate;

    setSubmitting(true);
    setActionError("");
    try {
      const result = await apiRequest<{ trip: Trip }>("/trips", {
        method: "POST",
        body: JSON.stringify({ name, destinations, dates }),
      });
      setTrip(result.trip);
      setSelectedVote(result.trip.vote.selectedChoice);
      setModal(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Could not create that trip.");
    } finally {
      setSubmitting(false);
    }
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
      <main className="auth-shell">
        <section className="auth-story" aria-label="TripCircle introduction">
          <div className="brand auth-brand" aria-label="TripCircle home">
            <span className="brand-mark">tc</span><span>tripcircle</span>
          </div>
          <div className="auth-copy">
            <p className="eyebrow">ONE TRIP. ONE SHARED PLAN.</p>
            <h1>Less group chat.<br />More going places.</h1>
            <p>Vote on the big decisions, keep every plan in one timeline, and know what everyone owes.</p>
          </div>
          <div className="auth-preview" aria-hidden="true">
            <div className="preview-route"><span>Tokyo</span><i /><span>Kyoto</span><i /><span>Osaka</span></div>
            <div className="preview-date"><small>NEXT TRIP</small><strong>12–20</strong><span>JUNE 2026</span></div>
            <div className="preview-people">
              <div className="avatar-stack">
                {travelers.map((traveler, index) => <span className={`avatar avatar-${index + 1}`} key={traveler}>{traveler}</span>)}
              </div>
              <p>Five friends are ready</p>
            </div>
          </div>
        </section>

        <section className="auth-form-panel">
          <form className="login-form" onSubmit={authMode === "signup" ? signUp : signIn}>
            <div>
              <p className="eyebrow">{authMode === "signup" ? "START A TRIP" : "WELCOME BACK"}</p>
              <h2>{authMode === "signup" ? "Create your account" : "Sign in to your trip"}</h2>
              <p className="login-intro">{authMode === "signup" ? "Set up your account and start with an empty trip board." : "Enter your account details to open your trip."}</p>
            </div>

            {authMode === "signup" && (
              <label>Your name
                <input name="name" type="text" autoComplete="name" minLength={2} maxLength={80} required />
              </label>
            )}
            <label>Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>Password
              <input name="password" type="password" placeholder={authMode === "signup" ? "At least 8 characters" : "Enter your password"} autoComplete={authMode === "signup" ? "new-password" : "current-password"} minLength={authMode === "signup" ? 8 : undefined} maxLength={72} required />
            </label>
            {loginError && <p className="login-error" role="alert">{loginError}</p>}
            <button className="primary-button login-button" type="submit" disabled={submitting}>
              {submitting ? (authMode === "signup" ? "Creating account…" : "Signing in…") : (authMode === "signup" ? "Create account" : "Open my trip")} <span>→</span>
            </button>

            <p className="auth-switch">
              {authMode === "signup" ? "Already have an account?" : "New to TripCircle?"}
              <button type="button" onClick={() => { setAuthMode(authMode === "signup" ? "login" : "signup"); setLoginError(""); }}>
                {authMode === "signup" ? "Sign in" : "Create an account"}
              </button>
            </p>
          </form>
          <p className="local-note">Your password is hashed before it is stored.</p>
        </section>
      </main>
    );
  }

  if (!trip) {
    return <main className="auth-loading" aria-label="Loading trip"><span className="brand-mark">tc</span></main>;
  }

  const voted = trip.vote.hasVoted;

  return (
    <main className="app-shell">
      <aside className={`sidebar ${modal === "mobile" ? "mobile-open" : ""}`}>
        <a className="brand" href="#overview" onClick={() => setModal(null)} aria-label="TripCircle home">
          <span className="brand-mark">tc</span>
          <span>tripcircle</span>
        </a>
        <button className="close-menu" type="button" onClick={() => setModal(null)} aria-label="Close navigation">×</button>

        <nav className="main-nav" aria-label="Trip navigation">
          <a className="nav-item active" href="#overview" onClick={() => setModal(null)}><span aria-hidden="true">⌂</span> Trip board</a>
          <a className="nav-item" href="#itinerary" onClick={() => setModal(null)}><span aria-hidden="true">≡</span> Itinerary</a>
          <a className="nav-item" href="#votes" onClick={() => setModal(null)}><span aria-hidden="true">✓</span> Votes<span className="nav-count">{trip.vote.totalTravelers - trip.vote.count}</span></a>
          <a className="nav-item" href="#expenses" onClick={() => setModal(null)}><span aria-hidden="true">$</span> Expenses</a>
        </nav>

        <div className="trip-switcher">
          <p>Your trips</p>
          <button type="button" className="trip-row current">
            <span className="trip-emoji">日</span>
            <span><strong>{trip.name}</strong><small>{trip.dates}</small></span>
          </button>
          <button type="button" className="new-trip" onClick={() => { setActionError(""); setModal("trip"); }}>+ Plan something new</button>
        </div>

        <div className="profile-row">
          <span className="avatar avatar-dark">{initials(user.name)}</span>
          <span><strong>{user.name}</strong><small>Trip organizer</small></span>
          <button className="sign-out-button" type="button" onClick={signOut}>Sign out</button>
        </div>
      </aside>

      <section className="workspace" id="overview">
        <header className="topbar">
          <button className="mobile-brand" type="button" onClick={() => setModal("mobile")} aria-label="Open navigation">tc</button>
          <div>
            <p className="eyebrow">UPCOMING TRIP</p>
            <h1>{trip.name}</h1>
          </div>
          <div className="topbar-actions">
            <div className="avatar-stack" aria-label={`${trip.travelers.length} travelers`}>
              {trip.travelers.map((traveler, index) => <span className={`avatar avatar-${index + 1}`} key={traveler}>{traveler}</span>)}
            </div>
            <button className="secondary-button" type="button" onClick={shareTrip}>{shared ? "Link copied" : "Share trip"}</button>
            <button className="primary-button" type="button" onClick={() => setModal("plan")}>+ Add plan</button>
          </div>
        </header>

        <div className="trip-meta">
          <span>{trip.dates}</span><i aria-hidden="true" />
          <span>{trip.destinations.join(" · ")}</span><i aria-hidden="true" />
          <span>{trip.travelers.length} travelers</span>
        </div>

        <section className="decision-grid" aria-label="Trip decisions">
          <article className={`decision-card ${voted ? "vote-complete" : ""}`} id="votes">
            <div className="card-label"><span>{voted ? "VOTE COMPLETE" : "OPEN VOTE"}</span><small>{trip.vote.count === trip.vote.totalTravelers ? "Everyone voted" : "Closes tomorrow"}</small></div>
            <h2>{voted ? `${trip.vote.winningChoice} wins the group vote` : trip.vote.question}</h2>
            <p>{voted ? "The decision is saved on your trip board." : "Choose what the group should tackle first."}</p>
            <div className="vote-progress">
              <div><strong>{trip.vote.count} of {trip.vote.totalTravelers}</strong><span>have voted</span></div>
              <div className="progress-track"><span style={{ width: `${trip.vote.count / trip.vote.totalTravelers * 100}%` }} /></div>
            </div>
            <button type="button" className="card-button" onClick={() => setModal("vote")} disabled={voted}>{voted ? "Vote recorded" : "Cast your vote"}<span>{voted ? "✓" : "→"}</span></button>
          </article>

          <article className="budget-card" id="expenses">
            <div className="card-label"><span>TRIP BUDGET</span><small>Per person</small></div>
            <div className="budget-total"><small>Estimated</small><strong>${trip.budget.total.toLocaleString()}</strong></div>
            <div className="budget-row"><span>Transport</span><strong>${trip.budget.transport}</strong></div>
            <div className="budget-row"><span>Stays</span><strong>${trip.budget.stays}</strong></div>
            <div className="budget-row"><span>Plans & food</span><strong>${trip.budget.plansAndFood}</strong></div>
            <div className="budget-meter"><span style={{ width: `${trip.budget.total / trip.budget.target * 100}%` }} /></div>
            <p>${trip.budget.target - trip.budget.total} under the group target</p>
          </article>
        </section>

        <section className="itinerary-section" id="itinerary">
          <div className="section-heading">
            <div><p className="eyebrow">ITINERARY</p><h2>Your plans</h2></div>
            <button type="button" className="text-button" onClick={() => setModal("plan")}>Add another plan +</button>
          </div>
          <div className="timeline" aria-live="polite">
            {trip.plans.length === 0 ? (
              <div className="empty-timeline">
                <p>No plans yet.</p>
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
      </section>

      {modal === "mobile" && <button className="menu-backdrop" onClick={() => setModal(null)} aria-label="Close navigation" />}

      {(modal === "trip" || modal === "plan" || modal === "vote") && (
        <div className="modal-backdrop">
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <button className="modal-close" type="button" onClick={() => setModal(null)} aria-label="Close dialog">×</button>
            {modal === "trip" ? (
              <form onSubmit={createTrip}>
                <p className="eyebrow">NEW TRIP</p>
                <h2 id="modal-title">Where are you going next?</h2>
                <label>Trip name<input name="name" placeholder="Summer in Italy" minLength={2} maxLength={80} required /></label>
                <label className="trip-destinations">Destinations<input name="destinations" placeholder="Rome, Florence, Venice" /></label>
                <div className="field-row trip-date-fields">
                  <label>Start date<input name="startDate" type="date" /></label>
                  <label>End date<input name="endDate" type="date" /></label>
                </div>
                <p className="field-hint">Separate multiple destinations with commas.</p>
                {actionError && <p className="login-error" role="alert">{actionError}</p>}
                <button className="primary-button modal-submit" type="submit" disabled={submitting}>{submitting ? "Creating…" : "Create trip"}</button>
              </form>
            ) : modal === "plan" ? (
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
