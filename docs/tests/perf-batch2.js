/*
 * בדיקות רגרסיה לגל השני של תוכנית הביצועים (#98): T06 (מחזור חיים של טעינת PDF), T29 (סריקה משותפת).
 * הרצה:  cd docs/tests && npm ci && node perf-batch2.js
 * jsdom + אוצריא מדומה + pdf.js מדומה. סופר משימות טעינה וקריאות listing — לא זיכרון אמיתי.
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

async function boot(initStore, tree) {
  const store = Object.assign({}, initStore), handlers = {}, calls = [], jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      calls.push([m, p]);
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
      if (m === 'fs.readFile') return { success: false, error: { code: 'error.not_found', message: '' } };
      if (m === 'fs.writeFile' || m === 'fs.deleteEntry') return { success: true, data: {} };
      if (m === 'fs.listUserFolder') {
        await wait(5);
        const t = (tree || {})[p.folderToken];
        return t ? { success: true, data: { entries: t[p.path || ''] || [] } } : { success: false, error: { code: 'error.not_found', message: '' } };
      }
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
      if (!('innerText' in w.HTMLElement.prototype)) Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(v) { this.textContent = v; } });
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
    }
  });
  await wait(800);
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { dom, w: dom.window, store, handlers, calls, jsErrors };
}

/**
 * pdf.js מדומה: כל getDocument יוצר משימת טעינה שנרשמת ב-tasks. gate() מחזיר הבטחה שעוצרת את הטעינה עד שמשחררים;
 * fail=true — הקובץ פגום. destroy של המשימה או של המסמך מסמן את המשימה כהרוסה (כמו ב-pdf.js).
 */
function installPdfJs(w) {
  const tasks = [];
  const real = w.pdfjsLib;
  const plan = [];   // לכל פתיחה הבאה: { gate, fail }
  const page = () => ({ rotate: 0, getViewport: ({ scale }) => ({ width: 400 * (scale || 1), height: 500 * (scale || 1), scale: scale || 1 }), getTextContent: () => Promise.resolve({ items: [] }), render: () => ({ promise: Promise.resolve(), cancel() {} }), cleanup() {} });
  const getDocument = () => {
    const o = plan.shift() || {};
    const t = { destroyed: false, settled: false };
    const d = deferred();
    const pdf = { numPages: 2, getPage: () => Promise.resolve(page()), getOutline: () => Promise.resolve(null), destroy: () => { t.destroyed = true; return Promise.resolve(); } };
    t.pdf = pdf;
    t.promise = d.p;
    t.destroy = () => { t.destroyed = true; if (!t.settled) { t.settled = true; d.reject(new Error('Worker was destroyed')); } return Promise.resolve(); };
    Promise.resolve(o.gate).then(() => {
      if (t.settled) return;
      t.settled = true;
      if (o.fail) d.reject(new Error('Invalid PDF structure')); else d.resolve(pdf);
    });
    d.p.catch(() => {});
    tasks.push(t);
    return t;
  };
  w.pdfjsLib = new Proxy(real, { get: (tg, k) => (k === 'getDocument' ? getDocument : tg[k]) });
  return { tasks, plan };
}
const blob = () => ({ size: 8, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(8), text: async () => '' });
let fileN = 0;
const openFile = (W) => { const n = 'f' + (++fileN) + '.pdf'; return W.PV.files.openBlob(blob(), n, { source: { type: 'folder', folderToken: 'TT', path: n } }); };

