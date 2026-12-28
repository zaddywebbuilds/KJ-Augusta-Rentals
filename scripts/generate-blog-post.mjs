/**
 * Daily Blog Post Generator — KJ Augusta Rentals
 * ─────────────────────────────────────────────────
 * 1. Picks a fresh keyword cluster from a rotating topic pool
 * 2. Fetches Google Autocomplete suggestions for real search demand signals
 * 3. Scrapes the top 3 ranking pages for each keyword — reads their H1/H2/H3
 *    structure, word count, and topic coverage
 * 4. Calls DeepSeek Chat to write a superior, fully SEO-optimised article
 * 5. Saves the post JSON to public/posts/{slug}.json
 * 6. Prepends the new post to public/posts/index.json
 *
 * Run:  node scripts/generate-blog-post.mjs
 * Env:  DEEPSEEK_API_KEY  (required)
 */

import { readFileSync, writeFileSync, existsSync, appendFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dir = dirname(fileURLToPath(import.meta.url));
const ROOT  = join(__dir, '..');
const POSTS = join(ROOT, 'public', 'posts');
const INDEX = join(POSTS, 'index.json');
const REDIRECTS = join(POSTS, 'redirects.json');

const DEEPSEEK_KEY = process.env.DEEPSEEK_API_KEY;
if (!DEEPSEEK_KEY) { console.error('DEEPSEEK_API_KEY not set'); process.exit(1); }


// ── Topic pool ───────────────────────────────────────────────────────────────
// Each topic owns one URL (slug). A topic whose slug is already published, or
// was merged into another post (public/posts/redirects.json), is skipped, so
// the blog never publishes two posts chasing the same search. Near-duplicate
// seeds used to sit side by side here and produced 3 pet-friendly posts and
// 4 Masters "where to stay" posts that competed with each other and /masters/.
//
// Starting point rotates by day of year; the first unused topic from there wins.
// When every topic is used the run fails loudly: add new topics below.
//
// intent: 'informational' | 'transactional'

const TOPIC_POOL = [
  // ── Masters Week (support /masters/, don't compete with it) ───────────────
  { slug: 'where-to-stay-masters-week-augusta', seed: 'where to stay Masters Week Augusta', intent: 'transactional' },
  { slug: 'rent-a-house-for-masters-week-augusta', seed: 'rent a house for Masters Week Augusta', intent: 'transactional' },
  { slug: 'how-far-in-advance-book-masters-rental-augusta', seed: 'how far in advance do I book a Masters rental Augusta', intent: 'informational' },
  { slug: 'plan-masters-week-trip-augusta', seed: 'plan a Masters Week trip Augusta', intent: 'informational' },
  { slug: 'augusta-national-golf-club-visitor-guide', seed: 'Augusta National Golf Club visitor guide', intent: 'informational' },
  { slug: 'masters-tickets-guide-augusta', seed: 'how to get Masters tickets', intent: 'informational' },
  { slug: 'masters-practice-rounds-guide', seed: 'Masters practice round tips', intent: 'informational' },

  // ── Comparing options ─────────────────────────────────────────────────────
  { slug: 'augusta-hotel-vs-vacation-rental', seed: 'augusta hotel vs vacation rental', intent: 'informational' },
  { slug: 'what-to-look-for-when-choosing-a-vacation-rental-in-augusta-ga', seed: 'what should I look for when choosing a vacation rental in Augusta GA', intent: 'informational' },
  { slug: 'average-cost-weekly-vacation-rental-augusta-ga', seed: 'average cost of a weekly vacation rental in Augusta GA', intent: 'informational' },

  // ── Large groups & reunions ───────────────────────────────────────────────
  { slug: 'large-group-vacation-rental-augusta-ga', seed: 'where can a large group stay together in Augusta GA', intent: 'transactional' },
  { slug: 'family-reunion-rental-augusta-ga', seed: 'best vacation rental for a family reunion in Augusta', intent: 'transactional' },

  // ── Property features ─────────────────────────────────────────────────────
  { slug: 'augusta-vacation-rental-with-private-pool', seed: 'Augusta vacation rental with private pool', intent: 'transactional' },
  { slug: 'riverfront-vacation-rental-augusta-ga', seed: 'riverfront vacation rental Augusta GA with private dock', intent: 'transactional' },

  // ── Longer stays ──────────────────────────────────────────────────────────
  { slug: 'remote-work-rental-augusta-ga', seed: 'best place for remote workers to stay in Augusta', intent: 'transactional' },
  { slug: 'monthly-furnished-rental-augusta-ga', seed: 'furnished monthly rental Augusta GA', intent: 'transactional' },

  // ── Families ──────────────────────────────────────────────────────────────
  { slug: 'which-augusta-ga-vacation-rentals-best-families-with-children', seed: 'which Augusta GA vacation rentals are best for families with children', intent: 'transactional' },
  { slug: 'kid-friendly-things-to-do-augusta-ga', seed: 'kid friendly things to do Augusta GA', intent: 'informational' },

  // ── Activities & local guides ─────────────────────────────────────────────
  { slug: 'things-to-do-in-augusta-ga', seed: 'things to do in Augusta GA', intent: 'informational' },
  { slug: 'augusta-ga-weekend-getaway', seed: 'Augusta GA weekend getaway itinerary', intent: 'transactional' },
  { slug: 'augusta-ga-outdoor-activities', seed: 'Augusta GA outdoor activities', intent: 'informational' },
  { slug: 'savannah-river-activities-augusta', seed: 'Savannah River activities Augusta', intent: 'informational' },
  { slug: 'savannah-river-kayaking-augusta', seed: 'can you kayak the Savannah River in Augusta', intent: 'informational' },
  { slug: 'augusta-ga-fishing-spots', seed: 'Augusta GA fishing spots Savannah River', intent: 'informational' },
  { slug: 'riverwalk-augusta-ga-guide', seed: 'Riverwalk Augusta GA guide', intent: 'informational' },
  { slug: 'augusta-ga-nightlife-and-dining', seed: 'Augusta GA nightlife and dining', intent: 'informational' },
  { slug: 'augusta-ga-events-calendar', seed: 'Augusta GA events calendar', intent: 'informational' },
  { slug: 'best-time-to-visit-augusta-ga', seed: 'best time to visit Augusta GA', intent: 'informational' },
  { slug: 'augusta-ga-spring-travel-guide', seed: 'Augusta GA spring travel guide', intent: 'informational' },
  { slug: 'historic-downtown-augusta-ga-guide', seed: 'historic downtown Augusta GA', intent: 'informational' },
  { slug: 'what-is-augusta-ga-known-for', seed: 'what is Augusta GA known for', intent: 'informational' },
  { slug: 'best-neighborhoods-augusta-ga', seed: 'best neighborhoods in Augusta GA near restaurants and attractions', intent: 'informational' },
  { slug: 'south-carolina-day-trips-from-augusta', seed: 'South Carolina day trips from Augusta', intent: 'informational' },
  { slug: 'scenic-drives-near-augusta-georgia', seed: 'scenic drives near Augusta Georgia', intent: 'informational' },
  { slug: 'golf-courses-near-augusta-ga', seed: 'public golf courses near Augusta GA', intent: 'informational' },
  { slug: 'augusta-ga-holiday-getaway', seed: 'Augusta GA Thanksgiving and Christmas getaway', intent: 'transactional' },
  { slug: 'clarks-hill-lake-guide', seed: 'Clarks Hill Lake day trip from Augusta', intent: 'informational' },
  { slug: 'aiken-sc-day-trip-from-augusta', seed: 'Aiken SC day trip from Augusta', intent: 'informational' },

  // ── Occasions ─────────────────────────────────────────────────────────────
  { slug: 'bachelorette-party-augusta-georgia', seed: 'bachelorette party Augusta Georgia', intent: 'transactional' },
  { slug: 'corporate-retreat-augusta-ga', seed: 'corporate retreat Augusta GA', intent: 'transactional' },
  { slug: 'golf-trip-augusta-georgia', seed: 'golf trip Augusta Georgia for a group', intent: 'transactional' },
  { slug: 'pet-friendly-vacation-rentals-augusta-ga', seed: 'pet friendly vacation rentals Augusta GA', intent: 'transactional' },
  { slug: 'birthday-weekend-augusta-ga', seed: 'birthday weekend ideas Augusta GA for a group', intent: 'transactional' },
  { slug: 'anniversary-getaway-augusta-ga', seed: 'romantic anniversary getaway Augusta GA', intent: 'transactional' },
  { slug: 'girls-weekend-augusta-ga', seed: 'girls weekend trip Augusta GA', intent: 'transactional' },
  { slug: 'bachelor-party-augusta-ga', seed: 'bachelor party Augusta GA', intent: 'transactional' },
  { slug: 'wedding-guest-lodging-augusta-ga', seed: 'where to stay for a wedding in Augusta GA as a group', intent: 'transactional' },
  { slug: 'church-group-retreat-augusta-ga', seed: 'church or youth group retreat house near Augusta GA', intent: 'transactional' },

  // ── Masters Week, practical angles (link to /masters/) ────────────────────
  { slug: 'what-to-wear-to-the-masters', seed: 'what to wear to the Masters golf tournament', intent: 'informational' },
  { slug: 'masters-bag-policy-what-to-bring', seed: 'what can you bring to the Masters', intent: 'informational' },
  { slug: 'masters-par-3-contest-guide', seed: 'Masters Par 3 Contest guide', intent: 'informational' },
  { slug: 'masters-week-parking-and-traffic', seed: 'Masters parking and traffic tips', intent: 'informational' },
  { slug: 'masters-week-restaurants-reservations', seed: 'best restaurants during Masters week Augusta', intent: 'informational' },
  { slug: 'masters-week-rental-prices', seed: 'how much does a Masters week rental cost', intent: 'informational' },
  { slug: 'masters-week-corporate-housing', seed: 'corporate housing for Masters week Augusta', intent: 'transactional' },
  { slug: 'things-to-do-during-masters-week', seed: 'things to do in Augusta during Masters week besides golf', intent: 'informational' },
  { slug: 'masters-first-timer-guide', seed: 'first time going to the Masters tips', intent: 'informational' },

  // ── Reasons people come to Augusta ────────────────────────────────────────
  { slug: 'fort-eisenhower-graduation-lodging', seed: 'where to stay for Fort Eisenhower graduation', intent: 'transactional' },
  { slug: 'lodging-near-augusta-university-medical-center', seed: 'where to stay near Augusta University Medical Center for family visits', intent: 'transactional' },
  { slug: 'travel-nurse-housing-augusta-ga', seed: 'travel nurse housing Augusta GA', intent: 'transactional' },
  { slug: 'ironman-augusta-where-to-stay', seed: 'IRONMAN 70.3 Augusta where to stay', intent: 'transactional' },
  { slug: 'augusta-university-graduation-weekend', seed: 'Augusta University graduation weekend where to stay', intent: 'transactional' },

  // ── Booking smart ─────────────────────────────────────────────────────────
  { slug: 'book-direct-vs-airbnb-augusta', seed: 'is it cheaper to book a vacation rental direct than on Airbnb', intent: 'informational' },
  { slug: 'vacation-rental-hidden-fees', seed: 'vacation rental hidden fees and how to avoid them', intent: 'informational' },
  { slug: 'vacation-rental-with-kayaks-georgia', seed: 'vacation rental with kayaks included Georgia', intent: 'transactional' },

  // ── More local guides ─────────────────────────────────────────────────────
  { slug: 'augusta-canal-guide', seed: 'Augusta Canal National Heritage Area boat tour and trail', intent: 'informational' },
  { slug: 'phinizy-swamp-nature-park-guide', seed: 'Phinizy Swamp Nature Park guide', intent: 'informational' },
  { slug: 'lake-olmstead-augusta-guide', seed: 'Lake Olmstead Park Augusta', intent: 'informational' },
  { slug: 'hiking-trails-near-augusta-ga', seed: 'hiking trails near Augusta GA', intent: 'informational' },
  { slug: 'museums-in-augusta-ga', seed: 'museums in Augusta GA', intent: 'informational' },
  { slug: 'james-brown-augusta-guide', seed: 'James Brown sites in Augusta GA', intent: 'informational' },
  { slug: 'augusta-greenjackets-srp-park', seed: 'Augusta GreenJackets game at SRP Park', intent: 'informational' },
  { slug: 'north-augusta-riverside-village', seed: 'things to do in North Augusta SC Riverside Village', intent: 'informational' },
  { slug: 'free-things-to-do-augusta-ga', seed: 'free things to do in Augusta GA', intent: 'informational' },
  { slug: 'rainy-day-things-to-do-augusta-ga', seed: 'rainy day things to do in Augusta GA', intent: 'informational' },
  { slug: 'best-brunch-augusta-ga', seed: 'best brunch in Augusta GA', intent: 'informational' },
  { slug: 'best-bbq-augusta-ga', seed: 'best BBQ in Augusta GA', intent: 'informational' },
  { slug: 'breweries-in-augusta-ga', seed: 'breweries in Augusta GA', intent: 'informational' },
  { slug: 'wineries-near-augusta-ga', seed: 'wineries near Augusta GA', intent: 'informational' },
  { slug: 'arts-in-the-heart-festival-augusta', seed: 'Arts in the Heart of Augusta festival', intent: 'informational' },
  { slug: 'westobou-festival-augusta', seed: 'Westobou Festival Augusta', intent: 'informational' },
  { slug: 'fourth-of-july-augusta-ga', seed: 'Fourth of July fireworks Augusta GA', intent: 'informational' },
  { slug: 'new-years-eve-augusta-ga', seed: 'New Years Eve in Augusta GA', intent: 'informational' },
  { slug: 'summer-in-augusta-ga', seed: 'things to do in Augusta GA in summer', intent: 'informational' },
  { slug: 'fall-in-augusta-ga', seed: 'things to do in Augusta GA in fall', intent: 'informational' },
  { slug: 'augusta-regional-airport-guide', seed: 'flying into Augusta Regional Airport AGS', intent: 'informational' },

  // ── Drive-in markets & nearby ─────────────────────────────────────────────
  { slug: 'weekend-getaway-from-atlanta-augusta', seed: 'weekend getaway from Atlanta to Augusta', intent: 'transactional' },
  { slug: 'weekend-getaway-from-charlotte-augusta', seed: 'weekend getaway from Charlotte to Augusta GA', intent: 'transactional' },
  { slug: 'athens-ga-day-trip-from-augusta', seed: 'Athens GA day trip from Augusta', intent: 'informational' },
  { slug: 'savannah-vs-augusta-ga-vacation', seed: 'Savannah or Augusta GA for a weekend trip', intent: 'informational' },
];

// ── Helpers ──────────────────────────────────────────────────────────────────

function todayDayOfYear() {
  const now  = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  return Math.floor((now - start) / 86400000);
}

function pickTopic() {
  const redirects = existsSync(REDIRECTS) ? JSON.parse(readFileSync(REDIRECTS, 'utf8')) : {};
  const taken = s => existsSync(join(POSTS, `${s}.json`)) || s in redirects;
  const start = todayDayOfYear() % TOPIC_POOL.length;
  for (let i = 0; i < TOPIC_POOL.length; i++) {
    const t = TOPIC_POOL[(start + i) % TOPIC_POOL.length];
    if (!taken(t.slug)) return t;
  }
  return null;
}

// The Masters is played in early-to-mid April. After it, "the Masters" means next year's.
function nextMastersYear() {
  const now = new Date();
  return now.getUTCMonth() > 3 || (now.getUTCMonth() === 3 && now.getUTCDate() > 15)
    ? now.getUTCFullYear() + 1
    : now.getUTCFullYear();
}

// Years in titles go stale and invite a rewrite every January. Strip them.
function stripYear(s) {
  return (s ?? '')
    .replace(/\s*\(?\b20\d\d\b\)?/g, '')
    .replace(/\s+([:|,?.!])/g, '$1')
    .replace(/:\s*:/g, ':')
    .replace(/\s{2,}/g, ' ')
    .replace(/[\s:|,—-]+$/, '')
    .replace(/\s+(in|for|of|by|from)$/i, '')
    .trim();
}

function slugify(str) {
  return str.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function todayISO() {
  return new Date().toISOString().split('T')[0];
}

async function fetchJson(url, opts = {}) {
  const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} ${url}`);
  return r.json();
}

async function fetchText(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; KJBlogBot/1.0)' },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.text();
}

// ── Google Autocomplete ───────────────────────────────────────────────────────

async function getAutocompleteSuggestions(keyword) {
  try {
    const url = `https://suggestqueries.google.com/complete/search?client=firefox&q=${encodeURIComponent(keyword)}`;
    const data = await fetchJson(url);
    return (data[1] || []).slice(0, 8);
  } catch {
    return [];
  }
}

