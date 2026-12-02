// Support UI shared by the support list and ticket thread: attachment picker
// and the live chat panel.

import { html, $, on, mount, cx } from "../core/dom.js";
import { icon } from "../core/icons.js";
import { api } from "../core/api.js";
import { watch, invalidate } from "../core/store.js";
import { formatDate } from "../core/format.js";
import { confirmDialog, toast } from "../core/ui.js";
import { prepareUpload, UPLOAD_ACCEPT } from "../core/uploads.js";

const MAX_FILES = 3;
const MAX_SIZE = 8 * 1024 * 1024;

const fileUrl = (a) => `/api/files?key=${encodeURIComponent(a.key)}`;
const isImage = (a) => /^image\//.test(a.type ?? "") || /\.(jpe?g|png|webp)$/i.test(a.key ?? "");

/** Attachments: images as thumbnails (open full size), other files as links. */
export function attachmentList(list = [], cls = "") {
  if (!list?.length) return "";
  return html`<div class="${cx("mt-2 flex flex-wrap gap-2", cls)}">${list.map((a) =>
    isImage(a)
      ? html`<a href="${fileUrl(a)}" target="_blank" rel="noopener" class="block overflow-hidden rounded-lg border border-line bg-panel-2" title="${a.name}"><img src="${fileUrl(a)}" alt="${a.name}" loading="lazy" class="h-28 w-auto max-w-[220px] object-cover" /></a>`
      : html`<a href="${fileUrl(a)}" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 rounded-md bg-panel-2 px-2 py-1 text-xs text-muted hover:text-white">${icon("paperclip", "h-3 w-3")} ${a.name}</a>`,
  )}</div>`;
}

export const editedLabel = (m) => (m.editedAt ? html`<span class="text-[10px] text-dim italic" title="Edited ${formatDate(m.editedAt)}">edited</span>` : "");

/**
 * Mounts an attachment picker into `el`; returns { files(), clear() }.
 * `initial` / `onChange` let a re-rendered view keep the selection.
 */
export function attachmentPicker(el, { initial = [], onChange } = {}) {
  let files = [...initial];
  const draw = () =>
    mount(
      el,
      html`<label class="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-line-strong px-3 py-2 text-xs font-semibold text-muted hover:text-white">${icon("paperclip", "h-3.5 w-3.5")} Attach files<input type="file" multiple accept="${UPLOAD_ACCEPT}" class="sr-only" data-files /></label>
      ${files.length ? html`<ul class="mt-2 space-y-1">${files.map((f, i) => html`<li class="flex items-center justify-between gap-2 rounded-md bg-panel-2 px-2 py-1 text-xs text-muted"><span class="truncate">${f.name}</span><button type="button" data-remove="${i}" aria-label="Remove ${f.name}">${icon("x", "h-3.5 w-3.5")}</button></li>`)}</ul>` : ""}
      <p class="mt-1 text-[11px] text-dim">Up to ${MAX_FILES} files · JPG, PNG, WEBP or PDF · 8 MB each</p>`,
    );
  el.addEventListener("change", async (e) => {
    if (!e.target.matches("[data-files]")) return;
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const ready = [];
    for (const f of picked) {
      try {
        ready.push(await prepareUpload(f));
      } catch (err) {
        toast.error("Can't attach file", err.message);
      }
    }
    files = [...files, ...ready].slice(0, MAX_FILES);
    onChange?.(files);
    draw();
  });
  on(el, "click", "[data-remove]", (_e, b) => {
    files = files.filter((_, i) => i !== Number(b.dataset.remove));
    onChange?.(files);
    draw();
  });
  draw();
  return {
    files: () => files,
    tooLarge: () => files.find((f) => f.size > MAX_SIZE),
    clear: () => {
      files = [];
      draw();
    },
  };
}

let chatEl = null;

/** Opens the live chat panel (a support thread staff answer from the admin console). */
export function openLiveChat() {
  if (chatEl) return;
  chatEl = document.createElement("div");
  chatEl.className = "fixed right-0 bottom-0 z-[80] flex h-[min(620px,85dvh)] w-full animate-slide-up flex-col border border-line-strong bg-panel shadow-[var(--shadow-pop)] sm:right-6 sm:bottom-6 sm:w-[380px] sm:rounded-2xl";
  chatEl.setAttribute("role", "dialog");
  chatEl.setAttribute("aria-label", "Live chat");
  chatEl.innerHTML = String(html`<div class="flex items-center justify-between border-b border-line px-4 py-3">
      <div class="flex items-center gap-2"><span class="grid h-8 w-8 place-items-center rounded-lg bg-accent-soft text-accent">${icon("message-circle", "h-4 w-4")}</span><div><p class="text-sm font-semibold text-white">HarborFinance Support</p><p class="text-[11px] text-dim" data-hours>Connecting…</p></div></div>
      <button type="button" data-close-chat class="grid h-8 w-8 place-items-center rounded-lg text-dim hover:bg-panel-2 hover:text-white" aria-label="Close chat">${icon("x", "h-4 w-4")}</button>
    </div>
    <div class="flex-1 space-y-3 overflow-y-auto px-4 py-4" data-messages aria-live="polite"></div>
    <form class="border-t border-line p-3" data-chat-form>
      <p class="mb-2 text-xs text-down" data-chat-error hidden></p>
      <div class="mb-2 flex flex-wrap gap-2" data-previews></div>
      <div class="flex gap-2">
        <label class="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-lg border border-line-strong text-muted hover:text-white" title="Attach a photo or PDF"><span class="sr-only">Attach a photo or PDF</span>${icon("image-plus", "h-4 w-4")}<input type="file" accept="${UPLOAD_ACCEPT}" multiple class="sr-only" data-chat-files /></label>
        <input name="body" maxlength="5000" placeholder="Type a message…" aria-label="Message" autocomplete="off" class="input h-10 flex-1" />
        <button type="submit" class="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-accent text-accent-ink disabled:opacity-50" aria-label="Send">${icon("send", "h-4 w-4")}</button>
      </div>
    </form>`);
  document.body.appendChild(chatEl);
  const list = $("[data-messages]", chatEl);
  const form = $("[data-chat-form]", chatEl);
  let count = -1;
  let lastSignature = null;

  const unsub = watch(
    "/api/support/chat",
    ({ data }) => {
      if (!data || !chatEl) return;
      $("[data-hours]", chatEl).textContent = data.enabled === false ? "Offline" : data.hours ? `Hours: ${data.hours}` : "We reply as soon as an agent is available";
      form.body.disabled = data.enabled === false;
      form.body.placeholder = data.enabled === false ? "Chat is offline — please open a ticket" : "Type a message…";
      // Polled every few seconds: only re-draw (and reload images) when something changed.
      const signature = JSON.stringify(data.messages);
      if (signature === lastSignature) return;
      lastSignature = signature;
      mount(
        list,
        html`<div class="max-w-[85%] rounded-2xl rounded-tl-sm bg-panel-3 px-3 py-2 text-sm text-fg">Hi! Describe what you need help with and a member of our team will reply here. Never share your password or 2FA codes. Chats are deleted automatically after 30 days without a new message.</div>
        ${data.messages.map(
          (m) => html`<div class="${cx("flex flex-col", m.isStaff ? "items-start" : "items-end")}">${m.body ? html`<div class="${cx("max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap", m.isStaff ? "rounded-tl-sm bg-panel-3 text-fg" : "rounded-tr-sm bg-accent text-accent-ink")}">${m.body}</div>` : ""}${attachmentList(m.attachments, m.isStaff ? "" : "justify-end")}<span class="mt-1 flex items-center gap-1 text-[10px] text-dim">${m.isStaff ? "Support · " : ""}${formatDate(m.createdAt, "time")} ${editedLabel(m)}${!m.isStaff ? html`<button type="button" class="ml-1 grid h-6 w-6 place-items-center rounded text-dim hover:bg-panel-2 hover:text-down" data-delete-chat-msg="${m.id}" aria-label="Delete message" title="Delete message">${icon("trash-2", "h-3 w-3")}</button>` : ""}</span></div>`,
        )}`,
      );
      if (data.messages.length !== count) {
        count = data.messages.length;
        list.scrollTop = list.scrollHeight;
      }
    },
    { refresh: 5000 },
  );

  const close = () => {
    unsub();
    chatEl?.remove();
    chatEl = null;
    document.removeEventListener("keydown", onKey);
  };
  const onKey = (e) => e.key === "Escape" && close();
  document.addEventListener("keydown", onKey);
  $("[data-close-chat]", chatEl).addEventListener("click", close);
  // Photos / PDFs to send with the next message.
  let files = [];
  const err = $("[data-chat-error]", form);
  const previews = $("[data-previews]", form);
  const drawPreviews = () =>
    mount(
      previews,
      files.map(
        (f, i) =>
          html`<span class="relative inline-block">${f.type.startsWith("image/") ? html`<img src="${URL.createObjectURL(f)}" alt="${f.name}" class="h-14 w-14 rounded-lg border border-line object-cover" />` : html`<span class="grid h-14 w-14 place-items-center rounded-lg border border-line bg-panel-2 text-[10px] text-muted">PDF</span>`}<button type="button" data-unfile="${i}" class="absolute -top-1.5 -right-1.5 grid h-5 w-5 place-items-center rounded-full bg-panel-3 text-fg" aria-label="Remove ${f.name}">${icon("x", "h-3 w-3")}</button></span>`,
      ),
    );
  on(form, "change", "[data-chat-files]", async (_e, input) => {
    const picked = Array.from(input.files ?? []);
    input.value = "";
    err.hidden = true;
    const ready = [];
    for (const f of picked) {
      try {
        ready.push(await prepareUpload(f));
      } catch (ex) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    }
    files = [...files, ...ready].slice(0, MAX_FILES);
    drawPreviews();
  });
  on(list, "click", "[data-delete-chat-msg]", async (_e, b) => {
    if (!(await confirmDialog({ title: "Delete this message?", message: "It's removed for you and our support team. This can't be undone.", confirmLabel: "Delete", danger: true }))) return;
    try {
      await api(`/api/support/messages/${b.dataset.deleteChatMsg}`, { method: "DELETE" });
      invalidate("/api/support/chat");
    } catch (ex) {
      toast.error("Could not delete message", ex.message);
    }
  });
  on(form, "click", "[data-unfile]", (_e, b) => {
    files = files.filter((_, i) => i !== Number(b.dataset.unfile));
    drawPreviews();
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = form.body.value.trim();
    if (!text && !files.length) return;
    const btn = form.querySelector("[type=submit]");
    btn.disabled = true;
    err.hidden = true;
    try {
      if (files.length) {
        const fd = new FormData();
        fd.append("body", text);
        files.forEach((f) => fd.append("files", f));
        await api("/api/support/chat", { form: fd });
      } else {
        await api("/api/support/chat", { body: { body: text } });
      }
      form.body.value = "";
      files = [];
      drawPreviews();
      invalidate("/api/support/chat");
    } catch (ex) {
      err.textContent = ex.message ?? "Message not sent.";
      err.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });
  setTimeout(() => form.body.focus(), 50);
}