(async () => {
  // ── T06: מחזור חיים של טעינת PDF ──
  const A = await boot({ settings: { restoreTabs: false } }, {});
  const W = A.w, PV = W.PV, V = PV.viewer, T = PV.tabs;
  const P = installPdfJs(W);
  const tabsDom = () => W.document.querySelectorAll('#tabs .tab').length;
  W.PV.error = () => {};   // הודעות השגיאה הצפויות (קובץ פגום) לא רלוונטיות לבדיקה

  await check('T06: פתיחה חדשה לאותה לשונית מבטלת את הטעינה הקודמת, והישנה לא מוצגת במקומה', async () => {
    const gA = deferred();
    P.plan.push({ gate: gA.p }, {});
    const before = T.list.length;
    const a = openFile(W);
    await wait(20);
    const b = openFile(W);
    await b;
    const shown = V.doc;
    assert(P.tasks[P.tasks.length - 2].destroyed, 'הטעינה הראשונה עדיין רצה אחרי שנפתח קובץ אחר לאותה לשונית');
    gA.resolve(); await a; await wait(50);
    assert.strictEqual(V.doc, shown, 'המסמך הישן הוצג במקום החדש');
    assert.strictEqual(T.list.length, before, 'נוספה לשונית');
    assert(!P.tasks[P.tasks.length - 1].destroyed, 'המסמך המוצג נהרס');
  });

  await check('T06: מעבר ללשונית אחרת באמצע טעינה מבטל אותה מיד', async () => {
    const first = T.active;
    T.add();
    const g = deferred();
    P.plan.push({ gate: g.p });
    const p = openFile(W);
    await wait(20);
    const task = P.tasks[P.tasks.length - 1];
    await T.activate(first);
    assert(task.destroyed, 'הטעינה ממשיכה ברקע אחרי שעזבו את הלשונית');
    g.resolve(); await p; await wait(50);
    assert.strictEqual(T.active, first, 'הטעינה הישנה החזירה את הלשונית שלה');
    assert(V.doc && !P.tasks.some((t) => t.pdf === V.doc.pdf && t.destroyed), 'המסמך המוצג נהרס');
  });

  await check('T06: סגירת לשונית באמצע טעינה מבטלת אותה מיד, בלי לשונית יתומה', async () => {
    T.add();
    const id = T.active;
    const g = deferred();
    P.plan.push({ gate: g.p });
    const p = openFile(W);
    await wait(20);
    const task = P.tasks[P.tasks.length - 1];
    const n = T.list.length;
    T.close(id);
    assert(task.destroyed, 'הטעינה ממשיכה אחרי שהלשונית נסגרה');
    g.resolve(); await p; await wait(50);
    assert.strictEqual(T.list.length, n - 1, 'נוצרה לשונית למסמך של לשונית שנסגרה');
    assert.strictEqual(tabsDom(), T.list.length);
  });

  await check('T06: קובץ פגום — גם משימת הטעינה שנכשלה נהרסת', async () => {
    T.add();
    P.plan.push({ fail: true });
    const ok = await openFile(W);
    assert.strictEqual(ok, false);
    const task = P.tasks[P.tasks.length - 1];
    assert(task.destroyed, 'משימת טעינה שנכשלה נשארה חיה (worker יתום)');
  });

  await check('T06: 50 פתיחות וסגירות מהירות — אין משימות טעינה חיות ואין לשוניות יתומות', async () => {
    const start = P.tasks.length, docsBefore = T.list.filter((t) => t.hasDoc).length;
    const gates = [], pending = [];
    for (let i = 0; i < 50; i++) {
      T.add();
      const id = T.active;
      const g = deferred(); gates.push(g);
      P.plan.push({ gate: g.p });
      pending.push(openFile(W));
      await wait(1);
      if (i % 2) T.close(id); else T.add();   // חצי נסגרות, חצי ננטשות ללשונית חדשה
    }
    const mine = P.tasks.slice(start);
    const alive = mine.filter((t) => !t.destroyed).length;
    gates.forEach((g) => g.resolve());
    await Promise.all(pending); await wait(100);
    assert.strictEqual(alive, 0, alive + ' טעינות עדיין רצו אחרי שהלשונית שלהן נסגרה או ננטשה');
    assert(mine.every((t) => t.destroyed), 'משימה לא נהרסה');
    assert.strictEqual(T.list.filter((t) => t.hasDoc).length, docsBefore, 'לשוניות עם מסמך: ' + T.list.filter((t) => t.hasDoc).length + ' (לפני: ' + docsBefore + ')');
    if (typeof V.pendingLoads === 'function') assert.strictEqual(V.pendingLoads(), 0, 'טעינות רשומות: ' + V.pendingLoads());
  });
  await check('T06: אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(A.jsErrors, []));

  // ── T29: סריקה משותפת לעץ, למדד ולספרייה ──
  const folders = [], tree = {};
  for (let i = 1; i <= 11; i++) {
    const tok = 'F' + i;
    folders.push({ folderToken: tok, name: 'תיקייה ' + i, path: 'C:\\d' + i });
    tree[tok] = { '': [{ type: 'file', path: 'א' + i + '.pdf', name: 'א' + i + '.pdf', size: 10 }, { type: 'file', path: 'ב' + i + '.pdf', name: 'ב' + i + '.pdf', size: 20 }] };
  }
  const B = await boot({ folders, settings: { restoreTabs: false } }, tree);
  await wait(3200);   // העץ, המדד ברקע והסנכרון לספרייה (2.5 שניות אחרי העלייה) סיימו
  const listings = () => B.calls.filter((c) => c[0] === 'fs.listUserFolder').length;
  const cold = listings();
  await check('T29: סריקה קרה של 11 תיקיות = listing אחד לתיקייה (לא 33)', () => {
    assert(B.calls.some((c) => c[0] === 'library.setProviderBooks'), 'הסנכרון לספרייה לא רץ');
    assert.strictEqual(B.calls.filter((c) => c[0] === 'library.setProviderBooks')[0][1].books.length, 22);
    assert.strictEqual(cold, 11, 'קריאות listing: ' + cold);
  });
  console.log('     (T29: קריאות listing בסריקה קרה: ' + cold + ')');
  await B.w.PV.files.syncLibrary();
  await check('T29: סנכרון נוסף בתוך חלון הרענון משתמש בתוצאות הקיימות', () => assert.strictEqual(listings(), cold, 'קריאות: ' + listings()));
  const realNow = B.w.Date.now;
  B.w.Date.now = () => realNow() + 61000;
  await B.w.PV.files.syncLibrary();
  B.w.Date.now = realNow;
  await check('T29: אחרי חלון הרענון קוראים שוב מהדיסק', () => assert.strictEqual(listings(), cold + 11, 'קריאות: ' + listings()));
  await check('T29: אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(B.jsErrors, []));

  let fail = 0;
  results.forEach(([ok, n]) => { if (!ok) fail++; console.log((ok ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
