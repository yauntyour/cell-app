/* =====================================================================
   自绘右键菜单（#ctxmenu）+ 原生剪贴板事件
   ---------------------------------------------------------------------
   WebView2 自带的右键菜单（「返回 / 刷新 / 另存为 / 打印 …」）已在桌面
   壳里关掉（cell-app.cpp 的 native_menu_off）；这里用页面自己的浮层画
   一张样式统一的菜单：玻璃材质、图标 + 文字 + 快捷键，按右键位置给出
   常用的复制 / 剪切 / 粘贴 / 全选 / 复制代码块 / 链接 / 刷新。

   选中文本的 Ctrl+C / Ctrl+V 不走 Chromium 自己的剪贴板：WebView2 写出的
   内容不一定落进系统剪贴板（Win+V 里也没有），这里统一改走桌面壳的
   host_clipboard_write / host_clipboard_read（Win32 CF_UNICODETEXT）；
   纯浏览器里没有这两个绑定，保持浏览器原生行为。                       */

/* ---- 可编辑元素与选区 ---------------------------------------------- */
const TEXT_INPUT_TYPES = { text: 1, search: 1, url: 1, tel: 1, password: 1, email: 1, number: 1 };
function isTextInput(el) {
  return !!el && el.tagName === 'INPUT' && !!TEXT_INPUT_TYPES[(el.type || 'text').toLowerCase()];
}
function isTextControl(el) { return !!el && (el.tagName === 'TEXTAREA' || isTextInput(el)); }
function closestEditable(node) {
  let n = node && node.nodeType === 3 ? node.parentElement : node;
  while (n && n.nodeType === 1) {
    if (isTextControl(n)) return n;
    if (n.isContentEditable) return n;
    n = n.parentElement;
  }
  return null;
}
/* 可编辑控件自己的选区（右键菜单、剪切/复制/粘贴都用它） */
function editableSelection(ed) {
  if (!ed) return { text: '', range: null };
  if (isTextControl(ed)) {
    try {
      const a = ed.selectionStart, b = ed.selectionEnd;
      if (a != null && b != null && b > a)
        return { text: ed.value.slice(a, b), range: { start: a, end: b } };
      const at = a == null ? ed.value.length : a;
      return { text: '', range: { start: at, end: b == null ? at : b } };
    } catch (e) { return { text: '', range: null }; }
  }
  const sel = window.getSelection ? window.getSelection() : null;
  const text = sel ? sel.toString() : '';
  let range = null;
  if (sel && sel.rangeCount) { try { range = sel.getRangeAt(0).cloneRange(); } catch (e) {} }
  return { text: text, range: range };
}
function pageSelection() {
  const sel = window.getSelection ? window.getSelection() : null;
  return { text: sel ? sel.toString() : '', range: null };
}
function dispatchInputEvent(el) {
  try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
}
/* 把文本插到可编辑控件的选区处：优先 execCommand('insertText')，保留撤销栈
   与框架/页面的 input 监听；失败再退回 setRangeText。 */
function insertIntoEditable(ed, text, range) {
  if (!ed || !text) return false;
  text = String(text);
  if (isTextControl(ed)) {
    if (ed.disabled || ed.readOnly) return false;
    ed.focus();
    let a = ed.selectionStart, b = ed.selectionEnd;
    if (range && typeof range.start === 'number' && typeof range.end === 'number') {
      a = Math.max(0, Math.min(range.start, ed.value.length));
      b = Math.max(0, Math.min(range.end, ed.value.length));
      try { ed.setSelectionRange(a, b); } catch (e) {}
    }
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    if (!ok) {
      const s = a == null ? ed.value.length : a, e = b == null ? s : b;
      try {
        if (typeof ed.setRangeText === 'function') { ed.setRangeText(text, s, e, 'end'); dispatchInputEvent(ed); ok = true; }
        else { ed.value = ed.value.slice(0, s) + text + ed.value.slice(e); dispatchInputEvent(ed); ok = true; }
      } catch (err) {}
    }
    return ok;
  }
  if (ed.isContentEditable) {
    ed.focus();
    if (range && typeof range.cloneRange === 'function') {
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    }
    try { document.execCommand('insertText', false, text); return true; } catch (e) { return false; }
  }
  return false;
}
function deleteEditableSelection(ed) {
  if (!ed) return;
  if (isTextControl(ed)) {
    if (ed.disabled || ed.readOnly) return;
    ed.focus();
    let ok = false;
    try { ok = document.execCommand('delete'); } catch (e) { ok = false; }
    if (!ok) {
      try {
        const a = ed.selectionStart, b = ed.selectionEnd;
        if (a != null && b > a) { ed.setRangeText('', a, b, 'end'); dispatchInputEvent(ed); }
      } catch (e) {}
    }
    return;
  }
  if (ed.isContentEditable) {
    ed.focus();
    try { document.execCommand('delete'); } catch (e) {}
  }
}