// ── SERP scraping (top 3 organic) ────────────────────────────────────────────
// Uses DuckDuckGo HTML (no JS required, no API key) to get competitor URLs.

async function getCompetitorUrls(keyword) {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(keyword)}`;
    const html = await fetchText(url);
    // Extract result links
    const matches = [...html.matchAll(/href="(https?:\/\/[^"]+)"/g)]
      .map(m => m[1])
      .filter(u =>
        !u.includes('duckduckgo') &&
        !u.includes('bing.com') &&
        !u.includes('youtube.com') &&
        !u.includes('facebook.com') &&
        !u.includes('instagram.com') &&
        !u.includes('twitter.com') &&
        !u.includes('pinterest.com') &&
        !u.includes('kjaugustarentals.com')
      );
    // Deduplicate and take first 3
    return [...new Set(matches)].slice(0, 3);
  } catch {
    return [];
  }
}

// ── Competitor page analysis ──────────────────────────────────────────────────

async function analyseCompetitorPage(url) {
  try {
    const html = await fetchText(url);
    const textContent = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    const wordCount = textContent.split(' ').length;

    const h1Match  = [...html.matchAll(/<h1[^>]*>([^<]+)<\/h1>/gi)].map(m => m[1].replace(/<[^>]+>/g,'').trim());
    const h2Match  = [...html.matchAll(/<h2[^>]*>([^<]+)<\/h2>/gi)].map(m => m[1].replace(/<[^>]+>/g,'').trim());
    const h3Match  = [...html.matchAll(/<h3[^>]*>([^<]+)<\/h3>/gi)].map(m => m[1].replace(/<[^>]+>/g,'').trim());
    const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);

    return {
      url,
      title: titleMatch ? titleMatch[1].trim() : '',
      h1: h1Match.slice(0, 2),
      h2: h2Match.slice(0, 8),
      h3: h3Match.slice(0, 6),
      wordCount,
      snippet: textContent.slice(0, 500),
    };
  } catch {
    return null;
  }
}

// ── DeepSeek call ─────────────────────────────────────────────────────────────

async function callDeepSeek(systemPrompt, userPrompt) {
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST',
    signal: AbortSignal.timeout(90000),
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DEEPSEEK_KEY}`,
    },
    body: JSON.stringify({
      model: 'deepseek-chat',
      temperature: 0.7,
      max_tokens: 4096,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userPrompt   },
      ],
    }),
  });
  if (!response.ok) {
    const err = await response.text();
    throw new Error(`DeepSeek API error ${response.status}: ${err}`);
  }
  const data = await response.json();
  return data.choices[0].message.content.trim();
}

