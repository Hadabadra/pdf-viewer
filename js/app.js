/* צופה PDF+OCR — חיבור הממשק, קיצורי מקשים, הגדרות ושילוב עם אוצריא. */
(function () {
  'use strict';
  const PV = window.PV, $ = PV.$, V = PV.viewer, O = PV.ocr, Fs = PV.files;

  PV.hydrateIcons();

  // ── סרגל עליון ────────────────────────────────────────────────────────
  const ZOOM_OPTS = [['fit-width', 'התאמה לרוחב'], ['fit-height', 'התאמה לגובה'], ['fit-page', 'עמוד שלם'],
    ['0.5', '50%'], ['0.75', '75%'], ['1', '100%'], ['1.25', '125%'], ['1.5', '150%'], ['2', '200%'], ['3', '300%']];
  // 5.16.0: אחוז התקריב כמו שמוצג — כולל ספרה עשרונית אחת כשהתקריב לא עגול (למשל 87.5%)
  function fmtPct(scale) { return (Math.round(scale * 1000) / 10) + '%'; }
  function updateZoomSelect(zoomable) {
    const sel = $('zoom-select'), zi = $('zoom-input');
    sel.disabled = !zoomable;
    zi.disabled = !zoomable;
    $('zoom-box').classList.toggle('disabled', !zoomable);
    const mode = String(V.zoomMode), pct = fmtPct(zoomable ? V.scale : 1);
    if (document.activeElement !== zi) { zi.value = pct; zi.dataset.dirty = ''; }
    sel.innerHTML = '';
    let matched = false;
    ZOOM_OPTS.forEach(([val, label]) => {
      const o = document.createElement('option');
      o.value = val;
      const isFit = isNaN(Number(val));
      const on = zoomable && val === mode;
      if (on) matched = true;
      o.textContent = isFit ? PV.t(label) + (on ? ' · ' + pct : '') : label;
      sel.appendChild(o);
    });
    if (zoomable && !matched) {
      const o = document.createElement('option');
      o.value = 'custom'; o.textContent = pct;
      sel.appendChild(o);
      sel.value = 'custom';
    } else sel.value = zoomable ? mode : '1';
  }
  $('zoom-select').addEventListener('change', () => {
    const z = $('zoom-select').value;
    if (z !== 'custom') V.setZoom(isNaN(Number(z)) ? z : Number(z));
    updateNav();
    $('viewer').focus({ preventScroll: true });
  });
  // 5.16.0: הקלדה ידנית של תקריב בתיבה (Enter או יציאה מהתיבה); טווח 25%–500%
  (function () {
    const zi = $('zoom-input');
    function commit() {
      const raw = zi.value.replace(',', '.').replace(/[%٪\s]/g, '');
      zi.dataset.dirty = '';
      if (/^\d+(\.\d+)?$/.test(raw)) {
        const p = Math.max(25, Math.min(500, parseFloat(raw)));
        if (p > 0) V.setZoom(Math.round(p * 10) / 1000);
      }
      updateNav();
      zi.value = fmtPct(V.scale);
    }
    zi.addEventListener('focus', () => zi.select());
    zi.addEventListener('input', () => { zi.dataset.dirty = '1'; });
    zi.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commit(); $('viewer').focus({ preventScroll: true }); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); zi.dataset.dirty = ''; zi.value = fmtPct(V.scale); $('viewer').focus({ preventScroll: true }); }
    });
    zi.addEventListener('blur', () => { if (zi.dataset.dirty) commit(); else zi.value = fmtPct(V.scale); });
  })();
  function updateNav() {
    const paged = V.isPaged();
    $('btn-prev').disabled = !paged || V.page <= 1;
    $('btn-next').disabled = !paged || V.page >= V.count;
    if ($('btn-bookmarks')) $('btn-bookmarks').disabled = !paged;
    $('page-input').disabled = !paged;
    if (document.activeElement !== $('page-input')) $('page-input').value = paged ? V.page : '';
    $('page-total').textContent = paged ? '/ ' + V.count : '/ –';
    const zoomable = !!(V.doc && (paged || V.doc.kind === 'text'));
    ['btn-zoom-in', 'btn-zoom-out'].forEach((id) => { $(id).disabled = !zoomable; });
    updateZoomSelect(zoomable);
    $('btn-find').disabled = !(V.doc && V.doc.kind === 'pdf');
    document.querySelectorAll('#more-menu .doc-only').forEach((b) => { b.disabled = !paged; });
    ['btn-fitwidth', 'btn-fitheight', 'btn-rotate', 'btn-night', 'btn-hand'].forEach((id) => { $(id).disabled = !paged; });
    $('btn-fitwidth').classList.toggle('active', paged && V.zoomMode === 'fit-width');
    $('btn-fitheight').classList.toggle('active', paged && V.zoomMode === 'fit-height');
    $('btn-night').classList.toggle('active', V.night);
    // חילוץ מוטבע קיים רק ב-PDF; זיהוי (OCR) עובד גם על תמונות
    const noEmbedded = PV.settings.ocrMode === 'extract' && !(V.doc && V.doc.kind === 'pdf');
    document.querySelectorAll('#ocr-menu [data-act]').forEach((b) => {
      const a = b.getAttribute('data-act');
      b.disabled = a === 'ocr-settings' ? false : (!paged || (a.indexOf('run-') === 0 && noEmbedded));
    });
    $('ocr-range-go').disabled = !paged || noEmbedded;
  }
  PV.on('page', (n) => { updateNav(); V.markThumb(n); });
  PV.on('zoom', updateNav);
  PV.on('night', updateNav);
  PV.on('language', updateNav);
  PV.on('doc', async (doc) => {
    if (PV.find) $('findbar').hidden = true;
    updateNav();
    if (!doc) { V.buildThumbs(); V.buildToc(); return; }
    V.buildThumbs();
    const hasToc = await V.buildToc();
    if (V.docOrigin !== 'open') return; // מעבר בין לשוניות / שחזור: לא משנים את מצב חלונית הצד
    if (V.isPaged() && PV.settings.sidebar && window.innerWidth > 900) setSidebar(true);
    if (hasToc && !sidebarTab.touched) showTab('toc'); else if (!sidebarTab.touched) showTab('files');
  });

  $('btn-prev').addEventListener('click', V.prev);
  $('btn-next').addEventListener('click', V.next);
  $('page-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { const n = parseInt($('page-input').value, 10); if (n) V.goTo(n); $('viewer').focus({ preventScroll: true }); }
    if (e.key === 'Escape') { $('page-input').value = V.page; $('viewer').focus({ preventScroll: true }); }
  });
  $('page-input').addEventListener('focus', () => $('page-input').select());
  $('page-input').addEventListener('blur', () => { $('page-input').value = V.isPaged() ? V.page : ''; });
  $('btn-zoom-in').addEventListener('click', () => V.zoomBy(1));
  $('btn-zoom-out').addEventListener('click', () => V.zoomBy(-1));
  $('btn-find').addEventListener('click', () => PV.find.open());
  // 6.3.0 (#99): לחיצה על כפתור הזיהוי פותחת את התפריט במצב זיהוי; כפתור החילוץ — במצב חילוץ
  let pvExtractOpen = false;
  $('btn-ocr-menu').addEventListener('click', () => { setOcrMode(pvExtractOpen ? 'extract' : 'ocr', true); pvExtractOpen = false; }, true);
  PV.bindPopover($('btn-ocr-menu'), $('ocr-menu'));
  $('btn-extract-menu').addEventListener('click', (e) => { e.stopPropagation(); pvExtractOpen = true; $('btn-ocr-menu').click(); });
  PV.bindPopover($('btn-more'), $('more-menu'));
  $('btn-textpanel').addEventListener('click', () => {
    const tp = $('textpanel');
    tp.hidden = !tp.hidden;
    $('btn-textpanel').classList.toggle('active', !tp.hidden);
  });

  // ── תפריט החילוץ/זיהוי: בורר מצב וטווח עמודים בתוך התפריט ─────────────
  function setOcrMode(mode, save) {
    PV.settings.ocrMode = mode === 'extract' ? 'extract' : 'ocr';
    if (save) PV.saveSettings();
    document.querySelectorAll('#ocr-mode .seg-btn').forEach((b) => {
      const on = b.dataset.mode === PV.settings.ocrMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('#ocr-menu .menu-hint').forEach((h) => { h.hidden = h.dataset.hint !== PV.settings.ocrMode; });
    $('ocr-script').hidden = PV.settings.ocrMode !== 'ocr';   // עברי / רש"י — רק במצב זיהוי
    $('ocr-engine-quick').hidden = PV.settings.ocrMode !== 'ocr';
    refreshEngineHint();
    updateNav();
  }
  /** "זיהוי טקסט (OCR), מנוע מוגדר כעת: …" — השם מתחלף לפי ההגדרות ולפי בחירת עברי/רש"י */
  function refreshEngineHint() {
    $('ocr-engine-hint').textContent = PV.t('זיהוי טקסט (OCR), מנוע מוגדר כעת:') + ' ' + O.engineName();
  }
  function setOcrScript(script, save) {
    PV.settings.ocrScript = (script === 'rashi' || script === 'mixed') ? script : 'hebrew';
    if (save) PV.saveSettings();
    document.querySelectorAll('#ocr-script .seg-btn').forEach((b) => {
      const on = b.dataset.script === PV.settings.ocrScript;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    refreshEngineHint();
  }
  document.querySelectorAll('#ocr-script .seg-btn').forEach((b) => b.addEventListener('click', async (e) => {
    e.stopPropagation();
    if ((b.dataset.script === 'rashi' || b.dataset.script === 'mixed') && !(await O.hasRashi())) {
      PV.closePopovers();
      const why = O.modelError();
      PV.toast(PV.t('מודל כתב רש"י לא נמצא: טעינת הקובץ מהתוסף נכשלה. אפשר להוסיף heb_rashi.traineddata ידנית בהגדרות ← OCR ← שפות') + (why ? ' (' + why + ')' : ''), { long: true });
      openOverlay('ocr');
      return;
    }
    setOcrScript(b.dataset.script, true);
  }));
  /** בחירה מהירה של המנוע בתפריט הזיהוי (אותה הגדרה כמו בהגדרות ← OCR) */
  function syncEngineQuick() {
    document.querySelectorAll('#ocr-engine-quick .seg-btn').forEach((b) => {
      const on = b.dataset.engine === PV.settings.ocrEngine;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if ($('set-ocr-engine')) $('set-ocr-engine').value = PV.settings.ocrEngine;
  }
  document.querySelectorAll('#ocr-engine-quick .seg-btn').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (PV.settings.ocrEngine === b.dataset.engine) return;
    PV.settings.ocrEngine = b.dataset.engine;
    PV.saveSettings();
    PV.emit('settings', 'ocrEngine');
  }));
  syncEngineQuick();
  PV.on('settings', (k) => {
    if (k === 'ocrEngine') syncEngineQuick();
    if (k === 'ocrEngine' || k === 'rashiModel' || k === 'customHeb' || k === 'customRashi') { refreshEngineHint(); O.resetWorker(); }   // מנועים ישנים משתחררים; הנבחר נטען בזיהוי הבא
  });
  PV.on('language', refreshEngineHint);

  // ── מצב יד / מצב סמן ──────────────────────────────────────────────────
  const handBtn = $('btn-hand');
  function applyHandMode() {
    const on = !!PV.settings.handMode;
    $('viewer').classList.toggle('hand-mode', on);
    handBtn.classList.toggle('active', on);
    handBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    handBtn.title = PV.t(on ? 'מצב יד — גרירה לגלילה (לחצו למעבר למצב סמן)' : 'מצב סמן — בחירת טקסט (לחצו למעבר למצב יד)');
    handBtn.replaceChildren(PV.icon(on ? 's_hand' : 's_pointer'));
  }
  handBtn.addEventListener('click', () => {
    PV.settings.handMode = !PV.settings.handMode;
    PV.saveSettings();
    applyHandMode();
    if (PV.settings.handMode && window.getSelection) window.getSelection().removeAllRanges();
  });
  PV.on('language', applyHandMode);
  (function handDrag() {
    const vp = $('viewer');
    let drag = null;
    vp.addEventListener('pointerdown', (e) => {
      if (!PV.settings.handMode || e.button !== 0 || e.pointerType !== 'mouse' || vp.classList.contains('region-mode')) return;
      if (!e.target.closest || !e.target.closest('.pages') || e.target.closest('a, button, input, textarea, select')) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, l: vp.scrollLeft, t: vp.scrollTop };
      try { vp.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ }
      vp.classList.add('grabbing');
    });
    vp.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      vp.scrollLeft = drag.l - (e.clientX - drag.x);
      vp.scrollTop = drag.t - (e.clientY - drag.y);
    });
    const end = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null; vp.classList.remove('grabbing');
      try { vp.releasePointerCapture(e.pointerId); } catch (er) { /* ignore */ }
    };
    vp.addEventListener('pointerup', end);
    vp.addEventListener('pointercancel', end);
  })();
  document.querySelectorAll('#ocr-mode .seg-btn').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    setOcrMode(b.dataset.mode, true);
  }));
  function toggleRange() {
    const box = $('ocr-range-box');
    const open = box.hidden;
    box.hidden = !open;
    document.querySelector('#ocr-menu [data-act="run-range-toggle"]').classList.toggle('open', open);
    if (open) {
      $('ocr-range-hint').textContent = PV.t('במסמך {n} עמודים · למשל: 1-5, 8, 10-12', { n: V.count });
      $('ocr-range-input').value = String(V.page);
      setTimeout(() => { $('ocr-range-input').focus(); $('ocr-range-input').select(); }, 30);
    }
  }
  function startRange() {
    if (!V.isPaged()) { PV.toast(PV.t('יש לפתוח PDF או תמונה')); return; }
    const pages = O.parseRange($('ocr-range-input').value, V.count);
    if (!pages || !pages.length) { PV.toast(PV.t('טווח העמודים אינו תקין (המסמך כולל {n} עמודים)', { n: V.count })); return; }
    PV.closePopovers();
    O.processAll(PV.settings.ocrMode !== 'extract', { pages });
  }
  $('ocr-range-go').addEventListener('click', startRange);
  $('ocr-range-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); startRange(); } });

  function act(a) {
    switch (a) {
      case 'add-folder': return Fs.addFolder();
      case 'rotate': return V.rotate();
      case 'night': return V.setNight(!V.night);
      case 'fit-width': return V.setZoom('fit-width');
      case 'fit-height': return V.setZoom('fit-height');
      case 'print-pages': return printPages();
      case 'settings': return openOverlay('settings');
      case 'about': return openOverlay('about');
      case 'ocr-settings': PV.closePopovers(); return openOverlay('ocr');
      case 'run-region': return O.startRegion(PV.settings.ocrMode);
      case 'run-page': return PV.settings.ocrMode === 'extract' ? O.extractPage(undefined, { noOcr: true }) : O.ocrPage();
      case 'run-all': return O.processAll(PV.settings.ocrMode !== 'extract');
      case 'run-range-toggle': return toggleRange();
      case 'ocr-searchable': return openSearchable('doc');
      case 'ocr-folder': return openSearchable('folder');
    }
  }
  PV.runOcrAction = act; // לקיצורי Ctrl+Shift+L / Ctrl+Shift+O (לפי מצב חילוץ/זיהוי)
  document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.getAttribute('data-act'))));

  // ── חלונית הצד ────────────────────────────────────────────────────────
  const sidebarTab = { current: 'files', touched: false };
  function setSidebar(open) {
    $('sidebar').classList.toggle('collapsed', !open);
    $('btn-sidebar').classList.toggle('active', open);
    if (open) setTimeout(() => V.markThumb(V.page), 50);
  }
  function showTab(name) {
    sidebarTab.current = name;
    document.querySelectorAll('#sidebar .tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('#sidebar .tab-panel').forEach((p) => { p.hidden = p.dataset.panel !== name; });
    if (name === 'files') Fs.refreshOpenBooks();
    if (name === 'pages') V.markThumb(V.page);
  }
  $('btn-sidebar').addEventListener('click', () => setSidebar($('sidebar').classList.contains('collapsed')));
  document.querySelectorAll('#sidebar .tab').forEach((t) => t.addEventListener('click', () => { sidebarTab.touched = true; showTab(t.dataset.tab); }));
  $('btn-refresh-tabs').addEventListener('click', Fs.refreshOpenBooks);
  $('btn-add-folder').addEventListener('click', Fs.addFolder);
  PV.on('show-files', () => { setSidebar(true); sidebarTab.touched = true; showTab('files'); });

  // מסך פתיחה
  $('welcome-open').addEventListener('click', Fs.pick);
  PV.bridge.initLiveSearch($('pc-search'), $('pc-results'), $('welcome-search'));
  // לשונית בלי מסמך: המיקוד ישר בשורת החיפוש במחשב
  PV.on('doc', (doc) => {
    if (doc) return;
    setTimeout(() => {
      const i = $('pc-search');
      if (i && !$('welcome').hidden && !$('welcome-search').hidden) i.focus();
    }, 0);
  });
  $('welcome-paste').addEventListener('click', () => PV.capture.pasteFromClipboard());
  $('welcome-folder').addEventListener('click', Fs.addFolder);

  // גרירת קבצים
  const viewerEl = $('viewer');
  ['dragenter', 'dragover'].forEach((ev) => viewerEl.addEventListener(ev, (e) => {
    if (!e.dataTransfer || !Array.from(e.dataTransfer.types || []).includes('Files')) return;
    e.preventDefault();
    $('welcome').classList.add('dragover');
  }));
  viewerEl.addEventListener('dragleave', () => $('welcome').classList.remove('dragover'));
  viewerEl.addEventListener('drop', (e) => {
    e.preventDefault();
    $('welcome').classList.remove('dragover');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) Fs.openBlob(f, f.name, { source: null });
  });

  // תפריט לחיצה ימנית על העמוד
  const ctx = $('ctx-menu');
  let ctxPage = 1;
  viewerEl.addEventListener('contextmenu', (e) => {
    const pageEl = e.target.closest('.page');
    if (!pageEl) return;
    e.preventDefault();
    ctxPage = Number(pageEl.dataset.page);
    const hasSel = !!String(window.getSelection() || '').trim();
    ctx.querySelector('[data-cact="copy"]').hidden = !hasSel;
    ctx.querySelector('[data-cact="search"]').hidden = !hasSel;
    ctx.querySelector('[data-cact="gloss"]').hidden = !hasSel;
    ctx.querySelector('[data-cact="identify"]').hidden = !hasSel;
    ctx.hidden = false;
    const w = ctx.offsetWidth, h = ctx.offsetHeight;
    ctx.style.left = Math.min(e.clientX, window.innerWidth - w - 6) + 'px';
    ctx.style.top = Math.min(e.clientY, window.innerHeight - h - 6) + 'px';
  });
  document.addEventListener('click', () => { ctx.hidden = true; });
  ctx.querySelectorAll('[data-cact]').forEach((b) => b.addEventListener('click', () => {
    ctx.hidden = true;
    const a = b.getAttribute('data-cact'), sel = String(window.getSelection() || '').trim();
    if (a === 'copy') navigator.clipboard.writeText(sel).then(() => PV.toast(PV.t('הועתק')), () => document.execCommand('copy'));
    else if (a === 'search') O.searchLibrary(sel);
    else if (a === 'gloss') PV.links.gloss(sel);
    else if (a === 'identify') PV.links.identify(sel);
    else if (a === 'extract') O.extractPage(ctxPage);
    else if (a === 'ocr') O.ocrPage(ctxPage);
    else if (a === 'region') O.startRegion();
  }));

  // ── קיצורי מקשים ──────────────────────────────────────────────────────
  document.addEventListener('keydown', (e) => {
    const inField = e.target && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      if ($('viewer').classList.contains('region-mode')) { O.cancelRegion(); return; }
      if (!$('overlay').classList.contains('open') && !$('findbar').hidden) { PV.find.close(); return; }
      if ($('overlay').classList.contains('open')) { closeOverlay(); return; }
      if (document.querySelector('.popover.open')) { PV.closePopovers(); return; }
      if (PV.tabs && PV.tabs.isFullscreen && PV.tabs.isFullscreen()) { PV.tabs.setTabsHidden(false); return; }
      PV.closePopovers();
      return;
    }
    // כל הקיצורים: Ctrl+Shift+אות. לפי e.code (המקש הפיזי), כדי שיעבדו גם כשמקלדת בעברית
    if (mod && e.shiftKey && !e.altKey) {
      const c = e.code;
      if (c === 'KeyE') { e.preventDefault(); Fs.pick(); return; }
      if (c === 'KeyU') { e.preventDefault(); openOverlay('settings'); return; }
      if (c === 'KeyF') { e.preventDefault(); PV.find.open(); return; }
      if (c === 'KeyG') { e.preventDefault(); if (V.isPaged()) $('page-input').focus(); return; }
      if (c === 'BracketRight') { e.preventDefault(); V.rotate(); return; }
      if (c === 'Equal' || c === 'NumpadAdd') { e.preventDefault(); V.zoomBy(1); return; }
      if (c === 'Minus' || c === 'NumpadSubtract') { e.preventDefault(); V.zoomBy(-1); return; }
      if (c === 'Digit0' || c === 'Numpad0' || c === 'KeyB') { e.preventDefault(); V.setZoom('fit-width'); return; }    // התאמה לרוחב (B; 0 נשאר כמו קודם)
      if (c === 'KeyH') { e.preventDefault(); V.setZoom('fit-height'); return; }                                        // התאמה לגובה (לאורך)
    }
    if (inField || !V.isPaged()) return;
    if (e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey && atPageEdge(1))) { e.preventDefault(); V.next(); }
    else if (e.key === 'PageUp' || (e.key === ' ' && e.shiftKey && atPageEdge(-1))) { e.preventDefault(); V.prev(); }
    else if (e.key === 'Home' && mod) { e.preventDefault(); V.goTo(1); }
    else if (e.key === 'End' && mod) { e.preventDefault(); V.goTo(V.count); }
    else if (e.key === 'Home' && typeof V.zoomMode === 'string' && V.zoomMode === 'fit-page') { e.preventDefault(); V.goTo(1); }
    else if (e.key === 'End' && typeof V.zoomMode === 'string' && V.zoomMode === 'fit-page') { e.preventDefault(); V.goTo(V.count); }
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey) {
      // 6.0.1: חצים לבד מחליפים עמוד. Shift+חצים — לא נוגעים (סימון טקסט בדפדפן). Ctrl+חץ ימינה/שמאלה — גלילת הדף לצדדים כשהוא רחב מהתצוגה
      if (e.shiftKey) return;
      const vw = $('viewer');
      if (e.ctrlKey || e.metaKey) {
        if (vw && vw.scrollWidth > vw.clientWidth + 2) { e.preventDefault(); vw.scrollBy({ left: e.key === 'ArrowLeft' ? -80 : 80 }); }
      } else {
        e.preventDefault();
        const forward = (e.key === 'ArrowLeft') === (document.documentElement.dir === 'rtl');
        forward ? V.next() : V.prev();
      }
    }
  });
  function atPageEdge() { return V.zoomMode === 'fit-page'; }

  // ── הדפסת המסמך (עמודים כתמונות) ──────────────────────────────────────
  // #98 T09: תמונות ההדפסה הן Blob (לא data URL) ומשתחררות מיד אחרי ההדפסה, בביטול, בשגיאה ובהחלפת מסמך
  let printUrls = [];
  function clearPrintRoot() {
    const root = $('print-root');
    if (root.classList.contains('pages-print')) { root.innerHTML = ''; root.className = 'print-root'; }
    printUrls.forEach((u) => { try { URL.revokeObjectURL(u); } catch (e) { /* */ } });
    printUrls = [];
  }
  PV.clearPrintRoot = clearPrintRoot;
  window.addEventListener('afterprint', clearPrintRoot);
  function canvasToSrc(c) {
    if (!c.toBlob || !window.URL || !URL.createObjectURL) return Promise.resolve(c.toDataURL('image/jpeg', 0.9));
    return new Promise((resolve) => c.toBlob((b) => {
      if (!b) { resolve(c.toDataURL('image/jpeg', 0.9)); return; }
      const u = URL.createObjectURL(b);
      printUrls.push(u);
      resolve(u);
    }, 'image/jpeg', 0.9));
  }
  async function printPages() {
    if (!V.isPaged()) return;
    const doc = V.doc, rotation = V.rotation, name = doc.name || 'PDF';   // נתפסים בתחילה: מעבר לשונית באמצע לא מערבב מסמכים
    const total = Math.min(V.count, 400);
    let cancelled = false;
    clearPrintRoot();
    PV.progress.show(PV.t('מכין להדפסה…'), () => { cancelled = true; });
    const root = $('print-root');
    root.className = 'print-root pages-print';
    try {
      for (let n = 1; n <= total && !cancelled; n++) {
        PV.progress.update(PV.t('מכין עמוד {n} מתוך {t}…', { n, t: total }), n / total);
        const c = await V.renderOffscreen(n, 1.6, { doc, rotation });
        const src = await canvasToSrc(c);
        c.width = 0; c.height = 0;
        if (cancelled) break;
        const img = document.createElement('img');
        img.src = src;
        root.appendChild(img);
      }
    } catch (e) {
      clearPrintRoot();
      PV.error(PV.errMsg(e));
      return;
    } finally { PV.progress.hide(); }
    if (cancelled) { clearPrintRoot(); return; }
    if (V.count > total) PV.toast(PV.t('הוכנו {n} העמודים הראשונים', { n: total }));
    // הדפסה דורשת לחיצה טרייה של המשתמש — לכן כפתור אישור. בלי לחיצה (הבועה נעלמה) התמונות משתחררות
    showSnackAction(PV.t('המסמך מוכן להדפסה'), PV.t('הדפסה'), () => {
      if (PV.hasOtz()) {
        // לא ידוע אם אוצריא מסיימת לקרוא את הדף כשההבטחה חוזרת — לכן ניקוי מושהה (afterprint, אם יגיע, מנקה מיד)
        PV.call('ui.print', { jobName: name })
          .then(() => setTimeout(clearPrintRoot, 60000), (e) => { if (e && e.code === 'error.unknown_method') { window.print(); clearPrintRoot(); } else { clearPrintRoot(); PV.error(PV.errMsg(e)); } });
      } else { window.print(); clearPrintRoot(); }
    }, clearPrintRoot);
  }
  function showSnackAction(text, label, fn, onExpire) {
    const bar = $('snackbar');
    $('snackbar-text').textContent = text;
    let btn = bar.querySelector('.btn');
    if (btn) btn.remove();
    btn = document.createElement('button');
    btn.className = 'btn compact filled';
    btn.textContent = label;
    let clicked = false;
    btn.addEventListener('click', () => { clicked = true; bar.classList.remove('show'); btn.remove(); fn(); });
    bar.appendChild(btn);
    bar.classList.remove('error');
    bar.classList.add('show');
    setTimeout(() => { if (btn.isConnected) { bar.classList.remove('show'); btn.remove(); } if (!clicked && onExpire) onExpire(); }, 20000);
  }

  // ── שכבת הגדרות / OCR / אודות ─────────────────────────────────────────
  function openOverlay(tab) {
    if (PV.settings.overlayWidth) setOverlayWidth(PV.settings.overlayWidth, false);   // 6.4.2 (#128): הרוחב שנשמר
    $('overlay-scrim').classList.add('open');
    $('overlay').classList.add('open');
    showOverlayTab(tab || 'settings');
  }
  function closeOverlay() {
    $('overlay-scrim').classList.remove('open');
    $('overlay').classList.remove('open');
  }
  function showOverlayTab(name) {
    document.querySelectorAll('[data-otab]').forEach((t) => t.classList.toggle('active', t.dataset.otab === name));
    document.querySelectorAll('[data-opanel]').forEach((p) => { p.hidden = p.dataset.opanel !== name; });
    $('overlay-title').textContent = PV.t({ settings: 'הגדרות', ocr: 'זיהוי טקסט (OCR)', about: 'אודות', searchable: 'PDF עם שכבת טקסט (OCR)', pdftools: 'כלי PDF' }[name]);
    const tabsBar = document.querySelector('#overlay .tabs');
    if (tabsBar) tabsBar.hidden = name === 'searchable' || name === 'pdftools';
    if (name === 'ocr') renderLangs();
  }
  // PDF עם שכבת טקסט — מסמך או תיקייה
  async function openSearchable(src) {
    if (!(await O.requestStart())) return;
    if (src === 'doc' && !(V.doc && (V.doc.blob || V.doc.blobUrl))) { PV.toast(PV.t('פתחו קודם PDF או תמונה')); return; }
    PV.searchable.opts.src = src;
    PV.searchable.refreshUi();
    openOverlay('searchable');
  }
  PV.openOverlay = openOverlay;

  // 6.4.2 (#128): רוחב חלון ההגדרות — גרירה של הקצה הפנימי (או חצים במקלדת), נשמר בהגדרות; לחיצה כפולה מחזירה לרוחב הרגיל
  const OVERLAY_W = { def: 26, min: 20, max: 80 };
  function setOverlayWidth(em, save) {
    const panel = $('overlay');
    const v = Number(em);
    if (!(v > 0)) { panel.style.removeProperty('--overlay-w'); PV.settings.overlayWidth = null; }
    else {
      const w = Math.round(Math.min(OVERLAY_W.max, Math.max(OVERLAY_W.min, v)) * 10) / 10;
      panel.style.setProperty('--overlay-w', w + 'em');
      PV.settings.overlayWidth = w;
    }
    if (save) PV.saveSettings();
  }
  PV.setOverlayWidth = setOverlayWidth;
  (function bindOverlayResize() {
    const handle = $('overlay-resize'), panel = $('overlay');
    const emPx = () => parseFloat(getComputedStyle(panel).fontSize) || 16;
    const isRtl = () => (document.documentElement.dir || 'rtl') !== 'ltr';
    let drag = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect();
      drag = { id: e.pointerId, anchor: isRtl() ? r.left : r.right };
      handle.classList.add('dragging');
      try { handle.setPointerCapture(e.pointerId); } catch (er) { /* */ }
    });
    handle.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const px = isRtl() ? e.clientX - drag.anchor : drag.anchor - e.clientX;
      setOverlayWidth(px / emPx(), false);
    });
    const end = (e) => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      drag = null;
      handle.classList.remove('dragging');
      PV.saveSettings();
    };
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
    handle.addEventListener('dblclick', () => setOverlayWidth(null, true));
    handle.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const cur = panel.getBoundingClientRect().width / emPx();
      const wider = isRtl() ? e.key === 'ArrowRight' : e.key === 'ArrowLeft';   // הקצה הפנימי זז לכיוון מרכז המסך
      setOverlayWidth(cur + (wider ? 2 : -2), true);
    });
  })();
  $('overlay-scrim').addEventListener('click', closeOverlay);
  $('overlay-close').addEventListener('click', closeOverlay);
  document.querySelectorAll('[data-otab]').forEach((t) => t.addEventListener('click', () => showOverlayTab(t.dataset.otab)));

  // הגדרות
  function bindSetting(id, key, parse) {
    const el = $(id);
    const isBox = el.type === 'checkbox';
    if (isBox) el.checked = !!PV.settings[key]; else el.value = String(PV.settings[key]);
    el.addEventListener('change', () => {
      PV.settings[key] = isBox ? el.checked : (parse ? parse(el.value) : el.value);
      PV.saveSettings();
      PV.emit('settings', key);
    });
  }
  async function bindStoreSwitch(id, key, after) {
    const el = $(id);
    el.checked = (await PV.store.get(key, true)) !== false;
    el.addEventListener('change', async () => {
      await PV.store.set(key, el.checked);
      if (after) after(el.checked);
    });
  }
  PV.on('settings', (key) => {
    if (key === 'nightAuto') applyAutoNight();
    if (key === 'renderQuality') V.rerender();
    if (key === 'twoPages') V.applyTwoPages();
    if (key === 'noPageGap') V.applyPageGap();
    if (key === 'showFocusFrame') V.applyFocusFrame();
    if (key === 'ocrQuality' || key === 'ocrLines') { /* חל בזיהוי הבא */ }
  });
  function applyAutoNight() {
    if (PV.settings.nightAuto) V.setNight(PV.theme.mode === 'dark');
  }
  PV.on('theme', applyAutoNight);

  // שפות OCR
  async function renderLangs() {
    const box = $('lang-list');
    box.innerHTML = '';
    const chip = (label, onRemove) => {
      const c = document.createElement('span');
      c.className = 'chip';
      c.appendChild(document.createTextNode(label));
      if (onRemove) {
        const b = document.createElement('button');
        b.className = 'icon-btn'; b.title = PV.t('הסרה');
        b.appendChild(PV.icon('dismiss'));
        b.addEventListener('click', onRemove);
        c.appendChild(b);
      } else c.style.paddingInlineEnd = '0.75em';
      box.appendChild(c);
    };
    chip(PV.t('עברית — מדויק (מובנה)'));
    chip(PV.t('עברית — מהיר (מובנה)'));
    chip(PV.t('רש"י — מדויק (מובנה)'));
    chip(PV.t('רש"י — מהיר (מובנה)'));
    const langs = (await O.getLanguageCodes()).map((code) => ({ code }));   // 6.4.2 (#98 T22): רק השמות, בלי לקרוא את המודלים
    langs.forEach((l) => chip(l.code, async () => {
      await O.removeLanguage(l.code); await O.resetWorker();
      // מודל שהוסר ולא יכול להישאר נבחר
      let changed = false;
      ['customHeb', 'customRashi'].forEach((k) => { if (PV.settings[k] === l.code) { PV.settings[k] = ''; changed = true; } });
      if (changed) { PV.saveSettings(); PV.emit('settings', 'customHeb'); }
      PV.toast(PV.t('השפה {n} הוסרה', { n: l.code })); renderLangs();
    }));
    // רשימות "מודל לכתב עברי / רש"י": ללא + המודלים שנוספו
    [['set-custom-heb', 'customHeb'], ['set-custom-rashi', 'customRashi']].forEach(([id, key]) => {
      const sel = $(id);
      sel.innerHTML = '';
      const none = document.createElement('option'); none.value = ''; none.textContent = PV.t('ללא'); sel.appendChild(none);
      langs.forEach((l) => { const o = document.createElement('option'); o.value = l.code; o.textContent = l.code; sel.appendChild(o); });
      if (PV.settings[key] && !langs.some((l) => l.code === PV.settings[key])) { PV.settings[key] = ''; PV.saveSettings(); }
      sel.value = PV.settings[key] || '';
    });
  }
  [['set-custom-heb', 'customHeb'], ['set-custom-rashi', 'customRashi']].forEach(([id, key]) => {
    $(id).addEventListener('change', () => {
      PV.settings[key] = $(id).value;
      PV.saveSettings();
      PV.emit('settings', key);
    });
  });
  $('btn-add-lang').addEventListener('click', () => $('lang-file-input').click());
  $('lang-file-input').addEventListener('change', async () => {
    const f = $('lang-file-input').files && $('lang-file-input').files[0];
    $('lang-file-input').value = '';
    if (!f) return;
    const code = f.name.replace(/\.traineddata$/i, '');
    if (!/^[a-z_]+$/i.test(code)) { PV.error(PV.t('שם הקובץ צריך להיות קוד_שפה.traineddata (למשל eng.traineddata)')); return; }
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
      await O.addLanguage(code, btoa(bin));
      await O.resetWorker();
      PV.toast(PV.t('השפה {n} נוספה', { n: code }));
      renderLangs();
    } catch (e) { PV.error(PV.t('הוספת השפה נכשלה: {e}', { e: PV.errMsg(e) })); }
  });
  $('btn-lang-page').addEventListener('click', () => {
    const url = 'https://github.com/tesseract-ocr/tessdata_fast';
    if (PV.hasOtz()) PV.call('app.openUrl', { url }).catch(() => PV.toast(url, { long: true }));
    else window.open(url, '_blank');
  });

  // כלי החיתוך של Windows דרך הגשר (3.1.0+)
  async function refreshSnip(full) {
    const box = $('snip-status');
    box.textContent = PV.t('בודק חיבור לגשר…');
    let msg;
    try {
      if (!PV.hasOtz()) msg = PV.t('פועל מחוץ לאוצריא');
      else {
        const info = await PV.bridge.probe();
        if (!info) msg = PV.t('הגשר לא זמין (לא מותקן, לא פועל, או שחסרה הרשאת רשת מקומית)');
        else if (!PV.bridge.supports('base', info.version)) msg = PV.t('גרסת הגשר ({v}) ישנה — נדרשת {m} ומעלה. הורידו את הגרסה החדשה.', { v: info.version, m: PV.bridge.minFor('base', info.version) || PV.BRIDGE_MIN });
        else if (!full) msg = PV.t('הגשר {v} פועל. לחצו "בדיקת חיבור" כדי לאשר את החיבור ולבדוק את כלי החיתוך.', { v: info.version });
        else {
          const st = await PV.bridge.snipStatus();
          if (await PV.bridge.directAvailable()) msg = PV.t('מחובר ומוכן: מנוע הזיהוי המקומי של Windows (ישיר, בלי לפתוח את כלי החיתוך)');
          else if (st.installed === false) msg = PV.t('כלי החיתוך (Snipping Tool) אינו מותקן ב-Windows');
          else if (st.running) msg = PV.t('כלי החיתוך פתוח כרגע — סגרו אותו לפני ההפעלה');
          else msg = PV.t('מחובר ומוכן: כלי החיתוך של Windows') + (st.scriptOverride ? PV.t(' (סקריפט מותאם)') : '');
        }
      }
    } catch (e) { msg = PV.t('שגיאה: {e}', { e: PV.errMsg(e) }); }
    box.textContent = msg;
  }
  $('btn-bridge-check').addEventListener('click', () => refreshSnip(true));
  $('btn-snip-test').addEventListener('click', () => {
    if (!V.isPaged()) { PV.toast(PV.t('יש לפתוח PDF או תמונה')); return; }
    closeOverlay();
    O.ocrPage(undefined, { engine: 'snip' });
  });
  $('btn-snip-dump').addEventListener('click', async () => {
    const box = $('snip-status');
    box.textContent = PV.t('קורא את חלון כלי החיתוך…');
    try {
      if (!PV.hasOtz() || !(await PV.bridge.probe())) throw new Error(PV.t('הגשר לא זמין (לא מותקן או לא פועל)'));
      const d = await PV.bridge.snipDump();
      box.textContent = (d.window || '') + '\n' + (d.items || []).join('\n');
    } catch (e) { box.textContent = PV.t('שגיאה: {e}', { e: PV.errMsg(e) }); }
  });
  $('btn-bridge-dl').addEventListener('click', () => {
    if (PV.hasOtz()) PV.call('app.openUrl', { url: PV.BRIDGE_URL }).catch(() => PV.toast(PV.BRIDGE_URL, { long: true }));
    else window.open(PV.BRIDGE_URL, '_blank');
  });

  // אבחון
  $('btn-diag').addEventListener('click', async () => {
    const box = $('diag-box');
    const lines = [
      'Otzaria API: ' + (PV.hasOtz() ? '✓' : '✗'),
      'WebAssembly: ' + (typeof WebAssembly !== 'undefined' ? '✓' : '✗'),
      'Worker: ' + (typeof Worker !== 'undefined' ? '✓' : '✗'),
      PV.t('גרסה') + ': ' + PV.version,
    ];
    box.textContent = lines.concat([PV.t('בודק את המנוע…')]).join('\n');
    const t0 = performance.now();
    try {
      const text = await Promise.race([O.selfTest(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 45s')), 45000))]);
      lines.push('OCR: ✓ (' + Math.round(performance.now() - t0) + 'ms) "' + String(text).slice(0, 30) + '"');
    } catch (e) {
      lines.push('OCR: ✗ ' + PV.errMsg(e));
    }
    if (PV.granted) lines.push(PV.t('הרשאות') + ': ' + PV.granted.join(', '));
    box.textContent = lines.join('\n');
  });

  // משוב — ערוץ הדיווח הרשמי של אוצריא, ודוא״ל כגיבוי
  $('btn-feedback').addEventListener('click', async () => {
    const msg = $('feedback-text').value.trim();
    const st = $('feedback-status');
    if (!msg) { st.textContent = PV.t('נא לכתוב הודעה'); return; }
    if (!PV.hasOtz()) { st.textContent = PV.t('שליחת משוב זמינה בתוך אוצריא'); return; }
    $('btn-feedback').disabled = true;
    st.textContent = PV.t('שולח…');
    try {
      let r = null;
      try { r = await PV.call('feedback.report', { details: ('[צופה PDF+OCR ' + PV.version + ']\n' + msg).slice(0, 5000), reportType: 'other' }); }
      catch (e) { r = null; }
      if (r === 'cancelled') { st.textContent = PV.t('השליחה בוטלה'); return; }
      /* גם ל-GitHub כ-issue ציבורי, דרך גשר אחת שאלתי והמתווך (אם הגשר מותקן) */
      try { await PV.bridge.call('/sys/feedback', { text: msg.slice(0, 5000), plugin: 'צופה PDF+OCR', version: PV.version, repo: 'pdf-viewer' }, 8000); } catch (e) { /* אין גשר / גשר ישן */ }
      if (r !== 'sent' && r !== 'queued') {
        await PV.call('feedback.sendEmail', { to: 'E0548433917@outlook.com', subject: 'משוב על צופה PDF+OCR ' + PV.version, body: msg, includeSystemInfo: true });
      }
      $('feedback-text').value = '';
      st.textContent = r === 'queued' ? PV.t('המשוב נשמר ויישלח כשתהיה רשת. תודה!') : PV.t('המשוב נשלח, תודה!');
    } catch (e) {
      st.textContent = PV.t('השליחה נכשלה: {e}', { e: PV.errMsg(e) });
    } finally { $('btn-feedback').disabled = false; }
  });

  // ── שילוב עם אוצריא: אירועים מהקורא ומתוספים אחרים ────────────────────
  const TB_EXTRACT = 'chadbedera-extract-text-toolbar';
  const TB_OPEN = 'chadbedera-open-book-file';
  const CM_EXTRACT = 'chadbedera-extract-text';

  /** מוודא שלשונית התוסף היא הפעילה. כשהתוסף כבר פתוח ברקע, בקשת פתיחה מהקורא לא תמיד מעבירה אליו את המשתמש,
   *  והמסמך נפתח בלשונית שלא רואים. reader.activateTab לא דורש הרשאה נוספת; plugin.openSelf — רק אם ניתנה navigation.write. */
  async function focusSelf() {
    try {
      const st = await PV.tryCall('reader.getCurrentState', {});
      const i = st && Array.isArray(st.openTabs) ? st.openTabs.findIndex((t) => t && t.isSelf) : -1;
      if (i >= 0) await PV.tryCall('reader.activateTab', { index: i });
    } catch (e) { /* ממשיכים */ }
    if (!PV.granted || PV.granted.indexOf('navigation.write') >= 0) await PV.tryCall('plugin.openSelf', {});
  }

  /** 6.4.2 (#127): זהות הספר מאירוע הקורא. אוצריא שולחת את המזהה היציב בשדה bookUid (לא currentBookUid), וגם את המקור
   *  (currentSource). קודם נשלח רק id או שם הלשונית — ו-PDF שאין לו id (או ששם הלשונית שונה מהשם בקטלוג) הוחזר „לא נמצא״. */
  function readerBookQuery(data) {
    return {
      bookUid: data.bookUid || data.currentBookUid || null,
      id: data.currentId != null ? data.currentId : null,
      bookId: data.currentBookId || data.currentBook || null,
      type: data.currentType || 'pdf',
      bookSource: data.currentSource || null,
      name: data.currentBook,
    };
  }
  async function openBookFromReader(data) {
    const page = Number(data.currentIndex) > 0 ? Number(data.currentIndex) : 1;
    const q = readerBookQuery(data);
    try { return (await Fs.openLibraryBook(q, data.context === 'reader-pdf' || q.type === 'pdf' ? page : undefined)) !== false; }
    catch (e) {
      const code = String((e && e.code) || '');
      const online = q.bookSource === 'external' || q.type === 'external';
      let msg;
      if (online && /not_found|unsupported/.test(code)) msg = PV.t('הספר "{n}" נפתח מספרייה מקוונת, ואין לאוצריא קובץ PDF שלו במחשב שאפשר להעביר לתוסף. אם שמרתם את הקובץ במחשב — פתחו אותו ב״פתיחת קובץ״.', { n: q.name || '' });
      else if (/unsupported/.test(code)) msg = PV.t('לספר הזה אין קובץ מקומי (ספר טקסט מהמאגר) — אפשר לחלץ ממנו טקסט בכפתור "חלץ טקסט"');
      else if (/not_found/.test(code)) msg = PV.t('אוצריא לא מצאה את קובץ ה-PDF של "{n}" (אולי הקובץ הוזז או נמחק, או שהספרייה עוד מתעדכנת). אפשר לפתוח את הקובץ ישירות ב״פתיחת קובץ״.', { n: q.name || '' });
      else msg = PV.t('לא ניתן לפתוח את קובץ הספר: {e}', { e: PV.errMsg(e) });
      if (/not_found/.test(code) || (online && /unsupported/.test(code))) showSnackAction(msg, PV.t('פתיחת קובץ'), () => Fs.pick());   // הצעה לפתוח את הקובץ ידנית
      else PV.error(msg);
      return false;
    }
  }

  /** "חלץ טקסט" מהקורא: טקסט שאוצריא אינדקסה, ואם אין (PDF סרוק) — הקובץ עצמו נפתח לחילוץ/OCR. */
  async function extractFromReader(data) {
    const label = [data.currentBook, data.currentRef].filter(Boolean).join(' · ');
    let text = (data.selectedText || '').trim();
    if (!text && data.currentType !== 'pdf') {
      const r = await PV.tryCall('library.getBookContent', { bookId: data.currentBookId, section: data.currentRef || '', limit: 5000 });
      text = (typeof r === 'string' ? r : '') || '';
    }
    if (text) {
      O.show(text, { title: PV.t('טקסט מהספרייה'), sub: label, source: 'library' });
      let copied = false;
      try { await navigator.clipboard.writeText(text); copied = true; } catch (e) { /* אין גישה ללוח */ }
      PV.notify(copied ? PV.t('הטקסט חולץ והועתק ללוח ({l})', { l: label }) : PV.t('הטקסט חולץ'), 'success');
      return;
    }
    // ספר PDF: פותחים את הקובץ בעמוד הנוכחי ומחלצים ממנו
    if (data.context === 'reader-pdf' || data.currentType === 'pdf') {
      if (!(await openBookFromReader(data))) return;   // 6.4.2: הספר לא נפתח — לא מחלצים מהמסמך שהיה פתוח קודם
      if (V.isPaged()) await O.extractPage(V.page);
      return;
    }
    PV.notify(PV.t('לא נמצא טקסט לחילוץ במיקום הזה'), 'error');
  }

  function onToolbar(data) {
    if (!data) return;
    if (data.itemId === TB_OPEN) { focusSelf(); openBookFromReader(data); }
    else if (data.itemId === TB_EXTRACT) { focusSelf(); extractFromReader(data); }
  }
  function onContextMenu(data) {
    if (data && data.itemId === CM_EXTRACT) { focusSelf(); extractFromReader(data); }
  }
  /** קובץ שנשלח מתוסף אחר (plugin.openOther) או מ-openSelf: { name, url | dataUrl | token, page } */
  async function onPageOpened(data) {
    const p = data && data.param;
    if (!p || typeof p !== 'object') return;
    if (p.token || p.url || p.dataUrl || p.bookUid || p.bookId || p.id != null) focusSelf();
    try {
      if (p.token) {
        const d = await PV.call('fs.resolveFileUrl', { token: p.token });
        await Fs.openUrl(d.url, p.name || d.name, { page: p.page, source: { type: 'token', token: p.token } });
      } else if (p.url || p.dataUrl) {
        await Fs.openUrl(p.url || p.dataUrl, p.name || 'file.pdf', { page: p.page, source: null });
      } else if (p.bookUid || p.bookId || p.id != null) {
        await Fs.openLibraryBook({ bookUid: p.bookUid, id: p.id, bookId: p.bookId, type: p.type || 'pdf', bookSource: p.source, name: p.name }, p.page);
      }
    } catch (e) { PV.error(PV.t('לא ניתן לפתוח את הקובץ שנשלח: {e}', { e: PV.errMsg(e) })); }
  }
  /** קיצור המקשים מהקורא: פתיחת ספר ה-PDF הנוכחי (או האחרון שפתוח). */
  async function onCommand(payload) {
    if (!payload || payload.command !== 'openCurrentPdf') return;
    const st = await PV.tryCall('reader.getCurrentState', {});
    if (!st) return;
    let target = null;
    if (st.currentType === 'pdf') target = { bookUid: st.bookUid || st.currentBookUid, currentId: st.currentId, currentBookId: st.currentBookId, currentSource: st.currentSource, currentIndex: st.currentIndex, currentBook: st.currentBook, currentType: 'pdf' };
    else {
      const tabs = (st.openTabs || []).filter((t) => t.type === 'pdf' && !t.isSelf);
      const t = tabs[tabs.length - 1];
      if (t) target = { bookUid: t.bookUid, currentId: t.id, currentBookId: t.bookId, currentSource: t.source, currentIndex: t.index, currentBook: t.book, currentType: 'pdf' };
    }
    if (!target) { PV.toast(PV.t('אין ספר PDF פתוח בקורא')); return; }
    focusSelf();
    openBookFromReader(target);
  }

  const FEATURE_PERMS = [
    ['fs.user_files.read', 'פתיחת קבצים, אחרונים ותיקיות'], ['fs.user_files.write', 'שמירת טקסט ו-PDF כקובץ'],
    ['library.content.read', 'פתיחת ספרי PDF מהספרייה'], ['library.books.provide', 'הקבצים שלי בחיפוש הספרייה'],
    ['reader.open', 'ספרים פתוחים וחיפוש בספרייה'],
  ];
  function checkPermissions(changed) {
    if (!PV.granted) return;
    const off = FEATURE_PERMS.filter(([perm]) => !PV.can(perm)).map(([, label]) => PV.t(label));
    if (off.length) PV.toast(PV.t('כבויות כרגע (הרשאה לא אושרה): {l}. אפשר להפעיל בהגדרות התוסף.', { l: off.join(', ') }), { long: true });
    else if (changed) PV.toast(PV.t('ההרשאות עודכנו — כל היכולות זמינות'));
  }

  // ── זכירת מצב הממשק (חלונית צד, חלונית טקסט ותוכנה) ───────────────────
  const saveUi = PV.debounce(() => {
    const txt = O.getRawText();
    PV.store.set('ui', {
      sidebar: !$('sidebar').classList.contains('collapsed'),
      tab: sidebarTab.current,
      tabV2: true,   // 5.5.4: ברירת המחדל עברה ל"קבצים"; ערך ישן שנשמר בלי הדגל לא משוחזר
      panel: !$('textpanel').hidden,
      text: txt ? { text: txt.slice(0, 300000), title: $('text-title').textContent, sub: $('text-sub').textContent, source: O.lastSource || '' } : null,
    });
  }, 700);
  (function watchUi() {
    const mo = new MutationObserver(saveUi);
    mo.observe($('sidebar'), { attributes: true, attributeFilter: ['class'] });
    mo.observe($('sidebar').querySelector('.tabs'), { attributes: true, attributeFilter: ['class'], subtree: true });
    mo.observe($('textpanel'), { attributes: true, attributeFilter: ['hidden'] });
    mo.observe($('text-output'), { childList: true, characterData: true, subtree: true });
  })();
  /** שחזור לשוניות ומצב הממשק מהפעם הקודמת. */
  async function restoreSession() {
    if (PV.settings.restoreTabs === false) return;
    const ui = await PV.store.get('ui', null);
    if (ui && typeof ui === 'object') {
      if (ui.tab && ui.tabV2) { sidebarTab.touched = true; showTab(ui.tab); }
      if (typeof ui.sidebar === 'boolean') setSidebar(ui.sidebar);
      if (ui.text && ui.text.text) O.show(ui.text.text, { title: ui.text.title, sub: ui.text.sub, source: ui.text.source, quiet: true });
      const open = !!ui.panel;
      $('textpanel').hidden = !open;
      $('btn-textpanel').classList.toggle('active', open);
    }
    try { await PV.tabs.restore(); } catch (e) { /* ממשיכים בלי שחזור */ }
  }

  // ── עלייה ─────────────────────────────────────────────────────────────
  let booted = false;
  async function boot(payload) {
    if (booted) return;
    booted = true;
    const p = payload || {};
    if (p.theme) PV.applyTheme(p.theme);
    if (p.permissions) PV.granted = p.permissions;
    const lang = p.app && p.app.language;
    if (lang && lang !== 'he') PV.setLanguage(lang);
    await PV.loadSettings();
    // 5.6.0: "גבוהה מאוד" (סקאלה 4 ב-5.5.4) הוחלפה ב-350 DPI; ערך שנשמר מהגרסה הקודמת עובר אליה
    if (PV.settings.ocrQuality === 4) { PV.settings.ocrQuality = 4.86111; PV.saveSettings(); }
    setOcrMode(PV.settings.ocrMode, false);
    setOcrScript(PV.settings.ocrScript, false);
    applyHandMode();
    await PV.searchable.load();
    PV.searchable.bindUi();
    PV.searchable.closePanel = closeOverlay;
    if (PV.settings.ocrEngine === 'windows') PV.settings.ocrEngine = 'tesseract'; // OCR של Windows הוסר (אין עברית)
    bindSetting('set-zoom', 'zoom');
    bindSetting('set-two-pages', 'twoPages');
    bindSetting('set-no-page-gap', 'noPageGap');
    bindSetting('set-focus-frame', 'showFocusFrame');
    bindSetting('set-resume', 'resume');
    bindSetting('set-restore-tabs', 'restoreTabs');
    bindSetting('set-night-auto', 'nightAuto');
    bindSetting('set-sidebar', 'sidebar');
    const syncPath = () => document.body.classList.toggle('hide-search-path', !PV.settings.searchShowPath);
    syncPath(); PV.on('settings', (k) => { if (k === 'searchShowPath') syncPath(); });
    bindSetting('set-render-quality', 'renderQuality', Number);
    bindSetting('set-rashi-model', 'rashiModel');
    bindSetting('set-ocr-quality', 'ocrQuality', Number);
    bindSetting('set-ocr-lines', 'ocrLines');
    bindSetting('set-ocr-engine', 'ocrEngine');
    const mkStatus = async () => {
      const on = PV.mishkefet && await PV.mishkefet.isCached();
      if (!on && PV.mishkefet && PV.mishkefet.isEmbedded()) { $('mk-status').textContent = PV.t('המודל ארוז בתוסף (גרסה מלאה) ומוכן. בזיהוי הראשון בכתב יד הוא נטען ונשמר במחשב.'); return; }
      $('mk-status').textContent = on ? PV.t('המודל שמור במחשב ומוכן לשימוש.') : PV.t('המודל עוד לא הורד. הוא יורד אוטומטית בזיהוי הראשון בכתב יד (כ-58MB), או שאפשר לבחור קובץ שהורד ידנית.');
    };
    mkStatus();
    $('mk-pick').addEventListener('click', async () => {
      try { if (await PV.mishkefet.pickModelFile()) PV.toast(PV.t('מודל כתב היד נטען ונשמר')); } catch (e) { PV.toast(PV.errMsg(e), { long: true }); }
      mkStatus();
    });
    $('mk-clear').addEventListener('click', async () => { PV.mishkefet.reset(); await PV.mishkefet.clearCache(); mkStatus(); });
    // 6.3.7 (#117): כתובת הורדת המודל — להעתקה או לפתיחה בדפדפן החיצוני
    if ($('mk-url') && PV.mishkefet) {
      const mkUrl = PV.mishkefet.MODEL_PAGE || PV.mishkefet.MODEL_URL;
      $('mk-url').textContent = mkUrl;
      $('mk-url-copy').addEventListener('click', async () => {
        let ok = false; try { await navigator.clipboard.writeText(mkUrl); ok = true; } catch (e) {}
        if (!ok) { try { const t = document.createElement('textarea'); t.value = mkUrl; document.body.appendChild(t); t.select(); ok = document.execCommand('copy'); t.remove(); } catch (e) {} }
        PV.toast(ok ? PV.t('הכתובת הועתקה') : mkUrl, { long: !ok });
      });
      $('mk-url-open').addEventListener('click', () => { if (PV.hasOtz()) PV.call('app.openUrl', { url: mkUrl }).catch(() => PV.toast(mkUrl, { long: true })); else window.open(mkUrl, '_blank'); });
    }
    bindSetting('set-ocr-cols', 'ocrCols');
    refreshSnip(false);
    bindStoreSwitch('set-library', 'showInLibrary', (on) => { if (on) Fs.syncLibrary({ verbose: true }); else $('library-sync-status').textContent = PV.t('הקבצים הוסתרו מחיפוש הספרייה'); });
    bindStoreSwitch('set-tb-open', 'tbOpen');
    bindStoreSwitch('set-tb-extract', 'tbExtract');
    PV.pageColor.init();   // 5.15.0: צבע העמוד (הגדרות ← תצוגה)
    applyAutoNight();
    $('about-version').textContent = 'v' + PV.version;
    await Fs.loadRecents();
    await Fs.loadFolders();
    updateNav();
    if (PV.hasOtz()) {
      // שלב 3: קישוריות, הרשאות וגופן הקריאה
      let online = p.connectivity ? p.connectivity.isOnline : null;
      if (online === null || online === undefined) { const c = await PV.tryCall('app.getConnectivity', {}); online = c ? c.isOnline : true; }
      $('btn-lang-page').hidden = online === false;
      if (!PV.granted) { const g = await PV.tryCall('app.getGrantedPermissions', {}); if (g && g.permissions) PV.granted = g.permissions; }
      checkPermissions(false);
      const tf = PV.theme && PV.theme.typography && PV.theme.typography.fontFamily;
      const fr = await PV.tryCall('fonts.resolveFamilies', { families: [{ name: 'PV Reading', substitutes: [tf, 'FrankRuhlCLM', 'David'].filter(Boolean) }] });
      if (fr && fr.css) {
        const st = document.createElement('style'); st.textContent = fr.css; document.head.appendChild(st);
        document.documentElement.style.setProperty('--font-main', "'PV Reading', " + (tf ? "'" + tf + "', " : '') + "'David', serif");
      }
      Fs.refreshOpenBooks();
      setTimeout(() => Fs.syncLibrary(), 2500);
    }
    await restoreSession();
  }

  if (PV.hasOtz() && typeof window.Otzaria.on === 'function') {
    const O2 = window.Otzaria;
    O2.on('plugin.boot', boot);
    O2.on('theme.changed', (t) => PV.applyTheme(t));
    O2.on('settings.changed', (d) => { if (d && d.key === 'key-settings-language') PV.setLanguage(d.newValue); });
    O2.on('plugin.permissions_changed', (d) => { if (d && d.permissions) { PV.granted = d.permissions; checkPermissions(true); } });
    O2.on('reader.toolbar_item_clicked', onToolbar);
    O2.on('reader.context_menu_item_clicked', onContextMenu);
    O2.on('plugin.page_opened', onPageOpened);
    O2.on('app.command', onCommand);
    O2.on('library.providerBook.openRequested', (ev) => { PV.tryCall('plugin.openSelf', {}); Fs.openProviderBook(ev); });   // 5.7.0: לעבור ממסך הספרייה לתוסף
    O2.on('plugin.resumed', () => { if (sidebarTab.current === 'files') Fs.refreshOpenBooks(); if (PV.bridge && PV.bridge.checkInbox) PV.bridge.checkInbox(); });
    if (PV.bridge && PV.bridge.startInbox) setTimeout(() => PV.bridge.startInbox(), 800);   // 5.8.0: "פתח באמצעות" של Windows
    // גיבוי: אם ה-boot כבר עבר לפני שהסקריפט נרשם
    setTimeout(() => { if (!booted) PV.tryCall('app.getTheme', {}).then((t) => boot({ theme: t })); }, 1500);
  } else {
    // מחוץ לאוצריא (פיתוח/תצוגה מקדימה)
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) document.body.classList.add('dark-mode');
    boot({});
  }
  updateNav();
})();

