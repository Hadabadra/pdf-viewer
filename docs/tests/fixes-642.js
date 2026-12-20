/*
 * בדיקות רגרסיה ל-6.4.2: #127 (״לא נמצא״ בכפתור ה-PDF שבקורא), #128 (שורות ההגדרות של מודל כתב היד, רוחב החלון),
 * #129 (ספרות בכתב רש"י) ו-#130 (חיפוש והחלפה בחלונית הטקסט). לא נארז לתוסף (docs/ ב-.otzignore).
 * הרצה:  cd docs/tests && npm ci && node fixes-642.js
 * jsdom + אוצריא מדומה + pdf.js מדומה + Tesseract מדומה. לא מריץ OCR אמיתי.
 */
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { JSDOM, VirtualConsole } = require('jsdom');

const root = path.resolve(__dirname, '..', '..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
async function check(name, fn) {
  try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name + ' — ' + (e && e.message)]); }
}

/** openBookFile(p) → { data } | { error }: מה שאוצריא המדומה מחזירה לכל בקשה ל-library.openBookFile. */
async function boot(openBookFile, readerState) {
  const store = { settings: { restoreTabs: false } }, handlers = {}, calls = [], jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      calls.push([m, p]);
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
      if (m === 'fs.readFile') return { success: false, error: { code: 'error.not_found', message: '' } };
      if (m === 'library.setProviderBooks') return { success: true, data: {} };
      if (m === 'library.openBookFile') {
        const r = openBookFile(p);
        return r.error ? { success: false, error: r.error } : { success: true, data: r.data };
      }
      if (m === 'reader.getCurrentState') return { success: true, data: readerState || { openTabs: [] } };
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
  const page = () => ({ rotate: 0, getViewport: ({ scale }) => ({ width: 400 * (scale || 1), height: 500 * (scale || 1), scale: scale || 1 }), getTextContent: () => Promise.resolve({ items: [] }), render: () => ({ promise: Promise.resolve(), cancel() {} }), cleanup() {} });
  const pdf = () => ({ numPages: 5, getPage: () => Promise.resolve(page()), getOutline: () => Promise.resolve(null), destroy: () => Promise.resolve() });
  const real = w.pdfjsLib;
  w.pdfjsLib = new Proxy(real, { get: (t, k) => (k === 'getDocument' ? () => ({ promise: Promise.resolve(pdf()), destroy: () => Promise.resolve() }) : t[k]) });
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { dom, w, d: w.document, store, handlers, calls, jsErrors };
}
const opened = (calls) => calls.filter((c) => c[0] === 'library.openBookFile').map((c) => JSON.parse(JSON.stringify(c[1])));   // מחוץ ל-realm של jsdom
const ok = (name) => ({ data: { url: 'blob:book/' + name, name: name + '.pdf', size: 8 } });
const notFound = { error: { code: 'error.not_found', message: 'Book not found' } };
const TB_OPEN = 'chadbedera-open-book-file';