// ── Build the full article ────────────────────────────────────────────────────

async function generatePost(topic, autocomplete, competitorData, existing) {
  const competitorSummary = competitorData
    .filter(Boolean)
    .map((c, i) => `
Competitor ${i + 1}: ${c.url}
  Title: ${c.title}
  H1: ${c.h1.join(' | ')}
  H2s: ${c.h2.slice(0,6).join(' | ')}
  Word count: ~${c.wordCount}
  Snippet: ${c.snippet.slice(0, 300)}
`).join('\n');

  const systemPrompt = `You are an expert SEO content writer and local travel specialist for Augusta, Georgia.
You write for KJ Augusta Rentals (kjaugustarentals.com) — a premium waterfront vacation rental on the Savannah River in Augusta, GA.

PROPERTY FACTS (use these specifically, never generically):
- 3 private acres directly on the Savannah River
- Saltwater pool overlooking the river
- 6 kayaks included, private dock and boat slip
- Sleeps up to 16 — entire property, NO shared guests or other parties on site
- 4 bedrooms, fire pit, propane + charcoal grills, ping pong, cornhole, golf tee-off area
- 15 minutes from Augusta National Golf Club via KJ's private back route (avoids Masters traffic)
- Book direct — no Airbnb/VRBO platform fees, pay the owner directly
- Three stay options: Entire River House (up to 16), Upstairs River House (smaller groups), River Suite (couples)

YOUR DUAL PURPOSE: (1) Write genuinely useful, authoritative content that earns top Google rankings. (2) Every article must make KJ Augusta Rentals feel like the OBVIOUS, SUPERIOR choice for anyone visiting Augusta — not one option among many, but the clear winner over downtown hotels, generic Airbnbs, and chain accommodations. Use real comparisons and specific property details to show why.

You write authoritative, locally specific, long-form content that outranks competitors on Google.
Every article must feel genuinely useful — not generic, not padded, not promotional-sounding.
ALWAYS respond with valid JSON only. No markdown fences, no preamble.`;

  const userPrompt = `TODAY'S DATE: ${todayISO()} — the current year is ${new Date().getFullYear()}.
The next Masters Tournament is April ${nextMastersYear()}.
YEARS: never put a year in the title, metaTitle, slug, headings or hashtags —
these posts are evergreen. In body text, only mention a year when a date
genuinely needs it, and never a year earlier than ${new Date().getFullYear()} as if
it were current or upcoming.

EXISTING GUIDES ON THIS SITE (do not repeat their angle; link to 2–3 that are
genuinely relevant, using the exact path shown):
${existing.map(p => `- /blog/${p.slug}/ — ${p.title}`).join('\n')}

TARGET KEYWORD: "${topic.seed}"
SEARCH INTENT: ${topic.intent}
AUTOCOMPLETE SUGGESTIONS (real user searches): ${autocomplete.join(', ')}

COMPETITOR ANALYSIS (what currently ranks — you must beat this):
${competitorSummary || 'No competitor data available — write the definitive guide.'}

TASK: Write a complete, SEO-optimised blog post that outranks all competitors.

REQUIREMENTS:
- Word count: 1,400–1,800 words
- Primary keyword in the first 100 words, the title and the meta title
- Use autocomplete terms naturally throughout (LSI/related keywords)
- CRITICAL — DIRECT ANSWER PARAGRAPH: The very first paragraph of the content (before any H2) must directly answer the article's core question in 2–3 clear, confident sentences. No fluff, no preamble. AI search engines (ChatGPT, Gemini, Perplexity) pull this as the featured answer. Example opener for a topic about best neighborhoods: "The best Augusta neighborhoods for a vacation rental near restaurants and attractions are Olde Town, the Riverwalk corridor, and the Augusta Common area. Each puts you within a 10-minute walk of the city's top dining and entertainment, while keeping you close to the Savannah River waterfront."
- Structure: the page renders "title" as the H1, so the content must NOT contain an <h1> or repeat the title; start with the direct-answer intro paragraph, then 5–8 H2 sections, mix of H3 sub-sections, numbered/bullet lists
- REQUIRED — FAQ SECTION: The final H2 must be titled "Frequently Asked Questions" and contain exactly 4 questions and answers. Each question must be in an <h3> tag and the answer in a <p> tag directly below it. Questions must be phrased exactly as a person would type them into Google or ask ChatGPT. Base them on the autocomplete suggestions and the article's topic.
- Include specific Augusta local details (street names, real venues, Riverwalk, Augusta National, etc.)
- REQUIRED: Include a dedicated H2 section titled something like "Where to Stay in Augusta" or "Best Place to Stay Near [topic]" (match the topic naturally). This section MUST:
  * Position KJ Augusta Rentals as the superior choice over downtown Augusta hotels and generic short-term rentals
  * Name specific competitors' weaknesses (hotel parking nightmares during Masters, shared Airbnb spaces, no waterfront access, platform fees) without naming them
  * Highlight KJ's specific advantages: private 3-acre waterfront, no other guests on-site, saltwater pool, kayaks, direct river access, back-road to Augusta National
  * Link naturally to /stays/entire-river-house/ for groups, /stays/upstairs-river-house/ for smaller groups, /stays/river-suite/ for couples
  * For any Masters-related topic, also link to /masters/ (the Masters week booking page)
  * End with a direct, confident call to action: "Check availability and book direct at kjaugustarentals.com — no platform fees, you pay the owner directly."
- Weave 1–2 additional natural mentions of KJ Augusta Rentals into other relevant sections (e.g. if writing about kayaking, mention the 6 included kayaks; if writing about Masters Week, mention the back-road tip and proximity)
- Internal links should feel like genuine editorial recommendations, not ads
- NO fluff, NO generic travel clichés — every sentence must earn its place

SOCIAL CAPTIONS: also write Instagram and Facebook captions for this post.
- Open with a hook, not the title. No "Check out our new blog post"
- Carry the same booking intent as the article: name a concrete KJ advantage
- Instagram: punchier, line breaks between thoughts, no URL
- Facebook: a little more context, no URL
- Never use emoji

SEO META (strict character limits):
- metaTitle: 50–60 characters, keyword-first
- metaDescription: 145–160 characters, includes keyword + compelling reason to click

OUTPUT — respond with this exact JSON structure:
{
  "slug": "url-friendly-slug-here",
  "title": "Full Article Title (H1)",
  "metaTitle": "SEO meta title ≤60 chars",
  "metaDescription": "SEO meta description 145-160 chars",
  "excerpt": "2-3 sentence preview shown on the blog index page",
  "keywords": ["primary keyword", "secondary keyword 1", "secondary keyword 2", "secondary keyword 3", "secondary keyword 4"],
  "readingMinutes": 7,
  "content": "<h2>First Section</h2><p>Content...</p><h2>Second Section</h2>...",
  "social": {
    "instagram": "2-3 short punchy paragraphs for an Instagram caption. Hook first line. Specific Augusta detail, then why KJ's river house beats a hotel. No link (IG kills reach on links) — end before the CTA, the script appends 'link in bio'.",
    "facebook": "2-3 short paragraphs for a Facebook post. Slightly more informative than Instagram, conversational, ends on a reason to click through. No URL — the script appends it.",
    "hashtags": ["#augustaga", "#visitaugusta", "#5 to 9 relevant lowercase hashtags mixing location, topic and travel intent"]
  },
  "schema": {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "headline": "Full Article Title",
    "description": "Same as metaDescription",
    "datePublished": "${todayISO()}",
    "dateModified": "${todayISO()}",
    "author": {"@type": "Organization", "name": "KJ Augusta Rentals"},
    "publisher": {"@type": "LocalBusiness", "name": "KJ Augusta Rentals", "url": "https://kjaugustarentals.com"},
    "mainEntityOfPage": {"@type": "WebPage", "@id": "https://kjaugustarentals.com/blog/SLUG_PLACEHOLDER"}
  },
  "faqSchema": {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    "mainEntity": [
      {
        "@type": "Question",
        "name": "Exact question text matching an <h3> in the FAQ section?",
        "acceptedAnswer": {"@type": "Answer", "text": "The answer text — same as the <p> below that <h3>."}
      },
      {
        "@type": "Question",
        "name": "Second FAQ question?",
        "acceptedAnswer": {"@type": "Answer", "text": "Second answer."}
      },
      {
        "@type": "Question",
        "name": "Third FAQ question?",
        "acceptedAnswer": {"@type": "Answer", "text": "Third answer."}
      },
      {
        "@type": "Question",
        "name": "Fourth FAQ question?",
        "acceptedAnswer": {"@type": "Answer", "text": "Fourth answer."}
      }
    ]
  }
}`;

  const raw = await callDeepSeek(systemPrompt, userPrompt);

  // Strip any accidental markdown fences
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```\s*$/,'').trim();
  const post = JSON.parse(cleaned);

  // The URL belongs to the topic, not the model, so a topic can only ever have one post.
  post.slug = topic.slug;
  post.title = stripYear(post.title);
  post.metaTitle = stripYear(post.metaTitle);
  if (post.schema) post.schema.headline = post.title;
  post.content = (post.content ?? '')
    .replace(/^\s*<h1[^>]*>[\s\S]*?<\/h1>\s*/, '')
    .replace(/<(\/?)h1(\s|>)/g, '<$1h2$2');
  if (post.social?.hashtags) post.social.hashtags = post.social.hashtags.filter(h => !/20\d\d/.test(h));

  // Fix schema URL placeholder
  if (post.schema?.mainEntityOfPage) {
    post.schema.mainEntityOfPage['@id'] =
      `https://kjaugustarentals.com/blog/${post.slug}/`;
  }

  post.publishedAt = todayISO();
  post.updatedAt   = todayISO();

  return post;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  const topic = pickTopic();
  if (!topic) {
    console.error('❌ Every topic in TOPIC_POOL already has a post. Add new topics to scripts/generate-blog-post.mjs.');
    process.exit(1);
  }
  console.log(`📝 Today's topic: "${topic.seed}" → /blog/${topic.slug}/`);

  // Check if we already published something today
  const existingIndex = JSON.parse(readFileSync(INDEX, 'utf8'));
  if (existingIndex.some(p => p.publishedAt === todayISO())) {
    console.log('⏭  Already published a post today — skipping.');
    process.exit(0);
  }

  console.log('🔍 Fetching autocomplete suggestions…');
  const autocomplete = await getAutocompleteSuggestions(topic.seed);
  console.log(`   Found: ${autocomplete.join(', ')}`);

  console.log('🌐 Finding competitor pages…');
  const urls = await getCompetitorUrls(topic.seed);
  console.log(`   URLs: ${urls.join(', ')}`);

  console.log('📊 Analysing competitor content…');
  const competitorData = await Promise.all(urls.map(analyseCompetitorPage));
  const analysed = competitorData.filter(Boolean);
  console.log(`   Analysed ${analysed.length} competitor pages`);
  analysed.forEach(c => console.log(`   - ${c.url} (~${c.wordCount} words)`));

  console.log('🤖 Generating post with DeepSeek…');
  const post = await generatePost(topic, autocomplete, competitorData, existingIndex);
  console.log(`   Title: ${post.title}`);
  console.log(`   Slug:  ${post.slug}`);

  // Save individual post file
  const postFile = join(POSTS, `${post.slug}.json`);
  writeFileSync(postFile, JSON.stringify(post, null, 2), 'utf8');
  console.log(`✅ Saved: public/posts/${post.slug}.json`);

  // Update index (newest first)
  const summary = {
    slug:           post.slug,
    title:          post.title,
    metaTitle:      post.metaTitle,
    metaDescription:post.metaDescription,
    excerpt:        post.excerpt,
    publishedAt:    post.publishedAt,
    keywords:       post.keywords,
    readingMinutes: post.readingMinutes,
  };
  const deduped = existingIndex.filter(p => p.slug !== summary.slug);
  deduped.unshift(summary);
  existingIndex.length = 0;
  existingIndex.push(...deduped);
  writeFileSync(INDEX, JSON.stringify(existingIndex, null, 2), 'utf8');
  console.log(`📋 Index updated (${existingIndex.length} total posts)`);

  // sitemap.xml is rebuilt from public/posts/ on every deploy (scripts/build-seo.mjs).

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `slug=${post.slug}\n`);
  }

  console.log('🎉 Done!');
}

main().catch(err => { console.error('❌ Failed:', err); process.exit(1); });
