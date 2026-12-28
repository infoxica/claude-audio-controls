import { capturePage } from '../../scripts/capture-page.mjs';
import { test, expect } from "@playwright/test";
import { Miniflare } from "miniflare";
import { execFileSync } from "node:child_process";
import { mkdir, copyFile, readFile } from "node:fs/promises";

let runtime, origin;
test.beforeAll(async () => {
  const directory = "build/contact-browser-fixture";
  await mkdir(directory + "/assets", { recursive: true });
  for (const asset of [
    "site.css",
    "site.js",
    "contact-header.txt",
    "contact-header-ar.txt",
    "feedback.js",
    "icon.png",
    "contact.js",
    "contact.css",
    "contact-form.schema.json",
  ]) {
    await copyFile("site-dist/assets/" + asset, directory + "/assets/" + asset);
  }
  await mkdir(directory+'/assets/feedback', {recursive:true});
  for (const lang of ['en','ar']) await copyFile('site-dist/assets/feedback/'+lang+'.json',directory+'/assets/feedback/'+lang+'.json');
  execFileSync("bun", [
    "build",
    "feedback/worker/src/index.ts",
    "--target=browser",
    "--outfile=build/contact-browser-worker.mjs",
  ]);
  runtime = new Miniflare({
    modules: [
      {
        type: "ESModule",
        path: "index.mjs",
        contents: `import worker from './worker.mjs'; export default {fetch(req,env){return worker.fetch(req,{...env,CONTACT_EMAIL:{async send(){return {messageId:'test'}}}})}}`,
      },
      {
        type: "ESModule",
        path: "worker.mjs",
        contents: await readFile("build/contact-browser-worker.mjs", "utf8"),
      },
    ],
    compatibilityDate: "2026-07-30",
    assets: {
      directory,
      binding: "ASSETS",
      routerConfig: {
        has_user_worker: true,
        static_routing: { user_worker: ["/*", "!/assets/*"] },
      },
    },
    bindings: {
      ENVIRONMENT: "local",
      TURNSTILE_SITE_KEY: "test",
      TURNSTILE_SECRET_KEY: "test",
      CONTACT_FROM_EMAIL: "contact@example.test",
      CONTACT_TO_EMAIL: "owner@example.test",
    },
    outboundService: async (req) =>
      Response.json({
        success: (await req.formData()).get("response") === "valid",
      }),
  });
  origin = (await runtime.ready).origin;
});
test.afterAll(async () => {
  await runtime?.dispose();
});

test("contact form fits a phone and preserves the draft across failed verification", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.route("https://challenges.cloudflare.com/**", (r) =>
    r.fulfill({
      contentType: "application/javascript",
      body: `window.turnstile={render(el,options){window.options=options;options.callback('expired');return 'widget'},reset(){window.options.callback('valid')}}`,
    }),
  );
  await page.goto(origin + "/contact/");
  await expect(
    page.getByRole("heading", { name: "Contact the developer" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.locator('.mobile-navigation button').click();
  await expect(page.locator('a.navigation-item[aria-current="page"]')).toHaveText('Contact');
  await page.keyboard.press('Escape');
  await page.locator('#theme-toggle').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  await page.getByLabel('Your email', {exact:true}).fill('bad@localhost');
  await page.locator('textarea').focus();
  await expect(page.locator('#email-error')).toContainText('complete email');
  await page.getByLabel("Suggestion", { exact: true }).check();
  await page
    .getByLabel("Your email", { exact: true })
    .fill("visitor@example.test");
  const message = page.getByLabel("Your message", { exact: true });
  await message.fill("one ".repeat(2001));
  await expect(message).toHaveAttribute("aria-invalid", "true");
  await message.fill("Please add a setting.");
  await expect(page.locator("#screen-note, #contact-terms")).toHaveCount(0);
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.locator('input[name="acceptedTerms"]')).toBeFocused();
  const opt = page.locator('[name="publicCredit"]');
  await expect(opt).not.toBeChecked();
  await opt.check();
  await page.locator('[name="displayName"]').fill('Sky');
  await opt.uncheck();
  await expect(page.locator('[name="displayName"]')).toHaveValue('');
  await page.locator('[name="acceptedTerms"]').check();
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByRole("status")).toContainText("verify again");
  await expect(message).toHaveValue("Please add a setting.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page).toHaveURL(origin + "/#support");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(origin + "/contact/");
  await expect(page.locator(".contact-header[aria-current=page]")).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await capturePage(page, {
    path: "build/contact-page-preview.png",
    fullPage: true,
  });
});

test('language switch preserves a private draft and opt-in across an RTL contact page', async ({page}) => {
  await page.route('https://challenges.cloudflare.com/**', r=>r.abort());
  await page.setViewportSize({width:360,height:780});
  await page.goto(origin + '/contact/');
  await page.getByLabel('Bug report',{exact:true}).check();
  await page.locator('textarea').fill('Private example');
  await page.locator('[name=email]').fill('visitor@example.test');
  await page.locator('[name=publicCredit]').check();
  await page.locator('[name=displayName]').fill('Sky');
  await page.locator('.mobile-languages button').first().click();
  await page.locator('.language-dialog [lang=ar]').click();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('[name=email]')).toHaveValue('visitor@example.test');
  await expect(page.locator('textarea')).toHaveValue('Private example');
  await expect(page.locator('[name=publicCredit]')).toBeChecked();
  await expect(page.locator('[name=displayName]')).toHaveValue('Sky');
  expect(await page.evaluate(()=>sessionStorage.getItem('contact:language-draft'))).toBeNull();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(page.url()).toBe(origin+'/contact/?lang=ar');
});

for (const source of ['installed','uninstall']) test(source+' feedback carries draft and issue area through language changes and retries once', async ({page})=>{
  await page.setViewportSize({width:360,height:780});
  await page.route('https://challenges.cloudflare.com/**', route=>route.fulfill({contentType:'application/javascript',
    body:"window.turnstile={render(el,o){o.callback('test');return 'widget'},remove(){},reset(){}}"}));
  const submissions = [];
  await page.route('**/api/feedback', route=>{
    const body=route.request().postDataJSON();
    submissions.push(body);
    return route.fulfill({status:submissions.length===1?503:200,json:{saved:true,id:body.id}});
  });
  await page.goto(origin+'/feedback?source='+source+'&version=1.1.0&lang=en');
  const reason=source==='installed'?'bug':'broken';
  await page.locator('input[value="'+reason+'"]').check();
  await page.locator('#area').selectOption('stops-early');
  await page.locator('#note').fill('Ends early');
  await page.locator('#agreement').check();
  await page.locator('.mobile-languages button').first().click();
  await page.locator('.language-dialog [lang=ar]').click();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await expect(page.locator('#area')).toHaveValue('stops-early');
  await expect(page.locator('#note')).toHaveValue('Ends early');
  expect(submissions).toHaveLength(0);
  await page.locator('#send').click();
  await expect(page.locator('#error')).not.toBeEmpty();
  await page.locator('#send').click();
  await expect(page).toHaveURL(origin+'/ar/#support');
  expect(submissions).toHaveLength(2);
  expect(submissions[1]).toMatchObject({source,reason,area:'stops-early',locale:'ar',version:'1.1.0',id:submissions[0].id});
  expect(submissions[1].screenResolution).toMatch(/^\d+x\d+$/);
});
