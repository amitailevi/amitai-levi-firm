// Progressive enhancement only: all content is in the HTML. Reveal, counters, timeline, header state.
(() => {
  const io = (fn, o) => new IntersectionObserver(es => es.forEach(e => e.isIntersecting && (fn(e.target), 1)), o);
  const rv = io(el => { el.classList.add('in'); rv.unobserve(el); }, { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.rv').forEach(el => rv.observe(el));
  const fmt = new Intl.NumberFormat('he-IL');
  const cnt = io(el => {
    cnt.unobserve(el);
    const to = +el.dataset.count, t0 = performance.now(), d = 1600;
    const step = t => { const p = Math.min(1, (t - t0) / d); el.textContent = fmt.format(Math.round(to * (1 - Math.pow(1 - p, 4)))); p < 1 && requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }, { threshold: .6 });
  document.querySelectorAll('[data-count]').forEach(el => cnt.observe(el));
  const tl = document.querySelector('.tl');
  if (tl) {
    const steps = [...tl.querySelectorAll('.st')];
    io(() => { tl.classList.add('on'); steps.forEach((s, i) => setTimeout(() => { steps.forEach(x => x.classList.remove('act')); s.classList.add('act'); }, 300 + i * 380)); }, { threshold: .35 }).observe(tl);
    steps.forEach(s => s.addEventListener('mouseenter', () => { steps.forEach(x => x.classList.remove('act')); s.classList.add('act'); }));
  }
  const h = () => document.documentElement.classList.toggle('scrolled', scrollY > 30);
  addEventListener('scroll', h, { passive: true }); h();
})();
// Hybrid homepage: 4-step path (1 → 2 → 3 → 4), goal chips, 3-click simulator → ready WhatsApp message.
(() => {
  const $ = (s, c = document) => c.querySelector(s), $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const ol = $('#steps');
  if (ol) {
    let last = 0;
    const show = s => { const now = Date.now(); last = Math.max(now, last + 420); setTimeout(() => s.classList.add('in'), last - now); };
    const po = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting) { ol.classList.add('go'); show(x.target); po.unobserve(x.target); } }), { rootMargin: '0px 0px -12% 0px' });
    $$('.hs', ol).forEach(s => po.observe(s));
  }
  $$('.hy-chips button').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.k; $$('.hy-chips button').forEach(x => x.setAttribute('aria-pressed', x === b));
    $$('.hy-card').forEach(c => c.classList.toggle('dim', k !== '*' && !k.split(' ').includes(c.dataset.k)));
  }));
  const dataEl = $('#simData'); if (!dataEl) return;
  const M = JSON.parse(dataEl.textContent), pn = $$('.sim .pn'), dots = $$('.sim .dots i'), s = {};
  const ARR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="m15 6-6 6 6 6"/></svg>';
  const go = n => { pn.forEach((p, i) => p.classList.toggle('on', i === n)); dots.forEach((d, i) => d.classList.toggle('on', i <= n)); $('#sst').textContent = `שלב ${Math.min(n + 1, 3)} מתוך 3`; pn[n].querySelector('h3')?.focus({ preventScroll: true }); };
  const opts = (el, list, fn) => { el.innerHTML = list.map((t, i) => `<button type="button" data-i="${i}"><b>${t}</b>${ARR}</button>`).join(''); $$('button', el).forEach(b => b.addEventListener('click', () => fn(list[b.dataset.i]))); };
  $$('[data-need]').forEach(b => b.addEventListener('click', () => {
    const n = M.sim[s.need = b.dataset.need]; $('#q2').textContent = `${n.t}: למי הליווי?`;
    opts($('#o2'), n.who, w => { s.who = w; go(2); }); go(1);
  }));
  opts($('#o3'), M.when, w => {
    const n = M.sim[s.need]; $('#rT').textContent = n.div; $('#rL').innerHTML = n.next.map(t => `<li>${t}</li>`).join('');
    const msg = `שלום אמיתי, הגעתי מהאתר.\nהצורך: ${n.t}\nלמי: ${s.who}\nמתי: ${w}\nאשמח לתאם פגישת אבחון במשרד בראש העין (${M.fee}).`;
    $('#rWa').href = `https://wa.me/${M.wa}?text=${encodeURIComponent(msg)}`; go(3);
  });
  $$('[data-back]').forEach(b => b.addEventListener('click', () => go(Math.max(0, pn.findIndex(p => p.classList.contains('on')) - 1))));
  $$('[data-reset]').forEach(b => b.addEventListener('click', () => go(0)));
})();
