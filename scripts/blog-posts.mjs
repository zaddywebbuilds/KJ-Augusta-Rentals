/**
 * Reads every published post from public/posts/*.json, newest first.
 *
 * Shared by build-seo.mjs (sitemap) and prerender.mjs (static pages) so the two
 * always agree on which posts exist. A post that fails to parse or is missing a
 * slug/title/content fails the build, rather than quietly going unindexed.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const DIR = 'public/posts';

export async function loadPosts() {
  const files = (await readdir(DIR)).filter(
    f => f.endsWith('.json') && f !== 'index.json' && f !== 'redirects.json'
  );
  const posts = [];
  for (const f of files) {
    const p = JSON.parse(await readFile(path.join(DIR, f), 'utf8'));
    for (const k of ['slug', 'title', 'content']) {
      if (!p[k]) throw new Error(`blog-posts: ${f} has no ${k}`);
    }
    if (`${p.slug}.json` !== f) throw new Error(`blog-posts: ${f} has slug ${p.slug}`);
    posts.push(p);
  }
  return posts.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
}

/** Old post slug -> the post it was merged into. */
export async function loadRedirects() {
  try {
    return JSON.parse(await readFile(path.join(DIR, 'redirects.json'), 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
}
