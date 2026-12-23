/* ==== 后台任务（exec background=true 挂起的进程）====================
   引擎把 `exec(background=true)` 的命令挂到它自己的一条线程上（不是工具
   线程池的槽位），注册表在 cell::bg 里 —— CLI 的 /tasks 和这个浮层读的是
   同一份数据。数据通路：

     · 打开浮层 / 启动时：tasks.list（全量快照）
     · 任务开始或结束：后端推 tasks 事件（同样带全量列表，见 onTasksEvent）
     · 终止：tasks.kill；看输出：tasks.output（事件里也带一小段 tail）

   入口是**每个会话顶栏自己的 chip**（.ch-tasks，摆在「本会话用量」左边）：
   后台任务本来就属于某个会话，数字只算这个页签可见的数量。浮层按状态/
   归属**分区收纳** —— 进行中（本会话运行中，默认展开）、已完成（本会话
   已结束，收起）、同 cwd 其他会话（同一工作区目录下别的会话的任务，收起，
   内部再按会话分小组）；其余 cwd 的任务不在这张卡片里。
   外壳仍与「用量」浮层共用（.usage-pop / .up-head / .up-body）。
   运行中任务的耗时在本地按「收到列表的时刻 + 已跑时长」推算，不必每秒
   去问后端。                                                            */

const TASK_TAIL_BYTES = 4096;   // 行内预览取多少字节的输出尾巴

function tasksAll() { return Array.isArray(S.tasks) ? S.tasks : []; }

/* FlowLink 工作区：后台进程跑在对端，列表也来自对端（t.remote.tasks）。
   页签自己带一份快照，切页签就是切机器，不会把两台机器的进程混在一起。 */
function tasksOfTab(t) {
  if (!t) return [];
  if (t.remote) return Array.isArray(t.remote.tasks) ? t.remote.tasks : [];
  return tasksAll();
}
/* 收到列表的时刻：运行中任务的耗时从这一刻往后推算 */
function tasksNow() {
  const t = S.tabs.get(S.active);
  return (t && t.remote && t.remote.tasksAt) ? t.remote.tasksAt : S.tasksAt;
}
/* 任务相关的命令：远程页签落到对端，本机页签走本机 */
function tasksCall(name, args) {
  const t = S.tabs.get(S.active);
  if (t && t.remote && typeof flRemoteCall === 'function')
    return flRemoteCall(t, name, args || {}, { allowWatch: name !== 'tasks.kill' });
  return api(name, args || {});
}

/* 已跑时长：引擎给的是收到列表那一刻的秒数，运行中的任务要加上之后流逝的时间 */
function taskElapsed(t) {
  const base = Number(t && t.elapsed) || 0;
  if (!t || !t.running || !tasksNow()) return base;
  return base + Math.max(0, (Date.now() - tasksNow()) / 1000);
}
function taskDur(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  if (sec < 60) return sec + 's';
  if (sec < 3600) return Math.floor(sec / 60) + 'm' + String(sec % 60).padStart(2, '0') + 's';
  return Math.floor(sec / 3600) + 'h' + String(Math.floor((sec % 3600) / 60)).padStart(2, '0') + 'm';
}

/* ---- 分区作用域：本会话 / 同 cwd 其他会话 ---------------------------
   任务注册表是进程级的（所有工作区、所有会话共用同一份 tasks.list），
   所以列表里混着别的目录、别的会话的进程。这里按当前页签归拢成三区：
   ownRun（本会话运行中）、ownDone（本会话已结束）、other*（工作区目录
   相同但会话不同的任务，按会话再分小组）。                             */
function taskNormDir(p) {
  return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}
