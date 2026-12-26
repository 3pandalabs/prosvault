// E2 "describe your problem" intake. A deterministic keyword classifier maps a
// free-text problem description to the most likely service categories and drafts a
// request title. No external LLM: it's a transparent, zero-cost, offline-testable
// scorer over the seeded categories (lib has no DB/env deps so it unit-tests clean).

export interface CatRef {
  id: string;
  slug: string;
  name: string;
}

// Curated keyword cues per seeded category slug (see db/seed.ts). Each is matched
// as a whole word/phrase; a hit adds to that category's score. The category's own
// name tokens are always added on top, so an unlisted category still self-matches.
const CATEGORY_KEYWORDS: Record<string, string[]> = {
  plumbing: ["plumber", "plumbing", "tap", "faucet", "leak", "leaking", "pipe", "drain", "clogged", "toilet", "flush", "geyser", "water heater", "sink", "sewage", "blockage"],
  electrical: ["electrician", "electrical", "wiring", "switch", "socket", "short circuit", "fuse", "mcb", "fan", "light", "power", "inverter", "fitting", "spark"],
  "home-cleaning": ["cleaning", "cleaner", "deep clean", "housekeeping", "maid", "sofa clean", "bathroom clean", "dusting", "mopping", "sanitize", "sanitization"],
  painting: ["paint", "painter", "painting", "whitewash", "distemper", "wall color", "putty", "primer"],
  carpentry: ["carpenter", "carpentry", "wood", "furniture", "door", "cabinet", "wardrobe", "hinge", "drawer", "table", "shelf"],
  "pest-control": ["pest", "pest control", "cockroach", "termite", "bed bug", "bedbug", "mosquito", "rodent", "rat", "ant", "fumigation"],
  "appliance-repair": ["appliance", "washing machine", "refrigerator", "fridge", "microwave", "oven", "dishwasher", "tv repair", "chimney"],
  "ac-service": ["ac", "air conditioner", "air conditioning", "ac service", "ac repair", "cooling", "gas refill", "split ac", "window ac"],
  "home-renovation": ["renovation", "remodel", "remodeling", "interior", "construction", "tiling", "false ceiling", "civil work", "masonry", "flooring"],
  gardening: ["garden", "gardening", "landscaping", "lawn", "plants", "mowing", "hedge", "weeding", "tree trimming"],
  accounting: ["accounting", "accountant", "ca", "chartered accountant", "bookkeeping", "tax", "gst", "itr", "audit", "payroll", "tds"],
  legal: ["legal", "lawyer", "advocate", "attorney", "contract", "agreement", "notary", "divorce", "property dispute", "will", "registration"],
  "web-development": ["website", "web", "app", "application", "developer", "software", "api", "backend", "frontend", "ecommerce", "wordpress", "landing page"],
  "graphic-design": ["logo", "graphic", "design", "branding", "poster", "banner", "flyer", "brochure", "illustration", "ui design"],
  "digital-marketing": ["marketing", "seo", "ads", "google ads", "facebook ads", "social media", "instagram", "campaign", "leads", "ppc"],
  "content-writing": ["content", "writing", "copywriting", "blog", "article", "copy", "script", "proofreading", "editing"],
  "business-consulting": ["consulting", "consultant", "business plan", "strategy", "startup", "pitch deck", "fundraising", "advisory"],
  "packers-movers": ["packers", "movers", "moving", "relocation", "shifting", "packing", "transport", "household goods"],
  photography: ["photographer", "photography", "photoshoot", "videographer", "video", "wedding shoot", "event shoot", "editing", "drone"],
  "it-support": ["it support", "computer", "laptop", "network", "server", "wifi", "printer", "virus", "troubleshoot", "tech support", "cctv"],
};

function tokenize(name: string): string[] {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !["and", "the", "amp", "for"].includes(w));
}

function countHits(haystack: string, phrase: string): number {
  // Whole-word/phrase match, case-insensitive; escape regex specials in the phrase.
  const esc = phrase.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(^|[^a-z0-9])${esc}([^a-z0-9]|$)`, "g");
  return (haystack.match(re) ?? []).length;
}

export interface IntakeResult {
  suggestions: { categoryId: string; slug: string; name: string; score: number }[];
  title: string;
  description: string;
}

// Draft a concise title from the description: first sentence, trimmed to ~70 chars,
// first letter capitalised. Falls back to a generic label for empty input.
export function draftTitle(text: string): string {
  const firstSentence = text.split(/[.!?\n]/)[0].trim().replace(/\s+/g, " ");
  if (!firstSentence) return "Service request";
  let t = firstSentence.length > 70 ? `${firstSentence.slice(0, 67).trimEnd()}…` : firstSentence;
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t;
}

export function classifyIntake(text: string, cats: CatRef[]): IntakeResult {
  const hay = ` ${text.toLowerCase()} `;
  const scored = cats
    .map((c) => {
      const keywords = CATEGORY_KEYWORDS[c.slug] ?? [];
      let score = 0;
      for (const kw of keywords) score += countHits(hay, kw) * 2; // curated cues weigh more
      for (const tok of tokenize(c.name)) score += countHits(hay, tok); // name tokens as fallback
      return { categoryId: c.id, slug: c.slug, name: c.name, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  return { suggestions: scored, title: draftTitle(text), description: text.trim() };
}
