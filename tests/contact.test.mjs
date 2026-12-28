import { afterEach, expect, mock, spyOn, test } from "bun:test";
import worker from "../feedback/worker/src/index";
import schema from "../site/contact/schema.json";
import { wordCount } from "../site/contact/word-count";

const origin = "https://contact.example";
const body = {
  kind: "bug",
  acceptedTerms: true,
  email: "reply@example.test",
  message: "The audio stopped after a minute.",
  token: "single-use",
};
function fixture(
  verification = {
    success: true,
    hostname: "contact.example",
    action: "contact",
  },
) {
  const send = mock(async () => ({ messageId: "accepted" }));
  const verify = spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json(verification),
  );
  const env = {
    ENVIRONMENT: "staging",
    TURNSTILE_SITE_KEY: "site-key",
    TURNSTILE_SECRET_KEY: "secret",
    CONTACT_FROM_EMAIL: "contact@mail.example.test",
    CONTACT_TO_EMAIL: "owner@example.test",
    CONTACT_EMAIL: { send },
    ASSETS: { fetch: async () => new Response('<header class="top"></header>') },
  };
  const post = (changes = {}, headers = {}) =>
    worker.fetch(
      new Request(origin + "/api/contact", {
        method: "POST",
        headers: { origin, "content-type": "application/json", ...headers },
        body: JSON.stringify({ ...body, ...changes }),
      }),
      env,
    );
  return { send, verify, env, post };
}
afterEach(() => mock.restore());

test("passes only a fixed destination, fixed subject and plain text after action-bound verification", async () => {
  const { send, verify, post, env } = fixture();
  const message = "<b>Plain text</b>\nsecond line";
  expect(await (await post({ message })).json()).toEqual({ sent: true });
  expect(send.mock.calls[0][0]).toEqual({
    from: env.CONTACT_FROM_EMAIL,
    to: env.CONTACT_TO_EMAIL,
    replyTo: body.email,
    subject: "Claude Audio Controls · Bug report",
    text: message + "\n\nPrivate submission. No public credit.",
  });
  expect(verify).toHaveBeenCalledTimes(1);
  expect(verify.mock.calls[0][0]).toBe(
    "https://challenges.cloudflare.com/turnstile/v0/siteverify",
  );
});

test("validates the schema, exact origin, media type and bounded body before contacting providers", async () => {
  const { send, verify, post } = fixture();
  for (const changes of [
    { to: "elsewhere@example.test" },
    { email: "hi@example.test\r\nBcc: other@example.test" },
    { kind: "bcc" },
    { acceptedTerms: undefined },
    { acceptedTerms: false },
    { acceptedTerms: "true" },
    { screenResolution: "1x0" },
    { kind: "message", screenResolution: "1920x1080" },
    { email: "x@bad..domain" },
    { message: " " },
    { token: "" },
    { message: "word ".repeat(2001) },
    { message: "a".repeat(schema.properties.message.maxLength + 1) },
  ]) {
    expect((await post(changes)).status).toBe(400);
  }
  expect((await post({}, { origin: "https://elsewhere.example" })).status).toBe(
    403,
  );
  expect((await post({}, { "content-type": "text/plain" })).status).toBe(415);
  expect((await post({ message: "a".repeat(200000) })).status).toBe(413);
  expect(verify).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});

test("accepts short messages and the inclusive 2,000-word boundary", async () => {
  const { post, verify } = fixture();
  expect((await post({ message: "Hello" })).status).toBe(200);
  verify.mockResolvedValue(
    Response.json({
      success: true,
      hostname: "contact.example",
      action: "contact",
    }),
  );
  expect((await post({ message: "word ".repeat(2000) })).status).toBe(200);
  expect(wordCount("新的建議")).toBeGreaterThan(1);
});

for (const result of [
  { success: false },
  { success: true, action: "feedback", hostname: "contact.example" },
  { success: true, action: "contact", hostname: "another.example" },
]) {
  test(
    "rejects mismatched or failed Turnstile " + JSON.stringify(result),
    async () => {
      const { post, send } = fixture(result);
      expect((await post()).status).toBe(403);
      expect(send).not.toHaveBeenCalled();
    },
  );
}

