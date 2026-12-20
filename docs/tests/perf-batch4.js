/*
 * בדיקות רגרסיה ל-#98 ב-6.4.2: T23 (Tesseract מחזיר רק את הפלט שבשימוש), T22 (רשימת המודלים שנוספו בלי לקרוא את המודלים עצמם)
 * ו-T27 (עדכוני חלונית הטקסט בריצה על מסמך שלם מוגבלים בזמן ולא דורסים עריכה).
 * הרצה:  cd docs/tests && npm ci && node perf-batch4.js
 * jsdom + אוצריא מדומה + IndexedDB מדומה + Tesseract מדומה. לא נארז לתוסף.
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

/** IndexedDB מדומה (מספיק ל-ocr.js ול-mishkefet.js): סופר קריאות getAll / get / getAllKeys לכל מסד. */
function fakeIDB() {
  const dbs = {}, stats = { getAll: 0, get: 0, getAllKeys: 0 };
  const req = (fn) => { const r = {}; setTimeout(() => { r.result = fn(); if (r.onsuccess) r.onsuccess(); }); return r; };
  function makeDb(name) {
    const stores = (dbs[name] = dbs[name] || {});
    return {
      objectStoreNames: { contains: (n) => !!stores[n] },
      createObjectStore(n, o) { stores[n] = { keyPath: o && o.keyPath, data: new Map() }; },
      transaction(n) {
        const t = {};
        let pending = 0;
        const done = () => { if (--pending === 0) setTimeout(() => t.oncomplete && t.oncomplete()); };
        const wrap = (fn) => { pending++; const r = req(fn); const prev = r; setTimeout(() => setTimeout(done)); return prev; };
        t.objectStore = (sn) => {
          const st = stores[sn] || (stores[sn] = { data: new Map() });
          return {
            getAll: () => { stats.getAll++; return wrap(() => [...st.data.values()]); },
            getAllKeys: () => { stats.getAllKeys++; return wrap(() => [...st.data.keys()]); },
            get: (k) => { stats.get++; return wrap(() => st.data.get(k)); },
            getKey: (k) => wrap(() => (st.data.has(k) ? k : undefined)),
            put: (v, k) => wrap(() => { st.data.set(k !== undefined ? k : v[st.keyPath], v); }),
            delete: (k) => wrap(() => { st.data.delete(k); }),
          };
        };
        return t;
      },
      close() {},
    };
  }
  return {
    stats, dbs,
    indexedDB: {
      open(name) {
        const r = {};
        setTimeout(() => {
          const fresh = !dbs[name];
          r.result = makeDb(name);
          if (fresh && r.onupgradeneeded) r.onupgradeneeded();
          if (r.onsuccess) r.onsuccess();
        });
        return r;
      },
    },
  };
}

async function boot(idb) {
  const store = { settings: { restoreTabs: false } }, handlers = {}, jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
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
      w.indexedDB = idb.indexedDB;
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
      w.HTMLElement.prototype.scrollIntoView = function () {};
      if (!('innerText' in w.HTMLElement.prototype)) Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(v) { this.textContent = v; } });
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => '8' }, blob: async () => ({ size: 8, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(8), text: async () => '' }) });
    }
  });
  await wait(800);
  // pdf.js מדומה: 40 עמודים, לכל עמוד שורת טקסט מוטבע אחת
  const w0 = dom.window, real = w0.pdfjsLib;
  const page = (n) => ({ rotate: 0, getViewport: ({ scale }) => ({ width: 400 * (scale || 1), height: 500 * (scale || 1), scale: scale || 1, convertToViewportPoint: (x, y) => [x, y], transform: [1, 0, 0, 1, 0, 0] }), getTextContent: () => Promise.resolve({ items: [{ str: 'עמוד ' + n, transform: [10, 0, 0, 10, 50, 400], width: 40, height: 10, hasEOL: true, dir: 'rtl' }] }), render: () => ({ promise: Promise.resolve(), cancel() {} }), cleanup() {} });
  const pdf = () => ({ numPages: 40, getPage: (n) => Promise.resolve(page(n)), getOutline: () => Promise.resolve(null), destroy: () => Promise.resolve() });
  w0.pdfjsLib = new Proxy(real, { get: (t, k) => (k === 'getDocument' ? () => ({ promise: Promise.resolve(pdf()), destroy: () => Promise.resolve() }) : t[k]) });
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { w: dom.window, d: dom.window.document, store, jsErrors };
}

