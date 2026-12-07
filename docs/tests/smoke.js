/*
 * בדיקות עשן לתוסף "צופה PDF+OCR" (jsdom + אוצריא מדומה + PDF מדומה). לא נארז לתוסף (docs/ ב-.otzignore).
 * הרצה:  cd docs/tests && npm ci && npm test   (או: node smoke.js)
 * בודק חוזים: מניפסט, חיווט הממשק, ספק הספרים, פתיחה מאוצריא, לשוניות. לא מרנדר PDF אמיתי ולא מריץ OCR.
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

// ── חוזים סטטיים ──
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const jsFiles = fs.readdirSync(path.join(root, 'js')).filter((f) => f.endsWith('.js'));

function staticChecks() {
  check('מניפסט: מזהה ושם התוסף', () => {
    assert.strictEqual(manifest.id, 'com.chadbedera.pdfviewer');
    assert.strictEqual(manifest.name, 'צופה PDF+OCR');
  });
  check('מניפסט: הגרסה זהה לגרסה העליונה ב-CHANGELOG', () => {
    const top = (changelog.match(/^##\s+(\d+\.\d+\.\d+)/m) || [])[1];
    assert.strictEqual(manifest.version, top, 'manifest ' + manifest.version + ' / CHANGELOG ' + top);
  });
  check('מניפסט: לכל סוג תרומה יש את ההרשאה שלו', () => {
    const st = manifest.contributes.startup;
    const need = { toolbarItems: 'reader.toolbar', contextMenuItems: 'reader.context_menu', shortcuts: 'app.shortcuts', libraryBooks: 'library.books.provide' };
    assert(manifest.permissions.includes('app.startup_contributions'), 'חסרה app.startup_contributions');
    Object.keys(st).forEach((k) => { if (need[k]) assert(manifest.permissions.includes(need[k]), 'חסרה ' + need[k] + ' עבור ' + k); });
  });
  check('מניפסט: בלי הרשאת רשת כללית (התוסף עובד בלי אינטרנט)', () => {
    assert(!manifest.permissions.includes('network.access'));
  });
  check('מניפסט: מפתחות when.storage תואמים למתגי ההגדרות', () => {
    const st = manifest.contributes.startup;
    const keys = [].concat(...Object.values(st)).filter((x) => x.when && x.when.storage).map((x) => x.when.storage.key).sort();
    assert.deepStrictEqual(keys, ['showInLibrary', 'tbExtract', 'tbOpen']);
    ['set-library', 'set-tb-open', 'set-tb-extract'].forEach((id) => assert(html.includes('id="' + id + '"'), 'חסר #' + id));
  });
  check('ממשק: כל רכיב שהקוד מחפש לפי מזהה ($(\'…\')) קיים ב-index.html', () => {
    const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
    const missing = [];
    jsFiles.forEach((f) => {
      const src = fs.readFileSync(path.join(root, 'js', f), 'utf8');
      for (const m of src.matchAll(/\$\('([\w-]+)'\)/g)) if (!ids.has(m[1])) missing.push(f + ':' + m[1]);
    });
    assert.deepStrictEqual(missing, []);
  });
  check('ממשק: הסקריפטים שב-index.html קיימים', () => {
    const srcs = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !/^https?:/.test(s));
    assert(srcs.length > 5, 'מעט מדי סקריפטים: ' + srcs.length);
    srcs.forEach((s) => assert(fs.existsSync(path.join(root, s.split('?')[0])), 'חסר ' + s));
  });
}

// ── אוצריא מדומה ──
/** tree: { token: { path: [entries] } } — תוכן התיקיות שאוצריא מחזירה. */
async function boot(initStore, tree) {
  const store = Object.assign({}, initStore), handlers = {}, calls = [], jsErrors = [];
  const stub = {
    on(ev, fn) { handlers[ev] = fn; },
    async call(m, p) {
      calls.push([m, p]);
      if (m === 'storage.get') return { success: true, data: store[p.key] === undefined ? null : store[p.key] };
      if (m === 'storage.set') { store[p.key] = p.value; return { success: true, data: {} }; }
      if (m === 'storage.remove') { delete store[p.key]; return { success: true }; }
      if (m === 'fs.readFile') return { success: false, error: { code: 'error.not_found', message: '' } };
      if (m === 'fs.writeFile' || m === 'fs.deleteEntry') return { success: true, data: {} };
      if (m === 'fs.listUserFolder') {
        const t = (tree || {})[p.folderToken];
        if (!t) return { success: false, error: { code: 'error.not_found', message: '' } };
        return { success: true, data: { entries: t[p.path || ''] || [] } };
      }
      if (m === 'fs.openFolderFile') return { success: true, data: { url: 'blob:folder/' + p.path, name: p.path.split('/').pop(), size: 8 } };
      if (m === 'library.setProviderBooks') return { success: true, data: {} };
      if (m === 'library.openBookFile') return p.bookUid === 'BAD' ? { success: false, error: { code: 'error.unsupported', message: 'x' } } : { success: true, data: { url: 'blob:book/' + (p.bookUid || p.id), name: 'ספר.pdf' } };
      if (m === 'fs.resolveFileUrl') return { success: true, data: { url: 'blob:tok/' + p.token, name: 'מהסייר.pdf' } };
      if (m === 'reader.getCurrentState') return { success: true, data: { currentType: 'pdf', currentBookUid: 'U9', currentIndex: 7, currentBook: 'ספר ט', openTabs: [] } };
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
      // כל קובץ "מורד" הוא PDF קטן; pdf.js מוחלף למטה ב-PDF מדומה
      w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => '8' }, blob: async () => ({ size: 8, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(8), text: async () => '' }) });
    }
  });
  await wait(800);
  fakePdfJs(dom.window);
  if (handlers['plugin.boot']) await handlers['plugin.boot']({ theme: { mode: 'light', colorScheme: {} } });
  await wait(300);
  return { dom, w: dom.window, d: dom.window.document, store, handlers, calls, jsErrors };
}
function fakePdfJs(w) {
  const page = () => ({ rotate: 0, getViewport: ({ scale }) => ({ width: 400 * (scale || 1), height: 500 * (scale || 1), scale: scale || 1 }), getTextContent: () => Promise.resolve({ items: [] }), render: () => ({ promise: Promise.resolve(), cancel() {} }), cleanup() {} });
  const pdf = () => ({ numPages: 2, getPage: () => Promise.resolve(page()), getOutline: () => Promise.resolve(null), destroy: () => Promise.resolve() });
  const real = w.pdfjsLib;
  w.pdfjsLib = new Proxy(real, { get: (t, k) => (k === 'getDocument' ? () => ({ promise: Promise.resolve(pdf()), destroy: () => Promise.resolve() }) : t[k]) });
}
const fileE = (p) => ({ type: 'file', path: p, name: p.split('/').pop(), size: 8 });
const dirE = (p) => ({ type: 'dir', path: p, name: p.split('/').pop() });

