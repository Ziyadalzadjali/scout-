import path from "node:path";
import { defineConfig } from "vitest/config";

const db = process.env.TEST_DATABASE_URL ?? "postgresql://scout:scout_dev@localhost:5432/scout_test";
if (!/test/.test(new URL(db).pathname)) throw new Error("TEST_DATABASE_URL must point to a database with 'test' in its name, because the tests empty it.");
export default defineConfig({
  resolve: { alias: { "@": path.resolve("."), "server-only": path.resolve("tests/helpers/empty.ts") } },
  test: { include: ["tests/{unit,integration,end-to-end}/**/*.test.ts"], fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000,
    env: { DATABASE_URL: db, SCOUT_DEMO_MODE: "false", INTERNAL_API_TOKEN: "test-token-test-token-test-token-0001", APP_URL: "http://localhost:3000", SEARCH_PROVIDER: "none", AI_PROVIDER: "none", MAPS_ENABLED: "false" } },
});
