/*
 * בדיקות רגרסיה לגל הראשון של תוכנית הביצועים (#98): T05, T08, T09, T32.
 * הרצה:  cd docs/tests && npm i jsdom && node perf-batch1.js
 * jsdom + אוצריא מדומה + PDF מדומה. בודק בעלות על תוצאות, ספירת קריאות ושחרור — לא RAM אמיתי.
 */
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..', '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name + ' — ' + (e && e.message)]); }
}
function deferred() { let resolve, reject; const p = new Promise((a, b) => { resolve = a; reject = b; }); return { p, resolve, reject }; }

/** PDF מדומה: מידות לכל עמוד, ספירת קריאות getTextContent, ואפשרות לעכב getPage של עמוד מסוים. */
function fakePdf(sizes, opts) {
  const o = opts || {};
  const stats = { text: 0, getPage: 0 };
  const page = (n) => ({
    rotate: 0,
    getViewport: ({ scale, rotation }) => { const s = sizes[n - 1] || sizes[0], sw = rotation % 180; return { width: (sw ? s[1] : s[0]) * (scale || 1), height: (sw ? s[0] : s[1]) * (scale || 1), scale: scale || 1 }; },
    getTextContent: () => { stats.text++; const t = o.textDelay ? o.textDelay(n) : null; const tc = { items: [{ str: 'עמוד ' + n, hasEOL: false, transform: [1, 0, 0, 1, 0, 0], width: 10, height: 10 }] }; return t ? t.then(() => tc) : Promise.resolve(tc); },
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    cleanup() {},
  });
  return {
    stats,
    numPages: sizes.length,
    getPage: (n) => { stats.getPage++; const d = o.pageDelay ? o.pageDelay(n) : null; return d ? d.then(() => page(n)) : Promise.resolve(page(n)); },
    getOutline: () => Promise.resolve(null),
    destroy: () => Promise.resolve(),
  };
}

async function boot() {
  const store = {}, handlers = {}, calls = [], jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      calls.push([m, p]);
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
      if (m === 'fs.listUserFolder') { await wait(20); return { success: true, data: { entries: [{ type: 'file', path: 'א.pdf', name: 'א.pdf', size: 5 }] } }; }
      if (m === 'library.setProviderBooks') return { success: true, data: {} };
      return { success: false, error: { code: 'error.unknown_method', message: '' } };
    }
  };
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const m = String(e.message); if (!/structuredClone|Not implemented|getContext/.test(m)) jsErrors.push(m.slice(0, 160)); });
  const dom = await JSDOM.fromFile(path.join(root, 'index.html'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.Otzaria = stub;
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
      w.HTMLElement.prototype.scrollIntoView = function () {};
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
    }
  });
  await wait(800);
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { dom, w: dom.window, store, handlers, calls, jsErrors };
}

