// Inspirational Search helper — a small, free Cloudflare Worker.
//
// Browsers can't read other websites' pages (CORS), so the web app asks this helper to:
//   GET /health                      -> { ok: true }
//   GET /meta?url=<article url>      -> { image, title, description, date }   (finds the card photo)
//   GET /feed?site=<domain[/path]>   -> the site's RSS/Atom feed as text     (Standard search)
//   GET /img?url=<image url>         -> the image bytes                       (for sites that block hotlinking)
//   GET /search?site=<domain>&q=<terms> -> the site's own search results as a feed (WordPress sites),
//                                       so Standard search covers the whole archive, not just the latest posts
//
// It never runs scripts, never stores anything, and only returns page metadata, feeds and images.
// Responses are cached at Cloudflare's edge to keep usage (and the free daily quota) low.

const UA = 'Mozilla/5.0 (compatible; InspirationalSearchHelper/1.0; +https://github.com/Blastpheem/inspirational-search)';
const MAX_FEED = 3_000_000, MAX_IMG = 12_000_000;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'GET') return json({ error: 'GET only' }, 405, cors);
    if (cors === null) return json({ error: 'origin not allowed' }, 403, {});
    try {
      switch (url.pathname) {
        case '/':
        case '/health': return json({ ok: true, service: 'inspirational-search-helper' }, 200, cors);
        case '/meta': return await cached(request, ctx, 86400, () => meta(url, env), cors);
        case '/feed': return await cached(request, ctx, 1800, () => feed(url, env), cors);
        case '/search': return await cached(request, ctx, 3600, () => search(url, env), cors);
        case '/img': return await cached(request, ctx, 7 * 86400, () => img(url, env), cors);
        default: return json({ error: 'not found' }, 404, cors);
      }
    } catch (e) {
      return json({ error: String(e.message || e) }, e.status || 502, cors);
    }
  },
};