test("service/config failures do not report submission success or reveal addresses", async () => {
  const { env, post, send, verify } = fixture();
  send.mockRejectedValueOnce(Error("provider details"));
  let response = await post();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "unavailable" });
  verify.mockRejectedValueOnce(Error("network"));
  expect((await post()).status).toBe(503);
  delete env.CONTACT_TO_EMAIL;
  expect((await post()).status).toBe(503);
  expect(send).toHaveBeenCalledTimes(1);
});

test("contact page is private, accessible and contains only the public widget key", async () => {
  const { env } = fixture();
  const response = await worker.fetch(new Request(origin + "/contact/"), env);
  const html = await response.text();
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("content-security-policy")).toContain(
    "form-action 'self'",
  );
  for (const part of [
    "site-key",
    "contact-form.schema.json",
    'type="email"',
    'aria-live="polite"',
    "2,000 words",
  ])
    expect(html).toContain(part);
  expect(html).not.toContain(env.CONTACT_TO_EMAIL);
  expect(html).not.toContain(env.TURNSTILE_SECRET_KEY);
  expect(
    (await worker.fetch(new Request(origin + "/api/contact"), env)).status,
  ).toBe(405);
  expect(
    await (
      await worker.fetch(
        new Request(origin + "/contact", { method: "HEAD" }),
        env,
      )
    ).text(),
  ).toBe("");
  delete env.CONTACT_FROM_EMAIL;
  expect(
    await (await worker.fetch(new Request(origin + "/contact/"), env)).text(),
  ).toContain("temporarily unavailable");
});

test("public credit is opt-in, independent of permission to reply", async () => {
  const {post, send} = fixture();
  expect((await post({publicCredit:true,displayName:'  Sky  '})).status).toBe(200);
  expect(send.mock.calls[0][0].text).toContain('Public credit permitted only as: Sky');
  expect(send.mock.calls[0][0].text).not.toContain(body.email);
  expect(send.mock.calls[0][0].replyTo).toBe(body.email);
});
test("withdrawing consent ignores stale names", async () => {
  const {post, send} = fixture();
  expect((await post({publicCredit:false,displayName:'unused'})).status).toBe(200);
  expect(send.mock.calls[0][0].text).not.toContain('unused');
  expect(send.mock.calls[0][0].text).toContain('No public credit');
});
test("reject missing, unsafe or ineligible credit before sending", async () => {
  const {post, send} = fixture();
  for (const change of [{}, {displayName:' '}, {displayName:body.email}, {displayName:'No\\nheader'.replace('\\n','\n')},
      {displayName:'x'.repeat(65)}, {kind:'message',displayName:'Test'}, {publicCredit:'true'}]) {
    expect((await post({publicCredit:true,...change})).status).toBe(400);
  }
  expect(send).not.toHaveBeenCalled();
});

test('contact privacy, credit and screen fields exist for every supported language', async () => {
  const labels = (await import('../site/contact/copy.json')).default;
  const locales = (await import('../feedback/worker/src/locales.generated.json')).default;
  expect(Object.keys(labels).sort()).toEqual(Object.keys(locales).sort());
  for (const [code, copy] of Object.entries(labels)) {
    const response = await worker.fetch(new Request(origin+'/contact/?lang='+code), {ASSETS:{fetch:async()=>new Response('<header></header>')}});
    const html = await response.text();
    expect(html).toContain('lang="'+code+'"');
    expect(html).toContain(copy.credit);
    expect(html).toContain(copy.reply);
    expect(html).toContain('name="publicCredit">');
    expect(html).not.toContain('undefined');
  }
});

test('production without email offers feedback without forwarding private parameters', async () => {
  const { env } = fixture();
  env.ENVIRONMENT = 'production';
  delete env.CONTACT_TO_EMAIL;
  for (const method of ['GET', 'HEAD']) {
    const response = await worker.fetch(new Request(origin + '/contact/?lang=ar&message=private', { method }), env);
    expect(response.status).toBe(302);
    const target = response.headers.get('location');
    expect(target).toBe('/feedback?source=installed&lang=ar');
    if (method === 'GET') {
      const shell = { header: '', footer: '', areas: {} };
      const page = await worker.fetch(new Request(origin + target), {
        ...env, ASSETS: { fetch: async () => Response.json(shell) },
      });
      const html = await page.text();
      expect(html).toContain('"source":"installed"');
      expect(html).not.toContain('"source":"uninstall"');
    }
    expect(response.headers.get('cache-control')).toBe('no-store');
  }
});
