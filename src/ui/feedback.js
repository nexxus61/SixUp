// SixUp — "Report a Bug / Suggest an Idea".
//
// Pure helpers (formatReport, buildIssueUrl, …) build the report text and the GitHub "new issue" address;
// openFeedback() shows the two-tab form. Nothing is sent anywhere by the app: the player either copies the
// report or opens a pre-filled GitHub issue in a new tab with their own click.
// Privacy: a report never contains the sync key, the correct card order or any hidden value. The player's
// own text is masked too (a pasted SIXUP-XXXX-XXXX code becomes [REDACTED_KEY]); the optional diagnostic
// snapshot only carries the whitelisted fields of createDiagnosticSnapshot() and redacted log lines.

import { formatSnapshot, redactText } from "../utils/logger.js";
import { h } from "./dom.js";

export const ISSUE_URL = "https://github.com/nexxus61/SixUp/issues/new";
export const ISSUE_BODY_MAX = 1800;
export const ISSUE_TITLE_MAX = 120;
export const TRUNCATION_NOTE = "\n\n…(truncated: use Copy Report in the app for the full text)";
export const FEEDBACK_KINDS = Object.freeze({
  bug: Object.freeze({ label: "Bug", heading: "Bug report", issueLabel: "bug", titlePrefix: "[Bug]" }),
  idea: Object.freeze({ label: "Idea", heading: "Idea", issueLabel: "enhancement", titlePrefix: "[Idea]" }),
});

const kindOf = (kind) => FEEDBACK_KINDS[kind] ?? FEEDBACK_KINDS.bug;
const clean = (text, max) => redactText(String(text ?? "")).replace(/\r\n?/g, "\n").trim().slice(0, max);

/** Issue title: "[Bug] Summary" (or a default when the summary is empty). */
export function issueTitle(kind, summary) {
  const k = kindOf(kind);
  const text = clean(summary, ISSUE_TITLE_MAX).replace(/\s+/g, " ");
  return `${k.titlePrefix} ${text || (kind === "idea" ? "New idea" : "Bug report")}`;
}

/**
 * Markdown report.
 * @param {{kind: "bug"|"idea", summary?: string, details?: string, snapshot?: object|null}} input
 *   snapshot: createDiagnosticSnapshot(...) output; only used for bugs.
 */
export function formatReport({ kind, summary = "", details = "", snapshot = null }) {
  const k = kindOf(kind);
  const lines = [
    `### ${k.heading}`,
    "",
    `**Summary:** ${clean(summary, ISSUE_TITLE_MAX).replace(/\s+/g, " ") || "(none)"}`,
    "",
    "**Details:**",
    clean(details, 4000) || "(none)",
  ];
  if (kind !== "idea" && snapshot) {
    lines.push("", "**Diagnostic snapshot**", "```", formatSnapshot(snapshot), "```");
  }
  return lines.join("\n");
}

/** Cut a body to at most max characters, with a short note when something was cut. */
export function truncateBody(body, max = ISSUE_BODY_MAX) {
  const text = String(body ?? "");
  if (text.length <= max) return { body: text, truncated: false };
  return { body: `${text.slice(0, Math.max(0, max - TRUNCATION_NOTE.length)).trimEnd()}${TRUNCATION_NOTE}`, truncated: true };
}

/** Pre-filled GitHub "new issue" address with title, label and a (safely shortened) body. */
export function buildIssueUrl({ kind, summary = "", body = "" }) {
  const k = kindOf(kind);
  const params = [
    ["title", issueTitle(kind, summary)],
    ["labels", k.issueLabel],
    ["body", truncateBody(body).body],
  ];
  return `${ISSUE_URL}?${params.map(([key, value]) => `${key}=${encodeURIComponent(value)}`).join("&")}`;
}

// ---------------------------------------------------------------------------- form (DOM)
/**
 * Fill a drawer with the feedback form.
 * @param {{drawer: ReturnType<import("./drawer.js").createDrawer>, getSnapshot: () => object,
 *          copyText: (text: string) => Promise<boolean>, toast: Function, log: Function}} deps
 */
