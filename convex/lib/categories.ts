/* Sorting transactions into categories with plain rules: your own rules first, then a starter list of
   merchant keywords. No model, no guessing you can't inspect: every category traces to a rule. */

export const CATEGORIES = [
  "Income", "Housing", "Bills & utilities", "Subscriptions", "Groceries", "Eating out", "Gas & transit",
  "Car", "Shopping", "Health", "Fun", "Travel", "Transfers", "Fees & interest", "Giving", "Other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const isCategory = (s: unknown): s is Category => (CATEGORIES as readonly string[]).includes(s as string);

export interface Rule { match: string; category: Category }

/** Starter rules, checked in order. Each keyword is matched as a whole word or phrase, ignoring case. */
export const STARTER_RULES: Rule[] = [
  ...rules("Income", ["payroll", "direct deposit", "paycheque", "paycheck", "salary", "pay deposit", "canada pro", "gst/hst", "gst credit", "tax refund", "ei benefit", "pepsico", "deposit canada"]),
  ...rules("Transfers", ["e-transfer", "etransfer", "interac e-trf", "e-trf", "transfer to", "transfer from", "tfr", "payment thank you", "payment - thank you", "credit card payment", "online transfer", "internet transfer", "internet banking", "wealthsimple", "questrade"]),
  ...rules("Fees & interest", ["monthly fee", "service charge", "nsf", "overdraft", "interest charge", "purchase interest", "annual fee", "atm fee", "overlimit"]),
  ...rules("Housing", ["rent", "mortgage", "property tax", "condo fee", "landlord", "minto", "brigil", "tenant insurance"]),
  ...rules("Bills & utilities", ["hydro", "enbridge", "bell canada", "bell mobility", "rogers", "telus", "fido", "koodo", "freedom mobile", "virgin plus", "public mobile", "videotron", "teksavvy", "internet", "water bill", "insurance", "intact", "belairdirect", "aviva", "desjardins ins", "td insurance"]),
  ...rules("Subscriptions", ["netflix", "spotify", "disney plus", "disney+", "crave", "apple.com/bill", "apple com bill", "icloud", "google one", "google storage", "youtube premium", "youtubepremium", "amazon prime", "prime video", "openai", "chatgpt", "claude.ai", "anthropic", "github", "adobe", "microsoft 365", "playstation", "xbox", "nintendo", "audible", "duolingo", "patreon", "dropbox", "notion", "canva", "membership", "goodlife", "planet fitness", "fit4less", "anytime fitness"]),
  ...rules("Groceries", ["loblaws", "real canadian superstore", "superstore", "no frills", "nofrills", "food basics", "freshco", "metro", "sobeys", "farm boy", "walmart", "costco", "t&t", "adonis", "independent grocer", "your independent", "giant tiger", "grocery", "supermarket", "instacart", "halal meat", "food mart"]),
  ...rules("Eating out", ["tim hortons", "tims", "mcdonald", "starbucks", "subway", "a&w", "wendy", "burger king", "popeyes", "kfc", "pizza", "shawarma", "uber eats", "ubereats", "doordash", "skipthedishes", "skip the dishes", "restaurant", "cafe", "coffee", "sushi", "chipotle", "harvey's", "mary brown", "five guys", "dairy queen", "bakery", "grill", "kitchen", "diner", "pho", "biryani", "kebab"]),
  ...rules("Gas & transit", ["petro-canada", "petro canada", "petrocan", "shell", "esso", "ultramar", "pioneer", "mobil", "circle k", "macewen", "gas bar", "oc transpo", "presto", "uber", "lyft", "parking", "impark", "indigo park", "407 etr"]),
  ...rules("Car", ["canadian tire", "mr. lube", "mr lube", "midas", "jiffy lube", "car wash", "nissan", "toyota", "honda", "auto loan", "car loan", "auto finance", "serviceontario", "service ontario", "kal tire"]),
  ...rules("Health", ["shoppers drug mart", "shoppers", "rexall", "pharmacy", "pharmaprix", "dental", "dentist", "optical", "physio", "clinic", "medical"]),
  ...rules("Travel", ["air canada", "westjet", "porter air", "flair air", "airbnb", "booking.com", "expedia", "hotel", "via rail", "biman", "emirates", "qatar air", "turkish air", "malaysia air", "airasia"]),
  ...rules("Fun", ["cineplex", "landmark cinema", "steam", "ticketmaster", "bowling", "arcade", "lcbo", "beer store", "museum", "golf"]),
  ...rules("Giving", ["donation", "charity", "masjid", "mosque", "zakat", "sadaqah", "islamic relief", "gofundme", "launchgood", "remitly", "western union", "wise", "worldremit", "taptap send"]),
  ...rules("Shopping", ["amazon", "amzn", "best buy", "ikea", "winners", "marshalls", "h&m", "zara", "uniqlo", "old navy", "sport chek", "dollarama", "home depot", "rona", "lowe's", "staples", "apple store", "simons", "hudson's bay", "sephora", "nike", "adidas", "aliexpress", "temu", "shein", "ebay", "etsy"]),
];

function rules(category: Category, words: string[]): Rule[] {
  return words.map((match) => ({ match, category }));
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const cache = new Map<string, RegExp>();
/** A keyword matches as a whole word or phrase: "rent" finds "RENT PAYMENT" but not "CURRENT". */
function matcher(match: string): RegExp {
  const key = match.trim().toLowerCase();
  let re = cache.get(key);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${escape(key).replace(/\s+/g, "\\s*")}([^a-z0-9]|$)`, "i");
    cache.set(key, re);
  }
  return re;
}

export const ruleMatches = (rule: Pick<Rule, "match">, description: string): boolean =>
  rule.match.trim().length > 0 && matcher(rule.match).test(description);

/** The category for a transaction, and which rule decided it. Your rules win over the starter list. */
export function categorize(description: string, amountCents: number, userRules: Rule[] = []): { category: Category; by: "yours" | "starter" | "none"; match?: string } {
  for (const r of userRules) if (ruleMatches(r, description)) return { category: r.category, by: "yours", match: r.match };
  for (const r of STARTER_RULES) {
    // income words only count on money coming in, and a refund from a shop isn't income
    if (r.category === "Income" && amountCents <= 0) continue;
    if (ruleMatches(r, description)) return { category: r.category, by: "starter", match: r.match };
  }
  return { category: amountCents > 0 ? "Income" : "Other", by: "none" };
}

/** A merchant name fit for grouping: "NETFLIX.COM 866-579-7172 ON #4412" and "Netflix.com" both become "netflix.com". */
export function merchantKey(description: string): string {
  let s = description.toLowerCase();
  s = s.replace(/\b(pos|purchase|debit|credit|visa|mastercard|interac|contactless|recurring|pre-?authorized|payment|pymt|point of sale|retail|online|www\.)\b/g, " ");
  s = s.replace(/[#*]\s*\w*\d\w*/g, " "); // store and reference numbers
  s = s.replace(/\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b/g, " "); // phone numbers
  s = s.replace(/\b[a-z]*\d[a-z0-9]*\b/g, " "); // anything else with digits in it
  s = s.replace(/[^a-z&.'+\s-]/g, " ").replace(/\s+/g, " ").trim();
  // the city and province banks tack on the end
  const place = /\s(on|qc|bc|ab|mb|sk|ns|nb|nl|pe|ca|can|canada|ottawa|toronto|montreal|gatineau|kanata|nepean|orleans|mississauga|vancouver|calgary)$/;
  while (place.test(s)) s = s.replace(place, "");
  return s.split(" ").slice(0, 3).join(" ") || description.toLowerCase().trim().slice(0, 24);
}

/** A tidy name to show for a merchant key: "netflix.com" becomes "Netflix.com". */
export function titleCase(s: string): string {
  return s.replace(/(^|[\s-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}
