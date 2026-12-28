import { feedbackLocale } from './page';
import locales from './locales.generated.json';
import screen from './screen-labels.json';
import { directionForLocale } from '../../../src/shared/i18n/direction';
import copy from '../../../site/contact/copy.json';
import nav from '../../../site/navigation-copy.json';
import questions from '../../../site/feedback-questions.json';
import schema from "../../../site/contact/schema.json";
import { contactConfigured, type ContactEnv } from "./contact";

export async function contactPage(request: Request, env: ContactEnv) {
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
    "Content-Security-Policy":
      "default-src 'none'; script-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com; img-src 'self' data:; style-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  };
  if (!["GET", "HEAD"].includes(request.method))
    return new Response(null, {
      status: 405,
      headers: { ...headers, Allow: "GET, HEAD" },
    });
  const lang = feedbackLocale(new URL(request.url)), en = lang === 'en';
  // Do not collect a reply address when mail delivery is unavailable.
  if (env.ENVIRONMENT === 'production' && !contactConfigured(env)) {
    return new Response(null, {
      status: 302,
      headers: { ...headers, Location: '/feedback?source=installed&lang=' + encodeURIComponent(lang) },
    });
  }
  if (request.method === "HEAD") return new Response(null, { headers });
  const t = copy[lang], c = locales[lang], title = nav[lang].contact;
  const base = en ? '/' : '/' + lang + '/';
  const asset = await env.ASSETS.fetch(new URL('/assets/contact-header' + (en ? '' : '-' + lang) + '.txt', request.url));
  if (!asset.ok) return new Response("Contact is temporarily unavailable.", { status: 503, headers });
  const header = await asset.text();
  const key =
    contactConfigured(env) && /^[\w-]+$/.test(env.TURNSTILE_SITE_KEY)
      ? env.TURNSTILE_SITE_KEY
      : "";
  const props = schema.properties;
  const topics: Record<string, string> = {
    message: en ? "Message" : t.message,
    suggestion: en ? "Suggestion" : c.feedbackSuggestion,
    bug: en ? "Bug report" : c.feedbackBug,
  };
  const form = `<!doctype html><html lang="${lang}" dir="${directionForLocale(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · Claude Audio Controls</title><link rel="icon" href="/assets/icon.png"><link rel="stylesheet" href="/assets/site.css"><link rel="stylesheet" href="/assets/contact.css"><link rel="describedby" type="application/schema+json" href="/assets/contact-form.schema.json"><script type="module" src="/assets/site.js"></script><script type="module" src="/assets/contact.js"></script></head>
<body class="contact-page">${header}
<main class="contact-main"><h1>${en ? 'Contact the developer' : title}</h1><p>${en ? 'Share a suggestion, report a bug, or tell me about your experience with Claude Audio Controls.' : nav[lang].issueDescription}</p>
<form id="contact-form" action="/api/contact" method="post" data-sitekey="${key}" data-error="${c.feedbackError}" data-words="${t.words}" data-sending="${c.sending}" data-base="${base}">
<fieldset><legend>${en ? 'What would you like to send?' : title}</legend><div class="topics">${props.kind.enum.map((kind, i) => `<label><input type="radio" name="kind" value="${kind}" ${i === 0 ? "checked" : ""} required><span>${topics[kind]}</span></label>`).join("")}</div></fieldset>
<label for="contact-email">${t.email}</label><input id="contact-email" name="email" type="email" autocomplete="email" required maxlength="${props.email.maxLength}" aria-describedby="email-note email-error"><small id="email-note">${t.reply}</small><small id="email-error" aria-live="polite"></small>
<label for="contact-message">${t.message}</label><textarea id="contact-message" name="message" rows="9" required maxlength="${props.message.maxLength}" aria-describedby="message-note word-count"></textarea>
<div class="message-meta"><small id="message-note">${en ? 'Please leave out private chats, passwords, and account details.' : c.privacy}</small><small id="word-count">0 / ${props.message["x-maxWords"].toLocaleString(lang)} ${t.words}</small></div>
<label class="contact-agreement"><input type="checkbox" name="acceptedTerms" required><span>${en ? 'I have read the' : questions[lang].agree} <a href="${base}#privacy" target="_blank" rel="noreferrer">${en ? 'privacy notice' : c.privacy}</a></span></label>
<div id="credit-options" hidden>
<small>${screen[lang]} <bdi id="contact-size"></bdi></small>
<label class="contact-agreement"><input type="checkbox" name="publicCredit"><span>${t.credit}</span></label>
<label id="display-label" hidden>${t.name}<input type="text" name="displayName" disabled maxlength="64" autocomplete="off" pattern="[^@]+" placeholder="${t.name}"></label>
</div>
<div id="verification"></div><noscript>JavaScript · Cloudflare Turnstile</noscript>
<p id="form-status" role="status" aria-live="polite">${key ? "" : en ? "The contact form is temporarily unavailable." : c.feedbackError}</p>
<button type="submit" disabled>${en ? 'Send message' : c.send}</button></form></main><footer><nav class="links" aria-label="Footer"><a href="${base}">${nav[lang].overview}</a><a href="/contact/?lang=${lang}" aria-current="page">${title}</a><a href="${base}#privacy">${c.privacy}</a></nav></footer></body></html>`;
  return new Response(form, { headers });
}
