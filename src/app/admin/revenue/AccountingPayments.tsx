import { useRef, useState, type FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { toFriendlyErrorMessage } from "@/lib/friendly-error";
import { paymentMethodLabel, paymentMethods, type PaymentMethod } from "@/lib/payment-methods";
import styles from "./AccountingPayments.module.css";

export type Payment = {
  id: number;
  customer_id: string | null;
  amount_usd: number;
  paid_at: string;
  payment_method: string;
  reference: string | null;
  notes: string | null;
};

type Customer = { id: string; full_name: string | null; phone: string | null; plan_id: number | null };
type Plan = { id: number; name: string; monthly_price_usd: number };
type PaymentActions = { supabase: SupabaseClient; onChanged: () => void };

const usd = new Intl.NumberFormat("en", { style: "currency", currency: "USD" });
const paidDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

function customerLabel(customer: Customer) {
  return customer.full_name || customer.id.slice(0, 8);
}

export function RecordPayment({ supabase, customers, plans, onChanged }: PaymentActions & {
  customers: Customer[];
  plans: Map<number, Plan>;
}) {
  const [search, setSearch] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const submitting = useRef(false);

  const query = search.trim().toLowerCase();
  const matchingCustomers = query ? customers.filter((entry) =>
    [entry.full_name, entry.phone, entry.id].some((value) => value?.toLowerCase().includes(query)),
  ) : [];

  function choose(entry: Customer) {
    const plan = entry.plan_id === null ? undefined : plans.get(entry.plan_id);
    setCustomer(entry);
    setAmount(plan ? Number(plan.monthly_price_usd).toFixed(2) : "");
    setMethod("cash");
    setReference("");
    setNotes("");
    setError("");
    setMessage("");
  }

  async function record(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer || submitting.current) return;

    const value = Number(amount);
    if (!amount.trim() || !Number.isFinite(value) || value < 0) {
      setError("Enter a valid payment amount.");
      return;
    }

    submitting.current = true;
    setSaving(true);
    setError("");
    try {
      const { error: insertError } = await supabase.from("payments").insert({
        customer_id: customer.id,
        amount_usd: value,
        payment_method: method,
        reference: reference.trim() || null,
        notes: notes.trim() || null,
      });
      if (insertError) throw insertError;

      setMessage(`Recorded ${usd.format(value)} for ${customerLabel(customer)}.`);
      setCustomer(null);
      setSearch("");
      onChanged();
    } catch (cause) {
      setError(toFriendlyErrorMessage(cause, "The payment could not be recorded."));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <article id="record-payment" className={`card ${styles.panel}`}>
      <h2>Record a payment</h2>
      {message && <p className="form-alert form-alert-success" role="status">{message}</p>}
      {error && <p className="form-alert form-alert-error" role="alert">{error}</p>}
      {customer ? (
        <form className="form-grid" onSubmit={record}>
          <fieldset className={styles.fields} disabled={saving}>
            <div className={styles.selected}>
              <div>
                <strong>{customerLabel(customer)}</strong>
                <small>{customer.phone || customer.id.slice(0, 8)} · {plans.get(customer.plan_id ?? -1)?.name ?? "No plan"}</small>
              </div>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => { setCustomer(null); setError(""); }}>Change customer</button>
            </div>
            <div className="form-two-col">
              <label>Amount (USD)<input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
              <label>Payment method
                <select value={method} onChange={(event) => setMethod(event.target.value as PaymentMethod)}>
                  {paymentMethods.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <div className="form-two-col">
              <label>Reference (optional)<input value={reference} onChange={(event) => setReference(event.target.value)} /></label>
              <label>Notes (optional)<textarea rows={2} value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
            </div>
            <button type="submit" className="btn btn-primary">{saving ? "Recording…" : "Record payment"}</button>
          </fieldset>
        </form>
      ) : (
        <div className="form-grid">
          <label>Find a customer<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, phone number, or customer ID" /></label>
          {query && matchingCustomers.length === 0 && <p className="field-note" role="status">No matching customers.</p>}
          {matchingCustomers.length > 0 && (
            <ul className={styles.results} aria-label="Matching customers">
              {matchingCustomers.slice(0, 12).map((entry) => (
                <li key={entry.id}>
                  <button className={styles.customer} type="button" onClick={() => choose(entry)}>
                    <strong>{customerLabel(entry)}</strong>
                    <small>{entry.phone || entry.id.slice(0, 8)} · {plans.get(entry.plan_id ?? -1)?.name ?? "No plan"}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {matchingCustomers.length > 12 && <p className="field-note">{matchingCustomers.length} matches. Narrow your search to see the right customer.</p>}
        </div>
      )}
    </article>
  );
}

export function PaymentHistory({ supabase, customers, payments, loading, unavailable, onChanged }: PaymentActions & {
  customers: Map<string, Customer>;
  payments: Payment[];
  loading: boolean;
  unavailable: boolean;
}) {
  const [search, setSearch] = useState("");
  const [method, setMethod] = useState("");
  const [sort, setSort] = useState("newest");
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);
  const deleteInProgress = useRef(false);
  const name = (id: string | null) => {
    if (!id) return "Deleted / unlinked customer";
    const customer = customers.get(id);
    return customer ? customerLabel(customer) : id.slice(0, 8);
  };
  const query = search.trim().toLowerCase();
  const results = payments.filter((payment) => (!method || method === payment.payment_method) &&
    [name(payment.customer_id), payment.customer_id, paymentMethodLabel(payment.payment_method), payment.reference, payment.notes, String(payment.amount_usd)]
      .some((value) => value?.toLowerCase().includes(query)),
  ).sort((a, b) => {
    if (sort === "amount_high") return Number(b.amount_usd) - Number(a.amount_usd);
    if (sort === "amount_low") return Number(a.amount_usd) - Number(b.amount_usd);
    if (sort === "customer_az") return name(a.customer_id).localeCompare(name(b.customer_id));
    return sort === "oldest" ? a.paid_at.localeCompare(b.paid_at) : b.paid_at.localeCompare(a.paid_at);
  });

  async function deletePayment(payment: Payment) {
    if (deleteInProgress.current || !window.confirm(`Delete the ${usd.format(payment.amount_usd)} payment for ${name(payment.customer_id)}?`)) return;
    deleteInProgress.current = true;
    setDeleting(payment.id);
    setError("");
    try {
      const { error: deleteError, data } = await supabase.from("payments").delete().eq("id", payment.id).select("id").maybeSingle();
      if (deleteError) throw deleteError;
      if (!data) setError("That payment is no longer available to delete.");
      onChanged();
    } catch (cause) {
      setError(toFriendlyErrorMessage(cause, "The payment could not be deleted."));
    } finally {
      setDeleting(null);
      deleteInProgress.current = false;
    }
  }

  return (
    <article id="payment-history" className={`card ${styles.panel}`}>
      <h2>Payment history</h2>
      <div className="payment-filter-grid">
        <input className="admin-search" type="search" aria-label="Search payment history" placeholder="Customer, reference, note, or amount" value={search} onChange={(event) => setSearch(event.target.value)} />
        <select aria-label="Filter payments by method" value={method} onChange={(event) => setMethod(event.target.value)}>
          <option value="">All methods</option>
          {[...new Set(payments.map((payment) => payment.payment_method).filter(Boolean))].map((value) => (
            <option key={value} value={value}>{paymentMethodLabel(value)}</option>
          ))}
        </select>
        <select aria-label="Sort payment history" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option>
          <option value="amount_high">Highest amount</option><option value="amount_low">Lowest amount</option>
          <option value="customer_az">Customer A–Z</option>
        </select>
      </div>
      {error && <p className="form-alert form-alert-error" role="alert">{error}</p>}
      {loading ? <p className="field-note" role="status">Loading payments…</p> : unavailable ? (
        <p className="field-note">Payment history is unavailable for this date range.</p>
      ) : (
        <>
          <p className="field-note">{results.length} of {payments.length} payments</p>
          <div className="plan-list payment-history-list fixed-scroll-list">
            {results.map((payment) => (
              <div className="plan-row payment-history-row" key={payment.id}>
                <div className="plan-summary">
                  <strong>{name(payment.customer_id)}</strong>
                  <div className="plan-meta">
                    <span>{usd.format(payment.amount_usd)}</span>
                    <span>{paymentMethodLabel(payment.payment_method)}</span>
                    <span>{paidDate.format(new Date(payment.paid_at))}</span>
                    {payment.reference && <span>Ref. {payment.reference}</span>}
                    {payment.notes && <span>{payment.notes}</span>}
                  </div>
                </div>
                <button className="btn btn-danger btn-compact" type="button" disabled={deleting !== null} onClick={() => void deletePayment(payment)}>
                  {deleting === payment.id ? "Deleting…" : "Delete"}
                </button>
              </div>
            ))}
            {results.length === 0 && <p className="empty-state">No matching payments in this period.</p>}
          </div>
        </>
      )}
    </article>
  );
}
