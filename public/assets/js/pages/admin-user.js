import { html, $, on, mount, cx } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { api } from "../core/api.js";
import { watch, invalidate } from "../core/store.js";
import { card, badge, demoBadge, smallDemo, statusBadge, moneyStatusBadge, errorState, emptyState, skeleton, toast, DataTable } from "../core/ui.js";
import { countryName, COUNTRIES } from "../core/countries.js";
import { formatDate, formatNumber, formatUsd, kycDocLabel, titleCase, txTypeLabel } from "../core/format.js";
import { adminPage, actionModal, kv, presenceBadge } from "../components/admin-kit.js";

const { user: admin, view } = await adminPage();
const id = location.pathname.split("/").pop();
const key = `/api/admin/users/${id}`;

const ACTIONS = {
  suspend: { title: "Suspend account", label: "Suspend", danger: true, reason: "required", icon: "pause-circle" },
  ban: {
    title: "Ban account",
    label: "Ban",
    danger: true,
    reason: "required",
    icon: "ban",
    warning: "Banning signs the user out everywhere and blocks sign-in and password resets. Any remaining balance still has to be returned or handled under your compliance process.",
  },
  activate: { title: "Activate account", label: "Activate", icon: "check-circle-2" },
  edit_profile: { title: "Edit profile", label: "Edit profile", reason: "required", reasonLabel: "Reason for change", icon: "user-pen" },
  send_password_reset: {
    title: "Send password reset link",
    label: "Send reset link",
    icon: "key-round",
    warning: "The user gets an email with a one-time link to choose a new password. Staff never see or set passwords.",
  },
  set_status: { title: "Change account status", label: "Change status", reason: "optional", icon: "user-cog" },
  set_signal: { title: "Set signal strength", label: "Signal strength", icon: "activity" },
  generate_wc_code: {
    title: "Generate WC code",
    label: "Generate WC code",
    icon: "key-round",
    warning: "Creates a new withdrawal (WC) code for this user. Any previous code stops working immediately. Share the new code with the user securely.",
  },
  wc_code_off: {
    title: "Turn off WC code for this user",
    label: "Turn off WC code",
    icon: "key-round",
    warning: "This user will be able to withdraw without entering a WC code. Other users are not affected.",
  },
  wc_code_on: { title: "Turn on WC code for this user", label: "Turn on WC code", icon: "key-round", warning: "This user will need their WC code to withdraw again." },
  reset_kyc: { title: "Reset verification", label: "Reset KYC", danger: true, reason: "required", icon: "rotate-ccw" },
  revoke_sessions: { title: "Sign out all sessions", label: "Revoke sessions", icon: "log-out" },
  verify_email: { title: "Mark email verified", label: "Verify email", icon: "mail-check" },
  unlock: { title: "Unlock sign-in", label: "Unlock", icon: "unlock" },
};

mount(view, html`<a href="/admin/users" class="mb-6 inline-flex items-center gap-1.5 text-sm text-muted hover:text-white">${icon("arrow-left", "h-4 w-4")} Users</a><div data-body>${skeleton("h-[600px] w-full rounded-2xl")}</div>`);
const body = $("[data-body]", view);
let current = null;