(async () => {
  const idb = fakeIDB();
  const { w, d, jsErrors } = await boot(idb);
  const O = w.PV.ocr;
  // Tesseract מדומה: רושם את השפות ואת בקשת הפלט של כל recognize
  const created = [], outputs = [];
  w.__OTZ_WORKER_BUNDLE_B64__ = w.btoa('x');
  w.__OTZ_BASE_ASSETS_B64__ = { 'heb.traineddata': 'AA==' };
  const chunks = (w.__OTZ_LANG_CHUNKS__ = w.__OTZ_LANG_CHUNKS__ || {});
  for (const code of ['heb_rashi', 'heb_rashi_fast', 'heb_best']) for (let k = 0; k < 10; k++) chunks[code + ':' + k] = 'AAAA';
  w.URL.createObjectURL = () => 'blob:worker';
  w.URL.revokeObjectURL = () => {};
  w.Tesseract = {
    createWorker: async (l) => {
      created.push(l);
      return {
        setParameters: async () => {},
        recognize: async (src, opts, out) => { outputs.push(out ? JSON.parse(JSON.stringify(out)) : null); return { data: { text: 'טקסט', blocks: [{ paragraphs: [{ lines: [{ words: [{ text: 'טקסט', confidence: 90, bbox: { x0: 1, y0: 1, x1: 9, y1: 9 } }] }] }] }] } }; },
        terminate: async () => {},
      };
    },
  };
  const canvas = d.createElement('canvas'); canvas.width = 60; canvas.height = 20;

  // T23
  Object.assign(w.PV.settings, { ocrScript: 'hebrew', ocrMode: 'ocr', ocrEngine: 'tesseract', customHeb: '', customRashi: '', ocrCols: false });
  await O.recognizeOne(canvas, null, { psm: '6' });
  await check('T23: זיהוי טקסט מבקש מ-Tesseract רק text (בלי blocks, HOCR ו-TSV)', () => {
    assert.deepStrictEqual(outputs[outputs.length - 1], { text: true, blocks: false, hocr: false, tsv: false });
  });
  const words = await O.layoutTesseract(canvas);
  await check('T23: שכבת OCR מבקשת רק blocks, והמילים עם המיקום עדיין מגיעות', () => {
    assert.deepStrictEqual(outputs[outputs.length - 1], { text: false, blocks: true, hocr: false, tsv: false });
    assert.strictEqual(words.length, 1);
    assert.strictEqual(words[0].text, 'טקסט');
  });

  // T22: שני מודלים שהמשתמש הוסיף (״כבדים״), ואז הצגת הרשימה ובדיקת מודל רש"י
  await O.addLanguage('my_heb', w.btoa('heavy-model-1'));
  await O.addLanguage('my_rashi', w.btoa('heavy-model-2'));
  idb.stats.getAll = 0; idb.stats.get = 0;
  w.PV.openOverlay('ocr');
  await wait(200);
  const hasRashi = await O.hasRashi();
  await check('T22: רשימת המודלים בהגדרות ובדיקת מודל רש"י לא קוראות את המודלים עצמם', () => {
    assert.strictEqual(idb.stats.getAll, 0, 'getAll: ' + idb.stats.getAll);
    assert.strictEqual(idb.stats.get, 0, 'get: ' + idb.stats.get);
    assert.strictEqual(hasRashi, true);
    const opts = [...d.querySelectorAll('#set-custom-heb option')].map((o) => o.value);
    assert.deepStrictEqual(opts, ['', 'my_heb', 'my_rashi']);
  });
  w.PV.settings.customHeb = 'my_heb';
  await O.resetWorker();
  await O.recognizeOne(canvas, null, { psm: '6' });
  await check('T22: מודל מותאם שנבחר נטען לבד — רק הוא נקרא מהמסד', () => {
    assert.strictEqual(created[created.length - 1], 'my_heb');
    assert.strictEqual(idb.stats.getAll, 0);
    assert.strictEqual(idb.stats.get, 1, 'get: ' + idb.stats.get);
  });
  // T27: טקסט מוטבע של 40 עמודים — עדכוני הביניים מוגבלים בזמן, והתוצאה הסופית מלאה
  await w.PV.files.openUrl('blob:doc', 'ארבעים.pdf', { source: null });
  await wait(300);
  const shows = [];
  const realShow = O.show;
  O.show = function (text, opts) { shows.push({ len: String(text || '').length, quiet: !!(opts && opts.quiet) }); return realShow.apply(this, arguments); };
  O.SHOW_EVERY_MS = 60 * 1000;   // ריצה מהירה: בלי עדכוני ביניים מעבר לראשון
  await O.processAll(false);
  O.show = realShow;
  await check('T27: ריצה על מסמך שלם לא בונה ומציגה מחדש את כל הטקסט כל שלושה עמודים', () => {
    assert(w.PV.viewer.doc && w.PV.viewer.count === 40, 'המסמך לא נפתח');
    const mid = shows.filter((x) => x.quiet).length;
    assert(mid <= 1, 'עדכוני ביניים: ' + mid + ' (קודם: 13)');
    const final = shows[shows.length - 1];
    assert(!final.quiet);
    assert(/עמוד 40/.test(O.getRawText()) && /עמוד 1\b/.test(O.getRawText()), 'הטקסט הסופי חסר');
  });
  await check('T27: מונה המילים בתחתית החלונית מחושב מהטקסט', () => {
    assert(/מילים/.test(d.getElementById('text-footer').textContent));
  });
  await check('אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(jsErrors, []));

  let fail = 0;
  results.forEach(([good, n]) => { if (!good) fail++; console.log((good ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
