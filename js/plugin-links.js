// 6.3.5 (#109) — קישור לתוספים אחרים (plugin.openOther, ההרשאה plugin.open_other):
//   * ״פירוש בלשון הקודש״ — המילה המסומנת בעמוד או בטקסט המחולץ נפתחת בתוסף לשון הקודש ({word}).
//   * ״זיהוי בעינים למקרא״ — הקטע המסומן נשלח לזיהוי (אנשים, מקומות, חי, צומח, דומם) ({kind:'identify', text}).
// תוסף שאינו מותקן → הצעה לפתוח את דף התוסף בחנות של אוצריא.
(function () {
  'use strict';
  const PLUGINS = {
    leshon: { id: 'milon-klei-kodesh', name: 'לשון הקודש', store: '6ade7923afc55cf35f057cf1' },
    eyes: { id: 'com.chadbedera.madaeihatanach', name: 'עינים למקרא', store: '6a671db1dd175558ae6f20ac' },
  };
  const SOURCE = 'צופה PDF+OCR';
  async function offerStore(p) {
    const url = 'https://otzaria.org/plugins/' + p.store;
    if (!PV.hasOtz()) { window.open(url, '_blank', 'noopener'); return; }
    const r = await PV.tryCall('ui.showConfirm', { title: 'התוסף ״' + p.name + '״ אינו מותקן', content: 'אפשר להתקין אותו מחנות התוספים של אוצריא. לפתוח את דף התוסף בחנות?' }, null);
    if (r && (r.confirmed === true || (r.data && r.data.confirmed === true))) PV.call('app.openUrl', { url }).catch(() => PV.toast(url, { long: true }));
  }
  async function open(key, param) {
    const p = PLUGINS[key];
    if (!p) return;
    if (!PV.hasOtz()) { offerStore(p); return; }
    try {
      const r = await window.Otzaria.call('plugin.openOther', { pluginId: p.id, param: Object.assign({ source: SOURCE }, param) });
      if (r && r.success === false) throw r;
    } catch (e) { offerStore(p); }
  }
  // מילה אחת (או צירוף קצר) מן הסימון, בלי פיסוק
  function wordOf(sel) {
    const w = String(sel || '').replace(/[^א-ת֑-ׇ\s'"׳״-]/g, ' ').trim().split(/\s+/);
    return w.slice(0, 3).join(' ');
  }
  PV.links = {
    gloss: (sel) => { const w = wordOf(sel); if (w) open('leshon', { word: w }); else PV.toast(PV.t('סמנו מילה בעברית')); },
    identify: (sel) => { const t = String(sel || '').trim().slice(0, 2000); if (t) open('eyes', { kind: 'identify', text: t }); },
  };
})();
