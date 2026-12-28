const fs = require('fs');
const path = require('path');
let JSDOM, VirtualConsole;
try { ({ JSDOM, VirtualConsole } = require('jsdom')); }
catch (e) { console.log('SKIP: jsdom is not installed'); process.exit(0); }

const REPO = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(REPO, 'js', 'core.js'), 'utf8');
const langEn = fs.readFileSync(path.join(REPO, 'js', 'lang-en.js'), 'utf8');
const i18n = fs.readFileSync(path.join(REPO, 'js', 'i18n.js'), 'utf8');

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'PASS ' : 'FAIL ') + msg); if (!cond) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function boot({ locale, stored, navigatorLang }) {
  const vc = new VirtualConsole();
  let reloads = 0;
  vc.on('jsdomError', (e) => { if (/navigation/i.test(String(e && e.message))) reloads++; });
  const dom = new JSDOM(html, { url: 'http://localhost/plugin/', runScripts: 'outside-only', pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window;
  if (stored) w.localStorage.setItem('pdf-viewer-lang', stored);
  if (locale) {
    w.Otzaria = { _ev: {}, on(name, cb) { (this._ev[name]=this._ev[name]||[]).push(cb); }, call: async () => ({ data: { locale } }) };
  }
  Object.defineProperty(w.navigator, 'language', { value: navigatorLang || 'en-US', configurable: true });
  w.eval(core); w.eval(langEn); w.eval(i18n);
  return { w, reloads: () => reloads };
}

(async () => {
  let s = boot({ locale: 'en-US', navigatorLang: 'he-IL' });
  s.w.PV_I18N.onBoot({ app: { language: 'en-US' } });
  await wait(80);
  ok(s.w.PV_I18N.lang === 'en', 'auto + English Otzaria -> English');
  ok(s.reloads() === 0, 'no reload during auto detection');

  s = boot({ stored: 'en', navigatorLang: 'he-IL' });
  await wait(80);
  ok(s.w.PV_I18N.lang === 'en', 'stored en -> English');

  s = boot({ stored: 'en' });
  await wait(80);
  s.w.PV_I18N.setChoice('he');
  ok(s.reloads() === 1, 'manual he from English reloads once (' + s.reloads() + ')');

  // מסמך פתוח: חזרה לעברית במקום, בלי טעינה מחדש
  s = boot({ stored: 'en' });
  await wait(80);
  s.w.PV.tabs = { list: [{ hasDoc: true }] };
  s.w.PV_I18N.setChoice('he');
  ok(s.reloads() === 0 && s.w.PV_I18N.lang === 'he', 'he with an open document does not reload');

  s = boot({ stored: 'he' });
  await wait(80);
  s.w.PV_I18N.setChoice('en');
  ok(s.w.PV_I18N.lang === 'en', 'manual en applies in place');
  ok(s.reloads() === 0, 'manual en does not reload');

  console.log(fails ? 'FAILURES: ' + fails : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})();
