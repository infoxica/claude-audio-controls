import schema from "./schema.json";
import { wordCount } from "./word-count";

interface Widget {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(id: string): void;
}
declare global {
  interface Window {
    turnstile?: Widget;
  }
}
const form = document.querySelector<HTMLFormElement>("#contact-form")!;
const credit = form.querySelector<HTMLInputElement>('[name="publicCredit"]')!;
const displayName = form.querySelector<HTMLInputElement>('[name="displayName"]')!;
function syncCredit() {
  const eligible = form.querySelector<HTMLInputElement>('[name="kind"]:checked')?.value !== 'message';
  document.getElementById('credit-options')!.hidden = !eligible;
  if (!eligible) credit.checked = false;
  const enabled = eligible && credit.checked;
  displayName.disabled = !enabled;
  displayName.required = enabled;
  document.getElementById('display-label')!.hidden = !enabled;
  if (!enabled) displayName.value = '';
}
form.addEventListener('change', syncCredit);
syncCredit();
const message = form.querySelector("textarea")!;
const email = form.querySelector<HTMLInputElement>('input[name="email"]')!;
const emailError = document.querySelector<HTMLElement>("#email-error")!;
const emailPattern = new RegExp(schema.properties.email.pattern);
function reportScreen() {
  const size = `${screen.width}x${screen.height}`;
  return form.querySelector<HTMLInputElement>('input[name="kind"]:checked')?.value !== "message" && new RegExp(schema.properties.screenResolution.pattern).test(size) ? size : undefined;
}
const button = form.querySelector("button")!;
const status = document.querySelector<HTMLElement>("#form-status")!;
const lang = document.documentElement.lang;
const localError = (english: string) => lang === 'en' ? english : form.dataset.error!;
const submitLabel = button.textContent;
document.getElementById('contact-size')!.textContent = screen.width + ' × ' + screen.height;
const counter = document.querySelector<HTMLElement>("#word-count")!;
const limit = schema.properties.message["x-maxWords"];
let token = "",
  busy = false,
  widgetId: string | undefined;


function validateMessage() {
  const count = wordCount(message.value);
  counter.textContent =
    count.toLocaleString(lang) +
    " / " +
    limit.toLocaleString(lang) +
    " " + form.dataset.words;
  const error =
    count > limit
      ? `Please shorten your message to ${limit.toLocaleString(lang)} words.`
      : message.value && !count
        ? "Please enter a message with at least one word."
        : "";
  message.setCustomValidity(error ? localError(error) : "");
  message.setAttribute("aria-invalid", String(Boolean(error)));
}
function validateEmail() {
  const valid = emailPattern.test(email.value.trim());
  const error = valid ? "" : lang === "en" ? "Enter a complete email address, such as name@example.com." : "name@example.com";
  email.setCustomValidity(error);
  email.setAttribute("aria-invalid", String(!valid));
  emailError.textContent = error;
}
email.addEventListener("blur", validateEmail);
email.addEventListener("invalid", validateEmail);
email.addEventListener("input", () => {
  if (email.hasAttribute("aria-invalid")) validateEmail();
});
message.addEventListener("input", validateMessage);
function challenge(value: string) {
  token = value;
  button.disabled = !token || busy;
}
if (form.dataset.sitekey) {
  const script = document.createElement("script");
  script.src =
    "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
  script.onload = () => {
    widgetId = window.turnstile?.render(
      document.querySelector("#verification")!,
      {
        sitekey: form.dataset.sitekey,
        action: "contact",
        size: "flexible",
        callback: (value: string) => {
          challenge(value);
          if (status.dataset.challenge) {
            status.textContent = "";
            delete status.dataset.challenge;
          }
        },
        "expired-callback": () => challenge(""),
        "error-callback": () => {
          challenge("");
          status.dataset.challenge = "true";
          status.textContent =
            localError("Verification could not finish. Please retry the verification.");
        },
      },
    );
  };
  script.onerror = () => {
    status.textContent =
      localError("Verification could not load. Allow Cloudflare Turnstile and reload this page.");
  };
  document.head.append(script);
}
form.addEventListener("submit", async (event) => {
  event.preventDefault();
  validateEmail();
  validateMessage();
  if (busy || !token || !form.reportValidity()) return;
  busy = true;
  button.disabled = true;
  button.textContent = form.dataset.sending!;
  const data = new FormData(form);
  // Freeze the draft while sending so a successful reset cannot erase new edits.
  const controls = Array.from(
    form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
      'input,textarea',
    ),
  );
  controls.forEach((el) => (el.disabled = true));
  try {
    const response = await fetch("/api/contact", {
      method: "POST",
      signal: AbortSignal.timeout(20000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: data.get("kind"),
        email: String(data.get("email")).trim(),
        message: message.value,
        publicCredit: data.has("publicCredit"),
        displayName: data.has("publicCredit") ? String(data.get("displayName")).trim() : undefined,
        acceptedTerms: data.get("acceptedTerms") === "on",
        screenResolution: reportScreen(),
        token,
      }),
    });
    const result = await response.json();
    if (response.ok && result.sent === true) {
      form.reset(); syncCredit();
      location.assign(form.dataset.base + "#support");
    } else {
      status.textContent =
        result.error === "challenge"
          ? localError("Please verify again and resend your message.")
          : response.status === 400
            ? localError("Check your email address and message, then try again.")
            : localError(localError("Delivery could not be confirmed. Your draft is still here."));
    }
  } catch {
    status.textContent =
      localError(localError("Delivery could not be confirmed. Your draft is still here."));
  } finally {
    controls.forEach((el) => (el.disabled = false));
    syncCredit();
    busy = false;
    button.textContent = submitLabel;
    challenge("");
    if (widgetId !== undefined) window.turnstile?.reset(widgetId);
  }
});

// Transfer a draft only on explicit language navigation, in this tab. Never
// put the address, message or verification token in a URL.
const handoff = 'contact:language-draft';
try {
  const raw = sessionStorage.getItem(handoff);
  sessionStorage.removeItem(handoff);
  if (raw) {
    const draft = JSON.parse(raw);
    if (draft.to === location.pathname + location.search && draft.until > Date.now()) {
      const topic = Array.from(form.querySelectorAll<HTMLInputElement>('[name="kind"]')).find(el => el.value === draft.kind);
      if (topic) topic.checked = true;
      email.value = draft.email;
      message.value = draft.message;
      credit.checked = draft.credit === true;
      syncCredit();
      if (credit.checked) displayName.value = draft.name;
      form.querySelector<HTMLInputElement>('[name="acceptedTerms"]')!.checked = draft.accepted === true;
      validateMessage();
    }
  }
} catch { /* Storage may be disabled. */ }
document.addEventListener('click', event => {
  const link = (event.target as Element)?.closest<HTMLAnchorElement>('a[href^="/contact/?lang="]');
  if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  if (busy) { event.preventDefault(); return; }
  try {
    sessionStorage.setItem(handoff, JSON.stringify({
      to: link.pathname + link.search, until: Date.now() + 30000,
      kind: form.querySelector<HTMLInputElement>('[name="kind"]:checked')?.value,
      email: email.value, message: message.value, name: displayName.value, credit: credit.checked,
      accepted: form.querySelector<HTMLInputElement>('[name="acceptedTerms"]')!.checked,
    }));
  } catch { event.preventDefault(); status.textContent = form.dataset.error!; }
}, true);