(async () => {
  staticChecks();

  // תרחיש א: שתי תיקיות (אחת עם תת-תיקייה), ספק הספרים, פתיחה מאוצריא, לשוניות
  const A = await boot({
    folders: [
      { id: 'f1', folderToken: 'T1', name: 'ספרים', path: 'C:\\x' },
      { id: 'f3', folderToken: 'T3', name: 'other', path: 'D:\\y' }
    ],
    settings: { restoreTabs: false }
  }, {
    T1: { '': [dirE('a'), fileE('ב.pdf'), fileE('הערות.txt')], a: [fileE('a/שולחן ערוך.pdf')] },
    T3: { '': [fileE('שולחן ערוך.pdf')] }
  });
  await wait(2800);   // הסנכרון לספרייה מתחיל 2.5 שניות אחרי העלייה
  const { d, w, store, handlers, calls } = A;
  const tabs = () => [...d.querySelectorAll('#tabs .tab')];

  const sp = calls.filter((c) => c[0] === 'library.setProviderBooks');
  await check('ספק: סנכרון אחד עם כל קובצי ה-PDF (בלי קבצי טקסט) ועם נתיב הקטגוריה', () => {
    assert.strictEqual(sp.length, 1, 'סנכרונים: ' + sp.length);
    const b = sp[0][1].books;
    assert.strictEqual(sp[0][1].provider, 'pdfocr');
    assert.deepStrictEqual(Array.from(b, (x) => x.title).sort(), ['ב', 'שולחן ערוך', 'שולחן ערוך']);
    assert(b.some((x) => x.categoryPath === '/other'));
    assert(b.some((x) => x.categoryPath === '/ספרים/a'));
  });
  await check('ספק: מזהים יציבים נשמרו ב-libmap', () => { assert.strictEqual(Object.keys(store.libmap.items).length, 3); });
  await check('סריקה משותפת: כל תיקייה נקראה פעם אחת לעץ, למדד ולספרייה (#98 T29)', () => {
    const seen = {};
    calls.filter((c) => c[0] === 'fs.listUserFolder').forEach((c) => { const k = c[1].folderToken + '|' + c[1].path; seen[k] = (seen[k] || 0) + 1; });
    assert.deepStrictEqual(seen, { 'T1|': 1, 'T1|a': 1, 'T3|': 1 });
  });

  const book = Object.values(store.libmap.items).find((x) => x.path === 'a/שולחן ערוך.pdf');
  await handlers['library.providerBook.openRequested']({ provider: 'pdfocr', id: book.id, title: 'שולחן ערוך' });
  await wait(300);
  await check('פתיחה מחיפוש הספרייה פותחת את הקובץ ונרשמת באחרונים', () => {
    assert(calls.some((c) => c[0] === 'fs.openFolderFile' && c[1].path === 'a/שולחן ערוך.pdf'));
    assert.strictEqual(store.recents[0].key, 'f:T1:a/שולחן ערוך.pdf');
    assert.strictEqual(tabs().length, 1);
    assert(w.PV.viewer.doc && w.PV.viewer.doc.kind === 'pdf');
  });

  await handlers['plugin.page_opened']({ param: { bookUid: 'U1', name: 'ספר א', page: 2 } });
  await wait(300);
  await check('ספר מהספרייה נפתח בלשונית חדשה ונרשם באחרונים', () => {
    assert.strictEqual(store.recents[0].key, 'b:U1');
    assert.strictEqual(tabs().length, 2);
    assert(tabs()[1].classList.contains('active'));
  });
  const recentsBefore = store.recents.length;
  await handlers['plugin.page_opened']({ param: { bookUid: 'BAD', name: 'טקסט' } });
  await wait(300);
  await check('ספר בלי קובץ מקומי לא נפתח ולא נרשם באחרונים', () => {
    assert(!store.recents.some((r) => r.key === 'b:BAD'));
    assert.strictEqual(store.recents.length, recentsBefore);
    assert.strictEqual(tabs().length, 2);
  });
  await handlers['plugin.page_opened']({ param: { token: 'TK1', name: 'מהסייר.pdf' } });
  await wait(300);
  await check('קובץ מתוסף אחר (token) נפתח דרך fs.resolveFileUrl', () => {
    assert(calls.some((c) => c[0] === 'fs.resolveFileUrl' && c[1].token === 'TK1'));
    assert.strictEqual(tabs().length, 3);
  });
  await handlers['app.command']({ command: 'openCurrentPdf' });
  await wait(300);
  await check('קיצור Ctrl+Alt+O פותח את ספר הקורא הנוכחי', () => {
    assert(calls.some((c) => c[0] === 'library.openBookFile' && c[1].bookUid === 'U9'));
  });

  // חיפוש בתיקיות: לחיצה על תוצאה פותחת לשונית; לחיצה חוזרת עוברת ללשונית הקיימת
  {
    const q = d.getElementById('folders-search');
    q.value = 'ב'; q.dispatchEvent(new w.Event('input', { bubbles: true }));
    await wait(600);
    const rows = () => [...d.querySelectorAll('#folder-results .list-item')];
    await check('חיפוש בתיקיות מוצא את הקובץ', () => assert(rows().some((r) => /ב\.pdf|^ב$/.test(r.querySelector('.li-title').title)), 'שורות: ' + rows().length));
    const row = rows().find((r) => r.querySelector('.li-title').title === 'ב.pdf');
    const before = tabs().length;
    if (row) { row.click(); await wait(300); }
    await check('לחיצה על תוצאה פותחת לשונית חדשה ועוברת אליה', () => {
      assert.strictEqual(tabs().length, before + 1);
      assert(tabs()[tabs().length - 1].classList.contains('active'));
    });
    if (row) { tabs()[0].click(); await wait(150); row.click(); await wait(300); }
    await check('לחיצה חוזרת על אותו קובץ עוברת ללשונית הקיימת', () => {
      assert.strictEqual(tabs().length, before + 1);
      assert(tabs()[tabs().length - 1].classList.contains('active'));
    });
  }
  // סגירת לשונית
  {
    const n = tabs().length;
    tabs()[n - 1].querySelector('.tab-close').click(); await wait(200);
    await check('סגירת לשונית מסירה אותה ומפעילה לשונית אחרת', () => {
      assert.strictEqual(tabs().length, n - 1);
      assert.strictEqual(tabs().filter((t) => t.classList.contains('active')).length, 1);
    });
  }
  await check('אין שגיאות JS לא צפויות (תרחיש א)', () => assert.deepStrictEqual(A.jsErrors, []));

  // תרחיש ב: מיגרציה מהפורמט הישן של התיקיות (folderToken בלי id)
  const B = await boot({ folders: [{ folderToken: 'OLD1', name: 'ישן', path: 'C:\\old' }] }, { OLD1: { '': [fileE('ישן.pdf')] } });
  await wait(600);
  await check('תיקייה בפורמט הישן נטענת ונסרקת', () => {
    assert(B.calls.some((c) => c[0] === 'fs.listUserFolder' && c[1].folderToken === 'OLD1'), 'לא נסרקה');
    assert(B.d.querySelector('#folders .tree-row'), 'התיקייה לא מוצגת בעץ');
  });
  await check('אין שגיאות JS לא צפויות (תרחיש ב)', () => assert.deepStrictEqual(B.jsErrors, []));

  let fail = 0;
  results.forEach(([ok, n]) => { if (!ok) fail++; console.log((ok ? 'עבר   ' : 'נכשל  ') + n); });
  console.log('\n' + (results.length - fail) + '/' + results.length + ' עברו');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('כשל בהרצה', e); process.exit(2); });