/* ---- 剪贴板事件：选中文本的 Ctrl+C / Ctrl+X / Ctrl+V ---------------- */
/* copy 事件的 target 可能是选区起点元素，也可能是仍然持有焦点的控件：
   控件里有选区就用控件选区，否则用页面选区。 */
function clipboardPick(target) {
  const ed = closestEditable(target);
  if (ed) {
    const s = editableSelection(ed);
    if (s.text) return { text: s.text, editable: ed };
    const ps = pageSelection();
    if (ps.text) return { text: ps.text, editable: null };
    return { text: '', editable: ed };
  }
  const ps = pageSelection();
  return { text: ps.text, editable: null };
}
document.addEventListener('copy', ev => {
  if (typeof window.host_clipboard_write !== 'function') return;
  const pick = clipboardPick(ev.target);
  if (!pick.text) return;
  try { if (ev.clipboardData) ev.clipboardData.setData('text/plain', pick.text); } catch (e) {}
  ev.preventDefault();
  writeClipboard(pick.text);
}, true);
document.addEventListener('cut', ev => {
  if (typeof window.host_clipboard_write !== 'function') return;
  const ed = closestEditable(ev.target);
  if (!ed) return;
  const s = editableSelection(ed);
  if (!s.text) return;
  try { if (ev.clipboardData) ev.clipboardData.setData('text/plain', s.text); } catch (e) {}
  ev.preventDefault();
  writeClipboard(s.text).then(ok => { if (ok) deleteEditableSelection(ed); });
}, true);
/* 粘贴：可控的文本框统一走原生读；剪贴板里有文件（截图 / 附件）时放行，
   交给输入卡自己的附件粘贴流程。终端 .ct-ime 自己处理粘贴，不在这里拦。 */
document.addEventListener('paste', ev => {
  if (typeof window.host_clipboard_read !== 'function') return;
  const ed = closestEditable(ev.target);
  if (!ed || ed.disabled || ed.readOnly) return;
  if (ev.target.closest && ev.target.closest('.ct-ime')) return;
  const dt = ev.clipboardData;
  if (!dt) return;
  if ((dt.files && dt.files.length) ||
      (dt.items && Array.from(dt.items).some(it => it.kind === 'file'))) return;
  ev.preventDefault();
  ev.stopPropagation();
  const fallback = dt.getData('text/plain') || dt.getData('text') || '';
  const saved = isTextControl(ed)
    ? { start: ed.selectionStart, end: ed.selectionEnd }
    : (function () {
        try { const sel = window.getSelection(); return sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null; }
        catch (e) { return null; }
      })();
  readClipboard().then(text => {
    const t = text || fallback;
    if (t) insertIntoEditable(ed, t, saved);
  });
}, true);

/* 键盘兜底：Ctrl+C / Ctrl+X 直接在 keydown 里落原生剪贴板，不依赖 WebView2
   是否派发 copy / cut 事件（桌面壳里 cut 事件不一定触发，原生默认剪切又会
   走 Chromium 自己的剪贴板、写不进系统剪贴板历史）。终端区域（.ct-root /
   .ct-ime）的 Ctrl+C 是 SIGINT、Ctrl+Shift+C/V 是终端复制粘贴，不在这里拦。 */
document.addEventListener('keydown', ev => {
  if (ev.defaultPrevented || ev.isComposing || ev.altKey) return;
  if (!(ev.ctrlKey || ev.metaKey) || ev.shiftKey) return;
  if (typeof window.host_clipboard_write !== 'function') return;
  const k = (ev.key || '').toLowerCase();
  if (k !== 'c' && k !== 'x') return;
  const target = ev.target && ev.target.nodeType === 1 ? ev.target : (ev.target && ev.target.parentElement);
  if (target && target.closest && target.closest('.ct-root, .ct-ime')) return;
  const pick = clipboardPick(target);
  if (!pick.text) return;
  if (k === 'c') {
    ev.preventDefault();
    writeClipboard(pick.text);
    return;
  }
  if (!pick.editable || pick.editable.disabled || pick.editable.readOnly) return;
  ev.preventDefault();
  writeClipboard(pick.text).then(ok => { if (ok) deleteEditableSelection(pick.editable); });
});

/* ---- 右键菜单本体 --------------------------------------------------- */
let ctxMenuState = null;

function ctxMenuClose(refocus) {
  const st = ctxMenuState;
  if (!st) return;
  ctxMenuState = null;
  const m = st.el;
  if (m) { m.style.display = 'none'; m.replaceChildren(); }
  document.removeEventListener('pointerdown', st.out, true);
  document.removeEventListener('keydown', st.key, true);
  window.removeEventListener('resize', st.resize);
  window.removeEventListener('blur', st.blur);
  if (refocus && st.prev && st.prev.isConnected && typeof st.prev.focus === 'function') {
    try { st.prev.focus({ preventScroll: true }); } catch (e) {}
  }
}

