import type { Db } from "@/lib/db/client"; import { schema as s } from "@/lib/db/client";
import { makeMatcher, type Place } from "./gazetteer";
export async function loadMatcher(db: Db) {
  const [g, w, a] = await Promise.all([db.select().from(s.governorates), db.select().from(s.wilayats), db.select().from(s.geographicAreas)]);
  const places: Place[] = [...g.map((x): Place => ({ id: x.id, level: "governorate", names: [x.nameEn, x.nameAr, ...x.altNames], governorateId: x.id, wilayatId: null, lat: null, lng: null })), ...w.map((x): Place => ({ id: x.id, level: "wilayat", names: [x.nameEn, x.nameAr, ...x.altNames], governorateId: x.governorateId, wilayatId: x.id, lat: x.lat, lng: x.lng })),
    ...a.filter((x) => x.kind !== "major_road").map((x): Place => ({ id: x.id, level: "area", names: [x.nameEn, x.nameAr ?? "", ...x.altNames].filter(Boolean), governorateId: x.governorateId, wilayatId: x.wilayatId, lat: x.lat, lng: x.lng }))];
  return makeMatcher(places);
}
/** "عمان" can also mean Amman in Jordan, so Arabic text needs the Sultanate, a rial price or an Omani place. */
export const mentionsOman = (text: string, domain: string) => /\bomani?\b|\bomr\b|سلطنة عمان|سلطنه عمان|ريال عماني|ر\.ع/i.test(text) || /(^om\.|\.om$)/.test(domain);
export const foreignMarket = (text: string) => /\b(aed|dirhams?|sar|jod|kwd|bhd|qar|egp|dubai|abu dhabi|sharjah|riyadh|jeddah|amman|doha|kuwait|bahrain|cairo)\b|درهم|دينار|ريال سعودي|ريال قطري|دبي|الشارقة|الرياض|الأردن/i.test(text);