/* ── קיצורים בשלב הלכידה (עובדים גם כשהמיקוד במסמך), וידיות לשינוי רוחב החלוניות ── */
(function () {
  const $ = (id) => document.getElementById(id);
  // Ctrl+Shift+L — אזור מסומן, Ctrl+Shift+O — עמוד נוכחי. הפעולה (חילוץ מוטבע / OCR) לפי המצב שנבחר בתפריט
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey) return;
    const t = e.target, inField = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const c = e.code;
    if (inField || (c !== 'KeyL' && c !== 'KeyO') || !window.PV) return;
    if (!PV.viewer || !PV.viewer.isPaged || !PV.viewer.isPaged()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    PV.runOcrAction(c === 'KeyL' ? 'run-region' : 'run-page');
  }, true);

  // סרגל הכלים: חץ ההסתרה / Ctrl+Shift+K. מסך מלא: Ctrl+Shift+M (בשלב הלכידה, גם כשהמיקוד בשדה או במסמך)
  const tbBtn = $('btn-toolbar-toggle');
  function setToolbarHidden(on) {
    on = !!on;
    if (on && window.PV && PV.closePopovers) PV.closePopovers();
    document.body.classList.toggle('toolbar-hidden', on);
    if (!tbBtn) return;
    tbBtn.title = PV.t(on ? 'הצגת סרגל הכלים (Ctrl+Shift+K)' : 'הסתרת סרגל הכלים (Ctrl+Shift+K)');
    tbBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  const toggleToolbar = () => setToolbarHidden(!document.body.classList.contains('toolbar-hidden'));
  if (tbBtn) tbBtn.addEventListener('click', toggleToolbar);
  if (window.PV) PV.on('language', () => setToolbarHidden(document.body.classList.contains('toolbar-hidden')));
  window.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || !window.PV) return;
    if (e.code === 'KeyK') { e.preventDefault(); e.stopImmediatePropagation(); toggleToolbar(); }
    else if (e.code === 'KeyM') { e.preventDefault(); e.stopImmediatePropagation(); if (PV.tabs) PV.tabs.toggleFullscreen(); }
  }, true);

  function save(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* */ } }
  function load(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function mk(panelId, cssVar, isStart) {
    const panel = $(panelId); if (!panel) return;
    const key = 'pv-w-' + cssVar;
    const saved = parseInt(load(key), 10);
    if (saved > 0) document.documentElement.style.setProperty(cssVar, saved + 'px');
    const h = document.createElement('div');
    h.className = 'panel-resizer'; h.setAttribute('role', 'separator'); h.title = 'גרירה לשינוי הרוחב · לחיצה כפולה לאיפוס';
    panel.appendChild(h);
    h.addEventListener('dblclick', () => { document.documentElement.style.removeProperty(cssVar); save(key, 0); });
    h.addEventListener('pointerdown', (ev) => {
      ev.preventDefault(); h.setPointerCapture(ev.pointerId);
      const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
      const move = (m) => {
        const r = panel.getBoundingClientRect();
        const w = (isStart === rtl) ? r.right - m.clientX : m.clientX - r.left;
        const v = Math.round(Math.max(160, Math.min(w, window.innerWidth * 0.6)));
        document.documentElement.style.setProperty(cssVar, v + 'px'); save(key, v);
      };
      const up = () => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', up); };
      h.addEventListener('pointermove', move); h.addEventListener('pointerup', up);
    });
  }
  mk('sidebar', '--sidebar-width', true);
  mk('textpanel', '--panel-width', false);
})();

