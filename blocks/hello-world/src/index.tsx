import { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { NotionCustomBlock } from "@notionhq/custom-blocks/react";
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources";
import { openPage } from "@notionhq/custom-blocks/navigation";
const pages = { open: openPage };
import type { NotionPagePropertyWrites } from "@notionhq/custom-blocks/pages";
import { useDataSource, dataSources, type NotionPage } from "./notion";
import {
  money,
  key,
  get,
  text,
  num,
  date,
  rel,
  option,
  fmt,
  today,
  title,
  rich,
  dt,
  blank,
  type Draft,
} from "./domain";
import "./index.css";

function App() {
  const a = useDataSource("accounts", { limit: 999 }),
    i = useDataSource("invoices", { limit: 999 }),
    p = useDataSource("payments", { limit: 999 });
  const [tab, setTab] = useState("Dashboard"),
    [filter, setFilter] = useState("All"),
    [search, setSearch] = useState(""),
    [modal, setModal] = useState(""),
    [draft, setDraft] = useState<Draft>(blank()),
    [selected, setSelected] = useState<NotionPage | null>(null),
    [amount, setAmount] = useState(""),
    [method, setMethod] = useState("Bank Transfer"),
    [payDate, setPayDate] = useState(today()),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    dialog?.querySelector<HTMLElement>("input, select, button")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        setModal("");
        setError("");
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const controls = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
        ),
      ];
      if (!controls.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = controls[0],
        last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previous?.focus();
    };
  }, [modal, busy]);
  const names = new Map(a.items.map((x) => [key(x.id), text(x, "name")]));
  const invoiceMap = new Map(i.items.map((x) => [key(x.id), x]));
  const paymentsByInvoice = new Map<string, number>();
  for (const payment of p.items) {
    const id = key(rel(payment, "invoice"));
    paymentsByInvoice.set(
      id,
      (paymentsByInvoice.get(id) || 0) + num(payment, "amount"),
    );
  }
  const paid = (id: string) => paymentsByInvoice.get(key(id)) || 0;
  const client = (x: NotionPage) =>
    names.get(key(rel(x, "client"))) || "Account unavailable";
  const state = (x: NotionPage) => {
    const t = num(x, "total"),
      v = paid(x.id);
    if (t > 0 && v >= t) return "Paid";
    if (option(x, "status") === "Draft" && v === 0) return "Draft";
    if (date(x, "due") && date(x, "due") < today() && v < t) return "Overdue";
    if (v > 0) return "Partially Paid";
    return "Sent";
  };
  const ordered = [...i.items].sort((x, y) =>
    date(y, "issue").localeCompare(date(x, "issue")),
  );
  const collected = p.items.reduce((n, x) => n + num(x, "amount"), 0),
    outstanding = i.items.reduce(
      (n, x) =>
        n +
        (state(x) === "Draft" ? 0 : Math.max(0, num(x, "total") - paid(x.id))),
      0,
    );
  const thisMonth = today().slice(0, 7),
    monthly = p.items
      .filter((x) => date(x, "date").startsWith(thisMonth))
      .reduce((n, x) => n + num(x, "amount"), 0),
    overdue = ordered.filter((x) => state(x) === "Overdue");
  const monthKeys = Array.from({ length: 6 }, (_, j) => {
    let d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 5 + j);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const trend = monthKeys.map((m) =>
    p.items
      .filter((x) => date(x, "date").startsWith(m))
      .reduce((n, x) => n + num(x, "amount"), 0),
  );
  const max = Math.max(...trend, 1);
  const reset = (t: string) => {
    setTab(t);
    setSearch("");
    setFilter("All");
  };
  const newInvoice = () => {
    setDraft(blank());
    setSelected(null);
    setError("");
    setModal("invoice");
  };
  const edit = (x: NotionPage, duplicate = false) => {
    setSelected(duplicate ? null : x);
    setDraft({
      name: duplicate ? blank().name : text(x, "name"),
      client: rel(x, "client"),
      issue: duplicate ? today() : date(x, "issue"),
      due: duplicate ? "" : date(x, "due"),
      total: String(num(x, "total")),
      description: text(x, "description"),
      email: get(x, "email")?.email || "",
      status: duplicate
        ? "Draft"
        : option(x, "status") === "Draft"
          ? "Draft"
          : "Sent",
    });
    setError("");
    setModal("invoice");
  };
  const close = () => {
    if (!busy) {
      setModal("");
      setError("");
    }
  };
  const saveInvoice = async () => {
    if (busy) return;
    if (
      !draft.client ||
      !draft.name.trim() ||
      !draft.issue ||
      !draft.due ||
      !draft.total ||
      !Number.isFinite(Number(draft.total)) ||
      Number(draft.total) <= 0 ||
      Math.abs(
        Number(draft.total) * 100 - Math.round(Number(draft.total) * 100),
      ) > 1e-7
    ) {
      setError(
        "Add a client, invoice number, dates and a positive total with at most two decimals.",
      );
      return;
    }
    if (draft.due < draft.issue) {
      setError("Due date must be on or after issue date.");
      return;
    }
    if (selected && Number(draft.total) < paid(selected.id)) {
      setError("Total cannot be less than payments already recorded.");
      return;
    }
    if (p.hasMore && selected) {
      setError(
        "Cannot safely edit an invoice while payment results are incomplete.",
      );
      return;
    }
    setBusy(true);
    setError("");
    const properties: NotionPagePropertyWrites = {
      client: { type: "relation", relation: [{ id: draft.client }] },
      issue: dt(draft.issue),
      due: dt(draft.due),
      total: { type: "number", number: Number(draft.total) },
      status: {
        type: "select",
        select: {
          name:
            selected && paid(selected.id) >= Number(draft.total)
              ? "Paid"
              : selected && paid(selected.id) > 0
                ? "Partially Paid"
                : draft.status,
        },
      },
      email: { type: "email", email: draft.email || null },
    };
    // The SDK only reads/writes plain text. Leave unchanged rich fields untouched.
    if (!selected || draft.name !== text(selected, "name"))
      properties.name = title(draft.name);
    if (!selected || draft.description !== text(selected, "description"))
      properties.description = rich(draft.description);
    try {
      const result = selected
        ? await selected.updateByKey({ properties })
        : await dataSources.create("invoices", { properties });
      if (result.status === "error") {
        setError(result.error.message);
        return;
      }
      setModal("");
    } catch {
      setError(
        "Could not confirm whether the invoice was saved. Check the database before retrying.",
      );
    } finally {
      setBusy(false);
    }
  };
  const savePayment = async () => {
    if (!selected || busy) return;
    if (p.hasMore) {
      setError(
        "Cannot safely record a payment while payment results are incomplete.",
      );
      return;
    }
    const n = Number(amount);
    const balance = num(selected, "total") - paid(selected.id);
    if (
      !Number.isFinite(n) ||
      n <= 0 ||
      Math.round(n * 100) > Math.round(balance * 100) ||
      !payDate ||
      Math.abs(n * 100 - Math.round(n * 100)) > 1e-7
    ) {
      setError(
        "Enter a positive amount with at most two decimals, no greater than the balance, and a date.",
      );
      return;
    }
    setBusy(true);
    setError("");
    let paymentSaved = false;
    try {
      const result = await dataSources.create("payments", {
        properties: {
          name: title(`PMT-${Date.now().toString().slice(-7)}`),
          invoice: { type: "relation", relation: [{ id: selected.id }] },
          amount: { type: "number", number: n },
          date: dt(payDate),
          method: { type: "select", select: { name: method } },
        },
      });
      if (result.status === "error") {
        setError(result.error.message);
        return;
      }
      paymentSaved = true;
      const nextStatus =
        Math.round((paid(selected.id) + n) * 100) >=
        Math.round(num(selected, "total") * 100)
          ? "Paid"
          : "Partially Paid";
      const statusResult = await selected.updateByKey({
        properties: {
          status: { type: "select", select: { name: nextStatus } },
        },
      });
      if (statusResult.status === "error") {
        setModal("view");
        setError(
          "Payment saved, but invoice status could not be updated. Do not record the payment again; update the status in Notion.",
        );
        return;
      }
      setModal("");
    } catch {
      setModal("view");
      setError(
        paymentSaved
          ? "Payment saved, but the status update could not be confirmed. Check the invoice in Notion."
          : "Payment could not be confirmed. Check the payments database before retrying.",
      );
    } finally {
      setBusy(false);
    }
  };
  const showPay = (x: NotionPage) => {
    setSelected(x);
    setAmount(String(Math.max(0, num(x, "total") - paid(x.id))));
    setMethod("Bank Transfer");
    setPayDate(today());
    setError("");
    setModal("payment");
  };
  const nav = [
    ["Dashboard", "◫"],
    ["Invoices", "▤"],
    ["Payments", "▭"],
    ["Clients", "♙"],
  ];
  const list = ordered.filter(
    (x) =>
      (filter === "All" || state(x) === filter) &&
      `${text(x, "name")} ${client(x)}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const paylist = [...p.items]
    .sort((x, y) => date(y, "date").localeCompare(date(x, "date")))
    .filter((x) => {
      const inv = invoiceMap.get(key(rel(x, "invoice")));
      return (
        (filter === "All" || option(x, "method") === filter) &&
        `${text(x, "name")} ${inv ? text(inv, "name") + " " + client(inv) : ""}`
          .toLowerCase()
          .includes(search.toLowerCase())
      );
    });
  const clients = [...a.items]
    .filter((x) => text(x, "name").toLowerCase().includes(search.toLowerCase()))
    .sort((x, y) => text(x, "name").localeCompare(text(y, "name")));
  const stat = (
    label: string,
    value: string,
    sub: string,
    icon: string,
    color: string,
  ) => (
    <div className="stat">
      <div className={"statIcon " + color}>{icon}</div>
      <div className="statLabel">{label}</div>
      <strong>{value}</strong>
      <small>{sub}</small>
    </div>
  );
  const badge = (s: string) => (
    <span className={"badge " + s.toLowerCase().replaceAll(" ", "-")}>{s}</span>
  );
  const rows = (items: NotionPage[], compact = false) => (
    <div className="tablewrap">
      <table>
        <thead>
          <tr>
            <th>Invoice #</th>
            <th>Client</th>
            <th>{compact ? "Due date" : "Issued"}</th>
            {!compact && <th>Due date</th>}
            <th>Total</th>
            {!compact && <th>Paid</th>}
            <th>Status</th>
            {!compact && <th>Actions</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((x) => (
            <tr key={x.id}>
              <td>
                <button
                  className="link"
                  onClick={() => {
                    setSelected(x);
                    setModal("view");
                  }}
                >
                  {text(x, "name")}
                </button>
              </td>
              <td>{client(x)}</td>
              <td>{fmt(date(x, compact ? "due" : "issue"))}</td>
              {!compact && <td>{fmt(date(x, "due"))}</td>}
              <td className="amount">{money(num(x, "total"))}</td>
              {!compact && <td className="greenText">{money(paid(x.id))}</td>}
              <td>{badge(state(x))}</td>
              {!compact && (
                <td>
                  <div className="actions">
                    <button
                      aria-label="View invoice"
                      title="View invoice"
                      onClick={() => {
                        setSelected(x);
                        setModal("view");
                      }}
                    >
                      ↗
                    </button>
                    <button
                      aria-label="Edit invoice"
                      title="Edit invoice"
                      onClick={() => edit(x)}
                    >
                      ✎
                    </button>
                    <button
                      aria-label="Duplicate invoice"
                      title="Duplicate invoice"
                      onClick={() => edit(x, true)}
                    >
                      ⧉
                    </button>
                    <button
                      aria-label="Record payment"
                      title="Record payment"
                      onClick={() => showPay(x)}
                    >
                      ＋
                    </button>
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {!items.length && <div className="empty">No invoices found.</div>}
    </div>
  );
  if (a.isLoading || i.isLoading || p.isLoading)
    return <div className="loading">Loading your workspace…</div>;
  if (a.error || i.error || p.error)
    return (
      <div className="loading">
        Unable to load the databases. Check your access and try again.
        <br />
        {a.error?.message || i.error?.message || p.error?.message}
      </div>
    );
  return (
    <div className="app">
      <aside>
        <nav>
          {nav.map(([label, icon]) => (
            <button
              className={tab === label ? "active" : ""}
              onClick={() => reset(label)}
              key={label}
            >
              <span>{icon}</span>
              {label}
              <i>{tab === label ? "›" : ""}</i>
            </button>
          ))}
        </nav>
        <div className="asideFoot">
          Your workspace
          <br />
          <b>Billing overview</b>
        </div>
      </aside>
      <main>
        <header>
          <div>
            <div className="eyebrow">Invoice & payment tracking</div>
            <h1>{tab}</h1>
            <p>
              {tab === "Dashboard"
                ? new Date().toLocaleDateString("en-US", {
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })
                : tab === "Invoices"
                  ? `${i.items.length} invoices`
                  : tab === "Payments"
                    ? `${p.items.length} payments recorded`
                    : `${a.items.length} accounts`}
            </p>
          </div>
          {tab !== "Payments" && (
            <button className="primary" onClick={newInvoice}>
              ＋ &nbsp;New invoice
            </button>
          )}
        </header>
        {(a.hasMore || i.hasMore || p.hasMore) && (
          <div className="warning">
            Some records exceed the 999-row limit. Totals and client lists may
            be incomplete. Payment-dependent writes are disabled when payments
            are incomplete.
          </div>
        )}
        {tab === "Dashboard" && (
          <>
            <div className="stats">
              {stat(
                "Total revenue",
                money(collected),
                "All time collected",
                "$",
                "blue",
              )}
              {stat(
                "Outstanding",
                money(outstanding),
                "Excludes drafts",
                "◷",
                "amber",
              )}
              {stat(
                "Overdue",
                String(overdue.length),
                "Invoices past due",
                "△",
                "red",
              )}
              {stat(
                "Paid this month",
                money(monthly),
                new Date().toLocaleDateString("en-US", {
                  month: "long",
                  year: "numeric",
                }),
                "✓",
                "green",
              )}
            </div>
            <div className="panels">
              <section className="panel chart">
                <div className="panelHead">
                  <div>
                    <h2>Payment trend</h2>
                    <p>Collected over the last 6 months</p>
                  </div>
                  <span className="pill">6 months</span>
                </div>
                <div
                  className="chartArea"
                  role="img"
                  aria-label={`Payments over the last six months: ${trend.map((value, j) => `${monthKeys[j]} ${money(value)}`).join(", ")}`}
                >
                  {trend.map((n, j) => (
                    <div className="barcol" key={monthKeys[j]}>
                      <span>{n ? money(n).replace(".00", "") : ""}</span>
                      <div
                        className="bar"
                        style={{
                          height: `${Math.max(2, Math.round((n / max) * 125))}px`,
                        }}
                      />
                      <small>
                        {new Date(
                          monthKeys[j] + "-01T12:00:00",
                        ).toLocaleDateString("en-US", { month: "short" })}
                      </small>
                    </div>
                  ))}
                </div>
              </section>
              <section className="panel overdue">
                <div className="panelHead">
                  <div>
                    <h2>Overdue invoices</h2>
                    <p>Needs your attention</p>
                  </div>
                  <span className="count">{overdue.length}</span>
                </div>
                {overdue.length ? (
                  overdue.slice(0, 4).map((x) => (
                    <button
                      className="overdueRow"
                      key={x.id}
                      onClick={() => {
                        setSelected(x);
                        setModal("view");
                      }}
                    >
                      <span>
                        <b>{client(x)}</b>
                        <small>
                          {text(x, "name")} · due {fmt(date(x, "due"))}
                        </small>
                      </span>
                      <strong>{money(num(x, "total") - paid(x.id))}</strong>
                    </button>
                  ))
                ) : (
                  <div className="empty">You're all caught up.</div>
                )}
              </section>
            </div>
            <section className="panel recent">
              <div className="panelHead">
                <div>
                  <h2>Recent invoices</h2>
                  <p>Your latest billing activity</p>
                </div>
                <button className="link" onClick={() => reset("Invoices")}>
                  View all →
                </button>
              </div>
              {rows(ordered.slice(0, 5), true)}
            </section>
          </>
        )}
        {tab === "Invoices" && (
          <>
            <div className="toolbar">
              <input
                aria-label="Search invoices"
                placeholder="⌕  Search by client or invoice #..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="filters">
                {[
                  "All",
                  "Draft",
                  "Sent",
                  "Partially Paid",
                  "Paid",
                  "Overdue",
                ].map((s) => (
                  <button
                    className={filter === s ? "chosen" : ""}
                    key={s}
                    onClick={() => setFilter(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <section className="panel">{rows(list)}</section>
          </>
        )}
        {tab === "Payments" && (
          <>
            <div className="stats three">
              {stat(
                "Total collected",
                money(collected),
                "All recorded payments",
                "$",
                "blue",
              )}
              {stat(
                "This month",
                money(monthly),
                "Payments received",
                "▦",
                "green",
              )}
              {stat(
                "Payments",
                String(p.items.length),
                "Recorded transactions",
                "▭",
                "purple",
              )}
            </div>
            <div className="toolbar">
              <input
                aria-label="Search payments"
                placeholder="⌕  Search by client or invoice #..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <div className="filters">
                {["All", "Bank Transfer", "Credit Card", "Cash", "Other"].map(
                  (s) => (
                    <button
                      className={filter === s ? "chosen" : ""}
                      key={s}
                      onClick={() => setFilter(s)}
                    >
                      {s}
                    </button>
                  ),
                )}
              </div>
            </div>
            <section className="panel">
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Payment</th>
                      <th>Client</th>
                      <th>Invoice</th>
                      <th>Date</th>
                      <th>Method</th>
                      <th>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paylist.map((x) => {
                      let inv = invoiceMap.get(key(rel(x, "invoice")));
                      return (
                        <tr key={x.id}>
                          <td>{text(x, "name")}</td>
                          <td>{inv ? client(inv) : "Unavailable"}</td>
                          <td>{inv ? text(inv, "name") : "—"}</td>
                          <td>{fmt(date(x, "date"))}</td>
                          <td>{option(x, "method")}</td>
                          <td className="greenText">
                            {money(num(x, "amount"))}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!paylist.length && (
                  <div className="empty">No payments found.</div>
                )}
              </div>
            </section>
          </>
        )}
        {tab === "Clients" && (
          <>
            <div className="toolbar">
              <input
                aria-label="Search clients"
                placeholder="⌕  Search accounts..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <section className="panel">
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Website</th>
                      <th>Invoices</th>
                      <th>Outstanding</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((x) => {
                      const inv = ordered.filter(
                        (y) => key(rel(y, "client")) === key(x.id),
                      );
                      return (
                        <tr key={x.id}>
                          <td>
                            <div className="clientName">
                              <span className="avatar">
                                {text(x, "name").slice(0, 1).toUpperCase()}
                              </span>
                              {text(x, "name")}
                            </div>
                          </td>
                          <td>{get(x, "website")?.url || "—"}</td>
                          <td>{inv.length}</td>
                          <td>
                            {money(
                              inv.reduce(
                                (s, y) =>
                                  s +
                                  (state(y) === "Draft"
                                    ? 0
                                    : Math.max(
                                        0,
                                        num(y, "total") - paid(y.id),
                                      )),
                                0,
                              ),
                            )}
                          </td>
                          <td>
                            <button
                              className="link"
                              onClick={() =>
                                pages.open(
                                  NotionDataSource.fromKey("accounts").page(
                                    x.id,
                                  ),
                                  { mode: "side_peek" },
                                )
                              }
                            >
                              Open ↗
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {!clients.length && (
                  <div className="empty">No accounts found.</div>
                )}
              </div>
            </section>
          </>
        )}
        <footer>
          InvoicePro <span>•</span> Your billing, in one place.
        </footer>
      </main>
      {modal && (
        <div className="overlay" onClick={close}>
          <div
            className="dialog"
            role="dialog"
            tabIndex={-1}
            aria-modal="true"
            aria-label={
              modal === "invoice"
                ? "Invoice editor"
                : modal === "payment"
                  ? "Record payment"
                  : "Invoice details"
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="dialogHead">
              <div>
                <div className="eyebrow">INVOICEPRO</div>
                <h2>
                  {modal === "invoice"
                    ? selected
                      ? "Edit invoice"
                      : "New invoice"
                    : modal === "payment"
                      ? "Record payment"
                      : "Invoice details"}
                </h2>
              </div>
              <button
                className="close"
                aria-label="Close dialog"
                onClick={close}
              >
                ×
              </button>
            </div>
            {modal === "invoice" && (
              <>
                <div className="formgrid">
                  <label>
                    Invoice number
                    <input
                      value={draft.name}
                      onChange={(e) =>
                        setDraft({ ...draft, name: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Client
                    <select
                      value={draft.client}
                      onChange={(e) =>
                        setDraft({ ...draft, client: e.target.value })
                      }
                    >
                      <option value="">Select an account</option>
                      {[...a.items]
                        .sort((x, y) =>
                          text(x, "name").localeCompare(text(y, "name")),
                        )
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {text(x, "name")}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Issue date
                    <input
                      type="date"
                      value={draft.issue}
                      onChange={(e) =>
                        setDraft({ ...draft, issue: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Due date
                    <input
                      type="date"
                      value={draft.due}
                      onChange={(e) =>
                        setDraft({ ...draft, due: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Total (USD)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.total}
                      onChange={(e) =>
                        setDraft({ ...draft, total: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Status
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDraft({ ...draft, status: e.target.value })
                      }
                    >
                      <option>Draft</option>
                      <option>Sent</option>
                    </select>
                  </label>
                  <label className="wide">
                    Description
                    <input
                      value={draft.description}
                      onChange={(e) =>
                        setDraft({ ...draft, description: e.target.value })
                      }
                      placeholder="Services or project"
                    />
                  </label>
                  <label className="wide">
                    Billing email <span>(optional)</span>
                    <input
                      type="email"
                      value={draft.email}
                      onChange={(e) =>
                        setDraft({ ...draft, email: e.target.value })
                      }
                      placeholder="billing@company.com"
                    />
                  </label>
                </div>
                <p className="hint">
                  Totals are entered directly. Payment status is calculated from
                  recorded payments. Changing the invoice number or description
                  replaces formatting and links in that field with plain text.
                  Duplicated descriptions are plain text.
                </p>
                <div className="dialogActions">
                  <button onClick={close}>Cancel</button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={saveInvoice}
                  >
                    {busy ? "Saving…" : "Save invoice"}
                  </button>
                </div>
              </>
            )}
            {modal === "payment" && selected && (
              <>
                <p>
                  Record a payment for <b>{text(selected, "name")}</b>.
                  Remaining balance:{" "}
                  <b>
                    {money(
                      Math.max(0, num(selected, "total") - paid(selected.id)),
                    )}
                  </b>
                </p>
                <div className="formgrid">
                  <label>
                    Amount (USD)
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                    />
                  </label>
                  <label>
                    Date
                    <input
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                    />
                  </label>
                  <label className="wide">
                    Method
                    <select
                      value={method}
                      onChange={(e) => setMethod(e.target.value)}
                    >
                      {["Bank Transfer", "Credit Card", "Cash", "Other"].map(
                        (x) => (
                          <option key={x}>{x}</option>
                        ),
                      )}
                    </select>
                  </label>
                </div>
                <div className="dialogActions">
                  <button onClick={close}>Cancel</button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={savePayment}
                  >
                    {busy ? "Saving…" : "Record payment"}
                  </button>
                </div>
              </>
            )}
            {modal === "view" && selected && (
              <>
                <div className="invoiceTop">
                  <div>
                    <span>INVOICE</span>
                    <h3>{text(selected, "name")}</h3>
                    <p>{client(selected)}</p>
                  </div>
                  {badge(state(selected))}
                </div>
                <div className="details">
                  <div>
                    <small>Issued</small>
                    <b>{fmt(date(selected, "issue"))}</b>
                  </div>
                  <div>
                    <small>Due date</small>
                    <b>{fmt(date(selected, "due"))}</b>
                  </div>
                  <div>
                    <small>Total</small>
                    <b>{money(num(selected, "total"))}</b>
                  </div>
                  <div>
                    <small>Balance due</small>
                    <b>
                      {money(
                        Math.max(0, num(selected, "total") - paid(selected.id)),
                      )}
                    </b>
                  </div>
                </div>
                <p>
                  {text(selected, "description") || "No description added."}
                </p>
                <div className="hint">
                  Email delivery and automated reminders are not connected.
                  Billing email: {get(selected, "email")?.email || "not set"}.
                </div>
                <div className="dialogActions">
                  <button onClick={() => edit(selected, true)}>
                    Duplicate
                  </button>
                  <button onClick={() => edit(selected)}>Edit</button>
                  <button className="primary" onClick={() => showPay(selected)}>
                    ＋ Record payment
                  </button>
                </div>
              </>
            )}
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <NotionCustomBlock>
    <App />
  </NotionCustomBlock>,
);
