/* #122 — ״התוכן שלי״: פרקים שהמשתמש מוסיף לתוכן העניינים של כל קובץ (PDF, תמונות, Word…),
   נשמרים באחסון התוסף לפי שם הקובץ, ואפשר לשמור אותם בתוך עותק PDF כתוכן עניינים אמיתי. */
(function () {
  'use strict';
  const PV = window.PV, $ = PV.$, V = PV.viewer;
  if (!V || !$('mytoc')) return;
  const T = (s, o) => PV.t(s, o);
  const listEl = $('mytoc'), form = $('mytoc-form'), titleIn = $('mytoc-title'), subIn = $('mytoc-sub');
  const addBtn = $('mytoc-add'), saveBtn = $('mytoc-save');
  const viewerEl = $('viewer');
  let editing = null;   // הפריט שעורכים; null = פרק חדש
  let pending = null;   // המקום שנלכד בלחיצה על ״הוספה״

  const docKey = () => {
    if (!V.doc || V.doc.kind === 'html') return '';
    const t = PV.tabs && PV.tabs.list.find((x) => x.id === PV.tabs.active);
    const name = (t && t.name) || V.doc.name;
    return name ? name + '|' + (V.isPaged() ? V.count : V.doc.kind) : '';
  };
  const loadAll = async () => (await PV.store.get('mytoc', null)) || {};
  async function saveList(key, list) {
    const all = await loadAll();
    if (list.length) all[key] = list; else delete all[key];
    await PV.store.set('mytoc', all);
  }
  const order = (a, b) => (a.p != null && b.p != null ? (a.p - b.p) || ((a.y || 0) - (b.y || 0)) : (a.f || 0) - (b.f || 0)) || a.at - b.at;
  const sorted = (list) => list.slice().sort(order);

  /** המקום הנוכחי: עמוד (ומיקום בתוכו) במסמך מעומד, או חלק יחסי בגלילה במסמך טקסט. */
  function here() {
    if (V.isPaged()) return { p: V.page, y: Math.round(Math.min(0.99, Math.max(0, V.pageFrac() || 0)) * 100) / 100 };
    const max = Math.max(1, viewerEl.scrollHeight - viewerEl.clientHeight);
    return { f: Math.round((viewerEl.scrollTop / max) * 10000) / 10000 };
  }
  function goTo(it) {
    if (it.p != null) V.goTo(Math.min(it.p, V.count || it.p), { fraction: it.y || 0 });
    else viewerEl.scrollTop = (it.f || 0) * Math.max(0, viewerEl.scrollHeight - viewerEl.clientHeight);
  }
  const whereLabel = (it) => (it.p != null ? T('עמוד {n}', { n: it.p }) : T('{n}% מהקובץ', { n: Math.round((it.f || 0) * 100) }));

  async function render() {
    const key = docKey();
    listEl.textContent = '';
    addBtn.disabled = !key;
    saveBtn.hidden = !(V.doc && V.doc.kind === 'pdf');
    const list = key ? sorted((await loadAll())[key] || []) : [];
    if (key !== docKey()) return false;   // הקובץ הוחלף בזמן הקריאה
    saveBtn.disabled = !list.length;
    list.forEach((it) => {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'list-item toc-item mytoc-item' + (it.lv === 2 ? ' sub' : '');
      row.tabIndex = 0;
      const txt = document.createElement('span'); txt.className = 'li-text';
      const t = document.createElement('span'); t.className = 'li-title'; t.textContent = it.t; t.title = it.t;
      const sub = document.createElement('span'); sub.className = 'li-sub'; sub.textContent = whereLabel(it);
      txt.append(t, sub);
      const box = document.createElement('span'); box.className = 'li-actions';
      const mk = (icon, title, fn) => {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'icon-btn small'; b.title = title;
        b.appendChild(PV.icon(icon));
        b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
        box.appendChild(b);
      };
      mk('document_text', T('שינוי השם'), () => openForm(it));
      mk('delete', T('מחיקת הפרק'), async () => {
        const k = docKey(); const all = await loadAll();
        await saveList(k, (all[k] || []).filter((x) => x.at !== it.at)); refresh();
      });
      row.append(txt, box);
      row.addEventListener('click', () => goTo(it));
      row.addEventListener('keydown', (e) => { if (e.key === 'Enter') goTo(it); });
      li.appendChild(row);
      listEl.appendChild(li);
    });
    return list.length > 0;
  }

  function openForm(it) {
    editing = it || null;
    pending = it ? null : here();
    titleIn.value = it ? it.t : '';
    subIn.checked = !!(it && it.lv === 2);
    titleIn.placeholder = it ? T('שם הפרק…') : T('שם הפרק ({w})…', { w: whereLabel(pending) });
    form.hidden = false;
    titleIn.focus();
  }
  function closeForm() { form.hidden = true; editing = null; pending = null; }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = docKey(); if (!key) return closeForm();
    const t = titleIn.value.replace(/\s+/g, ' ').trim() || (editing ? editing.t : whereLabel(pending));
    const all = await loadAll(), list = all[key] || [];
    if (editing) {
      const x = list.find((y) => y.at === editing.at);
      if (x) { x.t = t; x.lv = subIn.checked ? 2 : 1; }
    } else {
      list.push(Object.assign({ t, lv: subIn.checked ? 2 : 1, at: Date.now() }, pending));
    }
    await saveList(key, list);
    closeForm();
    refresh();
  });
  $('mytoc-cancel').addEventListener('click', closeForm);
  titleIn.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); closeForm(); } });
  addBtn.addEventListener('click', () => openForm(null));

  /** מצב התוויות וההודעה ״אין תוכן עניינים״ לפי שני החלקים. */
  function layout(hasFile, hasMine) {
    $('mytoc-label').hidden = !hasMine;
    $('toc-label').hidden = !(hasMine && hasFile);
    $('toc-empty').hidden = hasFile || hasMine;
  }
  async function refresh() {
    const hasMine = await render();
    layout($('toc').children.length > 0, hasMine);
  }

  const baseBuild = V.buildToc;
  V.buildToc = async function () {
    closeForm();
    const hasFile = await baseBuild.apply(this, arguments);
    const hasMine = await render();
    layout(hasFile, hasMine);
    return hasFile || hasMine;
  };

  // ── שמירה בתוך עותק PDF (תוכן עניינים אמיתי, שנראה גם בתוכנות אחרות) ─────────
  /** בונה את עץ הפרקים: סעיף משנה נכנס תחת הפרק הראשי שלפניו. */
  function tree(list) {
    const out = [];
    sorted(list).forEach((it) => {
      const node = { t: it.t, p: it.p, kids: [] };
      if (it.lv === 2 && out.length) out[out.length - 1].kids.push(node); else out.push(node);
    });
    return out;
  }
  /** מוסיף פריטים לרשימת ילדים של parent (שורש ה-Outlines או פריט), אחרי הילדים שכבר יש לו. */
  function addOutline(L, doc, parentRef, parent, items) {
    const ctx = doc.context, pages = doc.getPages(), N = (n) => L.PDFName.of(n);
    const refs = items.map(() => ctx.nextRef());
    const prevLast = parent.get(N('Last'));
    let added = 0;
    items.forEach((it, i) => {
      const page = pages[Math.min(Math.max(it.p || 1, 1), pages.length) - 1];
      const d = ctx.obj({ Title: L.PDFHexString.fromText(it.t), Parent: parentRef, Dest: [page.ref, 'XYZ', null, null, null] });
      if (i > 0) d.set(N('Prev'), refs[i - 1]);
      else if (prevLast) { d.set(N('Prev'), prevLast); const pl = ctx.lookup(prevLast); if (pl && pl.set) pl.set(N('Next'), refs[0]); }
      if (i < items.length - 1) d.set(N('Next'), refs[i + 1]);
      if (it.kids.length) added += addOutline(L, doc, refs[i], d, it.kids);
      ctx.assign(refs[i], d);
      added += 1;
    });
    if (!parent.get(N('First'))) parent.set(N('First'), refs[0]);
    parent.set(N('Last'), refs[refs.length - 1]);
    const old = parent.get(N('Count'));
    const oldN = old && typeof old.asNumber === 'function' ? Math.abs(old.asNumber()) : 0;
    parent.set(N('Count'), L.PDFNumber.of(oldN + added));
    return added;
  }
  /** קלט: בתי PDF ורשימת פרקים. פלט: בתי PDF עם תוכן העניינים (הקיים נשמר, החדש נוסף אחריו). */
  async function withOutline(bytes, list) {
    const L = window.PDFLib;
    let doc;
    try { doc = await L.PDFDocument.load(bytes, { ignoreEncryption: false }); }
    catch (e) { if (/encrypt/i.test(String(e && e.message))) throw new Error(T('המסמך מוגן בסיסמה — השתמשו קודם ב"הסרת סיסמה"')); throw e; }
    const N = (n) => L.PDFName.of(n);
    let rootRef = doc.catalog.get(N('Outlines'));
    let root = rootRef ? doc.context.lookup(rootRef) : null;
    if (!(root instanceof L.PDFDict)) {
      root = doc.context.obj({ Type: 'Outlines' });
      rootRef = doc.context.register(root);
      doc.catalog.set(N('Outlines'), rootRef);
    }
    addOutline(L, doc, rootRef, root, tree(list));
    doc.catalog.set(N('PageMode'), N('UseOutlines'));
    return doc.save();
  }
  PV.mytoc = { withOutline, tree };

  saveBtn.addEventListener('click', async () => {
    const key = docKey(), tools = PV.pdftools;
    if (!key || !tools || !tools.save) return;
    const list = (await loadAll())[key] || [];
    if (!list.length) return;
    try {
      const out = await withOutline(await tools.curBytes(), list);
      const name = String(V.doc.name || 'מסמך').replace(/\.[^.]+$/, '') + ' ' + T('(עם תוכן עניינים)');
      const where = await tools.save(out, name, 'pdf', 'application/pdf');
      if (where) PV.toast(T('נשמר: {p}', { p: where }), { long: true });
    } catch (e) {
      PV.error(T('השמירה נכשלה: {e}', { e: PV.errMsg(e) }));
    }
  });
})();