// ---------- safety ----------
function corsHeaders(request, env) {
  const allowed = String(env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);
  const origin = request.headers.get('Origin');
  const base = { 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
  if (allowed.includes('*')) return { ...base, 'Access-Control-Allow-Origin': '*' };
  if (!origin) return base; // direct visits (no Origin) are fine, they just get no CORS header
  return allowed.includes(origin) ? { ...base, 'Access-Control-Allow-Origin': origin } : null;
}
function fail(message, status = 400) { const e = new Error(message); e.status = status; return e; }
// Only public http(s) web addresses: no IP literals, localhost, internal names or odd ports.
function publicUrl(raw, env) {
  let u;
  try { u = new URL(raw); } catch { throw fail('bad url'); }
  if (!/^https?:$/.test(u.protocol)) throw fail('http(s) only');
  if (u.username || u.password) throw fail('credentials not allowed');
  const h = u.hostname.toLowerCase();
  const local = env.ALLOW_LOCAL === '1';
  if (!local) {
    if (u.port && u.port !== '80' && u.port !== '443') throw fail('port not allowed');
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) throw fail('host not allowed');
    if (/^\d+\.\d+\.\d+\.\d+$/.test(h) || h.includes(':') || h.startsWith('[')) throw fail('IP addresses not allowed');
  }
  return u;
}
async function get(u, env, accept, extra = {}) {
  let url = u, res;
  for (let hop = 0; hop < 5; hop++) {
    res = await fetch(url.href, { headers: { 'User-Agent': UA, Accept: accept, ...extra }, redirect: 'manual', cf: { cacheTtl: 3600 } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) { url = publicUrl(new URL(res.headers.get('Location'), url).href, env); continue; }
    return { res, url };
  }
  throw fail('too many redirects', 502);
}
async function cached(request, ctx, ttl, make, cors) {
  const cache = caches.default;
  const key = new Request(new URL(request.url).href, { method: 'GET' });
  let res = await cache.match(key);
  if (!res) {
    res = await make();
    if (res.status === 200) {
      res = new Response(res.body, res);
      res.headers.set('Cache-Control', `public, max-age=${ttl}`);
      ctx.waitUntil(cache.put(key, res.clone()));
    }
  }
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  return out;
}
const json = (obj, status, headers) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });
async function readCapped(res, max) {
  const reader = res.body.getReader(); const chunks = []; let n = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; n += value.length; if (n > max) { reader.cancel(); throw fail('too large', 413); } chunks.push(value); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

// ---------- /meta: find a page's main photo with the streaming HTMLRewriter (very low CPU) ----------
const BAD_IMG = /logo|icon|avatar|sprite|favicon|placeholder|blank|pixel|spacer|badge|emoji|gravatar|\.svg(\?|$)|^data:/i;
async function meta(url, env) {
  const page = publicUrl(url.searchParams.get('url') || '', env);
  let { res, url: final } = await get(page, env, 'text/html,application/xhtml+xml');
  if (!res.ok && !page.hostname.startsWith('www.')) {
    const w = new URL(page.href); w.hostname = 'www.' + w.hostname;
    try { ({ res, url: final } = await get(w, env, 'text/html,application/xhtml+xml')); } catch {}
  }
  if (!res.ok) throw fail('page returned ' + res.status, 502);
  if (!/html/i.test(res.headers.get('Content-Type') || 'text/html')) throw fail('not an html page', 415);
  const m = {}; let ld = '', inLd = false, inArticle = 0, firstImg = '', title = '';
  const setOnce = (k, v) => { if (v && !m[k]) m[k] = v.trim(); };
  const rw = new HTMLRewriter()
    .on('meta', { element(e) {
      const k = (e.getAttribute('property') || e.getAttribute('name') || e.getAttribute('itemprop') || '').toLowerCase();
      const v = e.getAttribute('content');
      if (!k || !v) return;
      if (['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image'].includes(k)) setOnce('img:' + k, v);
      if (k === 'og:description' || k === 'description') setOnce('description', v);
      if (k === 'article:published_time') setOnce('date', v);
      if (k === 'og:title') setOnce('title', v);
    } })
    .on('link[rel="image_src"]', { element(e) { setOnce('img:image_src', e.getAttribute('href')); } })
    .on('script[type="application/ld+json"]', { element() { inLd = true; }, text(t) { if (inLd && ld.length < 200000) ld += t.text; if (t.lastInTextNode) inLd = false; } })
    .on('title', { text(t) { if (title.length < 300) title += t.text; } })
    .on('article img, main img', { element(e) {
      if (firstImg) return;
      let src = e.getAttribute('data-src') || e.getAttribute('data-lazy-src') || e.getAttribute('data-original') || e.getAttribute('src') || '';
      const set = e.getAttribute('data-srcset') || e.getAttribute('srcset');
      if (set) { const best = set.split(',').map(x => x.trim().split(/\s+/)).sort((a, b) => parseInt(b[1] || 0) - parseInt(a[1] || 0))[0]; if (best?.[0]) src = best[0]; }
      const w = parseInt(e.getAttribute('width') || '0', 10);
      if (src && !BAD_IMG.test(src) && !(w && w < 300)) firstImg = src;
    } });
  // Only the first ~600 KB of a page is needed.
  const body = await readCapped(res, 8_000_000).catch(() => null);
  if (body) await rw.transform(new Response(body.slice(0, 600_000), { headers: { 'Content-Type': 'text/html' } })).arrayBuffer();
  let image = ['og:image:secure_url', 'og:image', 'og:image:url', 'twitter:image', 'twitter:image:src', 'image', 'image_src'].map(k => m['img:' + k]).find(Boolean) || jsonLdImage(ld) || firstImg || '';
  if (image && BAD_IMG.test(image)) image = firstImg && !BAD_IMG.test(firstImg) ? firstImg : '';
  try { image = image ? new URL(image, final).href : ''; } catch { image = ''; }
  return json({ image, title: (m.title || title).trim().slice(0, 300), description: (m.description || '').slice(0, 500), date: m.date || '', url: final.href }, 200, {});
}
function jsonLdImage(text) {
  if (!text) return '';
  for (const chunk of text.split(/(?<=\})\s*(?=\{)/)) {
    try {
      const stack = [JSON.parse(chunk)];
      while (stack.length) {
        const n = stack.shift();
        if (!n || typeof n !== 'object') continue;
        if (Array.isArray(n)) { stack.push(...n); continue; }
        const img = n.image || n.thumbnailUrl;
        if (img) { const v = typeof img === 'string' ? img : Array.isArray(img) ? (typeof img[0] === 'string' ? img[0] : img[0]?.url) : img.url; if (v && !BAD_IMG.test(v)) return v; }
        if (n['@graph']) stack.push(n['@graph']);
      }
    } catch {}
  }
  return '';
}

// ---------- /feed: find and return a site's RSS/Atom feed (the browser parses and scores it) ----------
async function feed(url, env) {
  const site = String(url.searchParams.get('site') || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./%]*)?$/i.test(site) && env.ALLOW_LOCAL !== '1') throw fail('bad site');
  const base = publicUrl((env.ALLOW_LOCAL === '1' && /^[\d.]+:\d+/.test(site) ? 'http://' : 'https://') + site, env);
  const candidates = [];
  try {
    const { res, url: final } = await get(base, env, 'text/html').catch(() => get(new URL(base.href.replace('://', '://www.')), env, 'text/html'));
    if (res.ok) {
      const rw = new HTMLRewriter().on('link[rel="alternate"]', { element(e) {
        const t = (e.getAttribute('type') || '').toLowerCase(), href = e.getAttribute('href');
        if (href && /rss|atom/.test(t) && !/comments/i.test(href)) { try { candidates.push(new URL(href, final).href); } catch {} }
      } });
      await rw.transform(res).arrayBuffer();
    }
  } catch {}
  const roots = [base.href.replace(/\/$/, ''), base.origin];
  // Some sites only answer on www. (e.g. dezeen.com) — try that variant too.
  if (!base.hostname.startsWith('www.')) { const w = new URL(base.href); w.hostname = 'www.' + w.hostname; roots.unshift(w.href.replace(/\/$/, '')); }
  for (const r of roots) for (const p of ['/feed/', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml']) candidates.push(r + p);
  for (const c of [...new Set(candidates)].slice(0, 14)) {
    try {
      const { res, url: final } = await get(publicUrl(c, env), env, 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5');
      if (!res.ok) continue;
      const bytes = await readCapped(res, MAX_FEED);
      const head = new TextDecoder().decode(bytes.slice(0, 2000));
      if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(head)) continue;
      return new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'X-Feed-Url': final.href, 'Access-Control-Expose-Headers': 'X-Feed-Url' } });
    } catch {}
  }
  return json({ error: 'no feed found' }, 404, {});
}

