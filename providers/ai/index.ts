import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { env } from "@/lib/env";
import { ProviderError } from "../search";

export type Tier = "fast" | "smart";
export type AiRequest<T> = { tier: Tier; system: string; prompt: string; schema: z.ZodType<T>; maxTokens?: number };
export type AiReply<T> = { data: T; model: string; inputTokens: number; outputTokens: number; costUsd: number };
export interface AiProvider { name: string; model(t: Tier): string; estimate(t: Tier, chars: number, maxTokens: number): number; generate<T>(r: AiRequest<T>): Promise<AiReply<T>> }
type Price = [input: number, output: number];
/** "in,out" USD per million tokens. Required for providers whose prices we do not know, so spending is never uncounted. */
const parsePrice = (s: string | undefined): Price | null => { const p = s?.split(",").map(Number); return p?.length === 2 && p.every((n) => Number.isFinite(n) && n >= 0) ? [p[0], p[1]] : null; };
const cost = (p: Price, i: number, o: number) => (i * p[0] + o * p[1]) / 1e6;
abstract class Base { constructor(protected models: Record<Tier, string>, protected prices: Record<Tier, Price>) {} model(t: Tier) { return this.models[t]; } estimate(t: Tier, chars: number, max: number) { return cost(this.prices[t], Math.ceil(chars / 2), max); } }

export class AnthropicAi extends Base implements AiProvider {
  name = "anthropic"; private client: Anthropic;
  constructor(key: string, m: Record<Tier, string>, p: Record<Tier, Price>) { super(m, p); this.client = new Anthropic({ apiKey: key, timeout: 90_000, maxRetries: 1 }); }
  async generate<T>(r: AiRequest<T>): Promise<AiReply<T>> {
    const model = this.model(r.tier); const m = await this.client.messages.parse({ model, max_tokens: r.maxTokens ?? 4000, system: r.system, messages: [{ role: "user", content: r.prompt }], output_config: { effort: r.tier === "fast" ? "low" : "medium", format: zodOutputFormat(r.schema) } });
    if (m.stop_reason !== "end_turn" || m.parsed_output == null) throw new ProviderError(`No usable AI output: ${m.stop_reason}`);
    return { data: r.schema.parse(m.parsed_output), model, inputTokens: m.usage.input_tokens, outputTokens: m.usage.output_tokens, costUsd: cost(this.prices[r.tier], m.usage.input_tokens, m.usage.output_tokens) };
  }
}
/** OpenAI, OpenRouter and local servers all accept the chat completions format. */
export class OpenAiCompatible extends Base implements AiProvider {
  constructor(public name: string, private base: string, private key: string | undefined, m: Record<Tier, string>, p: Record<Tier, Price>) { super(m, p); }
  async generate<T>(r: AiRequest<T>): Promise<AiReply<T>> {
    const model = this.model(r.tier); const res = await fetch(`${this.base}/chat/completions`, { method: "POST", signal: AbortSignal.timeout(120_000), headers: { "content-type": "application/json", ...(this.key ? { authorization: `Bearer ${this.key}` } : {}) },
      body: JSON.stringify({ model, [this.name === "openai" ? "max_completion_tokens" : "max_tokens"]: r.maxTokens ?? 4000, messages: [{ role: "system", content: r.system }, { role: "user", content: r.prompt }], response_format: { type: "json_schema", json_schema: { name: "result", strict: true, schema: z.toJSONSchema(r.schema) } } }) });
    if (!res.ok) throw new ProviderError(`${this.name} answered ${res.status}`, res.status); const d = (await res.json()) as any;
    const i = d.usage?.prompt_tokens ?? 0, o = d.usage?.completion_tokens ?? 0; return { data: r.schema.parse(JSON.parse(d.choices?.[0]?.message?.content ?? "null")), model, inputTokens: i, outputTokens: o, costUsd: cost(this.prices[r.tier], i, o) };
  }
}
export function aiProvider(): { provider: AiProvider | null; reason: string | null } {
  const e = env(); const want = e.AI_PROVIDER; const none = (reason: string) => ({ provider: null, reason }); if (want === "none") return none("AI is switched off");
  const pf = parsePrice(e.AI_PRICE_FAST), ps = parsePrice(e.AI_PRICE_SMART);
  if ((want === "auto" || want === "anthropic") && e.ANTHROPIC_API_KEY) return { reason: null, provider: new AnthropicAi(e.ANTHROPIC_API_KEY, { fast: e.AI_MODEL_FAST ?? "claude-haiku-5-5", smart: e.AI_MODEL_SMART ?? "claude-opus-5-6" }, { fast: pf ?? [0.1, 0.5], smart: ps ?? [4, 20] }) };
  const pick = want !== "auto" ? want : e.OPENAI_API_KEY ? "openai" : e.OPENROUTER_API_KEY ? "openrouter" : null; if (!pick || pick === "anthropic") return none("No AI key is set");
  const spec = { openai: ["https://api.openai.com/v1", e.OPENAI_API_KEY], openrouter: ["https://openrouter.ai/api/v1", e.OPENROUTER_API_KEY], local: [e.LOCAL_AI_BASE_URL, undefined] }[pick]; const [base, key] = spec;
  if (!base || (pick !== "local" && !key)) return none(`${pick} is selected but not configured`); if (!e.AI_MODEL_FAST || !e.AI_MODEL_SMART) return none(`Set AI_MODEL_FAST and AI_MODEL_SMART for ${pick}`);
  if (pick !== "local" && (!pf || !ps)) return none(`Set AI_PRICE_FAST and AI_PRICE_SMART for ${pick}, so spending can be limited`);
  return { reason: null, provider: new OpenAiCompatible(pick, base, key, { fast: e.AI_MODEL_FAST, smart: e.AI_MODEL_SMART }, { fast: pf ?? [0, 0], smart: ps ?? [0, 0] }) };
}
