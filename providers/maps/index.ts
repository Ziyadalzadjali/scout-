import { categorize } from "@/config/poi-categories";
import { env } from "@/lib/env";
import { ProviderError } from "../search";
export type Poi = { externalId: string; category: string; name: string | null; nameAr: string | null; lat: number; lng: number; tags: Record<string, string> };
export interface MapsProvider { name: string; costPerRequest: number; nearby(lat: number, lng: number, radiusM: number): Promise<Poi[]>; findPlace(names: string[]): Promise<{ lat: number; lng: number; sourceUrl: string } | null> }
type El = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

export class Overpass implements MapsProvider {
  name = "openstreetmap"; costPerRequest = 0; private last = 0;
  constructor(private url: string) {}
  private async query(q: string): Promise<El[]> {
    const wait = this.last + 2000 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); this.last = Date.now(); // shared public server: at most one request every 2 s
    const r = await fetch(this.url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json", "user-agent": env().HTTP_USER_AGENT }, body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(70_000) });
    if (!r.ok) throw new ProviderError(`Overpass answered ${r.status}`, r.status, r.status === 429 ? 60_000 : undefined);
    const d = (await r.json()) as { elements?: El[]; remark?: string }; if (d.remark && /error|timed out/i.test(d.remark)) throw new ProviderError(`Overpass: ${d.remark}`, 504); return d.elements ?? [];
  }
  async nearby(lat: number, lng: number, radiusM: number) {
    const a = `(around:${Math.round(radiusM)},${lat.toFixed(5)},${lng.toFixed(5)})`; const keys = ["shop", "office", "craft"].map((k) => `nwr[${k}]${a};`).join("");
    const els = await this.query(`[out:json][timeout:60];(${keys}nwr[amenity~"^(university|college|school|training|language_school|driving_school|music_school|marketplace|cafe|restaurant|fast_food|ice_cream|fuel|bank|clinic|hospital|pharmacy|doctors|dentist|post_office|parking|bus_station)$"]${a};nwr[highway=bus_stop]${a};wr[landuse~"^(industrial|residential)$"]${a};nwr[tourism~"^(hotel|attraction|museum)$"]${a};nwr[leisure~"^(fitness_centre|sports_centre)$"]${a};);out center tags 6000;`);
    return els.flatMap((e): Poi[] => { const la = e.lat ?? e.center?.lat, ln = e.lon ?? e.center?.lon, t = e.tags ?? {}, c = categorize(t); return la == null || ln == null || !c ? [] : [{ externalId: `osm:${e.type}/${e.id}`, category: c, name: t["name:en"] ?? t.name ?? null, nameAr: t["name:ar"] ?? null, lat: la, lng: ln, tags: t }]; });
  }
  async findPlace(names: string[]) {
    const re = names.map((n) => n.replace(/[^\p{L}\p{N}\s-]/gu, "").trim()).filter((n) => n.length > 2).join("|"); if (!re) return null;
    const els = await this.query(`[out:json][timeout:40];area["ISO3166-1"="OM"][admin_level=2]->.o;node[place][~"^name(:en|:ar)?$"~"^(${re})$",i](area.o);out tags center 5;`);
    const hits = els.filter((e) => e.lat != null && e.lon != null); if (!hits.length) return null;
    const spread = Math.max(...hits.map((h) => Math.abs(h.lat! - hits[0].lat!) + Math.abs(h.lon! - hits[0].lon!))); if (spread > 0.1) return null; // several different places share the name: do not guess
    return { lat: hits[0].lat!, lng: hits[0].lon!, sourceUrl: `https://www.openstreetmap.org/${hits[0].type}/${hits[0].id}` };
  }
}
export const mapsProvider = (): MapsProvider | null => (env().MAPS_ENABLED ? new Overpass(env().OVERPASS_URL) : null);
