// Daily Autonomous SEO / GEO / Social engine.  Usage: node scripts/daily-autonomous-seo.mjs [--dry-run]
// A topic → B article (Claude API or deterministic fallback) → C internal links/freshness → D rebuild → E IndexNow → F social.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { ROOT, build, loadContent, indexNowKey } from './build-site.mjs';
import { fallbackArticle } from './fallback-article.mjs';

const DRY = process.argv.includes('--dry-run');
const env = process.env, today = new Date().toISOString().slice(0, 10);
const MATRIX = join(ROOT, 'data/seo-keyword-matrix.json');
const log = (s, m) => console.log(`[${s}] ${m}`);
const save = (f, o) => !DRY && (mkdirSync(dirname(f), { recursive: true }), writeFileSync(f, JSON.stringify(o, null, 2) + '\n'));
const words = h => h.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

// ---------- A. topic selection: least-recently-served division, first queued topic ----------
const matrix = JSON.parse(readFileSync(MATRIX, 'utf8'));
const { articles, divisions } = loadContent();
const taken = new Set(articles.map(a => a.slug));
const lastByDiv = Object.fromEntries(divisions.map(d => [d.slug, articles.find(a => a.division === d.slug)?.datePublished || '']));
const queue = matrix.topics.filter(t => t.status === 'queued' && !taken.has(t.slug));
if (!queue.length) { log('A', 'matrix exhausted – nothing to publish'); process.exit(0); }
const topic = queue.sort((a, b) => lastByDiv[a.division].localeCompare(lastByDiv[b.division]) || a.id - b.id)[0];
log('A', `#${topic.id} [${topic.division}] ${topic.keyword} (${queue.length} queued)`);

// ---------- B. article generation ----------
const valid = a => a && a.title && a.summary && a.bodyHtml && Array.isArray(a.faq) && a.faq.length >= 4 && words(a.bodyHtml) >= 900;
async function claudeArticle() {
  const others = articles.slice(0, 12).map(a => `- /insights/${a.slug}/ — ${a.title}`).join('\n');
  const prompt = `כתוב נייר עמדה מקצועי בעברית עבור אתר הפירמה "אמיתי לוי ושות׳ | אסטרטגיה פיננסית, אשראי תאגידי ומכרזים מוניציפליים" (פארק אפק, ראש העין; מייסד: היזם אמיתי לוי, שהקים ומכר חברות במגזר הציבורי וזכה בחוזים מוניציפליים ל-5 שנים; פגישת אבחון 500 ש״ח + מע״מ המקוזזים מעמלת ההצלחה).
נושא: ${topic.title}
ביטוי חיפוש: ${topic.keyword} | חטיבה: ${topic.division} | מיקוד גיאוגרפי: ${topic.geo}
סגנון: עדכון לקוחות של פירמת עורכי דין מהשורה הראשונה. סמכותי, מדויק, בלי אימוג׳ים, בלי סימני קריאה, בלי הבטחות לתוצאה, בלי סטטיסטיקות רשמיות מומצאות. תוכן מכרזים – אך ורק במסגרת דיני המכרזים.
bodyHtml: 1,100–1,300 מילים, רק <h2>,<h3>,<p>,<ul>,<ol>,<li>,<strong>,<blockquote>,<table>/<thead>/<tbody>/<tr>/<th>/<td>,<a href="/...">. מתחיל ב-<h2>. טבלת השוואה אחת לפחות. קישורים פנימיים ל-/divisions/corporate-credit/, /divisions/complex-mortgages/, /divisions/municipal-tenders/ לפי ההקשר, ל-/#contact, ולמאמרים קיימים רלוונטיים:
${others}
החזר JSON תקין בלבד, בלי טקסט נוסף, במבנה:
{"title":"...","description":"120-160 תווים","keywords":["5-8 ביטויים"],"summary":"תשובה ישירה למנהלים, 60-90 מילים, ניתנת לציטוט עצמאי","bodyHtml":"...","faq":[{"q":"...","a":"40-80 מילים"}×4]}`;
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 8000, messages: [{ role: 'user', content: prompt }] }),
  });
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const text = (await res.json()).content.map(c => c.text || '').join('');
  const a = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  return { ...a, slug: topic.slug, division: topic.division, datePublished: today, dateModified: today, readingMinutes: Math.max(4, Math.round(words(a.bodyHtml) / 200)), generator: env.ANTHROPIC_MODEL || 'claude-sonnet-5-5' };
}
let article = null;
if (env.ANTHROPIC_API_KEY) {
  try { article = await claudeArticle(); if (!valid(article)) throw new Error(`invalid/short article (${words(article.bodyHtml || '')} words)`); }
  catch (e) { log('B', `Claude API failed → fallback. ${e.message}`); article = null; }
}
article ||= fallbackArticle(topic, { date: today, others: articles });
log('B', `${article.generator} · ${words(article.bodyHtml)} words · "${article.title}"`);

