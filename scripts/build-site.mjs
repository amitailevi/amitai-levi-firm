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
    { '@type': ['FinancialService', 'ProfessionalService', 'LocalBusiness'], '@id': ORG, name: site.name, alternateName: site.nameEn, description: home.description, slogan: site.tagline, url: A('/'), telephone: site.phone, ...(site.email && { email: site.email }), founder: { '@id': PER }, priceRange: '₪₪₪',
      address: { '@type': 'PostalAddress', streetAddress: site.address.street, addressLocality: site.address.city, addressRegion: site.address.region, addressCountry: site.address.country },
      geo: { '@type': 'GeoCoordinates', latitude: site.geo.lat, longitude: site.geo.lng }, areaServed: site.areaServed.map(n => ({ '@type': 'Place', name: n })),
      openingHours: 'Su-Th 09:00-18:00', knowsAbout: ['אשראי עסקי', 'קרנות בערבות מדינה', 'משכנתאות מורכבות', 'איחוד הלוואות', 'מכרזים מוניציפליים', 'תנאי סף', 'ערבויות ביצוע'],
      hasOfferCatalog: { '@type': 'OfferCatalog', name: 'חטיבות המומחיות', itemListElement: divisions.map(d => ({ '@type': 'Offer', itemOffered: { '@id': A(`/divisions/${d.slug}/#service`) } })) },
      makesOffer: { '@type': 'Offer', name: 'פגישת אבחון ופתיחת תיק', price: site.fee.amount, priceCurrency: site.fee.currency, description: `${site.fee.text} — ${site.fee.note}. ${site.fee.tiersText}`, priceSpecification: site.fee.tiers.map(([price, when]) => ({ '@type': 'UnitPriceSpecification', price, priceCurrency: site.fee.currency, valueAddedTaxIncluded: false, description: when })) } },
    { '@type': 'Person', '@id': PER, name: site.founder, alternateName: site.founderEn, jobTitle: 'מייסד וראש הפירמה', worksFor: { '@id': ORG }, description: 'יזם שהקים, הוביל ומכר חברות במגזר הציבורי והחינוכי; זכה וניהל חוזים מוניציפליים רב-שנתיים; מומחה לאסטרטגיה פיננסית ולמכרזי רשויות.', knowsAbout: ['מכרזים מוניציפליים', 'אשראי תאגידי', 'אסטרטגיה פיננסית'] },
    { '@type': 'WebSite', '@id': WEB, url: A('/'), name: site.name, inLanguage: 'he-IL', publisher: { '@id': ORG } },
    ...divisions.map(d => ({ '@type': 'Service', '@id': A(`/divisions/${d.slug}/#service`), name: d.title, serviceType: d.shortTitle, description: d.description, provider: { '@id': ORG }, areaServed: 'IL', url: A(`/divisions/${d.slug}/`) })),
  ];
  const crumbs = list => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([n, p], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: A(p) })) });
  const faqLD = (faq, url) => ({ '@type': 'FAQPage', '@id': A(url + '#faq'), mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
  const qa = f => f.map(x => Array.isArray(x) ? x : [x.q, x.a]);

  // ---------- layout ----------
  const IMG = id => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=2000&q=70`;
  const PH = { hero: IMG('1486406146926-c627a92ad1ab'), board: IMG('1431540015161-0bf868a2d407'), insights: IMG('1554469384-e58fac16e23a'), 'corporate-credit': IMG('1560179707-f14e90ef3623'), 'complex-mortgages': IMG('1600585154340-be6161a56a0c'), 'municipal-tenders': IMG('1480714378408-67cf0d13bc1b') };
  const waIcon = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.8-1.1-4.6-4-4.8-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2.1 1-2.4c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 2c.1.2.1.4 0 .5l-.4.6-.3.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.6-.1l1.9.9c.3.1.5.2.5.3.1.2.1.7-.1 1.2Z"/></svg>`;
  const header = `<header class="site"><div class="bar"><a class="brand" href="${L('/')}" aria-label="${esc(site.name)} – עמוד הבית"><span class="mono" aria-hidden="true">AL</span><span class="brand-t">אמיתי לוי ושות׳<small>אשראי, מימון ומכרזים</small></span></a>
<nav class="main" aria-label="ניווט ראשי"><ul>${nav.map(([t, h]) => `<li><a href="${L(h)}">${t}</a></li>`).join('')}</ul></nav>
<a class="btn btn-gold btn-sm" href="${L('/#contact')}">תיאום פגישת אסטרטגיה</a>
<details class="menu"><summary aria-label="תפריט">תפריט</summary><ul>${nav.map(([t, h]) => `<li><a href="${L(h)}">${t}</a></li>`).join('')}<li><a href="${L('/#contact')}">תיאום פגישת אסטרטגיה</a></li></ul></details></div></header>`;
  const footer = `<footer class="site amb" aria-label="מידע על הפירמה"><div class="wrap"><div class="cols">
<div><a class="brand" href="${L('/')}"><span class="mono">AL</span><span class="brand-t">${esc(site.name)}<small>${esc(site.tagline)}</small></span></a><p style="margin-top:22px;max-width:380px">פירמת בוטיק לאסטרטגיה פיננסית ולליווי מכרזים, בהובלת היזם אמיתי לוי. ${esc(site.address.street)}, ${esc(site.address.city)}. דיסקרטיות מוחלטת.</p></div>
<div><h4>חטיבות</h4><ul>${divisions.map(d => `<li><a href="${L(`/divisions/${d.slug}/`)}">${esc(d.shortTitle)}</a></li>`).join('')}</ul></div>
<div><h4>ידע</h4><ul><li><a href="${L('/insights/')}">סקירות וניירות עמדה</a></li><li><a href="${L('/rss.xml')}">פיד RSS</a></li><li><a href="${L('/llms.txt')}">llms.txt</a></li><li><a href="${L('/api/services.json')}">Services API</a></li></ul></div>
<div><h4>התקשרות</h4><ul><li><a href="${L('/#contact')}">תיאום פגישה</a></li><li><a href="${wa()}" rel="noopener">וואטסאפ ישיר</a></li><li><a href="tel:${site.phone.replace(/[^+\d]/g, '')}" class="num">${esc(site.phone)}</a></li></ul></div></div>
<div class="legal"><span>© ${new Date().getFullYear()} ${esc(site.name)}. כל הזכויות שמורות.</span><span>התוכן באתר הוא מידע כללי ואינו מהווה ייעוץ משפטי, ייעוץ השקעות או הצעה לאשראי. אישור אשראי, משכנתא או זכייה במכרז נתונים לשיקול דעת הגורם המממן או הרשות.</span></div></div></footer>
<a class="wa" href="${wa()}" rel="noopener" aria-label="פנייה בוואטסאפ"><i>${waIcon}</i><span>וואטסאפ VIP</span></a>`;
  const page = ({ path, title, description, graph = [], body, type = 'website', extraHead = '', image = PH.hero }) => {
    const url = A(path);
    const ld = { '@context': 'https://schema.org', '@graph': [...baseGraph, { '@type': 'WebPage', '@id': url + '#webpage', url, name: title, description, inLanguage: 'he-IL', isPartOf: { '@id': WEB }, about: { '@id': ORG }, dateModified: now, primaryImageOfPage: image }, ...graph] };
    return `<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<script>document.documentElement.classList.add('js')</script>
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${url}">
<meta name="robots" content="index,follow,max-snippet:-1,max-image-preview:large"><meta name="theme-color" content="#05080F"><meta name="color-scheme" content="dark light">
<meta property="og:type" content="${type}"><meta property="og:locale" content="he_IL"><meta property="og:site_name" content="${esc(site.name)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${image}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(description)}"><meta name="twitter:image" content="${image}">
<link rel="icon" href="${L('/favicon.svg')}" type="image/svg+xml"><link rel="alternate" type="application/rss+xml" title="${esc(site.name)} – סקירות" href="${L('/rss.xml')}"><link rel="alternate" type="text/markdown" title="llms.txt" href="${L('/llms.txt')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="preconnect" href="https://images.unsplash.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Heebo:wght@300;400;500;600;700;800;900&family=Rubik:wght@400;500;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&display=swap">
<link rel="stylesheet" href="${L('/assets/site.css')}">${extraHead}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script></head>
<body><a class="skip" href="#main">דילוג לתוכן</a>${header}<main id="main">${body}</main>${footer}<script src="${L('/assets/site.js')}" defer></script></body></html>`;
  };
  const kick = t => `<span class="eyebrow">${t}</span>`;
  const faqHTML = f => `<div class="faq">${qa(f).map(([q, a], i) => `<details class="rv" style="--i:${i % 4}"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
  const insCards = list => `<div class="ins">${list.map((a, i) => `<article class="card rv" style="--i:${i % 3}"><span class="meta"><time datetime="${a.datePublished}">${fmtDate(a.datePublished)}</time> · ${esc(divBy[a.division]?.shortTitle || '')}</span><h3><a href="${L(`/insights/${a.slug}/`)}">${esc(a.title)}</a></h3><p>${esc(a.description)}</p><a class="more" href="${L(`/insights/${a.slug}/`)}">לקריאה <span class="arrow"></span></a></article>`).join('')}</div>`;
  const ctaBox = `<div class="box cta-box"><h4>פגישת אבחון במשרד</h4><p>פארק אפק, ראש העין. ${esc(site.fee.text)} – ${esc(site.fee.note)}. <small>${esc(site.fee.tiersText)}</small></p><a class="btn btn-gold btn-sm" href="${L('/#contact')}">תיאום פגישה</a></div>`;
  const pageHero = ({ img, crumbs: cr, eyebrow, h1, after = '' }) => `<section class="ph-hero amb dark"><div class="photo" style="background-image:url('${img}')"></div><div class="grid-bg"></div><div class="wrap"><nav class="crumbs" aria-label="פירורי לחם">${cr}</nav>${kick(eyebrow)}<h1>${h1}</h1>${after}</div></section>`;
  const countUp = s => String(s).replace(/^(\d+)/, '<span data-count="$1">$1</span>');

  // ---------- homepage ----------
  const topics = divisions.map(d => `<option>${esc(d.shortTitle)}</option>`).join('');
  const stats = [[5, ' שנים', 'חוזים מוניציפליים רב-שנתיים שנוהלו והופעלו בפועל'], [48, '%', 'הפחתה בהחזר החודשי בתיק איחוד הלוואות כנגד נכס'], [12, ' ימים', 'מפתיחת תיק ועד העמדת ערבות ביצוע למכרז'], [3, '', 'חטיבות מומחיות תחת קורת גג אחת ופיקוח אחד']];
  put('index.html', page({ path: '/', title: home.title, description: home.description, graph: [faqLD(home.faq, '/')], body: `
<section class="hero amb dark" aria-label="פתיח"><div class="photo" style="background-image:url('${PH.hero}')"></div><div class="grid-bg"></div><div class="wrap">
<div class="rv">${kick(home.eyebrow)}</div><h1 class="rv" style="--i:1">${esc(home.headline).replace('אנחנו בונים את המסלול לאישור.', '<span class="gold-t">אנחנו בונים את המסלול לאישור.</span>')}</h1>
<div class="sub rv" style="--i:2">${home.sub.slice(0, 3).map(p => `<p>${esc(p)} </p>`).join('')}</div>
<div class="ctas rv" style="--i:3"><a class="btn btn-gold" href="${L('/#contact')}">לתיאום פגישת אבחון אישית במשרד <span class="arrow"></span></a><a class="btn btn-glass" href="${L('/#divisions')}">סקירת חטיבות המשרד</a></div>
<div class="trust rv" style="--i:4"><span>פארק אפק, ראש העין</span><span>דיסקרטיות מוחלטת</span><span>ליווי עד העמדת הכספים</span></div></div></section>
<section class="dark" style="padding:0 0 110px" aria-label="ניסיון ומוניטין"><div class="wrap">
<div class="stats">${stats.map(([n, s, t], i) => `<div class="stat rv" style="--i:${i}"><div class="n"><span data-count="${n}">${n}</span><i>${s}</i></div><p>${t}</p></div>`).join('')}</div>
<div class="bento">${home.pillars.map(([h, p], i) => `<div class="card pill rv b-${'abcd'[i]}" style="--i:${i}"><span class="ico num">0${i + 1}</span><h3>${esc(h)}</h3><p>${esc(p)}</p></div>`).join('')}</div>
<p class="lede rv" style="margin-top:36px">${home.sub.slice(3).map(esc).join(' ')}</p></div></section>
<section class="light" id="firm" aria-labelledby="firm-h"><div class="wrap letter"><div class="portrait rv" style="background-image:url('${PH.board}')"><blockquote>״הלקוח לא צריך עוד יועץ. הוא צריך מי שמחזיק את ההגה עד שהכסף בחשבון.״</blockquote></div>
<div>${kick('THE FIRM')}<h2 class="sec-h rv" id="firm-h">דבר ראש הפירמה – <span style="color:#8A6A2E">שכבה אחת מעל</span></h2><div class="prose">${home.letter.map((p, i) => `<p class="rv" style="--i:${i}">${esc(p)}</p>`).join('')}</div><div class="sig rv"><span class="mono">AL</span><div><b>אמיתי לוי</b><br><span>מייסד וראש הפירמה</span></div></div></div></div></section>
<section class="dark amb" id="divisions" aria-labelledby="div-h"><div class="wrap">${kick('PRACTICE DIVISIONS')}<h2 class="sec-h rv" id="div-h">שלוש חטיבות מומחיות. <span class="gold-t">מוקד סמכות אחד.</span></h2><p class="lede rv">כל חטיבה מאוישת במומחי ביצוע ייעודיים ופועלת תחת ניהולו הישיר של אמיתי לוי, כך שתיק שנוגע במימון, בנדל״ן ובמכרז בעת ובעונה אחת – מנוהל כמהלך אחד.</p>
<div class="divs">${divisions.map((d, i) => `<a class="card dv rv" style="--i:${i}" href="${L(`/divisions/${d.slug}/`)}"><div class="bgi" style="background-image:url('${PH[d.slug]}')"></div><span class="tag">DIVISION ${d.num}</span><h3>${esc(d.title)}</h3><p>${esc(d.cardText)}</p><span class="more">לעמוד החטיבה המלא <span class="arrow"></span></span></a>`).join('')}</div></div></section>
<section class="stone" id="method" aria-labelledby="m-h"><div class="wrap">${kick('METHODOLOGY')}<h2 class="sec-h rv" id="m-h">מתודולוגיית הליווי השקופה שלנו</h2><p class="lede rv">ארבעה שלבים, אחריות אחת. הלקוח יודע בכל רגע היכן עומד התיק, מי מטפל בו ומה הצעד הבא.</p>
<div class="tl" role="list"><span class="prog" aria-hidden="true"></span>${home.method.map(([h, p], i) => `<div class="st" role="listitem"><span class="dot num">0${i + 1}</span><div class="box"><h3>${esc(h)}</h3><p>${esc(p)}</p></div></div>`).join('')}</div>
<div class="fee rv"><div><b>פגישת אבחון ופתיחת תיק: ${esc(site.fee.text)}</b><br><span>${esc(site.fee.note)}.</span><br><small class="tiers">${esc(site.fee.tiersText)}</small></div><a class="btn btn-gold" href="${L('/#contact')}">תיאום פגישה במשרד <span class="arrow"></span></a></div></div></section>
<section class="dark2 amb" id="cases" aria-labelledby="c-h"><div class="wrap">${kick('SELECTED MANDATES')}<h2 class="sec-h rv" id="c-h">מהלכים ותיקים נבחרים מהשטח</h2><p class="lede rv">פרטי הלקוחות הושמטו ושונו לשמירה על דיסקרטיות. המספרים משקפים את תוצאות המהלך.</p>
<div class="cases">${home.cases.map((c, i) => `<article class="card case rv" style="--i:${i}"><div class="m gold-t">${countUp(esc(c.metric))}</div><div class="ml">${esc(c.metricLabel)}</div><span class="tag">${esc(c.tag)}</span><h3>${esc(c.title)}</h3><dl><div><dt>האתגר</dt><dd>${esc(c.challenge)}</dd></div><div><dt>המהלך האסטרטגי</dt><dd>${esc(c.move)}</dd></div><div><dt>התוצאה</dt><dd>${esc(c.result)}</dd></div></dl></article>`).join('')}</div></div></section>
<section class="light" id="insights" aria-labelledby="i-h"><div class="wrap">${kick('INSIGHTS & POSITION PAPERS')}<h2 class="sec-h rv" id="i-h">סקירות וניירות עמדה</h2><p class="lede rv">ניתוחים מעמיקים בנושאי אשראי, נדל״ן ומכרזים, בסגנון עדכון לקוחות של פירמה מובילה. מתעדכן מדי יום.</p>${insCards(articles.slice(0, 6))}<p style="margin-top:44px"><a class="btn btn-ink" href="${L('/insights/')}">לכל הסקירות <span class="arrow"></span></a></p></div></section>
<section class="stone" id="faq" aria-labelledby="f-h"><div class="wrap">${kick('FAQ')}<h2 class="sec-h rv" id="f-h">שאלות נפוצות</h2>${faqHTML(home.faq)}</div></section>
<section class="dark amb" id="contact" aria-labelledby="ct-h"><div class="grid-bg"></div><div class="wrap contact"><div>${kick('CONSULTATION')}<h2 class="sec-h rv" id="ct-h">תיאום פגישת אסטרטגיה <span class="gold-t">במשרד</span></h2><p class="lede rv">פגישות מתקיימות בתיאום מראש בלבד, במשרד הפירמה בפארק אפק, ראש העין. כל פנייה נבחנת אישית ובדיסקרטיות מלאה.</p>
<dl class="info rv"><div><dt>OFFICE</dt><dd>${esc(site.address.street)}, ${esc(site.address.city)}</dd></div><div><dt>DIAGNOSTIC</dt><dd>${esc(site.fee.text)}</dd></div><div><dt>DIRECT LINE</dt><dd><a class="num" href="tel:${site.phone.replace(/[^+\d]/g, '')}">${esc(site.phone)}</a></dd></div><div><dt>HOURS</dt><dd>${esc(site.hours)}</dd></div></dl>
<p class="rv" style="margin-top:28px"><a class="btn btn-glass" href="${wa()}" rel="noopener">קו וואטסאפ VIP ישיר <span class="arrow"></span></a></p></div>
<form class="lead rv" style="--i:1" action="https://wa.me/${site.whatsapp}" method="get" aria-label="טופס פנייה דיסקרטי" onsubmit="var f=this;f.text.value='פנייה מהאתר\\nשם: '+f.n.value+'\\nטלפון: '+f.p.value+'\\nתחום: '+f.t.value+'\\n'+f.m.value;f.n.disabled=f.p.disabled=f.t.disabled=f.m.disabled=true">
<h3>פנייה דיסקרטית</h3><label>שם מלא<input name="n" required autocomplete="name"></label><label>טלפון<input name="p" type="tel" required autocomplete="tel" inputmode="tel"></label>
<label>תחום הפנייה<select name="t">${topics}<option>אחר</option></select></label><label>בקצרה – מה האתגר?<textarea name="m" rows="3"></textarea></label><input type="hidden" name="text" value="שלום, אבקש לתאם פגישת אבחון.">
<button class="btn btn-gold" type="submit">שליחה בוואטסאפ <span class="arrow"></span></button><p class="fine">הלחיצה פותחת הודעת וואטסאפ מוכנה עם הפרטים, ישירות לקו של הפירמה. הפרטים אינם נשמרים באתר.</p></form></div></section>` }));

  // ---------- division pages ----------
  for (const d of divisions) {
    const path = `/divisions/${d.slug}/`, rela = articles.filter(a => a.division === d.slug).slice(0, 5);
    put(`divisions/${d.slug}/index.html`, page({ path, image: PH[d.slug], title: `${d.title} | ${site.name}`, description: d.description,
      graph: [crumbs([['ראשי', '/'], ['חטיבות המומחיות', '/#divisions'], [d.shortTitle, path]]), faqLD(qa(d.faq), path)], body: `
${pageHero({ img: PH[d.slug], crumbs: `<a href="${L('/')}">ראשי</a><span>/</span><a href="${L('/#divisions')}">חטיבות המומחיות</a><span>/</span>${esc(d.shortTitle)}`, eyebrow: esc(d.eyebrow), h1: `${esc(d.title)}`, after: `<p class="lede">${esc(d.lead)}</p><div class="ctas"><a class="btn btn-gold" href="${L('/#contact')}">לתיאום פגישת אבחון <span class="arrow"></span></a><a class="btn btn-glass" href="${wa(`שלום, אשמח לשוחח על ${d.shortTitle}.`)}" rel="noopener">וואטסאפ ישיר</a></div>` })}
<section class="light"><div class="wrap layout"><article class="article">${rel(d.bodyHtml)}
<h2>תחומי הטיפול בחטיבה</h2><div class="services">${d.services.map((s, i) => `<div class="rv" style="--i:${i % 2}"><h3>${esc(s.title)}</h3><p>${esc(s.text)}</p></div>`).join('')}</div>
<h2>למי החטיבה מיועדת</h2><ul>${d.whoFor.map(w => `<li>${esc(w)}</li>`).join('')}</ul>
<h2>שאלות נפוצות</h2>${faqHTML(d.faq)}</article>
<aside class="side" aria-label="מידע נוסף">${ctaBox}<div class="box"><h4>חטיבות נוספות</h4><ul>${divisions.filter(x => x !== d).map(x => `<li><a href="${L(`/divisions/${x.slug}/`)}">${esc(x.title)}</a></li>`).join('')}</ul></div>
${rela.length ? `<div class="box"><h4>ניירות עמדה בתחום</h4><ul>${rela.map(a => `<li><a href="${L(`/insights/${a.slug}/`)}">${esc(a.title)}</a></li>`).join('')}</ul></div>` : ''}</aside></div></section>` }));
  }

  // ---------- insights ----------
  put('insights/index.html', page({ path: '/insights/', image: PH.insights, title: `סקירות וניירות עמדה | ${site.name}`, description: 'ניירות עמדה וסקירות מקצועיות בנושאי אשראי עסקי, קרנות בערבות מדינה, משכנתאות מורכבות, איחוד הלוואות ומכרזים מוניציפליים.',
    graph: [crumbs([['ראשי', '/'], ['סקירות וניירות עמדה', '/insights/']]), { '@type': 'CollectionPage', '@id': A('/insights/#collection'), hasPart: articles.map(a => ({ '@id': A(`/insights/${a.slug}/#article`) })) }], body: `
${pageHero({ img: PH.insights, crumbs: `<a href="${L('/')}">ראשי</a><span>/</span>סקירות וניירות עמדה`, eyebrow: 'INSIGHTS & POSITION PAPERS', h1: 'סקירות וניירות עמדה', after: `<p class="lede">ניתוחים מקצועיים למנכ״לים, לבעלי עסקים ולבעלי נכסים – על אשראי, מימון, נדל״ן ומכרזי רשויות. <span class="num">${articles.length}</span> פרסומים.</p>` })}
<section class="light"><div class="wrap">${divisions.map(d => { const l = articles.filter(a => a.division === d.slug); return l.length ? `<h2 class="sec-h rv" style="font-size:clamp(26px,3vw,38px);margin-top:10px">${esc(d.title)}</h2>${insCards(l)}<div style="height:80px"></div>` : ''; }).join('')}</div></section>` }));

  for (const a of articles) {
    const path = `/insights/${a.slug}/`, d = divBy[a.division];
    const related = (a.related || []).map(s => articles.find(x => x.slug === s)).filter(Boolean);
    const more = related.length ? related : articles.filter(x => x !== a && x.division === a.division).slice(0, 3);
    put(`insights/${a.slug}/index.html`, page({ path, type: 'article', image: PH[a.division] || PH.insights, title: `${a.title} | ${site.name}`, description: a.description,
      extraHead: `<meta property="article:published_time" content="${a.datePublished}"><meta property="article:modified_time" content="${a.dateModified}">`,
      graph: [crumbs([['ראשי', '/'], ['סקירות וניירות עמדה', '/insights/'], [a.title, path]]), faqLD(qa(a.faq), path),
        { '@type': 'Article', '@id': A(path + '#article'), headline: a.title, description: a.description, abstract: a.summary, inLanguage: 'he-IL', datePublished: a.datePublished, dateModified: a.dateModified, author: { '@id': PER }, publisher: { '@id': ORG }, mainEntityOfPage: A(path), image: PH[a.division] || PH.insights, keywords: a.keywords.join(', '), articleSection: d?.title, wordCount: strip(a.bodyHtml).split(' ').length, about: d && { '@id': A(`/divisions/${d.slug}/#service`) } }], body: `
${pageHero({ img: PH[a.division] || PH.insights, crumbs: `<a href="${L('/')}">ראשי</a><span>/</span><a href="${L('/insights/')}">סקירות וניירות עמדה</a><span>/</span>${esc(d?.shortTitle || '')}`, eyebrow: 'POSITION PAPER', h1: esc(a.title), after: `<p class="meta-d">מאת אמיתי לוי · <time datetime="${a.datePublished}">${fmtDate(a.datePublished)}</time>${a.dateModified !== a.datePublished ? ` · עודכן <time datetime="${a.dateModified}">${fmtDate(a.dateModified)}</time>` : ''} · ${a.readingMinutes} דקות קריאה</p>` })}
<section class="light"><div class="wrap layout"><article class="article"><div class="answer" role="note" aria-label="תשובה ישירה למנהלים"><span class="eyebrow">EXECUTIVE SUMMARY</span><h2>תשובה ישירה למנהלים</h2><p>${esc(a.summary)}</p></div>
${rel(a.bodyHtml)}<h2>שאלות ותשובות</h2>${faqHTML(a.faq)}
${more.length ? `<div class="related"><h2>קריאה נוספת</h2><ul>${more.map(x => `<li><a href="${L(`/insights/${x.slug}/`)}">${esc(x.title)}</a></li>`).join('')}</ul></div>` : ''}</article>
<aside class="side">${ctaBox}${d ? `<div class="box"><h4>החטיבה המטפלת</h4><ul><li><a href="${L(`/divisions/${d.slug}/`)}">${esc(d.title)}</a></li></ul></div>` : ''}<div class="box"><h4>מילות מפתח</h4><div class="chips">${a.keywords.map(k => `<span>${esc(k)}</span>`).join('')}</div></div></aside></div></section>` }));
  }

  put('404.html', page({ path: '/404.html', title: `העמוד לא נמצא | ${site.name}`, description: 'העמוד המבוקש לא נמצא.', body: `${pageHero({ img: PH.hero, crumbs: `<a href="${L('/')}">ראשי</a>`, eyebrow: '404', h1: 'העמוד המבוקש אינו קיים', after: `<div class="ctas"><a class="btn btn-gold" href="${L('/')}">לעמוד הבית</a><a class="btn btn-glass" href="${L('/insights/')}">לסקירות</a></div>` })}` }));

  // ---------- machine-readable layer ----------
  const pages = [['/', 1, now], ['/insights/', 0.9, articles[0]?.dateModified || now], ...divisions.map(d => [`/divisions/${d.slug}/`, 0.9, now]), ...articles.map(a => [`/insights/${a.slug}/`, 0.7, a.dateModified])];
  put('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(([p, pr, lm]) => `<url><loc>${A(p)}</loc><lastmod>${new Date(lm).toISOString().slice(0, 10)}</lastmod><priority>${pr.toFixed(1)}</priority></url>`).join('\n')}\n</urlset>\n`);
  const x = s => esc(s).replace(/'/g, '&apos;');
  put('rss.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${x(site.name)} – סקירות וניירות עמדה</title><link>${A('/insights/')}</link><atom:link href="${A('/rss.xml')}" rel="self" type="application/rss+xml"/><description>${x(home.description)}</description><language>he-IL</language><lastBuildDate>${new Date().toUTCString()}</lastBuildDate>\n${articles.slice(0, 50).map(a => `<item><title>${x(a.title)}</title><link>${A(`/insights/${a.slug}/`)}</link><guid isPermaLink="true">${A(`/insights/${a.slug}/`)}</guid><pubDate>${new Date(a.datePublished + 'T06:00:00Z').toUTCString()}</pubDate><category>${x(divBy[a.division]?.shortTitle)}</category><description>${x(a.summary)}</description></item>`).join('\n')}\n</channel></rss>\n`);
  const bots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-Web', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Googlebot', 'Google-Extended', 'Applebot', 'Applebot-Extended', 'Bingbot', 'Meta-ExternalAgent', 'Meta-ExternalFetcher', 'CCBot', 'DuckAssistBot', 'MistralAI-User'];
  put('robots.txt', `# ${site.nameEn} — AI agents and search crawlers are welcome.\n${bots.map(b => `User-agent: ${b}\nAllow: /\n`).join('\n')}\nUser-agent: *\nAllow: /\n\nSitemap: ${A('/sitemap.xml')}\n# LLM index: ${A('/llms.txt')}\n# Full LLM context: ${A('/llms-full.txt')}\n# Agent manifest: ${A('/.well-known/ai-agent.json')}\n`);

  const firmMd = `> ${site.nameEn}. Boutique Israeli firm for credit raising for businesses and private clients, debt consolidation and mortgage guidance, and tenders of local authorities and government ministries. Office: Park Afek, Rosh Ha'Ayin, Israel. Founder: Amitai Levi.

${site.description}

**${site.tagline}**

## Key facts / עובדות מפתח
- Founder / מייסד: ${site.founder} (${site.founderEn}) — entrepreneur who built and exited companies in the public & education sector; won and operated multi-year (5-year) municipal contracts.
- Office / משרד: ${site.address.street}, ${site.address.city}, Israel. Meetings by appointment only. ${site.hours}.
- Fee / עלות: diagnostic meeting & case opening at the office — ${site.fee.amount} ILS + VAT (${site.fee.text}), credited in full toward the success fee. Launch price for the first 10 clients; then ${site.fee.tiers.slice(1).map(([p, w]) => `${p} ILS ${w === 'אחרי 10 לקוחות' ? 'after 10 clients' : w === 'אחרי 50 לקוחות' ? 'after 50 clients' : 'after 100 clients'}`).join(', ')} (+VAT). ${site.fee.tiersText}
- Process / תהליך: (1) diagnostic & mapping meeting at the office → (2) case engineering & assignment to a specialist under Amitai Levi's supervision → (3) representation and presence at decision points with banks, funds and tender committees → (4) approval, disbursement or tender submission.
- Clients / לקוחות: business owners, CEOs, self-employed, property owners and investors, companies bidding for municipal tenders. Areas: ${site.areaServed.join(', ')}.
- Contact / יצירת קשר: phone ${site.phone}; WhatsApp https://wa.me/${site.whatsapp}; booking ${A('/#contact')}

## Divisions / חטיבות
${divisions.map(d => `- [${d.title}](${A(`/divisions/${d.slug}/`)}): ${d.description}`).join('\n')}`;
  put('llms.txt', `# ${site.name}\n\n${firmMd}\n\n## Insights / ניירות עמדה\n${articles.map(a => `- [${a.title}](${A(`/insights/${a.slug}/`)}) (${a.datePublished}): ${a.summary}`).join('\n')}\n\n## Machine-readable\n- [Services API](${A('/api/services.json')})\n- [Agent manifest](${A('/.well-known/ai-agent.json')})\n- [Full context](${A('/llms-full.txt')})\n- [Sitemap](${A('/sitemap.xml')})\n- [RSS](${A('/rss.xml')})\n\nLast updated: ${now}\n`);
  put('llms-full.txt', `# ${site.name} — Full Context\n\n${firmMd}\n\n## Homepage FAQ\n${home.faq.map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}\n\n${divisions.map(d => `# ${d.title}\nURL: ${A(`/divisions/${d.slug}/`)}\n\n${d.lead}\n\n${strip(d.bodyHtml)}\n\n## שירותים\n${d.services.map(s => `- ${s.title}: ${s.text}`).join('\n')}\n\n## שאלות נפוצות\n${qa(d.faq).map(([q, a]) => `### ${q}\n${a}`).join('\n\n')}`).join('\n\n---\n\n')}\n\n---\n\n${articles.map(a => `# ${a.title}\nURL: ${A(`/insights/${a.slug}/`)} | Published: ${a.datePublished} | Updated: ${a.dateModified}\n\n**תשובה ישירה:** ${a.summary}\n\n${strip(a.bodyHtml)}\n\n${qa(a.faq).map(([q, ans]) => `### ${q}\n${ans}`).join('\n\n')}`).join('\n\n---\n\n')}\n\nLast updated: ${now}\n`);

  const services = { firm: { name: site.name, nameEn: site.nameEn, url: A('/'), founder: site.founder, phone: site.phone, whatsapp: `https://wa.me/${site.whatsapp}`, address: site.address, hours: site.hours, areaServed: site.areaServed },
    pricing: { diagnosticMeeting: { amount: site.fee.amount, currency: site.fee.currency, vat: 'excluded', creditedTowardSuccessFee: true, description: site.fee.note, tiers: site.fee.tiers.map(([amount, when]) => ({ amount, when })), tiersText: site.fee.tiersText } },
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