function ctxMenuOpen(items, x, y) {
  const m = $('#ctxmenu');
  if (!m) return;
  ctxMenuClose();
  const list = [];
  for (const it of items || []) {
    if (!it) continue;
    if (it.sep) { if (list.length && !list[list.length - 1].sep) list.push({ sep: true }); continue; }
    list.push(it);
  }
  while (list.length && list[list.length - 1].sep) list.pop();
  if (!list.length) return;

  m.replaceChildren();
  m.setAttribute('role', 'menu');
  m.setAttribute('aria-label', '右键菜单');
  for (const it of list) {
    if (it.sep) {
      const s = el('div', 'sep');
      s.setAttribute('role', 'separator');
      m.appendChild(s);
      continue;
    }
    const b = el('button', (it.danger ? 'danger' : '') + (it.disabled ? ' is-disabled' : ''));
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.tabIndex = -1;
    if (it.disabled) b.disabled = true;
    if (it.icon) b.appendChild(iconEl(it.icon, 'sm'));
    b.appendChild(el('span', 'mlabel', it.label || ''));
    if (it.kbd) b.appendChild(el('span', 'mkbd', it.kbd));
    b.onclick = ev => {
      ev.preventDefault();
      ev.stopPropagation();
      if (b.disabled) return;
      ctxMenuClose();
      try { if (it.run) it.run(); } catch (e) {}
    };
    m.appendChild(b);
  }

  const prev = document.activeElement;
  m.style.visibility = 'hidden';
  m.style.left = '0px';
  m.style.top = '0px';
  m.style.display = 'block';
  const w = m.offsetWidth, h = m.offsetHeight;
  const vw = window.innerWidth, vh = window.innerHeight;
  let left = x, top = y;
  if (left + w > vw - 8) left = x - w;
  if (top + h > vh - 8) top = y - h - 4;
  left = Math.max(8, Math.min(left, Math.max(8, vw - w - 8)));
  top = Math.max(8, Math.min(top, Math.max(8, vh - h - 8)));
  m.style.left = Math.round(left) + 'px';
  m.style.top = Math.round(top) + 'px';
  m.style.visibility = '';

  const out = ev => { if (!m.contains(ev.target)) ctxMenuClose(); };
  const key = ev => {
    const bs = Array.from(m.querySelectorAll('button:not(:disabled)'));
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); ctxMenuClose(true); return; }
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp' || ev.key === 'Home' || ev.key === 'End') {
      if (!bs.length) return;
      ev.preventDefault(); ev.stopPropagation();
      const i = bs.indexOf(document.activeElement);
      let next = 0;
      if (ev.key === 'ArrowDown') next = i < 0 ? 0 : (i + 1) % bs.length;
      else if (ev.key === 'ArrowUp') next = i <= 0 ? bs.length - 1 : i - 1;
      else if (ev.key === 'End') next = bs.length - 1;
      bs[next].focus();
      return;
    }
    if (ev.key === 'Tab') { ev.preventDefault(); ctxMenuClose(true); }
  };
  const resize = () => ctxMenuClose();
  const blur = () => ctxMenuClose();
  document.addEventListener('pointerdown', out, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', resize);
  window.addEventListener('blur', blur);
  ctxMenuState = { el: m, out: out, key: key, resize: resize, blur: blur, prev: prev };
  const first = m.querySelector('button:not(:disabled)');
  if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
}