function taskSessionMap(t) {
  const out = new Map();
  let list = [];
  if (t && t.remote) {
    if (typeof flSessions === 'function') list = flSessions(t.remote.cell, t.remote.cwd) || [];
  } else {
    list = S.sessions || [];
  }
  for (const s of list) if (s && s.id) out.set(s.id, s);
  return out;
}
function taskScopeFor(ws) {
  const t = S.tabs.get(ws || S.active);
  const remote = !!(t && t.remote);
  const cwd = remote ? ((t.remote && t.remote.cwd) || '') : cwdOf(ws || S.active);
  const cur = remote ? ((t.remote && t.remote.session) || '') : ((t && t.session) || '');
  const raw = tasksOfTab(t);
  const byId = taskSessionMap(t);
  const cwdN = taskNormDir(cwd);
  const ownRun = [], ownDone = [], otherRun = [], otherDone = [];
  const otherGroups = new Map();
  for (const task of raw) {
    if (!task) continue;
    const sid = task.session || '';
    if (sid === cur) {
      (task.running ? ownRun : ownDone).push(task);
      continue;
    }
    // 同 cwd 其他会话：会话表里有它且目录一致；会话不在表里时退回比较任务 wd
    let same = false;
    const s = byId.get(sid);
    if (s) same = taskNormDir(s.cwd || (remote ? cwd : cwdOf(s.ws)) || '') === cwdN;
    else if (task.wd) same = taskNormDir(task.wd) === cwdN;
    if (!same || !cwdN) continue;
    if (!otherGroups.has(sid)) otherGroups.set(sid, []);
    otherGroups.get(sid).push(task);
    (task.running ? otherRun : otherDone).push(task);
  }
  return {
    cur: cur, cwd: cwd,
    ownRun: ownRun, ownDone: ownDone, otherRun: otherRun, otherDone: otherDone,
    otherGroups: otherGroups,
    runCount: ownRun.length + otherRun.length,
    total: ownRun.length + ownDone.length + otherRun.length + otherDone.length,
  };
}
/* 当前页签这张卡片里能看到的全部任务（耗时刷新 / 输出刷新都按它找行） */
function tasksVisibleFor(ws) {
  const sc = taskScopeFor(ws);
  const out = sc.ownRun.concat(sc.ownDone);
  for (const arr of sc.otherGroups.values()) out.push.apply(out, arr);
  return out;
}
function tasksVisible() { return tasksVisibleFor(S.active); }
function taskCountText(items) {
  const run = items.filter(t => t && t.running).length;
  return run && run < items.length ? run + ' 运行 / ' + items.length : String(items.length);
}
function ensureChatTasksBtn(head) {
  let b = head.querySelector('.ch-tasks');
  if (b) return b;
  b = el('button', 'ch-tasks');
  b.type = 'button';
  b.setAttribute('aria-haspopup', 'dialog');
  b.setAttribute('aria-expanded', 'false');
  b.appendChild(iconEl('squareTerminal', 'sm'));
  b.appendChild(el('span', 'chu-val', '—'));
  b.onclick = ev => { ev.stopPropagation(); toggleTasksPop(); };
  const usage = head.querySelector('.ch-usage');
  if (usage) usage.insertAdjacentElement('beforebegin', b);
  else head.appendChild(b);
  return b;
}
function paintChatTasks(ws) {
  const head = $('#chathead-' + cssId(ws));
  if (!head) return;
  const b = head.querySelector('.ch-tasks');
  if (!b) return;
  const sc = taskScopeFor(ws);
  const val = $('.chu-val', b);
  b.classList.toggle('has-val', sc.total > 0);
  b.classList.toggle('run', sc.runCount > 0);
  b.classList.toggle('on', !!S.tasksOpen);
  b.setAttribute('aria-expanded', S.tasksOpen ? 'true' : 'false');
  if (val) val.textContent = sc.runCount ? String(sc.runCount) : '—';
  b.title = sc.runCount
    ? '后台任务 · ' + sc.runCount + ' 个在运行（点击展开）'
    : (sc.total ? '后台任务 · ' + sc.total + ' 个已结束（点击展开）' : '后台任务（点击展开）');
}
/* chip 的显示口径变了（任务增删、切会话）就整体刷一遍 */
function paintTasksChip() {
  for (const ws of S.tabOrder || []) paintChatTasks(ws);
}

/* 后端推来的列表：任务开始/结束都会来一条（见 app_core::start_task_watcher） */
function onTasksEvent(e) {
  S.tasks = Array.isArray(e && e.tasks) ? e.tasks : [];
  S.tasksAt = Date.now();
  paintTasksChip();
  if (S.tasksOpen) paintTasksPop();
}

/* 拉一次全量快照（启动时给 chip 一个数，浮层里的「刷新」也走这里） */
async function refreshTasks(force) {
  const t = S.tabs.get(S.active);
  // 远程页签：进程在对端，列表也只能问对端
  if (t && t.remote) {
    if (typeof flRefreshRemoteTasks === 'function') {
      await flRefreshRemoteTasks(t);
      paintTasksChip();
      if (S.tasksOpen) paintTasksPop();
    }
    return;
  }
  if (!S.tasks.length && !force && S.tasksAt) return; // 事件已给过，别重复问
  const out = await cmd('tasks.list', {});
  if (!out || out.ok === false) return;
  S.tasks = Array.isArray(out.tasks) ? out.tasks : [];
  S.tasksAt = Date.now();
  paintTasksChip();
  if (S.tasksOpen) paintTasksPop();
}

