"use client";

import BoardIcon from "./board-icon";
import { useRef, useState, type FormEvent } from "react";
import { categories, categoryLabels, currencies, type BudgetSummary, type Expense } from "../server/shared/budget";

type Editor = { kind: "settings"; revision: number } | { kind: "expense"; id: string; expense?: Expense } | { kind: "delete"; expense: Expense };
const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api";
function minorUnits(value: FormDataEntryValue | null): number {
  const raw = String(value ?? "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) throw new Error("Enter an amount with at most two decimal places.");
  const [whole, fraction = ""] = raw.split(".");
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(result) || result > 100_000_000_000) throw new Error("Amount is too large.");
  return result;
}
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
export default function BudgetPanel({ slug, initial }: { slug: string; initial: BudgetSummary }) {
  const [budget, setBudget] = useState(initial);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [stale, setStale] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const money = (amount: number) => new Intl.NumberFormat(undefined, { style: "currency", currency: budget.currency }).format(amount / 100);
  const remaining = budget.targetMinor === null ? null : budget.targetMinor - budget.totalMinor;
  const percent = budget.targetMinor && budget.targetMinor > 0 ? Math.round(budget.totalMinor / budget.targetMinor * 100) : null;
  function open(value: Editor, button: HTMLButtonElement) {
    opener.current = button;
    setError(""); setNotice(""); setStale(false); setEditor(value);
  }
  function close() { dialogRef.current?.close(); setEditor(null); opener.current?.focus(); }
  async function refresh() {
    const response = await fetch(`${API_URL}/trips/${encodeURIComponent(slug)}/budget`, { credentials: "include" });
    if (!response.ok) throw new Error("Could not refresh budget. Please reload the page.");
    const result = await response.json() as { budget: BudgetSummary };
    setBudget(current => result.budget.revision >= current.revision ? result.budget : current);
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busyRef.current || stale) return;
    busyRef.current = true; setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      let path = "budget";
      let method = "PATCH";
      let body: object;
      if (editor.kind === "settings") {
        body = { revision: editor.revision, currency: form.get("currency"), targetMinor: String(form.get("target") ?? "").trim() === "" ? null : minorUnits(form.get("target")) };
      } else if (editor.kind === "delete") {
        path = `expenses/${encodeURIComponent(editor.expense.id)}`; method = "DELETE";
        body = { version: editor.expense.version };
      } else {
        path = editor.expense ? `expenses/${encodeURIComponent(editor.id)}` : "expenses";
        method = editor.expense ? "PATCH" : "POST";
        body = { id: editor.id, version: editor.expense?.version, currency: budget.currency,
          title: form.get("title"), amountMinor: minorUnits(form.get("amount")), category: form.get("category"), date: form.get("date"), note: form.get("note") };
      }
      const response = await fetch(`${API_URL}/trips/${encodeURIComponent(slug)}/${path}`, {
        method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const result = await response.json() as { budget: BudgetSummary; error?: string };
      if (!response.ok) {
        if (response.status === 409 || response.status === 404) {
          setStale(true);
          await refresh();
          throw new Error(`${result.error ?? "Budget changed."} Close this form and reopen it to use the latest values.`);
        }
        throw new Error(result.error ?? "Could not save changes.");
      }
      setBudget(current => result.budget.revision >= current.revision ? result.budget : current); close(); setNotice(editor.kind === "delete" ? "Expense deleted." : "Budget saved.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save changes. Please try again."); }
    finally { busyRef.current = false; setBusy(false); }
  }
  return <article className="budget-card" id="expenses">
    <div className="card-label"><span><BoardIcon name="wallet" /> Trip budget</span><small>{budget.currency}</small></div>
    <div className="budget-total"><small>Total spent by the group</small><strong>{money(budget.totalMinor)}</strong></div>
    {categories.map(category => <div className="budget-row" key={category}><span>{categoryLabels[category]}</span><strong>{money(budget.categoryTotals[category])}</strong></div>)}
    {budget.targetMinor !== null && <div className="budget-row"><span>Group limit</span><strong>{money(budget.targetMinor)}</strong></div>}
    {percent !== null && <div className="budget-meter" role="progressbar" aria-label="Budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(percent, 100)} aria-valuetext={`${percent}% spent`}><span style={{ width: `${Math.min(percent, 100)}%` }} /></div>}
    <p className={remaining !== null && remaining < 0 ? "budget-over" : ""}>{remaining === null ? "Set a budget to track how much is left." : remaining < 0 ? `${money(-remaining)} over budget` : `${money(remaining)} left`}{percent !== null ? ` · ${percent}% spent` : ""}</p>
    <div className="budget-actions">
      <button type="button" className="primary-button" onClick={e => open({ kind: "expense", id: crypto.randomUUID() }, e.currentTarget)}>+ Add expense</button>
      <button type="button" className="text-button" onClick={e => open({ kind: "settings", revision: budget.revision }, e.currentTarget)}>{budget.targetMinor === null ? "Set budget" : "Edit budget"}</button>
      <button type="button" className="text-button" disabled={busy} onClick={() => { setError(""); void refresh().then(() => setNotice("Budget refreshed.")).catch(cause => setError(cause.message)); }}>Refresh</button>
    </div>
    <p className="budget-notice" role="status">{notice}</p>
    {!editor && error && <p className="login-error" role="alert">{error}</p>}
    <div className="expense-list">
      <h3>Expenses</h3>
      {budget.expenses.length === 0 ? <p>No expenses yet. Add your first trip expense.</p> : budget.expenses.map(expense => <div className="expense-row" key={expense.id}>
        <div><strong>{expense.title}</strong><small>{categoryLabels[expense.category]} · {expense.date}</small>{expense.note && <p>{expense.note}</p>}</div>
        <div className="expense-controls"><strong>{money(expense.amountMinor)}</strong><div>
          <button type="button" aria-label={`Edit ${expense.title}`} onClick={e => open({ kind: "expense", id: expense.id, expense }, e.currentTarget)}>Edit</button>
          <button type="button" aria-label={`Delete ${expense.title}`} onClick={e => open({ kind: "delete", expense }, e.currentTarget)}>Delete</button>
        </div></div>
      </div>)}
    </div>
    {editor && <dialog className="modal-card budget-modal" aria-labelledby="budget-dialog-title"
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}
      ref={node => { dialogRef.current = node; if (node && !node.open) node.showModal(); }}>
        <button className="modal-close" type="button" disabled={busy} onClick={close} aria-label="Close budget dialog">×</button>
        <form onSubmit={save}>
          <p className="eyebrow">GROUP BUDGET</p>
          <h2 id="budget-dialog-title">{editor.kind === "settings" ? "Set your trip budget" : editor.kind === "delete" ? "Delete expense?" : editor.expense ? "Edit expense" : "Add an expense"}</h2>
          {editor.kind === "settings" ? <>
            <label>Currency<select name="currency" defaultValue={budget.currency} disabled={budget.currencyLocked}>{currencies.map(c => <option key={c}>{c}</option>)}</select></label>
            {(budget.currencyLocked) && <input type="hidden" name="currency" value={budget.currency} />}
            <p className="field-hint">One currency per trip. Currency is locked after the first expense, including deleted expenses.</p>
            <label>Group limit<input name="target" inputMode="decimal" placeholder="No limit" defaultValue={budget.targetMinor === null ? "" : (budget.targetMinor / 100).toFixed(2)} /></label>
            <p className="field-hint">Leave blank to remove the limit. Zero means no spending allowed.</p>
          </> : editor.kind === "delete" ? <p>Delete “{editor.expense.title}” ({money(editor.expense.amountMinor)}) from the trip expenses?</p> : <>
            <label>Expense name<input name="title" required maxLength={100} defaultValue={editor.expense?.title} placeholder="Train tickets" /></label>
            <div className="field-row trip-date-fields">
              <label>Amount ({budget.currency})<input name="amount" required inputMode="decimal" defaultValue={editor.expense ? (editor.expense.amountMinor / 100).toFixed(2) : ""} placeholder="0.00" /></label>
              <label>Category<select name="category" defaultValue={editor.expense?.category ?? "transport"}>{categories.map(c => <option value={c} key={c}>{categoryLabels[c]}</option>)}</select></label>
            </div>
            <label>Date<input name="date" type="date" required defaultValue={editor.expense?.date ?? today()} /></label>
            <label>Note (optional)<textarea name="note" maxLength={500} rows={3} defaultValue={editor.expense?.note} /></label>
          </>}
          {error && <p className="login-error" role="alert">{error}</p>}
          <button className="primary-button modal-submit" type="submit" disabled={busy || stale}>{busy ? "Saving…" : editor.kind === "delete" ? "Delete expense" : "Save"}</button>
        </form>
    </dialog>}
  </article>;
}