/* ---- 菜单项：按右键落点生成 ----------------------------------------- */
function ctxMenuTarget(ev) {
  let t = ev.target;
  if (t && t.nodeType === 3) t = t.parentElement;
  return t && t.nodeType === 1 ? t : null;
}
function ctxCopyWithToast(text, okMsg) {
  text = String(text == null ? '' : text);
  if (!text) return;
  writeClipboard(text).then(ok => toast(ok ? (okMsg || '已复制') : '复制失败', ok ? 'ok' : 'bad', 1200));
}
function ctxOpenLink(href) {
  if (!href) return;
  if (typeof openReleasePage === 'function') { openReleasePage(href); return; }
  window.open(href, '_blank', 'noopener');
}
function ctxSelectAll(target) {
  const ed = closestEditable(target);
  if (ed) {
    ed.focus();
    if (isTextControl(ed)) { try { ed.select(); } catch (e) {} return; }
    try {
      const r = document.createRange();
      r.selectNodeContents(ed);
      const s = window.getSelection();
      if (s) { s.removeAllRanges(); s.addRange(r); }
    } catch (e) {}
    return;
  }
  const block = target && target.closest ? target.closest('.msg, .prose, .modalbox, .dockbody') : null;
  try {
    const r = document.createRange();
    r.selectNodeContents(block || document.body);
    const s = window.getSelection();
    if (s) { s.removeAllRanges(); s.addRange(r); }
  } catch (e) {}
}
function ctxSearchText(text) {
  const q = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!q || typeof openSearch !== 'function') return;
  openSearch();
  const inp = $('#searchInput');
  if (inp) {
    inp.value = q;
    if (typeof runSearch === 'function') runSearch(q);
    inp.focus();
  }
}
function buildContextMenu(ev) {
  const target = ctxMenuTarget(ev);
  if (!target) return null;
  const items = [];
  const add = it => items.push(it);
  const ed = closestEditable(target);

  if (ed) {
    const ro = !!ed.readOnly || !!ed.disabled;
    const s = editableSelection(ed);
    if (!ro && s.text) add({ icon: 'cut', label: '剪切', kbd: 'Ctrl+X', run: () => {
      writeClipboard(s.text).then(ok => { if (ok) deleteEditableSelection(ed); else toast('剪切失败', 'bad', 1400); });
    } });
    add({ icon: 'copy', label: '复制', kbd: 'Ctrl+C', disabled: !s.text,
      run: () => ctxCopyWithToast(s.text) });
    add({ icon: 'paste', label: '粘贴', kbd: 'Ctrl+V', disabled: ro, run: () => {
      readClipboard().then(t => {
        if (!t) { toast('剪贴板里没有文本', 'info', 1400); return; }
        insertIntoEditable(ed, t, s.range);
      });
    } });
    add({ sep: true });
    add({ icon: 'selectAll', label: '全选', kbd: 'Ctrl+A', run: () => ctxSelectAll(ed) });
    return items;
  }

  // 终端：复制选区 / 粘贴（都走桌面壳原生剪贴板，Ctrl+Shift+C/V 之外的右键入口）
  const termEl = target.closest ? target.closest('.ct-root') : null;
  const termView = termEl && window.CellTerm && CellTerm.viewOf ? CellTerm.viewOf(termEl) : null;
  if (termView && typeof CellTerm.pasteText === 'function') {
    const sel = pageSelection();
    if (sel.text) add({ icon: 'copy', label: '复制', kbd: 'Ctrl+Shift+C', run: () => ctxCopyWithToast(sel.text, '已复制选中内容') });
    add({ icon: 'paste', label: '粘贴', kbd: 'Ctrl+Shift+V', run: () => {
      readClipboard().then(t => {
        if (!t) { toast('剪贴板里没有文本', 'info', 1400); return; }
        CellTerm.pasteText(termView, t);
        CellTerm.focus(termView);
      });
    } });
    return items;
  }

  const sel = pageSelection();
  const text = sel.text;
  const link = target.closest ? target.closest('a[href]') : null;
  const href = link ? (link.href || link.getAttribute('href') || '') : '';
  const code = target.closest ? target.closest('pre.code, .codeblock pre, .modal-pre') : null;

  if (text) add({ icon: 'copy', label: '复制', kbd: 'Ctrl+C', run: () => ctxCopyWithToast(text) });
  if (href && !/^javascript:/i.test(href)) {
    add({ icon: 'external', label: '打开链接', run: () => ctxOpenLink(href) });
    add({ icon: 'link', label: '复制链接地址', run: () => ctxCopyWithToast(href, '已复制链接') });
  }
  if (code) add({ icon: 'code', label: '复制代码块', run: () => ctxCopyWithToast(code.textContent || '', '已复制代码') });
  if (text && text.length <= 300) add({ icon: 'search', label: '在会话中搜索选中文本', run: () => ctxSearchText(text) });
  if (items.length) add({ sep: true });
  add({ icon: 'selectAll', label: '全选', kbd: 'Ctrl+A', run: () => ctxSelectAll(target) });
  add({ icon: 'refresh', label: '刷新页面', kbd: 'Ctrl+R', run: () => location.reload() });
  return items;
}

document.addEventListener('contextmenu', ev => {
  if (ev.defaultPrevented) return; // 页签等自己有右键菜单的组件优先
  const target = ctxMenuTarget(ev);
  if (!target) return;
  if (ctxMenuState && ctxMenuState.el && ctxMenuState.el.contains(target)) { ev.preventDefault(); return; }
  const items = buildContextMenu(ev);
  if (!items || !items.length) return;
  ev.preventDefault();
  let x = ev.clientX, y = ev.clientY;
  if (!x && !y) { // 键盘菜单键 / Shift+F10：贴在元素下沿弹出
    const r = target.getBoundingClientRect();
    x = r.left + 8;
    y = Math.min(r.bottom + 4, window.innerHeight - 16);
  }
  ctxMenuOpen(items, x, y);
});
