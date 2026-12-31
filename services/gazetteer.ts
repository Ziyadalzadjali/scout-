import { fold } from "@/lib/text";
export type Place = { id: string; level: "area" | "wilayat" | "governorate"; names: string[]; governorateId: string; wilayatId: string | null; lat: number | null; lng: number | null };
export type PlaceMatch = { governorateId: string; wilayatId: string | null; areaId: string | null; lat: number | null; lng: number | null; accuracy: "neighborhood" | "wilayat" | "none"; matched: string } | null;
const RANK = { area: 3, wilayat: 2, governorate: 1 };
/** Matches known place names in folded text. Arabic prefixes (و ب ل ف) are allowed; Latin names need word boundaries. */
export function makeMatcher(places: Place[]) {
  const index = places.flatMap((p) => [...new Set(p.names.map(fold))].filter((n) => n.length >= 3).map((n) => ({ p, n, re: new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:[وبلف])?${n.replace(/\./g, "\\.")}(?=$|[^\\p{L}\\p{N}])`, "u") })));
  return (foldedText: string): PlaceMatch => {
    const hits = index.filter((x) => foldedText.includes(x.n) && x.re.test(foldedText)); if (!hits.length) return null;
    const govs = new Set(hits.filter((h) => h.p.level === "governorate").map((h) => h.p.governorateId));
    // A more specific place wins; if a governorate is also named, prefer places inside it; then the longest name.
    hits.sort((a, b) => RANK[b.p.level] - RANK[a.p.level] || Number(govs.has(b.p.governorateId)) - Number(govs.has(a.p.governorateId)) || b.n.length - a.n.length);
    const best = hits[0]; const rivals = hits.filter((h) => h.p.level === best.p.level && h.p.id !== best.p.id && h.n === best.n && h.p.governorateId !== best.p.governorateId);
    if (rivals.length && !govs.has(best.p.governorateId)) return null; // same name in two governorates: do not guess
    // "Muscat", "Al Buraimi" etc. name both a governorate and a wilayat; the text alone cannot tell which.
    if (best.p.level === "wilayat" && govs.has(best.p.governorateId) && hits.some((h) => h.p.level === "governorate" && h.n === best.n)) return { governorateId: best.p.governorateId, wilayatId: null, areaId: null, lat: null, lng: null, accuracy: "none", matched: best.n };
    const p = best.p;
    return { governorateId: p.governorateId, wilayatId: p.level === "wilayat" ? p.id : p.wilayatId, areaId: p.level === "area" ? p.id : null, lat: p.lat, lng: p.lng, accuracy: p.lat == null || p.level === "governorate" ? "none" : p.level === "area" ? "neighborhood" : "wilayat", matched: best.n };
  };
}