// ---------- /search: a site's own search results as RSS (WordPress: /?s=terms&feed=rss2) ----------
// Returns 200 + the feed when the site honours the search (channel title mentions the search, or items
// differ from the plain feed); 404 when the site has no searchable feed.
async function search(url, env) {
  const site = String(url.searchParams.get('site') || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const q = String(url.searchParams.get('q') || '').trim().slice(0, 120);
  if (!q) throw fail('missing q');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}(\/[\w\-./%]*)?$/i.test(site) && env.ALLOW_LOCAL !== '1') throw fail('bad site');
  const scheme = env.ALLOW_LOCAL === '1' && /^[\d.]+:\d+/.test(site) ? 'http://' : 'https://';
  const hosts = site.startsWith('www.') || /^[\d.]+:/.test(site) ? [site] : ['www.' + site, site];
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  // 1) WordPress search feed — only used when the site really ran the search.
  for (const h of hosts) {
    for (const path of [`/?s=${encodeURIComponent(q)}&feed=rss2`, `/feed/?s=${encodeURIComponent(q)}`]) {
      try {
        const { res, url: final } = await get(publicUrl(scheme + h + path, env), env, 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5');
        if (!res.ok) continue;
        const bytes = await readCapped(res, MAX_FEED);
        const text = new TextDecoder().decode(bytes.slice(0, 4000));
        if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(text)) continue;
        const title = ((text.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').toLowerCase();
        if (!/search|results|searched|recherche|suche|検索|搜索/.test(title) && !words.some(w => title.includes(w))) break; // plain feed: search ignored
        return new Response(bytes, { status: 200, headers: { 'Content-Type': 'application/xml; charset=utf-8', 'X-Feed-Url': final.href, 'X-Search': 'feed', 'Access-Control-Expose-Headers': 'X-Feed-Url, X-Search' } });
      } catch {}
    }
  }
  // 2) The site's normal search page (?s=): pick out article links.
  for (const h of hosts) {
    try {
      const { res, url: final } = await get(publicUrl(`${scheme}${h}/?s=${encodeURIComponent(q)}`, env), env, 'text/html');
      if (!res.ok || !/html/i.test(res.headers.get('Content-Type') || '')) continue;
      const items = []; let cur = null, depth = 0;
      const skip = /\/(tag|tags|category|categories|author|page|search|feed|wp-|login|account|subscribe|newsletter|shop|about|contact|privacy|terms)(\/|$|\?)|[?&](s|p|page)=|#/i;
      const add = (href, text) => {
        text = text.replace(/\s+/g, ' ').trim();
        if (!href || text.length < 18 || text.length > 220) return;
        let u; try { u = new URL(href, final); } catch { return; }
        if (u.hostname.replace(/^www\./, '') !== final.hostname.replace(/^www\./, '') || skip.test(u.pathname + u.search) || u.pathname.length < 8) return;
        if (!items.some(i => i.url === u.href)) items.push({ title: text, url: u.href });
      };
      const rw = new HTMLRewriter()
        .on('article a[href], h2 a[href], h3 a[href], .post-title a[href], .entry-title a[href]', {
          element(e) { cur = { href: e.getAttribute('href'), text: '' }; depth++; e.onEndTag(() => { if (cur) add(cur.href, cur.text); cur = null; depth--; }); },
          text(t) { if (cur && cur.text.length < 400) cur.text += t.text; },
        });
      const body = await readCapped(res, 6_000_000).catch(() => null);
      if (body) await rw.transform(new Response(body.slice(0, 1_500_000), { headers: { 'Content-Type': 'text/html' } })).arrayBuffer();
      if (items.length >= 3) return json({ mode: 'page', url: final.href, items: items.slice(0, 40) }, 200, { 'X-Search': 'page', 'Access-Control-Expose-Headers': 'X-Search' });
    } catch {}
  }
  return json({ error: 'site search not available' }, 404, {});
}

// ---------- /img: pass an image through (only images, size-capped) ----------
async function img(url, env) {
  const u = publicUrl(url.searchParams.get('url') || '', env);
  const { res } = await get(u, env, 'image/avif,image/webp,image/*;q=0.9', { Referer: u.origin + '/' });
  if (!res.ok) throw fail('image returned ' + res.status, 502);
  const type = res.headers.get('Content-Type') || '';
  if (!/^image\/(jpeg|png|gif|webp|avif)/i.test(type)) throw fail('not an image', 415);
  const bytes = await readCapped(res, MAX_IMG);
  return new Response(bytes, { status: 200, headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } });
}
