/* צופה PDF+OCR — 6.4.2 (#130): חיפוש והחלפה בחלונית הטקסט (לתיקון טקסט שחולץ או זוהה ב-OCR).
   החיפוש מתעלם מניקוד וטעמים ומאותיות גדולות/קטנות. ההדגשה ב-CSS Custom Highlight API, בלי לשנות את הטקסט;
   בדפדפן בלי התמיכה הזו התוצאה הנוכחית מסומנת כבחירה. החלפה פועלת כמו עריכה ידנית של החלונית. */
(function () {
  'use strict';
  const PV = window.PV, $ = PV.$;
  const TF = (PV.textFind = { matches: [], cur: -1 });
  const outEl = () => $('text-output');
  // ניקוד וטעמים (כמו בחלונית הטקסט): לא נחשבים בחיפוש
  const MARKS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u200e\u200f]/;
  const hasHL = () => !!(window.CSS && CSS.highlights && typeof window.Highlight === 'function');

  /** הטקסט של החלונית כצמתי טקסט, עם מיפוי מהטקסט המנורמל (בלי ניקוד, אותיות קטנות) למיקום בכל צומת. */
  function buildIndex() {
    const nodes = [], norm = [], map = [];   // map[i] = [node index, offset] לכל תו ב-norm, או null למפריד בין צמתים
    const walker = document.createTreeWalker(outEl(), NodeFilter.SHOW_TEXT);
    let prevParent = null;
    while (walker.nextNode()) {
      const n = walker.currentNode, s = n.nodeValue;
      if (!s) continue;
      if (nodes.length && n.parentNode !== prevParent) { norm.push('\n'); map.push(null); }   // שורה אחרת במצב עריכה — לא מחפשים מעבר לה
      prevParent = n.parentNode;
      const ni = nodes.push(n) - 1;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (MARKS.test(ch)) continue;
        norm.push(ch.toLowerCase());
        map.push([ni, i]);
      }
    }
    return { nodes, text: norm.join(''), map };
  }
  const normQuery = (q) => String(q || '').split('').filter((ch) => !MARKS.test(ch)).join('').toLowerCase();

  function rangeFor(idx, start, end) {
    const a = idx.map[start], b = idx.map[end - 1];
    if (!a || !b) return null;
    const r = document.createRange();
    r.setStart(idx.nodes[a[0]], a[1]);
    let endOff = b[1] + 1;
    // ניקוד שצמוד לאות האחרונה שייך לה — נכלל בהתאמה
    const s = idx.nodes[b[0]].nodeValue;
    while (endOff < s.length && MARKS.test(s[endOff])) endOff++;
    r.setEnd(idx.nodes[b[0]], endOff);
    return r;
  }

  /** מחפש מחדש בטקסט הנוכחי. keep = לנסות להישאר באותה תוצאה (אחרי עריכה או החלפה). */
  TF.search = function (keep) {
    const q = normQuery($('tf-q').value);
    const prev = TF.cur;
    TF.matches = [];
    TF.cur = -1;
    if (q) {
      const idx = buildIndex();
      let from = 0;
      for (;;) {
        const at = idx.text.indexOf(q, from);
        if (at < 0) break;
        const r = rangeFor(idx, at, at + q.length);
        if (r) TF.matches.push(r);
        from = at + q.length;
      }
      if (TF.matches.length) TF.cur = keep && prev >= 0 ? Math.min(prev, TF.matches.length - 1) : 0;
    }
    paint();
    return TF.matches.length;
  };

  function paint(scroll) {
    const n = TF.matches.length;
    $('tf-count').textContent = !$('tf-q').value ? '' : n ? (TF.cur + 1) + '/' + n : PV.t('לא נמצא');
    $('tf-replace').disabled = $('tf-replace-all').disabled = !n;
    if (hasHL()) {
      CSS.highlights.set('pv-tf', new Highlight(...TF.matches));
      CSS.highlights.set('pv-tf-cur', TF.cur >= 0 ? new Highlight(TF.matches[TF.cur]) : new Highlight());
    }
    if (scroll && TF.cur >= 0) show(TF.matches[TF.cur]);
  }
  function show(r) {
    const box = outEl();
    if (typeof r.getBoundingClientRect === 'function') {
      const rr = r.getBoundingClientRect(), br = box.getBoundingClientRect();
      if (rr.top < br.top + 8 || rr.bottom > br.bottom - 8) box.scrollTop += rr.top - br.top - box.clientHeight / 3;
    }
    if (!hasHL()) {   // בלי הדגשה: מסמנים את התוצאה כבחירה
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(r);
    }
  }
  TF.step = function (dir) {
    if (!TF.matches.length && !TF.search()) { paint(); return; }
    const n = TF.matches.length;
    TF.cur = ((TF.cur < 0 ? (dir > 0 ? -1 : 0) : TF.cur) + dir + n) % n;
    paint(true);
  };

  function commitEdit() {
    const box = outEl();
    box.normalize();
    box.dispatchEvent(new Event('input', { bubbles: true }));   // כמו עריכה ידנית: הטקסט הערוך הופך לטקסט של החלונית
  }
  TF.replace = function () {
    if (TF.cur < 0 || !TF.matches[TF.cur]) return;
    const r = TF.matches[TF.cur];
    r.deleteContents();
    r.insertNode(document.createTextNode($('tf-r').value));
    commitEdit();
    TF.search(true);
    paint(true);
  };
  TF.replaceAll = function () {
    const n = TF.matches.length;
    if (!n) return 0;
    const rep = $('tf-r').value;
    for (let i = n - 1; i >= 0; i--) { const r = TF.matches[i]; r.deleteContents(); r.insertNode(document.createTextNode(rep)); }
    commitEdit();
    TF.search();
    PV.toast(PV.t('הוחלפו {n} מופעים', { n }));
    return n;
  };

  TF.open = function () {
    const bar = $('text-find');
    if ($('textpanel').hidden) { $('textpanel').hidden = false; $('btn-textpanel').classList.add('active'); }
    bar.hidden = false;
    document.querySelector('#textpanel [data-tact="find"]').classList.add('active');
    const sel = String(window.getSelection() || '').trim();
    if (sel && sel.length < 80 && outEl().contains(window.getSelection().anchorNode)) $('tf-q').value = sel;
    $('tf-q').focus();
    $('tf-q').select();
    TF.search();
    paint(true);
  };
  TF.close = function () {
    $('text-find').hidden = true;
    document.querySelector('#textpanel [data-tact="find"]').classList.remove('active');
    TF.matches = []; TF.cur = -1;
    if (hasHL()) { CSS.highlights.delete('pv-tf'); CSS.highlights.delete('pv-tf-cur'); }
  };
  TF.isOpen = () => !$('text-find').hidden;

  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(() => { if (TF.isOpen()) TF.search(true); }, 150); };
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('#textpanel [data-tact="find"]').addEventListener('click', () => (TF.isOpen() ? TF.close() : TF.open()));
    $('tf-q').addEventListener('input', () => { TF.search(); paint(true); });
    $('tf-q').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); TF.step(e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); TF.close(); }
    });
    $('tf-r').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); TF.replace(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); TF.close(); }
    });
    $('tf-next').addEventListener('click', () => TF.step(1));
    $('tf-prev').addEventListener('click', () => TF.step(-1));
    $('tf-replace').addEventListener('click', TF.replace);
    $('tf-replace-all').addEventListener('click', TF.replaceAll);
    $('tf-close').addEventListener('click', TF.close);
    // הטקסט השתנה (עריכה, זיהוי חדש, מעבר לשונית) — התוצאות מחושבות מחדש
    new MutationObserver(later).observe(outEl(), { childList: true, characterData: true, subtree: true });
    // Ctrl+F כשהסמן בחלונית הטקסט: חיפוש בטקסט (ולא במסמך)
    $('textpanel').addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyF') { e.preventDefault(); e.stopPropagation(); TF.open(); }
    });
  });
})();