(async () => {
  // ── #127: כפתור ה-PDF בקורא ──
  {
    // אוצריא מכירה את הספר רק לפי bookUid (PDF אישי שאין לו id, ושם הלשונית שונה מהשם בקטלוג)
    const A = await boot((p) => (p.bookUid === 'uid:user/7' ? ok('אישי') : notFound));
    await A.handlers['reader.toolbar_item_clicked']({ itemId: TB_OPEN, context: 'reader-pdf', currentBook: 'ספר אישי', currentBookId: 'ספר אישי (עותק)', currentId: null, currentType: 'pdf', currentSource: 'user', currentIndex: 3, currentRef: 'עמוד 3', bookUid: 'uid:user/7', param: null });
    await wait(400);
    await check('#127: הכפתור בקורא שולח את bookUid של אוצריא, והספר נפתח', () => {
      assert.deepStrictEqual(opened(A.calls)[0], { bookUid: 'uid:user/7' });
      assert(A.w.PV.viewer.doc && A.w.PV.viewer.doc.kind === 'pdf', 'הספר לא נפתח');
      assert.strictEqual(A.store.recents[0].bookSource, 'user');
    });
    await check('#127: אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(A.jsErrors, []));
  }
  {
    // bookUid לא מוכר (גרסת אוצריא אחרת) — נופלים ל-id עם המקור
    const B = await boot((p) => (p.id === 42 && p.type === 'pdf' ? ok('ספרייה') : notFound));
    await B.handlers['reader.toolbar_item_clicked']({ itemId: TB_OPEN, context: 'reader-pdf', currentBook: 'ספר', currentBookId: 'ספר', currentId: 42, currentType: 'pdf', currentSource: 'library', currentIndex: 1, bookUid: 'uid:old' });
    await wait(400);
    await check('#127: מזהה שלא נמצא — מנסים את הזהות הבאה (id, ואז שם הספר)', () => {
      const q = opened(B.calls);
      assert.deepStrictEqual(q[0], { bookUid: 'uid:old' });
      assert.deepStrictEqual(q[1], { id: 42, type: 'pdf', source: 'library' });
      assert(B.w.PV.viewer.doc && B.w.PV.viewer.doc.kind === 'pdf', 'הספר לא נפתח');
    });
  }
  {
    // לא נמצא בשום זהות — הודעה ברורה עם כפתור ״פתיחת קובץ״, ולא מחלצים מהמסמך הקודם
    const C = await boot(() => notFound);
    await C.handlers['reader.toolbar_item_clicked']({ itemId: TB_OPEN, context: 'reader-pdf', currentBook: 'ספר חסר', currentBookId: 'ספר חסר', currentId: 9, currentType: 'pdf', currentSource: 'library', currentIndex: 1, bookUid: 'uid:9' });
    await wait(300);
    await check('#127: ספר שלא נמצא — הסבר ברור וכפתור ״פתיחת קובץ״ במקום ״Book not found״', () => {
      const text = C.d.getElementById('snackbar-text').textContent;
      assert(/לא מצאה את קובץ ה-PDF של "ספר חסר"/.test(text), text);
      const btn = C.d.querySelector('#snackbar .btn');
      assert(btn && btn.textContent === 'פתיחת קובץ', 'אין כפתור פתיחת קובץ');
      assert.strictEqual(opened(C.calls).length, 5, 'צפויים חמישה ניסיונות: bookUid, id+מקור, id, שם+מקור, שם');
    });
    await C.handlers['reader.toolbar_item_clicked']({ itemId: TB_OPEN, context: 'reader-pdf', currentBook: 'היברובוקס', currentBookId: 'היברובוקס', currentId: null, currentType: 'external', currentSource: 'external', currentIndex: 1, bookUid: 'ext:hb:5' });
    await wait(300);
    await check('#127: ספר מספרייה מקוונת — הסבר שאין לו קובץ במחשב', () => {
      assert(/מספרייה מקוונת/.test(C.d.getElementById('snackbar-text').textContent));
    });
  }
  {
    // Ctrl+Alt+O: reader.getCurrentState מחזיר את המזהה בשדה bookUid
    const D = await boot((p) => (p.bookUid === 'uid:U9' ? ok('ט') : notFound), { currentType: 'pdf', bookUid: 'uid:U9', currentId: null, currentBookId: 'ספר ט', currentSource: 'user', currentIndex: 7, currentBook: 'ספר ט', openTabs: [] });
    await D.handlers['app.command']({ command: 'openCurrentPdf' });
    await wait(400);
    await check('#127: קיצור Ctrl+Alt+O משתמש ב-bookUid של מצב הקורא', () => {
      assert.deepStrictEqual(opened(D.calls)[0], { bookUid: 'uid:U9' });
      assert(D.w.PV.viewer.doc, 'הספר לא נפתח');
    });

    // ── #128: הגדרות מודל כתב היד ורוחב החלון ──
    const { d, w } = D;
    await check('#128: בשורות עם כפתורים — ההסבר ברוחב מלא והכפתורים מתחתיו', () => {
      const rows = [...d.querySelectorAll('.setting-row')].filter((r) => r.querySelector(':scope > .row-actions'));
      assert(rows.length >= 2, 'שורות: ' + rows.length);
      rows.forEach((r) => assert(r.classList.contains('stacked'), (r.id || '?') + ' בלי stacked'));
      const css = fs.readFileSync(path.join(root, 'css', 'app.css'), 'utf8');
      assert(/\.setting-row\.stacked\s*\{[^}]*flex-direction:\s*column/.test(css));
    });
    await check('#128: חלון ההגדרות מקבל רוחב שנשמר, בגבולות, ולחיצה כפולה מחזירה לרגיל', () => {
      const panel = d.getElementById('overlay'), handle = d.getElementById('overlay-resize');
      assert(handle && handle.getAttribute('role') === 'separator');
      w.PV.setOverlayWidth(40, true);
      assert.strictEqual(panel.style.getPropertyValue('--overlay-w'), '40em');
      assert.strictEqual(D.store.settings.overlayWidth, 40);
      w.PV.setOverlayWidth(3, false);
      assert.strictEqual(panel.style.getPropertyValue('--overlay-w'), '20em');
      w.PV.setOverlayWidth(500, false);
      assert.strictEqual(panel.style.getPropertyValue('--overlay-w'), '80em');
      handle.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
      assert.strictEqual(panel.style.getPropertyValue('--overlay-w'), '');
      assert.strictEqual(w.PV.settings.overlayWidth, null);
    });

    // ── #129: ספרות בכתב רש"י ──
    const langs = [];
    w.__OTZ_WORKER_BUNDLE_B64__ = w.btoa('x');
    w.__OTZ_BASE_ASSETS_B64__ = { 'heb.traineddata': 'AA==' };
    const chunks = (w.__OTZ_LANG_CHUNKS__ = w.__OTZ_LANG_CHUNKS__ || {});
    for (const code of ['heb_rashi', 'heb_rashi_fast', 'heb_best']) for (let k = 0; k < 10; k++) chunks[code + ':' + k] = 'AAAA';
    w.URL.createObjectURL = () => 'blob:worker';
    w.URL.revokeObjectURL = () => {};
    w.Tesseract = { createWorker: async (l) => { langs.push(l); return { setParameters: async () => {}, recognize: async () => ({ data: { text: '7', words: [] } }), terminate: async () => {} }; } };
    const canvas = d.createElement('canvas'); canvas.width = 50; canvas.height = 20;
    Object.assign(w.PV.settings, { ocrScript: 'rashi', ocrMode: 'ocr', ocrEngine: 'tesseract', customHeb: '', customRashi: '' });
    await w.PV.ocr.resetWorker();
    await w.PV.ocr.recognizeOne(canvas, null, { psm: '6' });
    await check('#129: בכתב רש"י נטען גם מודל העברית, כדי שספרות לא ייקראו כאותיות', () => {
      assert.strictEqual(langs[langs.length - 1], 'heb_rashi+heb');
    });
    Object.assign(w.PV.settings, { ocrScript: 'hebrew' });
    await w.PV.ocr.recognizeOne(canvas, null, { psm: '6' });
    await check('#129: בעברית רגילה המנוע לא משתנה', () => {
      assert.strictEqual(langs[langs.length - 1], 'heb_best');
    });
    // ── #130: חיפוש והחלפה בחלונית הטקסט ──
    const TF = w.PV.textFind, q = d.getElementById('tf-q'), r = d.getElementById('tf-r');
    w.PV.ocr.show('בְּרֵאשִׁית בָּרָא אֱלֹהִים\nורוח אלהים מרחפת\nסימן ד סעיף ל', { title: 'טקסט', source: 'ocr' });
    TF.open();
    q.value = 'אלהים'; q.dispatchEvent(new w.Event('input'));
    await check('#130: החיפוש בחלונית הטקסט מוצא גם מילה עם ניקוד, ומונה את התוצאות', () => {
      assert(!d.getElementById('text-find').hidden, 'פס החיפוש לא נפתח');
      assert.strictEqual(TF.matches.length, 2);
      assert.strictEqual(d.getElementById('tf-count').textContent, '1/2');
      TF.step(1);
      assert.strictEqual(d.getElementById('tf-count').textContent, '2/2');
      TF.step(1);
      assert.strictEqual(d.getElementById('tf-count').textContent, '1/2', 'אחרי האחרונה חוזרים לראשונה');
    });
    q.value = 'ד'; q.dispatchEvent(new w.Event('input'));
    r.value = '7';
    await check('#130: ״החלפה״ מחליפה את התוצאה הנוכחית, והטקסט הערוך נשמר בחלונית', () => {
      assert.strictEqual(TF.matches.length, 1);
      TF.replace();
      assert(/סימן 7 סעיף ל/.test(w.PV.ocr.getRawText()), w.PV.ocr.getRawText());
      assert.strictEqual(TF.matches.length, 0);
    });
    w.PV.ocr.show('א ב א ב א', { title: 'טקסט', source: 'ocr' });
    await wait(250);
    q.value = 'א'; q.dispatchEvent(new w.Event('input'));
    r.value = 'ג';
    await check('#130: ״החלפת הכול״ מחליפה כל מופע', () => {
      assert.strictEqual(TF.matches.length, 3);
      assert.strictEqual(TF.replaceAll(), 3);
      assert.strictEqual(w.PV.ocr.getRawText(), 'ג ב ג ב ג');
    });
    d.getElementById('tf-q').dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await check('#130: Esc סוגר את פס החיפוש', () => assert(d.getElementById('text-find').hidden));
    await check('#128/#129/#130: אין שגיאות JS לא צפויות', () => assert.deepStrictEqual(D.jsErrors, []));
  }

  let fail = 0;
  results.forEach(([good, n]) => { if (!good) fail++; console.log((good ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
