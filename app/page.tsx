"use client";

import { FormEvent, useState } from "react";

type Plan = {
  id: number;
  time: string;
  title: string;
  note: string;
  tone: "coral" | "blue" | "yellow";
  status: string;
  statusClass: string;
};

const travelers = ["SM", "AK", "LN", "RD", "JM"];

const startingPlans: Plan[] = [
  { id: 1, time: "09:30", title: "Tsukiji outer market", note: "Breakfast walk and food stalls", tone: "coral", status: "Confirmed", statusClass: "confirmed" },
  { id: 2, time: "13:00", title: "teamLab Borderless", note: "Azabudai Hills · tickets saved", tone: "blue", status: "Booked", statusClass: "saved" },
  { id: 3, time: "18:30", title: "Dinner in Shibuya", note: "Three places shortlisted", tone: "yellow", status: "Needs vote", statusClass: "undecided" },
];

export default function Home() {
  const [plans, setPlans] = useState(startingPlans);
  const [modal, setModal] = useState<"plan" | "vote" | "mobile" | null>(null);
  const [voted, setVoted] = useState(false);
  const [selectedVote, setSelectedVote] = useState("Gion");
  const [shared, setShared] = useState(false);

  function addPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get("title") || "").trim();
    if (!title) return;
    const nextPlan: Plan = {
      id: Date.now(),
      time: String(form.get("time") || "12:00"),
      title,
      note: String(form.get("note") || "Added by Sherkhon"),
      tone: "blue",
      status: "New",
      statusClass: "saved",
    };
    setPlans((current) => [...current, nextPlan].sort((a, b) => a.time.localeCompare(b.time)));
    setModal(null);
  }

  function submitVote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setVoted(true);
    setModal(null);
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
          <a className="nav-item" href="#votes" onClick={() => setModal(null)}><span aria-hidden="true">✓</span> Votes<span className="nav-count">{voted ? 1 : 2}</span></a>
          <a className="nav-item" href="#expenses" onClick={() => setModal(null)}><span aria-hidden="true">$</span> Expenses</a>
        </nav>

        <div className="trip-switcher">
          <p>Your trips</p>
          <button type="button" className="trip-row current">
            <span className="trip-emoji">日</span>
            <span><strong>Japan, together</strong><small>Jun 12–20</small></span>
          </button>
          <button type="button" className="new-trip" onClick={() => setModal("plan")}>+ Plan something new</button>
        </div>

        <div className="profile-row">
          <span className="avatar avatar-dark">SM</span>
          <span><strong>Sherkhon</strong><small>Trip organizer</small></span>
          <button type="button" aria-label="Open account menu">•••</button>
        </div>
      </aside>

      <section className="workspace" id="overview">
        <header className="topbar">
          <button className="mobile-brand" type="button" onClick={() => setModal("mobile")} aria-label="Open navigation">tc</button>
          <div>
            <p className="eyebrow">UPCOMING TRIP</p>
            <h1>Japan, together</h1>
          </div>
          <div className="topbar-actions">
            <div className="avatar-stack" aria-label="5 travelers">
              {travelers.map((traveler, index) => <span className={`avatar avatar-${index + 1}`} key={traveler}>{traveler}</span>)}
            </div>
            <button className="secondary-button" type="button" onClick={shareTrip}>{shared ? "Link copied" : "Share trip"}</button>
            <button className="primary-button" type="button" onClick={() => setModal("plan")}>+ Add plan</button>
          </div>
        </header>

        <div className="trip-meta">
          <span>Jun 12–20, 2026</span><i aria-hidden="true" />
          <span>Tokyo · Kyoto · Osaka</span><i aria-hidden="true" />
          <span>5 travelers</span>
        </div>

        <section className="decision-grid" aria-label="Trip decisions">
          <article className={`decision-card ${voted ? "vote-complete" : ""}`} id="votes">
            <div className="card-label"><span>{voted ? "VOTE COMPLETE" : "OPEN VOTE"}</span><small>{voted ? "Everyone voted" : "Closes tomorrow"}</small></div>
            <h2>{voted ? `${selectedVote} wins the group vote` : "Where should we stay in Kyoto?"}</h2>
            <p>{voted ? "The group can now start comparing places to stay." : "Pick the neighborhood that feels right for the group."}</p>
            <div className="vote-progress">
              <div><strong>{voted ? "5 of 5" : "4 of 5"}</strong><span>have voted</span></div>
              <div className="progress-track"><span style={{ width: voted ? "100%" : "80%" }} /></div>
            </div>
            <button type="button" className="card-button" onClick={() => setModal("vote")} disabled={voted}>{voted ? "Vote recorded" : "Cast your vote"}<span>{voted ? "✓" : "→"}</span></button>
          </article>

          <article className="budget-card" id="expenses">
            <div className="card-label"><span>TRIP BUDGET</span><small>Per person</small></div>
            <div className="budget-total"><small>Estimated</small><strong>$1,840</strong></div>
            <div className="budget-row"><span>Transport</span><strong>$610</strong></div>
            <div className="budget-row"><span>Stays</span><strong>$730</strong></div>
            <div className="budget-row"><span>Plans & food</span><strong>$500</strong></div>
            <div className="budget-meter"><span /></div>
            <p>$160 under the group target</p>
          </article>
        </section>

        <section className="itinerary-section" id="itinerary">
          <div className="section-heading">
            <div><p className="eyebrow">ITINERARY</p><h2>Thursday, June 13</h2></div>
            <button type="button" className="text-button" onClick={() => setModal("plan")}>Add another plan +</button>
          </div>
          <div className="timeline" aria-live="polite">
            {plans.map((plan) => (
              <article className="timeline-item" key={plan.id}>
                <time>{plan.time}</time><span className={`timeline-dot ${plan.tone}`} />
                <div><strong>{plan.title}</strong><p>{plan.note}</p></div>
                <span className={`status ${plan.statusClass}`}>{plan.status}</span>
              </article>
            ))}
          </div>
        </section>
      </section>

      {modal === "mobile" && <button className="menu-backdrop" onClick={() => setModal(null)} aria-label="Close navigation" />}

      {(modal === "plan" || modal === "vote") && (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setModal(null)}>
          <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-title" onMouseDown={(event) => event.stopPropagation()}>
            <button className="modal-close" type="button" onClick={() => setModal(null)} aria-label="Close dialog">×</button>
            {modal === "plan" ? (
              <form onSubmit={addPlan}>
                <p className="eyebrow">ADD TO ITINERARY</p>
                <h2 id="modal-title">What should the group do?</h2>
                <label>Plan name<input name="title" placeholder="Evening walk in Ginza" autoFocus required /></label>
                <div className="field-row">
                  <label>Time<input name="time" type="time" defaultValue="20:00" required /></label>
                  <label>Note<input name="note" placeholder="Optional details" /></label>
                </div>
                <button className="primary-button modal-submit" type="submit">Add to trip</button>
              </form>
            ) : (
              <form onSubmit={submitVote}>
                <p className="eyebrow">GROUP DECISION</p>
                <h2 id="modal-title">Choose a Kyoto neighborhood</h2>
                <div className="vote-options">
                  {["Gion", "Kawaramachi", "Kyoto Station"].map((option, index) => (
                    <label className="vote-option" key={option}>
                      <input type="radio" name="neighborhood" value={option} checked={selectedVote === option} onChange={() => setSelectedVote(option)} />
                      <span><strong>{option}</strong><small>{["Historic streets and quiet mornings", "Central, lively, and easy to walk", "Best transport connections"][index]}</small></span>
                    </label>
                  ))}
                </div>
                <button className="primary-button modal-submit" type="submit">Submit vote</button>
              </form>
            )}
          </section>
        </div>
      )}

      {shared && <div className="toast" role="status">Invite link copied</div>}
    </main>
  );
}
