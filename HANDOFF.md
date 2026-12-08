# HANDOFF — amitai-levi-firm

## מה זה
אתר סטטי רב-עמודי (עברית RTL) לפירמת "אמיתי לוי ושות'" + מנוע SEO/GEO/סושיאל יומי אוטונומי ב-GitHub Actions.
פרויקט נפרד לחלוטין — לא נוגע ב-amitailevi.com או בפרויקט ה-Firebase/WhatsApp שלו.

## מבנה
- `content/site.mjs` — פרטי הפירמה, טקסטי עמוד הבית, FAQ, תיקים נבחרים. טלפון/וואטסאפ/URL נשלטים מ-env (FIRM_PHONE, FIRM_WHATSAPP, SITE_URL).
- `content/divisions/*.json` — 3 עמודי חטיבות. `content/insights/*.json` — מאמרים.
- `data/seo-keyword-matrix.json` — 120 נושאים (queued/published). `data/social-queue/` — פוסט יומי + היסטוריה. `data/indexnow-key.txt`.
- `scripts/build-site.mjs` → `docs/` (HTML, sitemap, rss, llms.txt, llms-full.txt, robots, .well-known/ai-agent.json, api/services.json).
- `scripts/daily-autonomous-seo.mjs` — שלבים A–F. `scripts/fallback-article.mjs` — מחולל מאמרים ללא API.
- `scripts/serve.mjs` — תצוגה מקומית: `npm run serve` → http://localhost:4321/amitai-levi-firm/
- `.github/workflows/daily-autonomous-seo.yml` (04:00 UTC יומי) + `pages.yml` (פריסה בכל push).

## מצב (7.12.2026)
- נבנה ונבדק מקומית: 402 קישורים פנימיים תקינים, JSON-LD תקין, XML תקין, 2 מחזורים יומיים מלאים נבדקו על עותק (רשת מדומה).
- באוויר: https://amitailevi.github.io/amitai-levi-firm/ (Pages דרך Actions). המנוע היומי רץ בהצלחה בגיטהאב 7.12 (IndexNow 200, מאמר ראשון פורסם).

## צעדים הבאים
1. טלפון 052-389-8467 / וואטסאפ 972523898467 — מוגדר (ברירת מחדל ב-site.mjs + Variables בגיטהאב).
2. `gh repo create amitai-levi-firm --public --source=. --push` ואז Settings → Pages → Source: GitHub Actions.
3. Secrets: ANTHROPIC_API_KEY, FACEBOOK_PAGE_ACCESS_TOKEN + FACEBOOK_PAGE_ID (או SOCIAL_WEBHOOK_URL).
4. דומיין: Variables SITE_URL + CUSTOM_DOMAIN, ואז Search Console + Bing Webmaster.

- 7.12: עיצוב 2026 (Heebo/Rubik/Plus Jakarta, זכוכית, Bento, תמונות Unsplash, אנימציות; assets/site.js). קבצי הבוטים לא השתנו.

## הערות
- Google ביטלה את ה-sitemap ping ב-2023 — גוגל מגלה דרך robots.txt + Search Console. IndexNow מכסה את Bing/Copilot/ChatGPT Search/Yandex.
- מחולל ה-fallback תבניתי; איכות אמיתית ומניעת תוכן כפול דורשות ANTHROPIC_API_KEY.

## 7.12.2026 — נוסח מותג נעול (מאושר מילה במילה)
- שם/כותרת: `אמיתי לוי ושות׳ | אשראי, מימון ומכרזים` (site.fullName → home.title).
- תיאור פירמה: site.description → meta description, JSON-LD, llms.txt/llms-full.txt, ai-agent.json, פסקאות הירו.
- שורת מיצוב: site.tagline → אייברו בהירו, JSON-LD `slogan`, llms.txt.
- **לא לשנות את שלושת הנוסחים בלי אישור מפורש.** אותו נוסח הועתק לריפו הסקיצות (content/site.mjs).

## עיצוב Hybrid Fintech Path באתר הראשי (8.12.2026)
- אמיתי בחר בסקיצה 5 (`amitai-levi-firm-sketches/hybrid-fintech-path`). הועברה לאתר הראשי **בלי תמונות פנים של Brain Embassy** (ממתין לאישור בכתב מהם); יש פורטרט + צילום אוויר של פארק אפק (CC BY-SA, קרדיט בפוטר).
- דף הבית נבנה מחדש ב-`scripts/build-site.mjs` (בלוק homepage); עיצוב ב-`assets/hybrid.css` (נטען אחרי site.css); לוגיקה (סימולטור, צ׳יפים, 4 שלבים) בסוף `assets/site.js`.
- ללא שינוי: head/מטא/canonical/JSON-LD, כתובות, llms.txt, sitemap, מנוע ה-SEO היומי. כותרת אתר דביקה + כפתור וואטסאפ ירוק בכל הדפים.
- להוספת תמונות המשרד אחרי אישור: להעתיק מ-`amitai-levi-firm-sketches/assets/img/be-park-afek/` (שטוח ל-`assets/`) ולהוסיף גלריה במקטע #firm.
