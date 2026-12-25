/*
 * בדיקות רגרסיה ל-#133: תיבת ההתקדמות לא נעלמת כשפותחים קובץ אחר בזמן ש-OCR רץ.
 * בעבר הייתה תיבה אחת משותפת (PV.progress): טעינת קובץ קראה show() ואז hide() ומחקה
 * את תיבת ה-OCR ואת פונקציית הביטול שלה. עכשיו לכל עבודה רשומה משלה במחסנית.
 * הרצה:  cd docs/tests && npm ci && node fixes-133.js
 * jsdom + אוצריא מדומה + pdf.js מדומה. לא מריץ OCR אמיתי.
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

async function boot() {
  const store = {}, handlers = {}, calls = [], jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      calls.push([m, p]);
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
      if (m === 'fs.readFile') return { success: false, error: { code: 'error.not_found', message: '' } };
      if (m === 'library.setProviderBooks') return { success: true, data: {} };
      if (m === 'reader.getCurrentState') return { success: true, data: { openTabs: [] } };
      if (m === 'ui.setUnsavedChanges') return { success: true, data: {} };
      return { success: false, error: { code: 'error.unknown_method', message: '' } };
    }
  };
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => { const msg = String(e.message); if (!/structuredClone|Not implemented|getContext/.test(msg)) jsErrors.push(msg.slice(0, 160)); });
  const dom = await JSDOM.fromFile(path.join(root, 'index.html'), {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.Otzaria = stub;
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addEventListener() {}, addListener() {} }));
      w.HTMLElement.prototype.scrollIntoView = function () {};
      if (!('innerText' in w.HTMLElement.prototype)) Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, set(v) { this.textContent = v; } });
      w.IntersectionObserver = w.IntersectionObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.ResizeObserver = w.ResizeObserver || class { observe() {} unobserve() {} disconnect() {} };
      w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => '8' }, blob: async () => ({ size: 8, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(8), text: async () => '' }) });
    }
  });
  await wait(800);
  const w = dom.window;
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { dom, w, d: w.document, store, handlers, calls, jsErrors };
}

function fakePdf(numPages) {
  const page = () => ({
    rotate: 0,
    getViewport: ({ scale }) => ({ width: 400 * (scale || 1), height: 500 * (scale || 1), scale: scale || 1 }),
    getTextContent: () => Promise.resolve({ items: [] }),
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    cleanup() {},
  });
  return { numPages, getPage: () => Promise.resolve(page()), getOutline: () => Promise.resolve(null), destroy: () => Promise.resolve() };
}

(async () => {
  const A = await boot();
  const w = A.w, d = A.d, PV = w.PV, V = PV.viewer, O = PV.ocr;
  const realPdfjs = w.pdfjsLib;
  const setPdf = (pdf) => { w.pdfjsLib = new Proxy(realPdfjs, { get: (t, k) => (k === 'getDocument' ? () => ({ promise: Promise.resolve(pdf), destroy: () => Promise.resolve() }) : t[k]) }); };
  const openFake = (pdf) => { setPdf(pdf); return V.open('pdf', new ArrayBuffer(8), { name: 'מסמך.pdf' }); };

  // פותחים מסמך בן 3 עמודים ומתחילים OCR שעוצר בעמוד הראשון עד שנשחרר אותו
  await openFake(fakePdf(3));
  const origRender = V.renderOffscreen, origRec = O.recognize;
  let recognizeCount = 0, releaseOcr = null, ocrStartedResolve = null;
  const ocrStarted = new Promise((r) => { ocrStartedResolve = r; });
  const ocrGate = new Promise((r) => { releaseOcr = r; });
  V.renderOffscreen = async () => ({ width: 10, height: 10 });
  O.recognize = async (canvas, onProgress) => {
    recognizeCount++;
    if (onProgress) onProgress(0.25);
    ocrStartedResolve();
    await ocrGate;
    return 'טקסט עמוד';
  };
  let ocrRun;
  try {
    ocrRun = O.processAll(true, { engine: 'tesseract' });
    await ocrStarted;
    await wait(20);

    await check('#133: תיבת ה-OCR מוצגת עם הטקסט, האחוז וכפתור הביטול שלה', () => {
      assert.strictEqual(d.getElementById('progress').hidden, false, 'תיבת ההתקדמות מוסתרת');
      assert(/עמוד 1 \(1\/3\)/.test(d.getElementById('progress-text').textContent), 'טקסט: ' + d.getElementById('progress-text').textContent);
      assert.strictEqual(d.getElementById('progress-bar').firstElementChild.style.width, '8%');
      assert.strictEqual(d.getElementById('progress-cancel').hidden, false, 'כפתור הביטול מוסתר');
    });

    // טעינת קובץ שני מתחילה בזמן שה-OCR ממתין — וטרם הסתיימה
    let releaseLoad;
    const loadGate = new Promise((r) => { releaseLoad = r; });
    const blob = { type: 'application/pdf', size: 8, arrayBuffer: async () => { await loadGate; return new ArrayBuffer(8); } };
    const loadP = PV.files.openBlob(blob, 'שני.pdf', {});
    await wait(30);
    await check('#133: בזמן טעינת קובץ אחר התיבה מציגה את טעינת הקובץ', () => {
      assert.strictEqual(d.getElementById('progress').hidden, false);
      assert(/פותח את שני\.pdf/.test(d.getElementById('progress-text').textContent), 'טקסט: ' + d.getElementById('progress-text').textContent);
      assert.strictEqual(d.getElementById('progress-cancel').hidden, true, 'לטעינת קובץ אין כפתור ביטול');
    });

    releaseLoad();
    await loadP;
    await wait(30);
    await check('#133: טעינת הקובץ הסתיימה — תיבת ה-OCR שוב מוצגת עם הטקסט והאחוז שלה', () => {
      assert.strictEqual(d.getElementById('progress').hidden, false, 'התיבה נעלמה אחרי טעינת הקובץ');
      assert(/עמוד 1 \(1\/3\)/.test(d.getElementById('progress-text').textContent), 'טקסט: ' + d.getElementById('progress-text').textContent);
      assert.strictEqual(d.getElementById('progress-bar').firstElementChild.style.width, '8%');
      assert.strictEqual(d.getElementById('progress-cancel').hidden, false, 'כפתור הביטול לא חזר');
    });

    // לחיצה על כפתור הביטול מבטלת את ה-OCR (ולא את הקובץ שכבר נטען)
    d.getElementById('progress-cancel').click();
    releaseOcr();
    await ocrRun;
    await wait(50);
    await check('#133: לחיצה על הביטול מבטלת את ה-OCR אחרי שעמוד אחד זוהה', () => {
      assert.strictEqual(recognizeCount, 1, 'זוהו ' + recognizeCount + ' עמודים — הביטול לא עבד');
      assert.strictEqual(O.busy, false, 'העבודה לא הסתיימה');
      assert.strictEqual(O.job, null);
      assert.strictEqual(d.getElementById('progress').hidden, true, 'התיבה נשארה פתוחה אחרי סיום');
    });
    await check('#133: אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(A.jsErrors, []));
  } finally {
    V.renderOffscreen = origRender;
    O.recognize = origRec;
    if (releaseOcr) releaseOcr();
    if (ocrRun) { try { await ocrRun; } catch (e) { /* */ } }
  }

  let fail = 0;
  results.forEach(([good, n]) => { if (!good) fail++; console.log((good ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