/* קישורי „מה חדש“ נפתחים בדפדפן */
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[data-url]'); if (!a) return;
  e.preventDefault();
  const url = a.getAttribute('data-url');
  if (PV.hasOtz()) PV.call('app.openUrl', { url }).catch(() => PV.toast(url, { long: true })); else window.open(url, '_blank');
});

/* #112 — אחרי עדכון גרסה: הודעה אחת על מה שהתחדש (הפירוט המלא — בכרטיס ״מה חדש״ בהגדרות) */
(function () {
  try {
    const k = 'pv_seen_version', prev = localStorage.getItem(k);
    localStorage.setItem(k, PV.version);
    if (!prev || prev === PV.version) return;
    const ul = document.querySelector('#whats-new ul');
    const items = ul ? [...ul.querySelectorAll('li')].slice(0, 3).map(li => '• ' + li.textContent.trim().slice(0, 160)).join('\n') : '';
    const msg = 'צופה PDF עודכן לגרסה ' + PV.version + (items ? ':\n' + items : '') + '\n(הפירוט המלא: הגדרות ← מה חדש)';
    setTimeout(() => { if (PV.hasOtz()) PV.call('ui.showMessage', { message: msg }).catch(() => PV.toast(msg, { long: true })); else PV.toast(msg, { long: true }); }, 1500);
  } catch (e) { /* localStorage חסום — מדלגים */ }
})();
