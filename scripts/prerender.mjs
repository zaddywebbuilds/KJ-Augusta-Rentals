/**
 * Writes a real index.html for every route.
 *
 * GitHub Pages has no rewrite rule, so /stays/upstairs-river-house would fall
 * through to 404.html — it renders correctly for a human (the SPA boots and
 * the router resolves the path) but answers HTTP 404, and Google will not
 * index a 404. Emitting dist/stays/upstairs-river-house/index.html makes the URL
 * answer 200 with its own title, description and canonical already in the
 * markup, so crawlers get the right metadata without executing JavaScript.
 *
 * Runs after `vite build`.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { loadPosts, loadRedirects } from './blog-posts.mjs';

const SITE = 'https://kjaugustarentals.com';
// The homepage's FAQPage block answers homepage questions. Leaving it in every
// other page would give blog posts two FAQPage blocks, which Search Console
// reports as an error, so strip it from the shell the other routes are cut from.
const shell = (await readFile('dist/index.html', 'utf8')).replace(
  /\s*<script type="application\/ld\+json">(?:(?!<\/script>)[\s\S])*?"@type":\s*"FAQPage"[\s\S]*?<\/script>/,
  ''
);
const src = await readFile('src/data/accommodations.ts', 'utf8');

// Pull the fields the head needs straight from the data file, so a new stay
// can't be added without getting a prerendered page.
const stays = [...src.matchAll(
  /slug: '([^']+)',[\s\S]*?name: '([^']+)',[\s\S]*?cardSummary:\s*\n?\s*'([^']+)'/g
)].map(m => ({ slug: m[1], name: m[2], summary: m[3] }));

const mastersYear = (await readFile('src/data/businessConfig.ts', 'utf8'))
  .match(/year:\s*(\d{4})/)?.[1] ?? new Date().getFullYear() + 1;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// GitHub Pages serves each route as a folder and 301s "/masters" to
// "/masters/". Canonicals must name the URL that actually answers 200.
const slash = p => (p === '/' ? '/' : p.replace(/\/?$/, '/'));

// JSON-LD inside <script> must not contain a literal "</".
const ld = obj => `<script type="application/ld+json" data-prerender>${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

const routes = [
  ...stays.map(s => ({
    path: `/stays/${s.slug}`,
    title: `${s.name} — Savannah Riverfront Stay in Augusta, GA | KJ Augusta Rentals`,
    description: s.summary,
  })),
  {
    path: '/masters',
    title: `Masters Week ${mastersYear} Rental — Riverfront House Under 15 Minutes from Augusta National`,
    description: `Private Savannah River home sleeping up to 16, under 15 minutes from Augusta National by KJ's back route. Saltwater pool, dock and kayaks. Now booking Masters week ${mastersYear} — direct, no platform fees.`,
  },
];

// --- blog ------------------------------------------------------------------
// Every post gets a real page with its article in the HTML, so Google indexes
// it from the first fetch instead of seeing a 404 that copies the homepage.

const posts = await loadPosts();
const fmtDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', {
  year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC',
});

routes.push({
  path: '/blog',
  // Keep in step with the PageMeta on BlogPage.tsx.
  title: 'Augusta GA Travel Guide & Local Tips | KJ Augusta Rentals Blog',
  description: 'Your insider guide to Augusta, GA. Masters Week tips, Savannah River activities, local dining, and everything you need for the perfect stay.',
  body: `<main><h1>Augusta, GA Travel Guide &amp; Local Tips</h1>
<p>Your insider guide to Augusta, GA, from Masters Week planning to Savannah River adventures, written by the hosts of the River House.</p>
<ul>
${posts.map(p => `<li><a href="/blog/${p.slug}/">${esc(p.title)}</a><p>${esc(p.excerpt ?? '')}</p></li>`).join('\n')}
</ul>
<p><a href="/">Stay at the River House on the Savannah River</a></p></main>`,
});

for (const p of posts) {
  const card = `public/social/${p.slug}-fb.jpg`;
  routes.push({
    path: `/blog/${p.slug}`,
    title: p.metaTitle || p.title,
    description: p.metaDescription || p.excerpt || '',
    ogType: 'article',
    image: fs.existsSync(card) ? `${SITE}/social/${p.slug}-fb.jpg` : undefined,
    jsonLd: [p.schema, p.faqSchema].filter(Boolean),
    body: `<main><article><h1>${esc(p.title)}</h1>
${p.publishedAt ? `<p><time datetime="${p.publishedAt}">${fmtDate(p.publishedAt)}</time></p>` : ''}
${p.content}
</article>
<p><a href="/blog/">More Augusta guides</a> · <a href="/">Book the River House direct</a></p></main>`,
  });
}

// A renamed stay keeps its old URL answering 200, with the canonical pointing at
// the new address so search engines move their ranking across rather than
// dropping it. StayPage forwards visitors; keep the two maps in step.
const LEGACY_SLUGS = { 'downstairs-river-house': 'river-suite' };
for (const [from, to] of Object.entries(LEGACY_SLUGS)) {
  const target = routes.find(r => r.path === `/stays/${to}`);
  if (!target) throw new Error(`prerender: legacy slug ${from} points at missing stay ${to}`);
  routes.push({ ...target, path: `/stays/${from}`, canonical: target.path });
}

for (const r of routes) {
  let html = shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(r.title)}</title>`)
    .replace(
      /(<meta name="description" content=")[^"]*(")/,
      `$1${esc(r.description)}$2`
    )
    .replace(
      /(<link rel="canonical" href=")[^"]*(")/,
      `$1${SITE}${slash(r.canonical ?? r.path)}$2`
    )
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${SITE}${slash(r.canonical ?? r.path)}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(r.title)}$2`)
    .replace(
      /(<meta property="og:description" content=")[^"]*(")/,
      `$1${esc(r.description)}$2`
    )
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(r.title)}$2`)
    .replace(
      /(<meta name="twitter:description" content=")[^"]*(")/,
      `$1${esc(r.description)}$2`
    );

  if (r.ogType) {
    html = html.replace(/(<meta property="og:type" content=")[^"]*(")/, `$1${r.ogType}$2`);
  }
  if (r.image) {
    html = html
      .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${r.image}$2`)
      .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${r.image}$2`)
      .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, `$1${esc(r.title)}$2`);
  }
  if (r.jsonLd?.length) {
    html = html.replace('</head>', `    ${r.jsonLd.map(ld).join('\n    ')}\n  </head>`);
  }
  if (r.body) {
    if (!html.includes('<div id="root"></div>')) throw new Error('prerender: empty #root not found in dist/index.html');
    // React's createRoot replaces this on load; crawlers read it as-is.
    html = html.replace('<div id="root"></div>', `<div id="root">${r.body}</div>`);
  }

  const dir = path.join('dist', r.path);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), html);
  console.log(`  200 ${r.path}`);
}

// Posts merged into another one. GitHub Pages can't send a 301, but Google
// treats an immediate meta refresh as a permanent redirect and moves the
// old URL's signals to the target.
const redirects = await loadRedirects();
for (const [from, to] of Object.entries(redirects)) {
  if (!posts.some(p => p.slug === to)) throw new Error(`prerender: redirect ${from} -> missing post ${to}`);
  if (posts.some(p => p.slug === from)) throw new Error(`prerender: ${from} is both a post and a redirect`);
  const url = `${SITE}/blog/${to}/`;
  const dir = path.join('dist', 'blog', from);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<title>Moved</title>
<link rel="canonical" href="${url}">
<meta http-equiv="refresh" content="0; url=${url}">
<script>location.replace(${JSON.stringify(url)})</script>
</head><body><p>This guide has moved: <a href="${url}">${url}</a></p></body></html>
`);
  console.log(`  301 /blog/${from} -> /blog/${to}/`);
}

console.log(`prerender: ${routes.length} routes, ${Object.keys(redirects).length} redirects`);
