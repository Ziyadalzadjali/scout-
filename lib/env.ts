import { z } from "zod";

const bool = z.enum(["true", "false"]).default("false").transform((v) => v === "true");
const opt = z.string().optional().transform((v) => (v?.trim() ? v.trim() : undefined));
const schema = z.object({
  DATABASE_URL: z.string().default("postgresql://scout:scout_dev@localhost:5432/scout"),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(8),
  APP_URL: z.string().url().default("http://localhost:3000"),
  INTERNAL_API_TOKEN: opt,
  N8N_WEBHOOK_BASE: opt, N8N_WEBHOOK_TOKEN: opt,
  SCOUT_DEMO_MODE: bool,
  TRUST_PROXY: bool,
  SEARCH_PROVIDER: z.enum(["auto", "brave", "tavily", "none"]).default("auto"),
  BRAVE_SEARCH_API_KEY: opt, TAVILY_API_KEY: opt,
  AI_PROVIDER: z.enum(["auto", "anthropic", "openai", "openrouter", "local", "none"]).default("auto"),
  ANTHROPIC_API_KEY: opt, OPENAI_API_KEY: opt, OPENROUTER_API_KEY: opt,
  AI_MODEL_FAST: opt, AI_MODEL_SMART: opt,
  AI_PRICE_FAST: opt, AI_PRICE_SMART: opt,
  LOCAL_AI_BASE_URL: opt,
  OVERPASS_URL: z.string().url().default("https://overpass-api.de/api/interpreter"),
  MAPS_ENABLED: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  GOOGLE_PLACES_API_KEY: opt,
  HTTP_USER_AGENT: z.string().default("PropertyScoutBot/0.1 (commercial property research; respects robots.txt)"),
  NEXT_PUBLIC_MAP_TILE_URL: z.string().default("https://tile.openstreetmap.org/{z}/{x}/{y}.png"),
});
let cached: z.infer<typeof schema> | null = null;
export function env() {
  if (!cached) {
    const r = schema.safeParse(process.env);
    if (!r.success) throw new Error("Invalid environment: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    cached = r.data;
  }
  return cached;
}