/* ---- 浮层 ---------------------------------------------------------- */
let tasksPop = null;
let tasksTick = 0;   // 运行中任务的耗时刷新定时器

function closeTasksPop() {
  if (tasksTick) { clearInterval(tasksTick); tasksTick = 0; }
  if (!tasksPop) return;
  tasksPop.el.remove();
  document.removeEventListener('pointerdown', tasksPop.out, true);
  document.removeEventListener('keydown', tasksPop.key, true);
  window.removeEventListener('resize', tasksPop.resize);
  tasksPop = null;
  S.tasksOpen = false;
  paintTasksChip();
}
function tasksPopPlace(pop, anchor) {
  // 入口在会话顶栏：浮层从 chip 下缘往下铺，右缘对齐（顶栏右侧没有多余空间）
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  pop.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, innerHeight - h - 8);
  pop.style.top = top + 'px';
}
/* chip 所在位置：当前标签页的会话顶栏；没有（空态 / 演示）就退回标题栏 */
function tasksPopAnchor() {
  const head = S.active ? $('#chathead-' + cssId(S.active)) : null;
  const b = head && head.querySelector('.ch-tasks');
  return b || $('#btnTopSearch') || $('#titlebar');
}
function openTasksPop(force) {
  if (tasksPop) { if (force) refreshTasks(true); return; }
  const anchor = tasksPopAnchor();
  if (!anchor) return;
  const pop = el('div', 'usage-pop task-pop');
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', '后台任务');
  const head = el('div', 'up-head');
  head.appendChild(el('span', 'up-title', '后台任务'));
  head.appendChild(el('span', 'up-sub', ''));
  head.appendChild(el('span', 'grow'));
  const bRefresh = el('button', 'icon-btn sm');
  bRefresh.type = 'button';
  bRefresh.title = '刷新列表';
  bRefresh.setAttribute('aria-label', '刷新列表');
  bRefresh.appendChild(iconEl('refresh', 'sm'));
  bRefresh.onclick = () => refreshTasks(true);
  head.appendChild(bRefresh);
  const bClose = el('button', 'icon-btn sm');
  bClose.type = 'button';
  bClose.title = '收起 (Esc)';
  bClose.setAttribute('aria-label', '收起');
  bClose.appendChild(iconEl('x', 'sm'));
  bClose.onclick = () => closeTasksPop();
  head.appendChild(bClose);
  pop.appendChild(head);
  pop.appendChild(el('div', 'up-body'));
  document.body.appendChild(pop);

  const out = ev => { if (!pop.contains(ev.target) && !anchor.contains(ev.target)) closeTasksPop(); };
  const key = ev => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();   // 别让全局 Esc 顺手把右侧面板也关掉
    closeTasksPop();
  };
  const resize = () => { if (tasksPop) tasksPopPlace(pop, anchor); };
  document.addEventListener('pointerdown', out, true);
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', resize);
  tasksPop = { el: pop, anchor: anchor, out: out, key: key, resize: resize };
  S.tasksOpen = true;
  // 每次打开默认只展开「进行中」；没有在跑的进程时展开「已完成」，其余收起
  const sc0 = taskScopeFor(S.active);
  const secs = [];
  if (sc0.ownRun.length) secs.push('sec:run');
  if (sc0.ownDone.length && !sc0.ownRun.length) secs.push('sec:done');
  if (!sc0.ownRun.length && !sc0.ownDone.length && (sc0.otherRun.length + sc0.otherDone.length)) secs.push('sec:other');
  S.tasksOpenGroups = new Set(secs);
  paintTasksChip();
  paintTasksPop();
  refreshTasks(true);
  // 每秒：先只走耗时（不重建 DOM，展开的输出和滚动位置都保得住），展开中的
  // 运行任务顺带拉一次最新输出（就是用户在看的那一条，值得这一趟）
  tasksTick = setInterval(tickTasks, 1000);
}
function toggleTasksPop() { S.tasksOpen ? closeTasksPop() : openTasksPop(true); }

/* 每秒的轻量刷新：只改文本，不重建列表（按 id 对行，分组后 DOM 顺序≠列表顺序） */
function tickTasks() {
  if (!tasksPop) return;
  const list = tasksVisible();
  const items = tasksPop.el.querySelectorAll('.task-item');
  for (const node of items) {
    const t = list.find(x => x.id === node.dataset.id);
    if (!t) { paintTasksPop(); return; } // 任务被回收了，整块重画
    const d = node.querySelector('.tk-dur');
    if (d) d.textContent = taskDur(taskElapsed(t));
  }
  const shown = list.find(t => t.id === S.tasksShown);
  if (shown && shown.running) refreshTaskOutput(shown.id);
}

