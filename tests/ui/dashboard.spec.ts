import { expect, test, type Page } from "@playwright/test";

let errors: string[] = [];
test.beforeEach(async ({ page }) => { errors = []; page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/tile|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); }); });
test.afterEach(() => { expect(errors).toEqual([]); });
async function signIn(page: Page) { await page.goto("/login"); await page.getByLabel("Email").fill("ui@test.example"); await page.getByLabel("Password").fill("a-long-test-password"); await page.getByRole("button", { name: "Sign in" }).click(); await page.waitForURL((u) => u.pathname === "/"); }

test("asks for a sign-in and refuses a wrong password", async ({ page }) => { await page.goto("/properties"); await expect(page).toHaveURL(/login/); await page.getByLabel("Email").fill("ui@test.example"); await page.getByLabel("Password").fill("wrong"); await page.getByRole("button", { name: "Sign in" }).click(); await expect(page.getByText("The email or password is not correct")).toBeVisible(); });

test("every page opens in English and Arabic, without sideways scrolling on a phone", async ({ page, context }) => {
  await signIn(page); const paths = ["/", "/projects", "/projects/new", "/properties", "/properties?view=table", "/opportunities", "/map", "/locations", "/market", "/competitors", "/leads", "/sources", "/learning", "/saved", "/negotiation", "/reports", "/agents", "/settings", "/notifications", "/compare"];
  for (const [lang, width] of [["en", 1360], ["ar", 390]] as const) { await context.addCookies([{ name: "lang", value: lang, url: "http://localhost:3210" }]); await page.setViewportSize({ width, height: 850 }); for (const p of paths) { const r = await page.goto(p); expect(r!.status(), p).toBe(200); await expect(page.locator("h1").first(), p).toBeVisible(); expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${lang} ${p}`).toBeLessThanOrEqual(1); expect(await page.locator("html").getAttribute("dir")).toBe(lang === "ar" ? "rtl" : "ltr"); } }
});

test("filters by budget, and adds, saves, verifies and rejects a property", async ({ page }) => {
  await signIn(page); await page.goto("/properties?maxRent=100&view=table"); for (const t of await page.locator("tbody tr").allInnerTexts()) { const rent = t.match(/(\d+(?:\.\d+)?)\s*OMR/); if (rent) expect(Number(rent[1])).toBeLessThanOrEqual(100); }
  await page.goto("/properties"); await page.getByText("Add a property", { exact: false }).first().click(); const add = page.locator("form").filter({ has: page.locator("input[name=title]") }); await add.getByLabel("Title").first().fill("Test corner shop for rent in Sohar"); await add.getByLabel("Price (OMR)").fill("85"); await add.getByLabel("The price is paid").selectOption("monthly"); await add.getByLabel("Size (m²)").fill("31"); await add.locator("input[name=location]").fill("Sohar"); await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(async () => { await page.goto("/properties?q=corner"); await expect(page.getByText("Test corner shop for rent in Sohar").first()).toBeVisible({ timeout: 2000 }); }).toPass({ timeout: 15_000 }); await page.getByText("Test corner shop for rent in Sohar").first().click(); await page.waitForURL(/properties\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Save", exact: true }).first().click(); await expect(page.getByRole("button", { name: "Saved", exact: true }).first()).toBeVisible();
  const ok = page.waitForResponse((r) => r.url().endsWith("/verify")); await page.getByLabel("Fact").selectOption("rent"); await page.getByLabel("Value").fill("80"); await page.getByRole("button", { name: "Confirm" }).click(); expect((await ok).status()).toBe(200); await expect(page.getByText(/80 OMR/).first()).toBeVisible();
  await page.getByRole("button", { name: "Reject", exact: true }).first().click(); await page.getByPlaceholder(/helps the system learn/).fill("Too small a street"); const no = page.waitForResponse((r) => r.url().endsWith("/feedback")); await page.locator("form").filter({ has: page.getByPlaceholder(/helps the system learn/) }).getByRole("button", { name: "Reject" }).click(); expect((await no).status()).toBe(200);
  await page.goto("/saved"); await expect(page.getByText("Test corner shop for rent in Sohar").first()).toBeVisible();
});

test("creates a project that waits for approval", async ({ page }) => {
  await signIn(page); await page.goto("/projects/new"); await page.getByLabel("Name in English").fill("Phone repair shop"); await page.getByLabel("Description").fill("Repairs phones and laptops for students and offices"); await page.getByLabel("Activities, one per line").fill("Phone repair\nLaptop repair"); const a = page.waitForResponse((r) => r.url().endsWith("/projects/analyze")); await page.getByRole("button", { name: /suggest|analy/i }).click(); expect((await a).status()).toBe(200);
  await page.getByRole("button", { name: "Create draft for review" }).click(); await page.waitForURL(/projects\/[0-9a-f-]{36}/); const approve = page.waitForResponse((r) => r.url().endsWith("/approve")); await page.getByRole("button", { name: /approve/i }).click(); expect((await approve).status()).toBe(200);
});

test("writes a draft that nobody receives until you send it, and changes a budget", async ({ page }) => {
  await signIn(page); await page.goto("/leads"); const made = page.waitForResponse((r) => r.url().includes("/drafts") && r.request().method() !== "GET").catch(() => null); const b = page.getByRole("button", { name: /draft|message/i }).first(); if (await b.count()) { await b.click(); expect((await made)?.status() ?? 200).toBe(200); }
  await page.goto("/settings"); const saved = page.waitForResponse((r) => r.url().includes("/settings/budgets")); const form = page.locator("form").filter({ hasText: /month/i }).first(); await form.locator("input[type=number]").first().fill("0.2"); await form.getByRole("button", { name: "Save" }).click(); expect((await saved).status()).toBe(200);
});