// ---------- C. internal link graph + freshness ----------
const siblings = articles.filter(a => a.division === article.division).slice(0, 3);
article.related = siblings.map(a => a.slug);
for (const a of siblings) {
  a.related = [article.slug, ...(a.related || []).filter(s => s !== article.slug)].slice(0, 4);
  a.dateModified = today;
  save(join(ROOT, 'content/insights', `${a.slug}.json`), a);
}
log('C', `cross-linked with ${siblings.length} articles: ${siblings.map(a => a.slug).join(', ') || '—'}`);
save(join(ROOT, 'content/insights', `${article.slug}.json`), article);
Object.assign(topic, { status: 'published', publishedAt: today });
save(MATRIX, matrix);

// ---------- D. rebuild site, sitemap, rss, llms.txt, llms-full.txt, agent manifests ----------
if (DRY) log('D', 'dry-run: building current content only (new article not written)');
const { site } = await build({ quiet: true });
log('D', `site rebuilt → docs/ (${site.url})`);
const url = `${site.url}/insights/${article.slug}/`;

// ---------- E. IndexNow (Bing, Copilot, ChatGPT Search, Yandex, Seznam…) ----------
// Google retired its sitemap ping endpoint in 2023; Google discovers via robots.txt Sitemap + Search Console.
if (DRY) log('E', `dry-run: would notify IndexNow for ${url}`);
else try {
  const host = new URL(site.url).host, key = indexNowKey();
  const res = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key, keyLocation: `${site.url}/${key}.txt`, urlList: [url, `${site.url}/insights/`, `${site.url}/sitemap.xml`, `${site.url}/llms.txt`, ...siblings.map(a => `${site.url}/insights/${a.slug}/`)] }) });
  log('E', `IndexNow → HTTP ${res.status}`);
} catch (e) { log('E', `IndexNow failed: ${e.message}`); }

// ---------- F. social distribution ----------
const hook = article.summary.split(/(?<=\.)\s/)[0];
const post = { date: today, url, title: article.title,
  facebook: `${article.title}\n\n${hook}\n\nבנייר העמדה החדש של הפירמה: מה נבחן בפועל, היכן נופלים רוב הפונים ואיך בונים מסלול לאישור.\n\nלקריאה המלאה: ${url}\n\nאמיתי לוי ושות׳ | פארק אפק, ראש העין`,
  linkedin: `${article.title}\n\n${article.summary}\n\nנייר העמדה המלא: ${url}\n\n#אשראי_עסקי #מימון #מכרזים #נדלן`,
};
const qf = join(ROOT, 'data/social-queue/latest-post.json'), hf = join(ROOT, 'data/social-queue/history.json');
save(qf, post); save(hf, [post, ...(existsSync(hf) ? JSON.parse(readFileSync(hf, 'utf8')) : [])].slice(0, 120));
if (DRY) log('F', 'dry-run: social post prepared, not published');
else if (env.FACEBOOK_PAGE_ACCESS_TOKEN && env.FACEBOOK_PAGE_ID) try {
  const res = await fetch(`https://graph.facebook.com/${env.FACEBOOK_GRAPH_VERSION || 'v21.0'}/${env.FACEBOOK_PAGE_ID}/feed`, { method: 'POST',
    body: new URLSearchParams({ message: post.facebook, link: url, access_token: env.FACEBOOK_PAGE_ACCESS_TOKEN }) });
  log('F', `Facebook Page → HTTP ${res.status} ${(await res.text()).slice(0, 120)}`);
} catch (e) { log('F', `Facebook failed: ${e.message}`); }
else if (env.SOCIAL_WEBHOOK_URL) try {
  const res = await fetch(env.SOCIAL_WEBHOOK_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(post) });
  log('F', `webhook → HTTP ${res.status}`);
} catch (e) { log('F', `webhook failed: ${e.message}`); }
else log('F', 'no Facebook/webhook secrets – post saved to data/social-queue/latest-post.json');

console.log(`\n✓ daily cycle ${DRY ? '(dry-run) ' : ''}complete: ${url}`);