/* 拉一条任务的输出尾巴写进已展开的 <pre>（不重建 DOM）。
   走裸 api 而不是 cmd：这是每秒一次的后台刷新，失败不该弹 toast。 */
let tasksOutBusy = false;
async function refreshTaskOutput(id) {
  if (tasksOutBusy || !tasksPop) return;
  tasksOutBusy = true;
  try {
    const out = await tasksCall('tasks.output', { id: id });
    if (!out || !out.ok || typeof out.text !== 'string' || S.tasksShown !== id) return;
    const pre = tasksPop && tasksPop.el.querySelector('.task-out[data-id="' + id + '"] .task-pre');
    if (pre) pre.textContent = out.text;
  } catch (e) {
    /* 任务刚被回收 / 连接抖动：保持上一次的内容 */
  } finally {
    tasksOutBusy = false;
  }
}

/* 会话名：优先用会话标题（侧栏里显示的那条），否则短 id */
function taskSessionLabel(sid) {
  if (!sid) return '未归属会话';
  const at = S.tabs.get(S.active);
  if (at && at.remote && typeof flSessions === 'function') {
    // 远程页签：标题在对端，本地 S.sessions 里没有这条会话
    const s = flSessions(at.remote.cell, at.remote.cwd).find(x => x.id === sid);
    if (s && s.title) return s.title;
  }
  const s = (S.sessions || []).find(x => x.id === sid);
  return (s && s.title) || shortId(sid);
}
function paintTasksPop() {
  if (!tasksPop) return;
  const sc = taskScopeFor(S.active);
  const sub = tasksPop.el.querySelector('.up-sub');
  if (sub) sub.textContent = sc.total ? (sc.runCount + ' 运行 / ' + sc.total + ' 共') : '';
  const body = tasksPop.el.querySelector('.up-body');
  if (!body) return;
  body.textContent = '';
  if (!sc.total) {
    const empty = el('div', 'up-empty');
    empty.appendChild(el('div', null, '还没有后台任务'));
    empty.appendChild(el('div', 'tk-hint',
      '让 agent 用 exec(background=true) 起一个进程（开发服务器、watcher、长构建…），它会在自己的线程上跑，不占工具线程池，也不挡当前回合。'));
    body.appendChild(empty);
  } else {
    // 三个分区：进行中（本会话）/ 已完成（本会话）/ 同 cwd 其他会话
    if (sc.ownRun.length) body.appendChild(taskSection('sec:run', '进行中', sc.ownRun, 'run'));
    if (sc.ownDone.length) body.appendChild(taskSection('sec:done', '已完成', sc.ownDone, 'done'));
    if (sc.otherRun.length + sc.otherDone.length) body.appendChild(taskOtherSection(sc));
  }
  tasksPopPlace(tasksPop.el, tasksPop.anchor); // 内容高度变了，重新贴边
}

/* 分区标题行（折叠开关 + 分区名 + 计数），展开后才是任务行 */
function taskSectionHead(key, label, countText, title) {
  const open = S.tasksOpenGroups.has(key);
  const head = el('button', 'tk-ghead tk-sechead');
  head.type = 'button';
  head.setAttribute('aria-expanded', open ? 'true' : 'false');
  head.appendChild(iconEl('chevronRight', 'sm'));
  head.appendChild(el('span', 'tk-gname', label));
  head.appendChild(el('span', 'tk-gcnt', countText));
  head.title = title || (label + ' —— 点击' + (open ? '收起' : '展开'));
  head.onclick = () => {
    if (S.tasksOpenGroups.has(key)) S.tasksOpenGroups.delete(key);
    else S.tasksOpenGroups.add(key);
    paintTasksPop();
  };
  return { head: head, open: open };
}
function taskSection(key, label, items, kind) {
  const sh = taskSectionHead(key, label, taskCountText(items));
  const g = el('div', 'tk-group tk-sec ' + (kind || '') + (sh.open ? ' open' : ''));
  g.appendChild(sh.head);
  if (sh.open) {
    const box = el('div', 'tk-gitems');
    for (const t of items) box.appendChild(taskRow(t));
    g.appendChild(box);
  }
  return g;
}
/* 同 cwd 其他会话：先按会话分小组（会话标题 + 计数），再列该会话的任务 */
function taskOtherSection(sc) {
  const key = 'sec:other';
  const all = sc.otherRun.concat(sc.otherDone);
  const sh = taskSectionHead(key, '同 cwd 其他会话', taskCountText(all),
    (sc.cwd || '') + ' —— 点击' + (S.tasksOpenGroups.has(key) ? '收起' : '展开'));
  const g = el('div', 'tk-group tk-sec other' + (sh.open ? ' open' : ''));
  g.appendChild(sh.head);
  if (sh.open) {
    const box = el('div', 'tk-gitems');
    const groups = Array.from(sc.otherGroups.entries()).sort((a, b) => {
      const ar = a[1].some(t => t && t.running) ? 0 : 1;
      const br = b[1].some(t => t && t.running) ? 0 : 1;
      return ar - br;
    });
    for (const [sid, arr] of groups) {
      const sub = el('div', 'tk-subgroup');
      const sh2 = el('div', 'tk-subhead');
      sh2.appendChild(el('span', 'tk-subname trunc', taskSessionLabel(sid)));
      sh2.appendChild(el('span', 'tk-gcnt', taskCountText(arr)));
      if (sid) sh2.title = sid;
      sub.appendChild(sh2);
      for (const t of arr) sub.appendChild(taskRow(t));
      box.appendChild(sub);
    }
    g.appendChild(box);
  }
  return g;
}

