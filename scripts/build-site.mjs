// Static site builder: content/ + data/ → docs/ (pure pre-rendered HTML, zero JS dependencies).
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs');
const readJSON = f => JSON.parse(readFileSync(f, 'utf8'));
const dirJSON = d => existsSync(d) ? readdirSync(d).filter(f => f.endsWith('.json')).map(f => readJSON(join(d, f))) : [];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const strip = h => String(h).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fmtDate = d => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });

export function indexNowKey() {
  const f = join(ROOT, 'data/indexnow-key.txt');
  if (!existsSync(f)) writeFileSync(f, randomBytes(16).toString('hex'));
  return readFileSync(f, 'utf8').trim();
}

export function loadContent() {
  return {
    divisions: dirJSON(join(ROOT, 'content/divisions')).sort((a, b) => a.num.localeCompare(b.num)),
    articles: dirJSON(join(ROOT, 'content/insights')).sort((a, b) => b.datePublished.localeCompare(a.datePublished) || a.slug.localeCompare(b.slug)),
  };
}

export async function build({ quiet = false } = {}) {
  const { site, nav, home } = await import(pathToFileURL(join(ROOT, 'content/site.mjs')).href + '?t=' + Date.now());
  const { divisions, articles } = loadContent();
  const BASE = new URL(site.url).pathname.replace(/\/$/, '');
  const L = p => BASE + p;                       // internal link
  const A = p => site.url + p;                   // absolute URL
  const rel = h => String(h).replace(/href=(["'])\/(?!\/)/g, `href=$1${BASE}/`);
  const divBy = Object.fromEntries(divisions.map(d => [d.slug, d]));
  const wa = (t = 'שלום, אבקש לתאם פגישת אבחון במשרד בפארק אפק.') => `https://wa.me/${site.whatsapp}?text=${encodeURIComponent(t)}`;
  const now = new Date().toISOString();
  const files = {};
  const put = (p, c) => (files[p] = c);

  // ---------- JSON-LD knowledge graph ----------
  const ORG = A('/#firm'), PER = A('/#amitai-levi'), WEB = A('/#website');
  const baseGraph = [
    { '@type': ['FinancialService', 'ProfessionalService', 'LocalBusiness'], '@id': ORG, name: site.name, alternateName: site.nameEn, description: home.description, url: A('/'), telephone: site.phone, ...(site.email && { email: site.email }), founder: { '@id': PER }, priceRange: '₪₪₪',
      address: { '@type': 'PostalAddress', streetAddress: site.address.street, addressLocality: site.address.city, addressRegion: site.address.region, addressCountry: site.address.country },
      geo: { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lng }, areaServed: site.areaServed.map(n => ({ '@type': 'Place', name: n })),
      openingHours: 'Su-Th 09:00-18:00', knowsAbout: ['אשראי עסקי', 'קרנות בערבות מדינה', 'משכנתאות מורכבות', 'איחוד הלוואות', 'מכרזים מוניציפליים', 'תנאי סף', 'ערבויות ביצוע'],
      hasOfferCatalog: { '@type': 'OfferCatalog', name: 'חטיבות המומחיות', itemListElement: divisions.map(d => ({ '@type': 'Offer', itemOffered: { '@id': A(`/divisions/${d.slug}/#service`) } })) },
      makesOffer: { '@type': 'Offer', name: 'פגישת אבחון ופתיחת תיק', price: site.fee.amount, priceCurrency: site.fee.currency, description: `${site.fee.text} — ${site.fee.note}` } },
    { '@type': 'Person', '@id': PER, name: site.founder, alternateName: site.founderEn, jobTitle: 'מייסד וראש הפירמה', worksFor: { '@id': ORG }, description: 'יזם שהקים, הוביל ומכר חברות במגזר הציבורי והחינוכי; זכה וניהל חוזים מוניציפליים רב-שנתיים; מומחה לאסטרטגיה פיננסית ולמכרזי רשויות.', knowsAbout: ['מכרזים מוניציפליים', 'אשראי תאגידי', 'אסטרטגיה פיננסית'] },
    { '@type': 'WebSite', '@id': WEB, url: A('/'), name: site.name, inLanguage: 'he-IL', publisher: { '@id': ORG } },
    ...divisions.map(d => ({ '@type': 'Service', '@id': A(`/divisions/${d.slug}/#service`), name: d.title, serviceType: d.shortTitle, description: d.description, provider: { '@id': ORG }, areaServed: 'IL', url: A(`/divisions/${d.slug}/`) })),
  ];
  const crumbs = list => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([n, p], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: A(p) })) });
  const faqLD = (faq, url) => ({ '@type': 'FAQPage', '@id': A(url + '#faq'), mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  const qa = f => f.map(x => Array.isArray(x) ? x : [x.q, x.a]);

  // ---------- layout ----------
  const header = `<div class="strip"><div class="wrap"><span>פארק אפק, ראש העין | ${esc(site.tagline)} | <b>דיסקרטיות מוחלטת</b></span><span>${esc(site.hours)}</span></div></div>
<header class="site"><div class="wrap"><a class="brand" href="${L('/')}" aria-label="${esc(site.name)} – עמוד הבית"><span class="mono" aria-hidden="true">AL</span><span class="brand-t">אמיתי לוי<small>אסטרטגיה פיננסית ומכרזים</small></span></a>
<nav class="main" aria-label="ניווט ראשי"><ul>${nav.map(([t, h]) => `<li><a href="${L(h)}">${t}</a></li>`).join('')}</ul></nav>
<a class="btn btn-frame" href="${L('/#contact')}">תיאום פגישת אסטרטגיה</a>
<details class="menu"><summary aria-label="תפריט">תפריט</summary><ul>${nav.map(([t, h]) => `<li><a href="${L(h)}">${t}</a></li>`).join('')}<li><a href="${L('/#contact')}">תיאום פגישת אסטרטגיה</a></li></ul></details></div></header>`;
  const footer = `<footer class="site" aria-label="מידע על הפירמה"><div class="wrap"><div class="cols">
<div><a class="brand" href="${L('/')}"><span class="mono">AL</span><span class="brand-t">${esc(site.name)}<small>${esc(site.tagline)}</small></span></a><p style="margin-top:22px;max-width:380px">פירמת בוטיק לאסטרטגיה פיננסית, גיוס אשראי, משכנתאות מורכבות ומכרזים מוניציפליים. ${esc(site.address.street)}, ${esc(site.address.city)}.</p></div>
<div><h4>חטיבות</h4><ul>${divisions.map(d => `<li><a href="${L(`/divisions/${d.slug}/`)}">${esc(d.shortTitle)}</a></li>`).join('')}</ul></div>
<div><h4>ידע</h4><ul><li><a href="${L('/insights/')}">סקירות וניירות עמדה</a></li><li><a href="${L('/rss.xml')}">פיד RSS</a></li><li><a href="${L('/llms.txt')}">llms.txt</a></li><li><a href="${L('/api/services.json')}">Services API</a></li></ul></div>
<div><h4>התקשרות</h4><ul><li><a href="${L('/#contact')}">תיאום פגישה</a></li><li><a href="${wa()}" rel="noopener">וואטסאפ ישיר</a></li><li><a href="tel:${site.phone.replace(/[^+\d]/g, '')}">${esc(site.phone)}</a></li></ul></div></div>
<div class="legal"><span>© ${new Date().getFullYear()} ${esc(site.name)}. כל הזכויות שמורות.</span><span>התוכן באתר הוא מידע כללי ואינו מהווה ייעוץ משפטי, ייעוץ השקעות או הצעה לאשראי. אישור אשראי, משכנתא או זכייה במכרז נתונים לשיקול דעת הגורם המממן או הרשות.</span></div></div></footer>
<a class="wa" href="${wa()}" rel="noopener" aria-label="פנייה בוואטסאפ">וואטסאפ VIP</a>`;
  const page = ({ path, title, description, graph = [], body, type = 'website', extraHead = '' }) => {
    const url = A(path);
    const ld = { '@context': 'https://schema.org', '@graph': [...baseGraph, { '@type': 'WebPage', '@id': url + '#webpage', url, name: title, description, inLanguage: 'he-IL', isPartOf: { '@id': WEB }, about: { '@id': ORG }, dateModified: now }, ...graph] };
    return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${url}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large"><meta name="theme-color" content="#060C17">
<meta property="og:type" content="${type}"><meta property="og:locale" content="he_IL"><meta property="og:site_name" content="${esc(site.name)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}">
<link rel="icon" href="${L('/favicon.svg')}" type="image/svg+xml"><link rel="alternate" type="application/rss+xml" title="${esc(site.name)} – סקירות" href="${L('/rss.xml')}"><link rel="alternate" type="text/markdown" title="llms.txt" href="${L('/llms.txt')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Assistant:wght@300;400;500;600&family=Frank+Ruhl+Libre:wght@400;500;700&family=Heebo:wght@300;400;500;600&display=swap">
<link rel="stylesheet" href="${L('/assets/site.css')}">${extraHead}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>
<body><a class="skip" href="#main">דילוג לתוכן</a>${header}<main id="main">${body}</main>${footer}</body></html>`;
  };
  const kick = t => `<div class="kicker"><span class="eyebrow">${t}</span></div>`;
  const faqHTML = f => `<div class="faq">${qa(f).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
  const insCards = list => `<div class="ins">${list.map(a => `<article><time datetime="${a.datePublished}">${fmtDate(a.datePublished)} · ${esc(divBy[a.division]?.shortTitle || '')}</time><h3><a href="${L(`/insights/${a.slug}/`)}">${esc(a.title)}</a></h3><p>${esc(a.description)}</p></article>`).join('')}</div>`;
  const ctaBox = `<div class="box cta-box"><h4>פגישת אבחון במשרד</h4><p>פארק אפק, ראש העין. ${esc(site.fee.text)} – ${esc(site.fee.note)}.</p><a class="btn btn-gold" href="${L('/#contact')}">תיאום פגישה</a></div>`;

  // ---------- homepage ----------
  const topics = divisions.map(d => `<option>${esc(d.shortTitle)}</option>`).join('');
  put('index.html', page({ path: '/', title: home.title, description: home.description, graph: [faqLD(home.faq, '/')], body: `
<section class="hero" aria-label="פתיח"><div class="wrap"><span class="eyebrow">${home.eyebrow}</span><h1>${esc(home.headline)}</h1>
<div class="sub">${home.sub.map(p => `<p>${esc(p)}</p>`).join('')}</div>
<div class="ctas"><a class="btn btn-gold" href="${L('/#contact')}">לתיאום פגישת אבחון אישית במשרד</a><a class="btn btn-ghost" href="${L('/#divisions')}">סקירת חטיבות המשרד</a></div></div></section>
<section class="dark" style="padding:0" aria-label="ניסיון ומוניטין"><div class="wrap"><div class="pillars">${home.pillars.map(([h, p]) => `<div><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div></div></section>
<section class="ivory" id="firm" aria-labelledby="firm-h"><div class="wrap letter"><aside>${kick('THE FIRM')}<h2 class="sec" id="firm-h">דבר ראש הפירמה – שכבה אחת מעל</h2><p class="q">״הלקוח לא צריך עוד יועץ. הוא צריך מי שמחזיק את ההגה עד שהכסף בחשבון.״</p></aside>
<div><div class="prose">${home.letter.map(p => `<p>${esc(p)}</p>`).join('')}</div><div class="sig"><span class="mono" style="color:#7C6232">AL</span><div><b>אמיתי לוי</b><br><span>מייסד וראש הפירמה</span></div></div></div></div></section>
<section class="slate" id="divisions" aria-labelledby="div-h"><div class="wrap">${kick('PRACTICE DIVISIONS')}<h2 class="sec" id="div-h">שלוש חטיבות מומחיות. מוקד סמכות אחד.</h2><p class="lede">כל חטיבה מאוישת במומחי ביצוע ייעודיים ופועלת תחת ניהולו הישיר של אמיתי לוי, כך שתיק שנוגע במימון, בנדל״ן ובמכרז בעת ובעונה אחת – מנוהל כמהלך אחד.</p>
<div class="divs">${divisions.map(d => `<article class="div-card"><span class="n">חטיבה ${d.num}</span><h3>${esc(d.title)}</h3><p>${esc(d.cardText)}</p><a class="more" href="${L(`/divisions/${d.slug}/`)}">לעמוד החטיבה המלא</a></article>`).join('')}</div></div></section>
<section class="stone" id="method" aria-labelledby="m-h"><div class="wrap">${kick('METHODOLOGY')}<h2 class="sec" id="m-h">מתודולוגיית הליווי השקופה שלנו</h2><p class="lede">ארבעה שלבים, אחריות אחת. הלקוח יודע בכל רגע היכן עומד התיק, מי מטפל בו ומה הצעד הבא.</p>
<div class="steps">${home.method.map(([h, p], i) => `<div class="step"><span class="n">0${i + 1}</span><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>
<div class="fee"><div><b>פגישת אבחון ופתיחת תיק: ${esc(site.fee.text)}</b><br><span class="meta">${esc(site.fee.note)}.</span></div><a class="btn btn-ink" href="${L('/#contact')}">תיאום פגישה במשרד</a></div></div></section>
<section class="dark" id="cases" aria-labelledby="c-h"><div class="wrap">${kick('SELECTED MANDATES')}<h2 class="sec" id="c-h">מהלכים ותיקים נבחרים מהשטח</h2><p class="lede">פרטי הלקוחות הושמטו ושונו לשמירה על דיסקרטיות. המספרים משקפים את תוצאות המהלך.</p>
<div class="cases">${home.cases.map(c => `<article class="case"><div><div class="m">${esc(c.metric)}</div><div class="ml">${esc(c.metricLabel)}</div></div><div><span class="tag">${esc(c.tag)}</span><h3>${esc(c.title)}</h3><dl><div><dt>האתגר</dt><dd>${esc(c.challenge)}</dd></div><div><dt>המהלך האסטרטגי</dt><dd>${esc(c.move)}</dd></div><div><dt>התוצאה</dt><dd>${esc(c.result)}</dd></div></dl></div></article>`).join('')}</div></div></section>
<section class="ivory" id="insights" aria-labelledby="i-h"><div class="wrap">${kick('INSIGHTS & POSITION PAPERS')}<h2 class="sec" id="i-h">סקירות וניירות עמדה</h2><p class="lede">ניתוחים מעמיקים בנושאי אשראי, נדל״ן ומכרזים, בסגנון עדכון לקוחות של פירמה מובילה. מתעדכן באופן שוטף.</p>${insCards(articles.slice(0, 6))}<p style="margin-top:48px"><a class="btn btn-ink" href="${L('/insights/')}">לכל הסקירות</a></p></div></section>
<section class="stone" id="faq" aria-labelledby="f-h"><div class="wrap">${kick('FAQ')}<h2 class="sec" id="f-h">שאלות נפוצות</h2>${faqHTML(home.faq)}</div></section>
<section class="dark" id="contact" aria-labelledby="ct-h"><div class="wrap contact"><div>${kick('CONSULTATION')}<h2 class="sec" id="ct-h">תיאום פגישת אסטרטגיה במשרד</h2><p class="lede">פגישות מתקיימות בתיאום מראש בלבד, במשרד הפירמה בפארק אפק, ראש העין. כל פנייה נבחנת אישית ובדיסקרטיות מלאה.</p>
<dl><div><dt>משרד</dt><dd>${esc(site.address.street)}, ${esc(site.address.city)}</dd></div><div><dt>פגישת אבחון</dt><dd>${esc(site.fee.text)} · מקוזז מעמלת ההצלחה</dd></div><div><dt>קו ישיר</dt><dd><a href="tel:${site.phone.replace(/[^+\d]/g, '')}">${esc(site.phone)}</a></dd></div><div><dt>שעות</dt><dd>${esc(site.hours)}</dd></div></dl>
<p style="margin-top:36px"><a class="btn btn-gold" href="${wa()}" rel="noopener">קו וואטסאפ VIP ישיר</a></p></div>
<form class="lead" action="https://wa.me/${site.whatsapp}" method="get" aria-label="טופס פנייה דיסקרטי" onsubmit="var f=this;f.text.value='פנייה מהאתר\\nשם: '+f.n.value+'\\nטלפון: '+f.p.value+'\\nתחום: '+f.t.value+'\\n'+f.m.value;f.n.disabled=f.p.disabled=f.t.disabled=f.m.disabled=true">
<label>שם מלא<input name="n" required autocomplete="name"></label><label>טלפון<input name="p" type="tel" required autocomplete="tel"></label>
<label>תחום הפנייה<select name="t">${topics}<option>אחר</option></select></label><label>בקצרה – מה האתגר?<textarea name="m" rows="3"></textarea></label><input type="hidden" name="text" value="שלום, אבקש לתאם פגישת אבחון.">
<button class="btn btn-gold" type="submit">שליחת פנייה דיסקרטית</button><p class="fine">הפנייה נשלחת ישירות לקו הוואטסאפ של הפירמה. הפרטים אינם נשמרים באתר ואינם מועברים לצד שלישי.</p></form></div></section>` }));

  // ---------- division pages ----------
  for (const d of divisions) {
    const path = `/divisions/${d.slug}/`, rela = articles.filter(a => a.division === d.slug).slice(0, 5);
    put(`divisions/${d.slug}/index.html`, page({ path, title: `${d.title} | ${site.name}`, description: d.description,
      graph: [crumbs([['ראשי', '/'], ['חטיבות המומחיות', '/#divisions'], [d.shortTitle, path]]), faqLD(qa(d.faq), path)], body: `
<section class="dark page-hero"><div class="wrap"><nav class="crumbs" aria-label="פירורי לחם"><a href="${L('/')}">ראשי</a><span>/</span><a href="${L('/#divisions')}">חטיבות המומחיות</a><span>/</span>${esc(d.shortTitle)}</nav>
<span class="eyebrow">${esc(d.eyebrow)}</span><h1>חטיבה ${d.num} | ${esc(d.title)}</h1><p class="lede">${esc(d.lead)}</p><div class="ctas"><a class="btn btn-gold" href="${L('/#contact')}">לתיאום פגישת אבחון</a></div></div></section>
<section class="ivory"><div class="wrap layout"><article class="article">${rel(d.bodyHtml)}
<h2>תחומי הטיפול בחטיבה</h2><div class="services">${d.services.map(s => `<div><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('')}</div>
<h2>למי החטיבה מיועדת</h2><ul>${d.whoFor.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
<h2>שאלות נפוצות</h2>${faqHTML(d.faq)}</article>
<aside class="side" aria-label="מידע נוסף">${ctaBox}<div class="box"><h4>חטיבות נוספות</h4><ul>${divisions.filter(x => x !== d).map(x => `<li><a href="${L(`/divisions/${x.slug}/`)}">${esc(x.title)}</a></li>`).join('')}</ul></div>
${rela.length ? `<div class="box"><h4>ניירות עמדה בתחום</h4><ul>${rela.map(a => `<li><a href="${L(`/insights/${a.slug}/`)}">${esc(a.title)}</a></li>`).join('')}</ul></div>` : ''}</aside></div></section>` }));
  }

  // ---------- insights ----------
  put('insights/index.html', page({ path: '/insights/', title: `סקירות וניירות עמדה | ${site.name}`, description: 'ניירות עמדה וסקירות מקצועיות בנושאי אשראי עסקי, קרנות בערבות מדינה, משכנתאות מורכבות, איחוד הלוואות ומכרזים מוניציפליים.',
    graph: [crumbs([['ראשי', '/'], ['סקירות וניירות עמדה', '/insights/']]), { '@type': 'CollectionPage', '@id': A('/insights/#collection'), hasPart: articles.map(a => ({ '@id': A(`/insights/${a.slug}/#article`) })) }], body: `
<section class="dark page-hero"><div class="wrap"><nav class="crumbs"><a href="${L('/')}">ראשי</a><span>/</span>סקירות וניירות עמדה</nav><span class="eyebrow">INSIGHTS & POSITION PAPERS</span><h1>סקירות וניירות עמדה</h1><p class="lede">ניתוחים מקצועיים למנכ״לים, לבעלי עסקים ולבעלי נכסים – על אשראי, מימון, נדל״ן ומכרזי רשויות. ${articles.length} פרסומים.</p></div></section>
<section class="ivory"><div class="wrap">${divisions.map(d => { const l = articles.filter(a => a.division === d.slug); return l.length ? `<h2 class="sec" style="font-size:30px;margin-top:20px">${esc(d.title)}</h2>${insCards(l)}<hr class="hair" style="margin:70px 0 40px">` : ''; }).join('')}</div></section>` }));

  for (const a of articles) {
    const path = `/insights/${a.slug}/`, d = divBy[a.division];
    const related = (a.related || []).map(s => articles.find(x => x.slug === s)).filter(Boolean);
    const more = related.length ? related : articles.filter(x => x !== a && x.division === a.division).slice(0, 3);
    put(`insights/${a.slug}/index.html`, page({ path, type: 'article', title: `${a.title} | ${site.name}`, description: a.description,
      extraHead: `<meta property="article:published_time" content="${a.datePublished}"><meta property="article:modified_time" content="${a.dateModified}">`,
      graph: [crumbs([['ראשי', '/'], ['סקירות וניירות עמדה', '/insights/'], [a.title, path]]), faqLD(qa(a.faq), path),
        { '@type': 'Article', '@id': A(path + '#article'), headline: a.title, description: a.description, abstract: a.summary, inLanguage: 'he-IL', datePublished: a.datePublished, dateModified: a.dateModified, author: { '@id': PER }, publisher: { '@id': ORG }, mainEntityOfPage: A(path), keywords: a.keywords.join(', '), articleSection: d?.title, wordCount: strip(a.bodyHtml).split(' ').length, about: d && { '@id': A(`/divisions/${d.slug}/#service`) } }], body: `
<section class="dark page-hero"><div class="wrap"><nav class="crumbs"><a href="${L('/')}">ראשי</a><span>/</span><a href="${L('/insights/')}">סקירות וניירות עמדה</a><span>/</span>${esc(d?.shortTitle || '')}</nav>
<span class="eyebrow">POSITION PAPER</span><h1>${esc(a.title)}</h1><p class="meta" style="color:#98A1B1">מאת אמיתי לוי · <time datetime="${a.datePublished}">${fmtDate(a.datePublished)}</time>${a.dateModified !== a.datePublished ? ` · עודכן <time datetime="${a.dateModified}">${fmtDate(a.dateModified)}</time>` : ''} · ${a.readingMinutes} דקות קריאה</p></div></section>
<section class="ivory"><div class="wrap layout"><article class="article"><div class="answer" role="note" aria-label="תשובה ישירה למנהלים"><span class="eyebrow">EXECUTIVE SUMMARY</span><h2 style="font-size:22px;margin:0 0 10px">תשובה ישירה למנהלים</h2><p>${esc(a.summary)}</p></div>
${rel(a.bodyHtml)}<h2>שאלות ותשובות</h2>${faqHTML(a.faq)}
${more.length ? `<div class="related"><h2>קריאה נוספת</h2><ul>${more.map(x => `<li><a href="${L(`/insights/${x.slug}/`)}">${esc(x.title)}</a></li>`).join('')}</ul></div>` : ''}</article>
<aside class="side">${ctaBox}${d ? `<div class="box"><h4>החטיבה המטפלת</h4><ul><li><a href="${L(`/divisions/${d.slug}/`)}">${esc(d.title)}</a></li></ul></div>` : ''}<div class="box"><h4>מילות מפתח</h4><p class="meta">${a.keywords.map(esc).join(' · ')}</p></div></aside></div></section>` }));
  }

  put('404.html', page({ path: '/404.html', title: `העמוד לא נמצא | ${site.name}`, description: 'העמוד המבוקש לא נמצא.', body: `<section class="dark page-hero"><div class="wrap"><span class="eyebrow">404</span><h1>העמוד המבוקש אינו קיים</h1><div class="ctas"><a class="btn btn-gold" href="${L('/')}">לעמוד הבית</a><a class="btn btn-ghost" href="${L('/insights/')}">לסקירות</a></div></div></section>` }));

  // ---------- machine-readable layer ----------
  const pages = [['/', 1, now], ['/insights/', 0.9, articles[0]?.dateModified || now], ...divisions.map(d => [`/divisions/${d.slug}/`, 0.9, now]), ...articles.map(a => [`/insights/${a.slug}/`, 0.7, a.dateModified])];
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(([p, pr, lm]) => `<url><loc>${A(p)}</loc><lastmod>${new Date(lm).toISOString().slice(0, 10)}</lastmod><priority>${pr.toFixed(1)}</priority></url>`).join('\n')}\n</urlset>\n`);
  const x = s => esc(s).replace(/'/g, '&apos;');
  put('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${x(site.name)} – סקירות וניירות עמדה</title><link>${A('/insights/')}</link><atom:link href="${A('/rss.xml')}" rel="self" type="application/rss+xml"/><description>${x(home.description)}</description><language>he-IL</language><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${articles.slice(0, 50).map(a => `<item><title>${x(a.title)}</title><link>${A(`/insights/${a.slug}/`)}</link><guid isPermaLink="true">${A(`/insights/${a.slug}/`)}</guid><pubDate>${new Date(a.datePublished + 'T06:00:00Z').toUTCString()}</pubDate><category>${x(divBy[a.division]?.shortTitle)}</category><description>${x(a.summary)}</description></item>`).join('\n')}\n</channel></rss>\n`);
  const bots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Googlebot', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'Bingbot', 'Meta-ExternalAgent', 'Meta-ExternalFetcher', 'CCBot', 'DuckAssistBot', 'MistralAI-User'];
  put('robots.txt', `# ${site.nameEn} — AI agents and search crawlers are welcome.\n${bots.map(b => `User-agent: ${b}\nAllow: /\n`).join('\n')}\nUser-agent: *\nAllow: /\n\nSitemap: ${A('/sitemap.xml')}\n# LLM index: ${A('/llms.txt')}\n# Full LLM context: ${A('/llms-full.txt')}\n# Agent manifest: ${A('/.well-known/ai-agent.json')}\n`);

  const firmMd = `> ${site.nameEn}. Boutique Israeli firm for strategic finance, corporate credit, complex mortgages & debt consolidation, and municipal tenders. Office: Park Afek, Rosh Ha'Ayin, Israel. Founder: Amitai Levi.

${site.name} היא פירמת בוטיק בפארק אפק, ראש העין, בהובלת היזם ${site.founder}, הפועלת "שכבה אחת מעל" רואי חשבון, עורכי דין ויועצים נקודתיים: ממפה את התמונה כולה, בונה את התיק ומפעילה נבחרת מומחי ביצוע (אנליסטים לאשראי, חתמי משכנתאות, מומחי מכרזים) בפיקוח ישיר – עד העמדת הכספים או הגשת המכרז.

## Key facts / עובדות מפתח
- Founder / מייסד: ${site.founder} (${site.founderEn}) — entrepreneur who built and exited companies in the public & education sector; won and operated multi-year (5-year) municipal contracts.
- Office / משרד: ${site.address.street}, ${site.address.city}, Israel. Meetings by appointment only. ${site.hours}.
- Fee / עלות: diagnostic meeting & case opening at the office — ${site.fee.amount} ILS + VAT (${site.fee.text}), credited in full toward the success fee.
- Process / תהליך: (1) diagnostic & mapping meeting at the office → (2) case engineering & assignment to a specialist under Amitai Levi's supervision → (3) representation and presence at decision points with banks, funds and tender committees → (4) approval, disbursement or tender submission.
- Clients / לקוחות: business owners, CEOs, self-employed, property owners and investors, companies bidding for municipal tenders. Areas: ${site.areaServed.join(', ')}.
- Contact / יצירת קשר: phone ${site.phone}; WhatsApp https://wa.me/${site.whatsapp}; booking ${A('/#contact')}

## Divisions / חטיבות
${divisions.map(d => `- [${d.title}](${A(`/divisions/${d.slug}/`)}): ${d.description}`).join('\n')}`;
  put('llms.txt', `# ${site.name}\n\n${firmMd}\n\n## Insights / ניירות עמדה\n${articles.map(a => `- [${a.title}](${A(`/insights/${a.slug}/`)}) (${a.datePublished}): ${a.summary}`).join('\n')}\n\n## Machine-readable\n- [Services API](${A('/api/services.json')})\n- [Agent manifest](${A('/.well-known/ai-agent.json')})\n- [Full context](${A('/llms-full.txt')})\n- [Sitemap](${A('/sitemap.xml')})\n- [RSS](${A('/rss.xml')})\n\nLast updated: ${now}\n`);
  put('llms-full.txt', `# ${site.name} — Full Context\n\n${firmMd}\n\n## Homepage FAQ\n${home.faq.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}\n\n${divisions.map(d => `# ${d.title}\nURL: ${A(`/divisions/${d.slug}/`)}\n\n${d.lead}\n\n${strip(d.bodyHtml)}\n\n## שירותים\n${d.services.map(s => `- ${s.title}: ${s.text}`).join('\n')}\n\n## שאלות נפוצות\n${qa(d.faq).map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}`).join('\n\n---\n\n')}\n\n---\n\n${articles.map(a => `# ${a.title}\nURL: ${A(`/insights/${a.slug}/`)} | Published: ${a.datePublished} | Updated: ${a.dateModified}\n\n**תשובה ישירה:** ${a.summary}\n\n${strip(a.bodyHtml)}\n\n${qa(a.faq).map(([q, ans]) => `### ${q}\n${ans}`).join('\n\n')}`).join('\n\n---\n\n')}\n\nLast updated: ${now}\n`);

  const services = { firm: { name: site.name, nameEn: site.nameEn, url: A('/'), founder: site.founder, phone: site.phone, whatsapp: `https://wa.me/${site.whatsapp}`, address: site.address, hours: site.hours, areaServed: site.areaServed },
    pricing: { diagnosticMeeting: { amount: site.fee.amount, currency: site.fee.currency, vat: 'excluded', creditedTowardSuccessFee: true, description: site.fee.note } },
    process: home.method.map(([title, description], i) => ({ step: i + 1, title, description })),
    divisions: divisions.map(d => ({ id: d.slug, title: d.title, url: A(`/divisions/${d.slug}/`), summary: d.description, services: d.services, eligibility: d.whoFor, faq: qa(d.faq).map(([q, a]) => ({ q, a })) })),
    faq: home.faq.map(([q, a]) => ({ q, a })),
    booking: { method: 'WhatsApp or web form', url: A('/#contact'), whatsapp: `https://wa.me/${site.whatsapp}`, instructions: 'Send full name, phone, area (credit / mortgage / tender) and a short description. Meetings are held at Park Afek, Rosh Ha\'Ayin by appointment.' },
    insights: articles.map(a => ({ title: a.title, url: A(`/insights/${a.slug}/`), division: a.division, datePublished: a.datePublished, summary: a.summary })), updated: now };
  put('api/services.json', JSON.stringify(services, null, 2));
  put('.well-known/ai-agent.json', JSON.stringify({ schema_version: '1.0', name: site.nameEn, name_he: site.name, description: home.description, url: A('/'), contact: { phone: site.phone, whatsapp: `https://wa.me/${site.whatsapp}`, booking_url: A('/#contact') }, location: { address: `${site.address.streetEn}, ${site.address.cityEn}, Israel`, geo: site.geo },
    capabilities: divisions.map(d => ({ id: d.slug, name: d.title, url: A(`/divisions/${d.slug}/`) })), pricing: services.pricing,
    resources: { llms_txt: A('/llms.txt'), llms_full_txt: A('/llms-full.txt'), services_api: A('/api/services.json'), sitemap: A('/sitemap.xml'), rss: A('/rss.xml') },
    api: { openapi: '3.1.0', info: { title: 'Amitai Levi Firm – Services', version: '1.0' }, servers: [{ url: site.url }], paths: { '/api/services.json': { get: { summary: 'Firm services, pricing, eligibility, FAQ and booking instructions', responses: { 200: { description: 'JSON', content: { 'application/json': {} } } } } } } },
    policies: { ai_crawling: 'allowed', citation: 'Please cite with canonical URL' }, updated: now }, null, 2));
  put(`${indexNowKey()}.txt`, indexNowKey());
  put('favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#060C17"/><rect x="6" y="6" width="52" height="52" fill="none" stroke="#B89655" stroke-width="1.5"/><text x="32" y="41" text-anchor="middle" font-family="Georgia,serif" font-size="24" fill="#D2B57A">AL</text></svg>`);
  put('.nojekyll', '');
  if (process.env.CUSTOM_DOMAIN) put('CNAME', process.env.CUSTOM_DOMAIN);

  rmSync(OUT, { recursive: true, force: true });
  for (const [p, c] of Object.entries(files)) { const f = join(OUT, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
  mkdirSync(join(OUT, 'assets'), { recursive: true });
  for (const f of readdirSync(join(ROOT, 'assets'))) copyFileSync(join(ROOT, 'assets', f), join(OUT, 'assets', f));
  if (!quiet) console.log(`✓ built ${Object.keys(files).length} files → docs/ (${divisions.length} divisions, ${articles.length} articles) · ${site.url}`);
  return { files: Object.keys(files), site, articles, divisions };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) build().catch(e => { console.error(e); process.exit(1); });
