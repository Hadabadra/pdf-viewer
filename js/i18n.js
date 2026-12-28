/* שפת ממשק: לפי אוצריא (ברירת מחדל), עברית או English.
   הבחירה נשמרת ב-localStorage תחת 'pdf-viewer-lang'. במצב 'auto' השפה נלקחת
   מאוצריא (plugin.boot ו-settings.changed), ומחוץ לאוצריא לפי שפת הדפדפן.
   אין location.reload() בזיהוי — התרגום חל במקום, כדי שלא ייווצר מעגל טעינה. */
(function () {
  'use strict';
  const PV = window.PV;
  if (!PV || typeof PV.setLanguage !== 'function') return;

  const KEY = 'pdf-viewer-lang';
  const RELOAD_FLAG = 'pv-lang-reloading';
  const CHOICES = ['auto', 'he', 'en'];
  const norm = (l) => (/^en/i.test(String(l == null ? '' : l)) ? 'en' : 'he');

  let choice = 'auto';
  try { const v = localStorage.getItem(KEY); if (CHOICES.indexOf(v) >= 0) choice = v; } catch (e) {}
  let applied = null;   // השפה שהוחלה בפועל: 'he' | 'en'
  let appLang = null;   // השפה שאוצריא דיווחה עליה
  let observer = null;
  let busy = false;

  // תוכן שנבנה אחרי המעבר (הודעות, דיאלוגים, רשימות) מתורגם גם הוא
  function watch() {
    if (observer || typeof MutationObserver !== 'function' || !document.body) return;
    observer = new MutationObserver((muts) => {
      if (PV.lang !== 'en' || busy) return;
      busy = true;
      try {
        muts.forEach((m) => m.addedNodes.forEach((n) => { if (n.nodeType === 1 && !n.closest?.('[data-t-skip]')) PV.applyI18n(n); }));
      } catch (e) { /* תרגום לא שובר את התוסף */ }
      finally { busy = false; }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function apply(lang) {
    const next = lang === 'en' ? 'en' : 'he';
    if (applied === next) return next;
    applied = next;
    try {
      PV.setLanguage(next);
      document.documentElement.setAttribute('lang', next);
      watch();
    } catch (e) { /* נשארים בעברית */ }
    return next;
  }

  function fromNavigator() {
    const n = window.navigator || {};
    return norm(n.language || (n.languages && n.languages[0]) || 'he');
  }

  // בתוך אוצריא השפה מגיעה ב-plugin.boot וב-settings.changed; מחוץ לה לפי הדפדפן.
  // (בלי app.getLocale — הוא דורש את ההרשאה app.info.read.)
  const hasHost = () => !!(window.Otzaria && typeof window.Otzaria.call === 'function');
  function autoLang() { return appLang || (hasHost() ? null : fromNavigator()); }
  function auto() {
    const l = autoLang();
    if (l) apply(l);
  }

  // חזרה לעברית אחרי שהטקסט הוחלף דורשת טעינה מחדש — פעם אחת בלבד לכל טעינה
  function reloadOnce() {
    if (document.documentElement.getAttribute('lang') !== 'en') return;
    // כשמסמך פתוח לא טוענים מחדש (הוא עלול להיסגר) — מחזירים את העברית במקום
    const tabs = PV.tabs && PV.tabs.list;
    if (tabs && tabs.some((t) => t.hasDoc)) { apply('he'); return; }
    try {
      if (sessionStorage.getItem(RELOAD_FLAG)) return;
      sessionStorage.setItem(RELOAD_FLAG, '1');
    } catch (e) {}
    window.location.reload();
  }

  const api = {
    get choice() { return choice; },
    get lang() { return applied || 'he'; },
    get appLang() { return appLang; },
    setChoice(value) {
      choice = CHOICES.indexOf(value) >= 0 ? value : 'auto';
      try { localStorage.setItem(KEY, choice); } catch (e) {}
      if (choice === 'en') { apply('en'); return; }
      if (choice === 'he') { if (applied === 'en') reloadOnce(); return; }
      if (autoLang() === 'en') apply('en'); else if (applied === 'en') reloadOnce();
    },
    // שפת אוצריא השתנתה (settings.changed / key-settings-language)
    onAppLanguage(lang) {
      appLang = norm(lang);
      if (choice === 'auto') apply(appLang);
    },
    onBoot(payload) {
      const p = payload || {};
      const l = (p.app && (p.app.language || p.app.locale)) || p.locale || p.language || null;
      if (l) { appLang = norm(l); if (choice === 'auto') apply(appLang); return; }
      if (choice === 'auto') auto();
    },
    t(s, vars) { return PV.t(s, vars); },
  };
  window.PV_I18N = api;
  PV.i18n = api;

  function bindSelect() {
    const sel = document.getElementById('set-ui-lang');
    if (!sel) return;
    if (!sel.__bound) {
      sel.__bound = true;
      sel.addEventListener('change', () => { api.setChoice(sel.value); sel.value = choice; });
    }
    // הבחירה בממשק מוצגת תמיד כמו הבחירה השמורה
    if (document.activeElement !== sel && sel.value !== choice) sel.value = choice;
  }

  function start() {
    try { sessionStorage.removeItem(RELOAD_FLAG); } catch (e) {}
    bindSelect();
    if (choice === 'en') apply('en');
    else if (choice === 'auto') auto();
    if (typeof MutationObserver === 'function'){
      new MutationObserver(bindSelect).observe(document.body, { childList: true, subtree: true });
    }
  }

  PV.on('language', bindSelect);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