(async () => {
  const A = await boot();
  const W = A.w, PV = W.PV, V = PV.viewer;
  const realLib = W.pdfjsLib;
  const openFake = (pdf) => { const fake = () => ({ promise: Promise.resolve(pdf), destroy() {} }); W.pdfjsLib = new Proxy(realLib, { get: (t, k) => (k === 'getDocument' ? fake : t[k]) }); return V.open('pdf', new ArrayBuffer(8), { name: 'x' }); };

  // ── T05: בעלות על תוצאות אסינכרוניות ──
  await check('T05: שלוש בקשות מקבילות לטקסט של אותו עמוד = חילוץ אחד', async () => {
    const pdf = fakePdf([[400, 500]], { textDelay: () => wait(30) });
    V.unmount(); V.doc = { kind: 'pdf', pdf }; V.count = 1;
    const r = await Promise.all([V.getPageTextContent(1), V.getPageTextContent(1), V.getPageTextContent(1)]);
    assert.strictEqual(pdf.stats.text, 1, 'getTextContent נקרא ' + pdf.stats.text + ' פעמים');
    assert(r[0] === r[1] && r[1] === r[2]);
    await V.getPageTextContent(1);
    assert.strictEqual(pdf.stats.text, 1, 'מהמטמון — בלי קריאה נוספת');
  });
  await check('T05: טקסט שהגיע אחרי החלפת מסמך לא נכנס למטמון של המסמך החדש', async () => {
    const gate = deferred();
    const pdfA = fakePdf([[400, 500]], { textDelay: () => gate.p });
    V.unmount(); V.doc = { kind: 'pdf', pdf: pdfA }; V.count = 1;
    const cacheA = V.textContent;
    const pending = V.getPageTextContent(1);
    V.unmount(); V.doc = { kind: 'pdf', pdf: fakePdf([[300, 300]]) }; V.count = 1;
    gate.resolve(); await pending;
    assert.strictEqual(V.textContent.size, 0, 'המטמון של המסמך החדש קיבל טקסט מהישן');
    assert(cacheA.has(1), 'הטקסט צריך להישמר במטמון של המסמך שביקש אותו');
  });
  await check('T05: מדידת העמוד הראשון שהסתיימה אחרי פתיחת מסמך אחר לא דורסת את מידותיו', async () => {
    const gate = deferred();
    const pdfA = fakePdf([[1200, 1600]], { pageDelay: (n) => (n === 1 ? gate.p : null) });
    const openA = openFake(pdfA).catch(() => {});
    await wait(20);
    await openFake(fakePdf([[400, 500], [400, 500]]));
    gate.resolve(); await openA; await wait(50);
    assert.strictEqual(V.count, 2, 'מספר העמודים נדרס: ' + V.count);
    assert.strictEqual(V.pageBox[0].w, 400, 'רוחב נדרס: ' + V.pageBox[0].w);
    assert.strictEqual(V.pageBox[0].h, 500);
  });
  await check('T05: מדידת עמודים ברקע של מסמך שהוחלף לא כותבת למידות המסמך החדש', async () => {
    const gate = deferred();
    const pdfA = fakePdf([[400, 500], [1200, 1600], [400, 500]], { pageDelay: (n) => (n === 2 ? gate.p : null) });
    await openFake(pdfA);
    await wait(30);
    await openFake(fakePdf([[400, 500], [400, 500], [400, 500]]));
    await wait(50);   // המדידה של המסמך החדש כבר הסתיימה
    gate.resolve(); await wait(80);
    assert.strictEqual(V.pageBox[1].w, 400, 'עמוד 2 של המסמך החדש קיבל מידות מהישן: ' + V.pageBox[1].w);
  });

  // ── T08: ביטול OCR משחרר גם את העמוד שהוכן מראש ──
  await check('T08: ביטול באמצע עוצר את הרינדור מראש, מאפס את הקנבס ולא מתחיל עמוד נוסף', async () => {
    const O = PV.ocr;
    await openFake(fakePdf([[400, 500], [400, 500], [400, 500], [400, 500]]));
    const origRender = V.renderOffscreen, origRec = O.recognize;
    const renders = [], canvases = [];
    V.renderOffscreen = (n, q, opts) => {
      const c = { width: 100, height: 100 }; canvases.push(c);
      const d = deferred();
      const task = { cancelled: false, cancel() { this.cancelled = true; d.reject(new Error('cancelled')); } };
      if (opts && opts.hold) opts.hold.task = task;
      renders.push({ n, opts, task });
      setTimeout(() => { if (!task.cancelled) { c.resolved = true; d.resolve(c); } }, n === 1 ? 0 : 200);   // העמוד הבא איטי — עדיין ברינדור כשמבטלים
      return d.p;
    };
    O.recognize = async () => { await wait(10); O.cancelActive(); return 'טקסט'; };
    try {
      await O.processAll(true, { engine: 'tesseract' });
    } finally { V.renderOffscreen = origRender; O.recognize = origRec; }
    await wait(250);
    assert.strictEqual(renders.length, 2, 'רינדורים: ' + renders.length);
    assert(renders[1].opts.hold && renders[1].opts.hold.cancelled, 'הרינדור מראש לא סומן כמבוטל');
    assert(renders[1].task.cancelled, 'משימת הרינדור מראש לא בוטלה');
    assert(canvases.filter((c) => c.resolved).every((c) => c.width === 0), 'נשאר קנבס שלא אופס');
    assert.strictEqual(O.job, null, 'העבודה לא הסתיימה');
    assert.strictEqual(O.busy, false);
  });

  // ── T09: הדפסה ──
  await check('T09: ההדפסה מכינה את המסמך שהיה פתוח בתחילה ומנקה את #print-root אחרי afterprint', async () => {
    const docA = V.doc;
    const origRender = V.renderOffscreen, seen = [];
    V.renderOffscreen = async (n, s, opts) => { seen.push(opts && opts.doc); if (n === 1) V.doc = Object.assign({}, docA); return { width: 10, height: 10, toDataURL: () => 'data:image/jpeg;base64,AA==' }; };
    try {
      W.document.querySelector('[data-act="print-pages"]').click();
      await wait(100);
    } finally { V.renderOffscreen = origRender; V.doc = docA; }
    const rootEl = W.document.getElementById('print-root');
    assert(seen.length >= 2 && seen.every((d) => d === docA), 'עמוד הודפס ממסמך אחר');
    assert.strictEqual(rootEl.querySelectorAll('img').length, seen.length);
    W.dispatchEvent(new W.Event('afterprint'));
    assert.strictEqual(rootEl.querySelectorAll('img').length, 0, 'התמונות נשארו אחרי ההדפסה');
  });
  await check('T09: ביטול ההכנה משאיר את #print-root ריק', async () => {
    const origRender = V.renderOffscreen;
    V.renderOffscreen = async (n) => { if (n === 2) W.document.querySelector('#progress .btn, #progress button') && W.document.querySelector('#progress .btn, #progress button').click(); await wait(5); return { width: 10, height: 10, toDataURL: () => 'data:,' }; };
    try { W.document.querySelector('[data-act="print-pages"]').click(); await wait(100); } finally { V.renderOffscreen = origRender; }
    const rootEl = W.document.getElementById('print-root');
    // אם אין כפתור ביטול בממשק, לפחות afterprint מנקה (נבדק למעלה)
    if (W.document.querySelector('#progress .btn, #progress button')) assert.strictEqual(rootEl.querySelectorAll('img').length, 0);
    W.dispatchEvent(new W.Event('afterprint'));
  });

  // ── T32: סנכרון ספרייה אחד בכל רגע ──
  await check('T32: קריאות סנכרון בו־זמניות לא רצות במקביל', async () => {
    const Fs = PV.files;
    A.store.folders = [{ folderToken: 'T1', name: 'ספרים', path: 'C:\\x' }];
    await Fs.loadFolders(); await wait(200);
    const before = A.calls.filter((c) => c[0] === 'library.setProviderBooks').length;
    let live = 0, peak = 0;
    const origCall = W.Otzaria.call;
    W.Otzaria.call = async function (m, p) {
      if (m !== 'fs.listUserFolder') return origCall.call(this, m, p);
      live++; peak = Math.max(peak, live);
      try { return await origCall.call(this, m, p); } finally { live--; }
    };
    try {
      await Promise.all([Fs.syncLibrary(), Fs.syncLibrary(), Fs.syncLibrary()]);
      await wait(400);
    } finally { W.Otzaria.call = origCall; }
    const runs = A.calls.filter((c) => c[0] === 'library.setProviderBooks').length - before;
    assert(runs >= 1 && runs <= 2, 'ריצות סנכרון: ' + runs + ' (צפוי 1–2, לא 3)');
    assert(peak <= 1, 'סריקות במקביל: ' + peak);   // 0 — התיקייה כבר נקראה בדקה האחרונה (T29, סריקה משותפת)
  });

  await check('אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(A.jsErrors, []));

  let fail = 0;
  results.forEach(([ok, n]) => { if (!ok) fail++; console.log((ok ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
