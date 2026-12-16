/* #98 T35: בדיקת נוכחות מודל כתב היד לא קוראת את המודל, וחיבור ה-IndexedDB משותף. לא נארז לתוסף. */
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const root = path.resolve(__dirname, '..', '..');
const results = [];
async function check(name, fn) { try { await fn(); results.push([true, name]); } catch (e) { results.push([false, name + ' — ' + (e && e.message)]); } }

// IndexedDB מדומה: סופר פתיחות, קריאות ערך וקריאות מפתח
function fakeIDB() {
  const data = new Map(), stats = { opens: 0, gets: 0, keys: 0 };
  const req = (fn) => { const r = {}; setTimeout(() => { r.result = fn(); r.onsuccess && r.onsuccess(); }); return r; };
  const db = {
    transaction() {
      const t = {};
      t.objectStore = () => ({
        get: (k) => { stats.gets++; return req(() => data.get(k)); },
        getKey: (k) => { stats.keys++; return req(() => (data.has(k) ? k : undefined)); },
        put: (v, k) => req(() => { data.set(k, v); }),
        delete: (k) => req(() => { data.delete(k); }),
      });
      setTimeout(() => setTimeout(() => t.oncomplete && t.oncomplete()));
      return t;
    },
    createObjectStore() {},
  };
  return { stats, data, indexedDB: { open() { stats.opens++; const r = {}; setTimeout(() => { r.result = db; r.onsuccess(); }); return r; } } };
}

(async () => {
  const f = fakeIDB();
  const win = { indexedDB: f.indexedDB, PV: { t: (s) => s }, TextDecoder, atob: (s) => Buffer.from(s, 'base64').toString('binary') };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(root, 'js', 'mishkefet.js'), 'utf8'), win);
  const M = win.PV.mishkefet;

  await check('T35: בלי מודל שמור — isCached מחזיר false', async () => { assert.strictEqual(await M.isCached(), false); });
  f.data.set('mishkefet-v1', new ArrayBuffer(16));
  await check('T35: עם מודל שמור — isCached מחזיר true בלי לקרוא את המודל', async () => {
    assert.strictEqual(await M.isCached(), true);
    assert.strictEqual(f.stats.gets, 0, 'נקראו ' + f.stats.gets + ' ערכים');
    assert(f.stats.keys >= 2);
  });
  await check('T35: בדיקות סטטוס וניקוי חוזרות פותחות חיבור אחד בלבד', async () => {
    for (let i = 0; i < 5; i++) { await M.isCached(); await M.clearCache(); }
    assert.strictEqual(f.stats.opens, 1, 'נפתחו ' + f.stats.opens + ' חיבורים');
    assert.strictEqual(await M.isCached(), false);
  });

  results.forEach(([ok, n]) => console.log((ok ? 'עבר   ' : 'נכשל  ') + n));
  const ok = results.filter((r) => r[0]).length;
  console.log('\n' + ok + '/' + results.length + ' עברו');
  process.exit(ok === results.length ? 0 : 1);
})();