watch(key, ({ data: u, error }) => {
  if (!u) return error && mount(body, errorState({ message: error.code === "NOT_FOUND" ? "This user doesn't exist." : error.message, retry: error.code !== "NOT_FOUND" }));
  current = u;
  const name = `${u.profile?.firstName ?? ""} ${u.profile?.lastName ?? ""}`.trim() || u.email;
  document.title = `${name} · Users | HarborFinance Admin`;
  const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
  const btn = (action, variant = "btn-secondary") => html`<button type="button" class="btn ${variant} btn-sm" data-act="${action}">${icon(ACTIONS[action].icon, "h-4 w-4")} ${ACTIONS[action].label}</button>`;
  const txTable = u.transactions === null ? null : document.createElement("div");
  const loginTable = document.createElement("div");

  mount(
    body,
    html`<div class="space-y-6">
      <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h1 class="flex flex-wrap items-center gap-2 font-display text-2xl font-extrabold text-white">${name} ${u.isDemo ? demoBadge() : ""} ${u.adminUser ? badge(titleCase(u.adminUser.role), "accent") : ""}</h1>
          <p class="text-sm text-muted">${u.email} · <span class="font-mono text-xs">${u.id}</span></p>
          <div class="mt-2 flex flex-wrap items-center gap-2">${presenceBadge(u)}${statusBadge(u.status)}${u.statusLabel ? badge(u.statusLabel, "accent") : ""}${statusBadge(u.emailVerifiedAt ? "ACTIVE" : "PENDING_VERIFICATION", u.emailVerifiedAt ? "Email verified" : "Email unverified")}${statusBadge(u.twoFactor?.enabled ? "ACTIVE" : "INACTIVE", u.twoFactor?.enabled ? "2FA on" : "2FA off")}${locked ? badge("Sign-in locked", "down") : ""}</div>
        </div>
        ${admin.can("users.manage")
          ? html`<div class="flex flex-wrap gap-2">
              ${u.status === "SUSPENDED" || u.status === "BANNED" ? btn("activate", "btn-primary") : btn("suspend", "btn-danger")}
              ${u.status !== "BANNED" ? btn("ban", "btn-danger") : ""}
              ${btn("edit_profile")}${u.status !== "BANNED" && u.status !== "CLOSED" ? btn("send_password_reset") : ""}
              ${btn("set_status")}${btn("set_signal")}${btn("generate_wc_code")}${btn(u.withdrawalCodeRequired === false ? "wc_code_on" : "wc_code_off")}${btn("revoke_sessions")}${btn("reset_kyc")}${!u.emailVerifiedAt ? btn("verify_email") : ""}${u.lockedUntil ? btn("unlock") : ""}
            </div>`
          : ""}
      </div>
      <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
        ${card({
          title: "Profile",
          body: html`<div class="card-body">${kv([
            ["Country", countryName(u.profile?.country)],
            ["City", u.profile?.city ?? "—"],
            ["Phone", u.profile?.phone ?? "—"],
            ["Joined", formatDate(u.createdAt)],
            ["Last active", u.lastSeenAt ? formatDate(u.lastSeenAt) : "Never"],
            ["Last login", u.lastLoginAt ? `${formatDate(u.lastLoginAt)} (${u.lastLoginIp ?? "?"})` : "Never"],
            ["Signal strength", `${u.signalStrength ?? 0}%`],
            ...(u.withdrawalCode !== undefined ? [["WC code", u.withdrawalCode ? html`<span class="font-mono font-semibold tracking-wider text-white select-all">${u.withdrawalCode}</span>` : "Not generated"]] : []),
            ["WC code on withdrawals", !u.wcCodeEnabledGlobally ? html`<span class="text-dim">Off for all users (Settings)</span>` : u.withdrawalCodeRequired === false ? badge("Off for this user", "warn") : badge("Required", "accent")],
            ["Referral code", u.referralCode],
            ["Referred by", u.referredBy?.referrer.email ?? "—"],
            ["Orders / trades", `${u._count.orders} / ${u._count.trades}`],
            ["Active sessions", String(u._count.sessions)],
            ["Support tickets", String(u._count.tickets)],
          ])}</div>`,
        })}
        ${card({
          title: "Balances",
          action:
            u.canAdjustBalance && u.id !== admin.id
              ? html`<div class="flex flex-wrap justify-end gap-2"><button type="button" class="btn btn-primary btn-sm" data-adjust="PROFIT">${icon("trending-up", "h-4 w-4")} Add profit</button><button type="button" class="btn btn-secondary btn-sm" data-adjust="CREDIT">${icon("wallet", "h-4 w-4")} Adjust balance</button></div>`
              : "",
          body: html`<div class="card-body">${
            u.balance
              ? html`<div class="mb-4 flex items-end justify-between gap-3 rounded-xl border border-line bg-panel-2 p-3"><div><p class="text-[11px] font-semibold text-dim uppercase">Total account value</p><p class="num font-display text-xl font-extrabold text-white">${u.balance.totalValue === null ? "—" : formatUsd(u.balance.totalValue)}</p></div><p class="text-right text-xs text-muted">Available USDT<br /><span class="num text-sm font-semibold text-fg">${formatNumber(u.balance.available, 2)}</span></p></div>`
              : ""
          }${
            u.wallets === null
              ? html`<p class="text-sm text-dim">You don't have permission to view balances.</p>`
              : !u.wallets.length
                ? html`<p class="text-sm text-dim">No balances.</p>`
                : html`<table class="w-full text-sm"><thead><tr class="text-[11px] text-dim uppercase"><th class="pb-2 text-left">Asset</th><th class="pb-2 text-right">Available</th><th class="pb-2 text-right">Locked</th></tr></thead><tbody>${u.wallets.map(
                    (w) => html`<tr class="border-t border-line/60"><td class="py-2 font-semibold text-white">${w.symbol}</td><td class="num py-2 text-right">${formatNumber(w.available, 8)}</td><td class="num py-2 text-right text-muted">${formatNumber(w.locked, 8)}</td></tr>`,
                  )}</tbody></table>`
          }</div>`,
        })}
        ${card({
          title: "KYC",
          action: admin.can("kyc.read") ? html`<a href="/admin/kyc" class="text-sm font-semibold text-accent">Queue →</a>` : "",
          body: html`<div class="card-body space-y-3">${
            !u.kycApplications.length
              ? html`<p class="text-sm text-dim">No applications.</p>`
              : u.kycApplications.map(
                  (k) => html`<a href="/admin/kyc?status=&open=${k.id}" class="block rounded-xl border border-line p-3 hover:border-line-strong"><div class="flex items-center justify-between">${statusBadge(k.status)}<span class="text-xs text-dim">${formatDate(k.submittedAt, "date")}</span></div><p class="mt-1 text-xs text-muted">${k.documents.length} documents${k.rejectionReason ? ` · ${k.rejectionReason}` : ""}</p></a>`,
                )
          }</div>`,
        })}
      </div>
      ${card({
        title: `Documents${u.documents.length ? ` (${u.documents.length})` : ""}`,
        body: html`<div class="card-body">${!u.documents.length ? html`<p class="text-sm text-dim">No uploaded documents.</p>` : html`<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">${u.documents.map(docTile)}</div>`}</div>`,
      })}
      ${card({ title: "Recent transactions", action: admin.can("transactions.read") ? html`<a href="/admin/transactions?userId=${u.id}" class="text-sm font-semibold text-accent">All →</a>` : "", body: u.transactions === null ? html`<p class="px-5 pb-5 text-sm text-dim">You don't have permission to view transactions.</p>` : html`<div data-tx></div>` })}
      ${card({ title: "Login history", body: html`<div data-logins></div>` })}
    </div>`,
  );

  if (txTable) {
    $("[data-tx]", body).replaceWith(txTable);
    new DataTable(txTable, {
      dense: true,
      empty: emptyState({ title: "No transactions" }),
      columns: [
        { key: "d", header: "Date", cell: (t) => html`<span class="text-xs text-muted">${formatDate(t.createdAt)}</span>` },
        { key: "t", header: "Type", cell: (t) => html`<span class="flex items-center gap-1.5">${txTypeLabel(t)} ${t.isDemo ? smallDemo() : ""}</span>` },
        { key: "a", header: "Amount", align: "right", cell: (t) => html`<span class="${cx("num", t.direction === "CREDIT" && "text-up")}">${t.direction === "CREDIT" ? "+" : "−"}${formatNumber(t.amount, 8)} ${t.asset.symbol}</span>` },
        { key: "s", header: "Status", cell: (t) => moneyStatusBadge(t.status) },
        { key: "r", header: "Reference", cell: (t) => html`<span class="font-mono text-xs text-muted">${t.reference}</span>` },
      ],
    }).set(u.transactions);
  }
  $("[data-logins]", body).replaceWith(loginTable);
  new DataTable(loginTable, {
    dense: true,
    empty: emptyState({ title: "No sign-ins recorded" }),
    columns: [
      { key: "d", header: "Date", cell: (l) => html`<span class="text-xs text-muted">${formatDate(l.createdAt)}</span>` },
      { key: "dev", header: "Device", cell: (l) => l.device },
      { key: "ip", header: "IP", cell: (l) => html`<span class="font-mono text-xs">${l.ip ?? ""}</span>` },
      { key: "r", header: "Result", cell: (l) => statusBadge(l.success ? "COMPLETED" : "FAILED", l.success ? "Success" : `Failed${l.reason ? ` · ${l.reason}` : ""}`) },
    ],
  }).set(u.loginHistory);
});

function docTile(d) {
  const url = `/api/files?key=${encodeURIComponent(d.key)}`;
  const isImage = d.type?.startsWith("image/");
  return html`<div class="flex flex-col overflow-hidden rounded-xl border border-line bg-panel-2">
    <a href="${url}" target="_blank" rel="noopener" class="grid aspect-[4/3] place-items-center bg-base-2 hover:opacity-90" title="Open ${d.name ?? "file"}">
      ${isImage ? html`<img src="${url}" alt="${d.name ?? "Uploaded image"}" loading="lazy" class="h-full w-full object-cover" />` : html`<span class="flex flex-col items-center gap-1 text-muted">${icon("file-text", "h-8 w-8")}<span class="text-xs font-semibold">PDF</span></span>`}
    </a>
    <div class="min-w-0 p-2.5">
      <p class="truncate text-xs font-semibold text-white">${d.source} · ${d.source === "KYC" ? kycDocLabel(d.label) : d.label}</p>
      <p class="truncate text-[11px] text-dim" title="${d.name ?? ""}">${d.name ?? ""}</p>
      <div class="mt-1.5 flex items-center justify-between gap-2 text-[11px]"><span class="text-dim">${formatDate(d.createdAt, "date")}</span>${d.link ? html`<a href="${d.link}" class="font-semibold text-accent">View →</a>` : ""}</div>
    </div>
  </div>`;
}

const STATUSES = ["ACTIVE", "PENDING_VERIFICATION", "SUSPENDED", "BANNED", "CLOSED"];
const PROFILE_FIELDS = [
  ["firstName", "First name", "given-name"],
  ["lastName", "Last name", "family-name"],
  ["phone", "Phone", "tel"],
  ["city", "City", "address-level2"],
  ["addressLine", "Address", "street-address"],
  ["postalCode", "Postal code", "postal-code"],
];
const profileFields = () => {
  const p = current?.profile ?? {};
  return html`<div class="grid gap-3 sm:grid-cols-2">
    ${PROFILE_FIELDS.map(([name, label, ac]) => html`<div class="field"><label class="label" for="am-${name}">${label}</label><input id="am-${name}" name="${name}" class="input" autocomplete="${ac}" value="${p[name] ?? ""}" /></div>`)}
    <div class="field sm:col-span-2"><label class="label" for="am-country">Country</label><select id="am-country" name="country" class="select">${COUNTRIES.map(([code, n]) => html`<option value="${code}" ${code === p.country && "selected"}>${n}</option>`)}</select></div>
  </div>
  <p class="text-xs text-dim">Email address can't be changed here. The user is notified of every profile change.</p>`;
};
const profileBody = (form) => Object.fromEntries([...PROFILE_FIELDS.map(([n]) => n), "country"].map((n) => [n, form[n].value.trim()]));

const extraFieldsFor = (action) =>
  action === "edit_profile"
    ? profileFields()
    : action === "set_status"
    ? html`<div class="field"><label class="label" for="am-status">Account status</label><select id="am-status" name="status" class="select">${STATUSES.map((s) => html`<option value="${s}" ${s === current?.status && "selected"}>${titleCase(s)}</option>`)}</select><p class="mt-1 text-xs text-dim">Controls access. Suspended, banned or closed accounts are signed out of every session.</p></div>
      <div class="field"><label class="label" for="am-status-label">Custom status (optional)</label><input id="am-status-label" name="statusLabel" class="input" maxlength="40" list="am-status-suggest" placeholder="e.g. VIP, Under review, Premium trader" value="${current?.statusLabel ?? ""}" /><datalist id="am-status-suggest">${["VIP", "Premium", "Under review", "Verified trader", "Restricted", "On hold"].map((s) => html`<option value="${s}"></option>`)}</datalist><p class="mt-1 text-xs text-dim">Type any status to show the user on their dashboard instead of the one above. Leave blank to show the standard status.</p></div>`
    : action === "set_signal"
      ? html`<div class="field"><label class="label" for="am-signal">Signal strength (%)</label><input id="am-signal" name="signalStrength" type="number" min="0" max="100" step="1" inputmode="numeric" class="input" value="${current?.signalStrength ?? 0}" /><p class="mt-1 text-xs text-dim">Shown on the user's dashboard under Trading Analysis.</p></div>`
      : "";

const ADJUST_TYPES = [
  ["CREDIT", "Express deposit (+)"],
  ["PROFIT", "Profit (+)"],
  ["DEBIT", "Debit (−)"],
];

on(view, "click", "[data-adjust]", async (_e, b) => {
  const preset = b.dataset.adjust;
  const profit = preset === "PROFIT";
  const assets = await api("/api/markets")
    .then((m) => ["USDT", ...m.markets.map((x) => x.base.symbol)])
    .catch(() => ["USDT"]);
  const ok = await actionModal({
    title: profit ? "Add profit" : "Adjust balance",
    description: current?.email,
    confirmLabel: profit ? "Add profit" : "Apply adjustment",
    tone: profit ? "primary" : "danger",
    reason: "required",
    reasonLabel: "Internal reason (audit log only)",
    warning: profit
      ? "Profit is added to the user's available balance, shows as trading profit in their statement and counts toward their realized P&L. The entry is kept in the audit log with your name."
      : "Express deposit appears in the user's statement as a deposit; Profit appears as trading profit and counts toward their realized P&L; Debit appears as a balance adjustment. Every entry is kept in the audit log with your name. Debits can't take the available balance below zero.",
    extraFields: html`<div class="grid gap-3 sm:grid-cols-3">
        <div class="field"><label class="label" for="adj-dir">Type</label><select id="adj-dir" name="direction" class="select">${ADJUST_TYPES.map(([v, l]) => html`<option value="${v}" ${v === preset && "selected"}>${l}</option>`)}</select></div>
        <div class="field"><label class="label" for="adj-asset">Asset</label><select id="adj-asset" name="asset" class="select">${[...new Set(assets)].map((s) => html`<option value="${s}">${s}</option>`)}</select></div>
        <div class="field"><label class="label" for="adj-amount">Amount</label><input id="adj-amount" name="amount" class="input" inputmode="decimal" placeholder="0.00" /></div>
      </div>
      <div class="field"><label class="label" for="adj-note">Note shown to the user (optional)</label><input id="adj-note" name="note" class="input" maxlength="200" placeholder="${profit ? "e.g. BTC/USDT trade profit" : "e.g. Correction for deposit DEP-…"}" /></div>`,
    onConfirm: async ({ reason, form }) => {
      const amount = form.amount.value.trim();
      if (!/^\d+(\.\d+)?$/.test(amount) || Number(amount) <= 0) throw new Error("Enter an amount greater than zero.");
      const r = await api(`${key}/balance`, { body: { direction: form.direction.value, asset: form.asset.value, amount, reason, note: form.note.value.trim() || undefined } });
      toast.success({ PROFIT: "Profit credited", CREDIT: "Express deposit added" }[form.direction.value] ?? "Balance adjusted", `Reference ${r.reference}`);
    },
  });
  if (ok) invalidate(key);
});

on(view, "click", "[data-act]", async (_e, b) => {
  const action = b.dataset.act;
  const meta = ACTIONS[action];
  let result = null;
  const ok = await actionModal({
    extraFields: extraFieldsFor(action),
    title: meta.title,
    description: current?.email,
    confirmLabel: meta.label,
    tone: meta.danger ? "danger" : "primary",
    reason: meta.reason,
    reasonLabel: meta.reasonLabel,
    warning: meta.warning,
    onConfirm: ({ reason, form }) =>
      action === "edit_profile"
        ? api(key, { method: "PATCH", body: { ...profileBody(form), reason } })
        : api(key, { body: { action, reason, status: form.status?.value, statusLabel: form.statusLabel?.value.trim(), signalStrength: form.signalStrength?.value } }).then((r) => (result = r)),
  });
  if (ok) {
    toast.success("Action completed", result?.withdrawalCode ? `New WC code: ${result.withdrawalCode}` : meta.title);
    invalidate("/api/admin/users");
  }
});