function taskRow(t) {
  // 用户从面板终止的任务既不是「成功」也不是「失败」：标成「已终止」
  const killed = !t.running && !!t.killed;
  const failed = !t.running && !killed && t.exit != null && t.exit !== 0;
  const row = el('div', 'task-row' + (t.running ? ' run' : '') + (failed ? ' bad' : '') + (killed ? ' killed' : ''));
  const dot = el('span', 'tk-dot');
  row.appendChild(dot);
  row.appendChild(el('span', 'tk-id', t.id || '?'));
  const cmd = el('span', 'tk-cmd', t.cmd || '');
  cmd.title = (t.cmd || '') + (t.wd ? '\nwd: ' + t.wd : '') + (t.tid ? '\nthread: ' + t.tid : '');
  row.appendChild(cmd);
  row.appendChild(el('span', 'tk-dur', taskDur(taskElapsed(t))));

  // 结束的任务把退出码放在耗时后面（用户终止的写「已终止」），运行中的留空
  if (!t.running) row.appendChild(el('span', 'tk-exit' + (failed ? ' bad' : '') + (killed ? ' killed' : ''),
    killed ? '已终止' : 'exit ' + (t.exit == null ? '?' : t.exit)));

  const bOut = el('button', 'icon-btn sm tk-btn');
  bOut.type = 'button';
  bOut.title = '查看输出';
  bOut.setAttribute('aria-label', '查看输出');
  bOut.appendChild(iconEl('chevronDown', 'sm'));
  row.appendChild(bOut);

  if (t.running) {
    const bKill = el('button', 'icon-btn sm tk-btn tk-kill');
    bKill.type = 'button';
    bKill.title = '终止（整棵进程树）';
    bKill.setAttribute('aria-label', '终止');
    bKill.appendChild(iconEl('stop', 'sm'));
    bKill.onclick = async ev => {
      ev.stopPropagation();
      bKill.disabled = true;
      const out = await tasksCall('tasks.kill', { id: t.id });
      const at = S.tabs.get(S.active);
      if (out && out.tasks) {
        if (at && at.remote) { at.remote.tasks = out.tasks; at.remote.tasksAt = Date.now(); }
        else { S.tasks = out.tasks; S.tasksAt = Date.now(); }
        paintTasksChip();
      }
      if (out && out.message) toast(out.message, out.ok === false ? 'bad' : 'ok');
      paintTasksPop();
    };
    row.appendChild(bKill);
  }

  const wrap = el('div', 'task-item');
  wrap.dataset.id = t.id;
  wrap.appendChild(row);

  // 展开的输出：先显示事件里带的 tail，再问一次 tasks.output 拿最新的
  const outBox = el('div', 'task-out');
  outBox.dataset.id = t.id;
  outBox.style.display = 'none';
  const pre = el('pre', 'task-pre');
  pre.textContent = t.tail || '（还没有输出）';
  outBox.appendChild(pre);
  wrap.appendChild(outBox);
  const expanded = S.tasksShown === t.id;
  if (expanded) { outBox.style.display = ''; bOut.classList.add('open'); }

  bOut.onclick = async () => {
    const open = outBox.style.display === 'none';
    outBox.style.display = open ? '' : 'none';
    bOut.classList.toggle('open', open);
    S.tasksShown = open ? t.id : null;
    if (!open) return;
    await refreshTaskOutput(t.id);
    if (tasksPop) tasksPopPlace(tasksPop.el, tasksPop.anchor);
  };
  return wrap;
}
