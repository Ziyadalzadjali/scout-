import { trigramSimilarity } from "@/lib/text";
export type DedupeItem = { title: string; description?: string | null; phone: string | null; monthlyRentOmr: number | null; originalPrice: number | null; areaSqm: number | null; wilayatId: string | null; areaId: string | null; propertyType: string | null; lat?: number | null; lng?: number | null; coordAccuracy?: string };
export function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h));
}
/**
 * Compares two adverts from different URLs. "same" needs a shared phone or exact coordinates plus agreeing facts.
 * Similar wording alone is never enough: agencies reuse one text for many different units.
 */
export function compareListings(a: DedupeItem, b: DedupeItem): { score: number; verdict: "same" | "possible" | "different"; reasons: string[] } {
  const reasons: string[] = []; let s = 0;
  const conflict = (x: unknown, y: unknown) => x != null && y != null && x !== y;
  if (conflict(a.wilayatId, b.wilayatId)) return { score: 0, verdict: "different", reasons: ["Different wilayat"] };
  if (a.areaSqm && b.areaSqm && Math.abs(a.areaSqm - b.areaSqm) / Math.max(a.areaSqm, b.areaSqm) > 0.12) return { score: 0, verdict: "different", reasons: ["Different size"] };
  const phone = !!a.phone && a.phone === b.phone; if (phone) { s += 0.3; reasons.push("Same phone number"); }
  const rentA = a.monthlyRentOmr ?? a.originalPrice, rentB = b.monthlyRentOmr ?? b.originalPrice; const rent = rentA != null && rentA === rentB; if (rent) { s += 0.15; reasons.push("Same price"); }
  const area = a.areaSqm != null && b.areaSqm != null; if (area) { s += 0.15; reasons.push("Same size"); }
  if (a.areaId && a.areaId === b.areaId) { s += 0.1; reasons.push("Same neighborhood"); }
  const title = trigramSimilarity(a.title, b.title); s += title * 0.2; if (title > 0.6) reasons.push("Similar title");
  if (a.description && b.description) { const d = trigramSimilarity(a.description.slice(0, 600), b.description.slice(0, 600)); s += d * 0.15; if (d > 0.6) reasons.push("Similar description"); }
  const exact = a.coordAccuracy === "exact" && b.coordAccuracy === "exact" && a.lat != null && b.lat != null && a.lng != null && b.lng != null && haversineM({ lat: a.lat, lng: a.lng }, { lat: b.lat, lng: b.lng }) < 30; if (exact) { s += 0.25; reasons.push("Same map position"); }
  s = Math.min(1, s);
  const typeClash = conflict(a.propertyType, b.propertyType);
  const verdict = s >= 0.75 && (phone || exact) && rent && area && !typeClash ? "same" : s >= 0.5 ? "possible" : "different";
  return { score: Math.round(s * 100) / 100, verdict, reasons };
}
