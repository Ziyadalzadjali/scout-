import { defineConfig } from "@playwright/test";
/** Runs against a demo database that tests/ui/setup.ts creates. Set CHROME_PATH to use an installed Chrome. */
const url = process.env.UI_DATABASE_URL ?? "postgresql://scout:scout_dev@localhost:5432/scout_ui_test"; process.env.UI_DATABASE_URL = url;
const env = { DATABASE_URL: url, SCOUT_DEMO_MODE: "true", INTERNAL_API_TOKEN: "ui-test-token-ui-test-token-ui-test-01", APP_URL: "http://localhost:3210", SEARCH_PROVIDER: "none", AI_PROVIDER: "none" };
export default defineConfig({ testDir: "tests/ui", workers: 1, timeout: 45_000, reporter: "list", use: { baseURL: "http://localhost:3210", viewport: { width: 1360, height: 900 }, launchOptions: { executablePath: process.env.CHROME_PATH || undefined }, trace: "retain-on-failure" },
  webServer: { command: "npx tsx tests/ui/setup.ts && npx next start -p 3210", url: "http://localhost:3210/api/health", timeout: 90_000, env, reuseExistingServer: false } });
