import type { ReactNode } from "react";

function Compass({ small = false }: { small?: boolean }) {
  return <svg width={small ? 24 : 38} height={small ? 24 : 38} viewBox="0 0 40 40" fill="none" aria-hidden="true"><circle cx="20" cy="20" r="17" stroke="currentColor" strokeWidth="2" /><path d="m26 13-3 10-10 4 4-10 9-4Z" fill="currentColor" /><circle cx="20" cy="20" r="2" fill="white" /></svg>;
}

export default function HomeLanding({ children, onSignIn }: { children: ReactNode; onSignIn: () => void }) {
  return (
    <main className="landing" id="home">
      <header className="landing-header">
        <a className="landing-brand" href="#home" aria-label="TripCircle home"><Compass /><span>tripcircle<span className="brand-period">.</span></span></a>
        <nav aria-label="Main navigation">
          <a className="landing-how-link" href="#how-it-works">How it works</a>
          <button onClick={onSignIn} type="button">Sign in <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.8" /></svg></button>
        </nav>
      </header>

      <div className="landing-grid">
        <section className="landing-story" aria-labelledby="landing-title">
          <div className="landing-copy">
            <div className="landing-invitation"><span aria-hidden="true" /> A little planning. A lot to look forward to.</div>
            <h1 id="landing-title">Good trips start<br />with your people.</h1>
            <p>Bring the group, pick a place, and make a plan together.<br className="desktop-break" /> All the details, in one shared circle.</p>
          </div>
          <figure className="destination-scene">
            {/* A local, full-bleed photograph keeps the first view independent of an image CDN. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/alpine-lake.jpg" alt="View from a wooden boat across a turquoise lake surrounded by mountains" width="1600" height="1067" fetchPriority="high" />
            <figcaption><span className="location-pin" aria-hidden="true">⌖</span> Somewhere worth going together.<span className="destination-name">A few days in the mountains</span></figcaption>
            <div className="sample-trip">
              <div className="sample-trip-top"><span className="sample-icon"><Compass small /></span><div><strong>A weekend in the mountains</strong><span>Sample trip</span></div><span className="sample-avatars" aria-hidden="true"><i>AL</i><i>MK</i><i>JS</i></span></div>
              <div className="sample-route"><span>Bolzano</span><span className="route-line" /><span>Dolomites</span><span className="route-line" /><span>Lake Braies</span></div>
              <div className="sample-trip-bottom"><span><span className="sample-check" aria-hidden="true">✓</span> One plan for everyone</span><span>3 friends, 4 days</span></div>
            </div>
          </figure>
        </section>

        <section className="landing-account" id="account" aria-label="Your TripCircle account">
          <div className="account-symbol"><Compass /></div>
          {children}
          <div className="account-footnote"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z" stroke="currentColor" strokeWidth="1.5" /></svg> Your next trip starts here.</div>
        </section>
      </div>

      <section className="landing-features" id="how-it-works" aria-labelledby="features-title">
        <div className="features-intro"><h2 id="features-title">Less back-and-forth.<br />More being there.</h2><p>One place to get everyone on the same page.</p></div>
        <article><span className="feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2V5Zm6-2v16m6-14v16" /></svg></span><h3>Build the days together</h3><p>Keep places, times, and the little details in a shared itinerary.</p></article>
        <article><span className="feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M8 4H4v16h16V4h-4M8 2h8v5H8zM8 13l3 3 6-6" /></svg></span><h3>Give everyone a say</h3><p>Put the options to a vote and turn the group chat into a decision.</p></article>
        <article><span className="feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 3h16v18l-4-2-4 2-4-2-4 2V3Zm4 5h8m-8 4h5" /></svg></span><h3>Keep costs in view</h3><p>Track shared expenses and see what each person owes.</p></article>
      </section>
      <footer className="landing-footer"><a href="#home">tripcircle.</a><p>A shared plan. A better trip.</p><span>Made for going together.</span></footer>
    </main>
  );
}
