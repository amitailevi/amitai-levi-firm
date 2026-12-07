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
