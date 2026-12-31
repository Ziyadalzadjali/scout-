import { defineConfig } from "drizzle-kit";
// Only used to draft a migration after changing lib/db/schema.ts:  npx drizzle-kit@0.31 generate
export default defineConfig({ dialect: "postgresql", schema: "./lib/db/schema.ts", out: "./database/drafts" });
