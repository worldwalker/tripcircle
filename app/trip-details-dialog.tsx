"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

export type TripDetails = {
  slug: string;
  name: string;
  destinations: string[];
  dates: string;
  startDate: string | null;
  endDate: string | null;
  legacyDates: string | null;
  detailsRevision: number;
};
export type DetailsInput = {
  name?: string;
  destinations?: string[];
  startDate?: string | null;
  endDate?: string | null;
  detailsRevision?: number;
};

type Draft = { name: string; destinations: string; startDate: string; endDate: string };
function draftFor(trip?: TripDetails): Draft {
  return {
    name: trip?.name ?? "",
    destinations: trip?.destinations.join(", ") ?? "",
    startDate: trip?.startDate ?? "",
    endDate: trip?.endDate ?? "",
  };
}
function changes(draft: Draft, original: Draft, datesTouched: boolean): DetailsInput {
  return {
    ...(draft.name !== original.name ? { name: draft.name.trim() } : {}),
    ...(draft.destinations !== original.destinations ? { destinations: draft.destinations.split(",").map(s => s.trim()).filter(Boolean) } : {}),
    ...(datesTouched ? { startDate: draft.startDate || null, endDate: draft.endDate || null } : {}),
  };
}

export default function TripDetailsDialog({ initial, onSave, onReload, onClose }: {
  initial?: TripDetails;
  onSave: (body: DetailsInput, slug?: string) => Promise<void>;
  onReload: (slug: string) => Promise<TripDetails>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [base, setBase] = useState(initial);
  const [draft, setDraft] = useState(() => draftFor(initial));
  const [datesTouched, setDatesTouched] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [latest, setLatest] = useState<TripDetails | null>(null);
  const editing = Boolean(initial);
  const patch = changes(draft, draftFor(base), datesTouched);
  const unchanged = editing && Object.keys(patch).length === 0;

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element?.showModal();
    nameInput.current?.focus();
    return () => {
      element?.close();
      opener?.focus();
    };
  }, []);

  function close() {
    if (!busy.current) onClose();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || conflict || unchanged) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const body: DetailsInput = base ? { ...patch, detailsRevision: base.detailsRevision } : {
        name: draft.name.trim(),
        destinations: draft.destinations.split(",").map(s => s.trim()).filter(Boolean),
        startDate: draft.startDate || null,
        endDate: draft.endDate || null,
      };
      await onSave(body, base?.slug);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this trip.");
      if (caught instanceof Error && "status" in caught && caught.status === 409) setConflict(true);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  async function reload() {
    if (!base || busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      const updated = await onReload(base.slug);
      const original = draftFor(base);
      const fresh = draftFor(updated);
      // Merge only local edits into the latest trip; untouched fields follow the server.
      setDraft({
        name: draft.name !== original.name ? draft.name : fresh.name,
        destinations: draft.destinations !== original.destinations ? draft.destinations : fresh.destinations,
        startDate: datesTouched ? draft.startDate : fresh.startDate,
        endDate: datesTouched ? draft.endDate : fresh.endDate,
      });
      setBase(updated);
      setLatest(updated);
      setConflict(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load the latest details.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <dialog ref={dialog} className="modal-card trip-details-dialog" aria-labelledby="trip-details-title" tabIndex={-1}
      onKeyDown={event => {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled)"));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) {
          event.preventDefault();
          event.currentTarget.focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault(); first.focus();
        }
      }}
      onCancel={event => { event.preventDefault(); close(); }}>
      <button className="modal-close" type="button" onClick={close} disabled={pending} aria-label="Close dialog">×</button>
      <form onSubmit={save} aria-busy={pending}>
        <p className="eyebrow">{editing ? "EDIT TRIP" : "NEW TRIP"}</p>
        <h2 id="trip-details-title">{editing ? "Edit trip details" : "Where are you going next?"}</h2>
        <fieldset disabled={pending}>
          <label>Trip name<input ref={nameInput} name="name" placeholder="Summer in Italy" minLength={2} maxLength={80} required
            value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <label className="trip-destinations">Destinations<input name="destinations" placeholder="Rome, Florence, Venice"
            value={draft.destinations} onChange={event => setDraft({ ...draft, destinations: event.target.value })} /></label>
          <p className="field-hint">Separate up to 12 destinations with commas.</p>
          {base?.legacyDates && !datesTouched && <p className="field-hint">Current dates: {base.legacyDates}. Kept until you choose new dates or clear them.</p>}
          <div className="field-row trip-date-fields">
            <label>Start date<input name="startDate" type="date" value={draft.startDate}
              onChange={event => { setDraft({ ...draft, startDate: event.target.value }); setDatesTouched(true); }} /></label>
            <label>End date<input name="endDate" type="date" min={draft.startDate || undefined} value={draft.endDate}
              onChange={event => { setDraft({ ...draft, endDate: event.target.value }); setDatesTouched(true); }} /></label>
          </div>
          <button type="button" className="text-button" onClick={() => {
            setDraft({ ...draft, startDate: "", endDate: "" }); setDatesTouched(true);
          }}>Clear dates</button>
        </fieldset>
        {error && <p className="login-error" role="alert">{error}</p>}
        {conflict && <button className="secondary-button" type="button" disabled={pending} onClick={reload}>Load latest details</button>}
        {latest && <div className="trip-latest-details" role="status">
          <p>Latest details loaded. Your unsaved edits are kept. Review them before saving.</p>
          <p>Currently saved: {latest.name} · {latest.destinations.join(", ") || "No destinations"} · {latest.dates}</p>
        </div>}
        <div className="trip-form-actions">
          <button type="button" className="secondary-button" disabled={pending} onClick={close}>Cancel</button>
          <button className="primary-button" type="submit" disabled={pending || conflict || unchanged}>
            {pending ? "Saving…" : editing ? "Save changes" : "Create trip"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
