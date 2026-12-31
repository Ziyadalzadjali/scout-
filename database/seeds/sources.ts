/**
 * Candidate sources. "Seen" notes come from web searches made on 31 December 2026 while this project was built.
 * None is active: each must pass validation first. "search_api" means adverts are found through a licensed search API,
 * without the site itself being crawled.
 */
type S = { name: string; url: string; category: string; status?: string; method?: string; permission?: string; notes: string; aliases?: string[]; langs?: string[] };
export const SOURCES: S[] = [
  { name: "OpenSooq Oman", url: "https://om.opensooq.com", category: "classified", status: "restricted", method: "search_api", permission: "prohibited", notes: "Seen: has shops-for-rent pages for Oman. Its terms (§1.6 and §6.1(o)) forbid scraping, so the site is never crawled. Adverts are only found through the search API.", langs: ["ar", "en"] },
  { name: "dubizzle Oman", url: "https://www.dubizzle.com.om", category: "classified", method: "search_api", notes: "Seen: 836 commercial rental adverts listed. Terms not reviewed yet.", aliases: ["OLX Oman"], langs: ["ar", "en"] },
  { name: "Bayut Oman", url: "https://www.bayut.om", category: "marketplace", method: "search_api", notes: "Seen: commercial rental pages for Muscat and Barka. Its terms page could not be read, so permission is unknown.", langs: ["ar", "en"] },
  { name: "Aqarum", url: "https://www.aqarum.com", category: "marketplace", method: "search_api", notes: "Seen: has an Oman section.", langs: ["ar", "en"] },
  { name: "OmanWall", url: "https://omanwall.info", category: "classified", method: "search_api", notes: "Seen in search at omanwall.info. Confirm this is the current domain.", langs: ["en"] },
  { name: "Omanista", url: "https://omanista.com", category: "classified", method: "search_api", notes: "Seen: commercial property section.", langs: ["ar"] },
  { name: "Sooq Omani", url: "https://sooqomani.com", category: "classified", method: "search_api", notes: "Seen: rentals category.", langs: ["ar"] },
  { name: "Mourjan Oman", url: "https://www.mourjan.com", category: "classified", method: "search_api", notes: "Seen: Oman rentals page. Covers several countries.", langs: ["ar", "en"] },
  { name: "Oman Real", url: "https://omanreal.com", category: "marketplace", method: "search_api", notes: "Seen: rental listing pages.", langs: ["en"] },
  { name: "Al Khonji Real Estate (AQAR)", url: "https://www.aqar-om.com", category: "agency", method: "search_api", notes: "Seen: shop category page.", langs: ["en"] },
  { name: "Vista Oman", url: "https://vistaoman.com", category: "agency", method: "search_api", notes: "Seen: retail shop category.", langs: ["en"] },
  { name: "Mawa", url: "https://www.mawa.om", category: "marketplace", method: "search_api", notes: "Seen: describes itself as a real estate platform in Oman.", langs: ["ar", "en"] },
  { name: "Makan Realty", url: "https://makanrealty.com", category: "agency", method: "search_api", notes: "Seen in search for small shops in Muscat.", langs: ["en"] },
  { name: "Al Bayan Al Arabic Real Estate", url: "https://www.albayanrealestate.com", category: "agency", method: "search_api", notes: "Seen in search for small shops in Muscat.", langs: ["en"] },
  { name: "Savills Oman", url: "https://search.savills.com/om", category: "agency", method: "search_api", notes: "Seen: retail lettings in Oman. Mostly larger units.", langs: ["en"] },
  { name: "Sablat Oman forum archive", url: "https://www.s-oman.net", category: "social", status: "experimental", method: "none", notes: "Seen: old property threads. Likely outdated; review by hand.", langs: ["ar"] },
  { name: "Madayn (industrial cities)", url: "https://www.madayn.om", category: "industrial_estate", method: "none", notes: "Official operator of the industrial cities. Address not checked yet." },
  { name: "OPAZ industrial estates page", url: "https://opaz.gov.om", category: "government", method: "none", notes: "Seen: page about the Madayn industrial estates." },
  { name: "National Centre for Statistics and Information", url: "https://www.ncsi.gov.om", category: "government", method: "none", notes: "Population and economic data. Address not checked yet." },
  { name: "OpenStreetMap", url: "https://www.openstreetmap.org", category: "geographic", status: "active", method: "official_api", permission: "allowed", notes: "Nearby places come from the public Overpass API (ODbL licence, attribution shown on maps)." },
  { name: "Google Maps", url: "https://www.google.com/maps", category: "geographic", status: "subscription_required", method: "official_api", notes: "Needs a paid Google Places key. Not connected." },
  { name: "Facebook Marketplace", url: "https://www.facebook.com/marketplace", category: "social", status: "authentication_required", method: "manual", permission: "prohibited", notes: "Needs a login. Not collected automatically: add adverts you find with Add property." },
  { name: "Facebook public groups", url: "https://www.facebook.com/groups", category: "social", status: "authentication_required", method: "manual", permission: "prohibited", notes: "Needs a login. Add adverts by hand." },
  { name: "Instagram property accounts", url: "https://www.instagram.com", category: "social", status: "authentication_required", method: "manual", permission: "prohibited", notes: "Needs a login. Add adverts by hand." },
  { name: "Telegram public channels", url: "https://t.me", category: "social", status: "discovered", method: "manual", notes: "Individual channels are registered as they are discovered." },
];