export function openFeedback({ drawer, getSnapshot, copyText, toast, log }) {
  let kind = "bug";
  const tabs = Object.entries(FEEDBACK_KINDS).map(([id, k]) => h("button", {
    class: "segmented__btn", type: "button", role: "tab", id: `feedback-tab-${id}`, dataset: { kind: id },
    "aria-controls": "feedback-panel", text: k.label,
  }));
  const summary = h("input", {
    class: "field__input", id: "feedback-summary", type: "text", maxlength: String(ISSUE_TITLE_MAX),
    autocomplete: "off", placeholder: "Short summary (optional)",
  });
  const details = h("textarea", {
    class: "field__input field__input--area", id: "feedback-details", rows: "4", maxlength: "4000",
    placeholder: "What happened? What did you expect?",
  });
  const attach = h("input", { type: "checkbox", id: "feedback-attach", checked: true });
  const attachRow = h("label", { class: "check", for: "feedback-attach" }, attach,
    h("span", {}, "Attach diagnostic snapshot",
      h("small", { class: "check__hint", text: "App version, puzzle day, screen, theme, browser and the last 20 log events. Never your sync key or any answer." })));
  const error = h("p", { class: "field__error", id: "feedback-error", role: "alert", hidden: true });
  const issueLink = h("a", {
    class: "btn btn--primary", id: "feedback-issue", href: ISSUE_URL, target: "_blank", rel: "noopener noreferrer",
    text: "Open GitHub Issue",
  });
  const copyBtn = h("button", { class: "btn", type: "button", id: "feedback-copy", text: "Copy Report" });

  const report = () => formatReport({
    kind, summary: summary.value, details: details.value,
    snapshot: kind === "bug" && attach.checked ? getSnapshot() : null,
  });
  const hasText = () => summary.value.trim() !== "" || details.value.trim() !== "";
  const refresh = () => {
    tabs.forEach((tab) => {
      const on = tab.dataset.kind === kind;
      tab.setAttribute("aria-selected", String(on));
      tab.classList.toggle("is-active", on);
    });
    attachRow.hidden = kind !== "bug";
    details.placeholder = kind === "bug" ? "What happened? What did you expect?" : "Describe your idea";
    issueLink.href = buildIssueUrl({ kind, summary: summary.value, body: report() });
    if (hasText()) error.hidden = true;
  };
  const requireText = (event) => {
    if (hasText()) return true;
    event?.preventDefault();
    error.textContent = "Please add a short summary or some details first.";
    error.hidden = false;
    (summary.value ? details : summary).focus();
    return false;
  };

  tabs.forEach((tab) => tab.addEventListener("click", () => { kind = tab.dataset.kind; refresh(); }));
  for (const el of [summary, details, attach]) {
    el.addEventListener("input", refresh);
    el.addEventListener("change", refresh);
  }
  issueLink.addEventListener("click", (event) => {
    if (!requireText(event)) return;
    refresh();                                   // the newest text and log, right at the click
    log?.("feedback-open-issue", { kind });
  });
  copyBtn.addEventListener("click", async () => {
    if (!requireText()) return;
    const ok = await copyText(report());
    log?.("feedback-copy", { kind, ok });
    toast(ok ? "Report copied to clipboard" : "Couldn't copy — please try again", { type: ok ? "success" : "warning-red" });
  });

  drawer.setContent(
    h("div", { class: "segmented", role: "tablist", "aria-label": "Report type" }, tabs),
    h("div", { class: "form", id: "feedback-panel", role: "tabpanel" },
      h("label", { class: "field" }, h("span", { class: "field__label", text: "Summary" }), summary),
      h("label", { class: "field" }, h("span", { class: "field__label", text: "Details" }), details),
      attachRow,
      error,
      h("div", { class: "form__actions" }, copyBtn, issueLink),
      h("p", { class: "form__note", text: "GitHub opens in a new tab. Nothing is sent until you submit it there." })));
  refresh();
  drawer.open();
}
