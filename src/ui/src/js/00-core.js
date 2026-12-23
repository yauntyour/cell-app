'use strict';
/* =====================================================================
   cell WebUI 前端 —— 纯 vanilla JS
   分节：A 常量/i18n · B 工具函数 · C 主题 · D 传输层 · E 状态仓库
        F 渲染——侧栏/标签/聊天/工具卡 · G Teamwork · H 通知流
        I 输入栏/斜杠 · J 设置页 · K 审批/浮窗/提示 · L mock · M boot
   ===================================================================== */

/* ---------- A. 常量与文案 ------------------------------------------ */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

// 传输基址：相对路径（同源）；file:// 或 ?mock=1 走演示模式
const MOCK = location.protocol === 'file:' || /[?&]mock=1\b/.test(location.search);

// 名字必须与 cell.cpp 的 settings::parse_think_level 一致
// （off|low|med|high|max 或 0..4）；旧名 minimal/medium 仍可在输入框里识别。
const THINK_LEVELS = [
  { v: 0, name: 'off', desc: '不推理，最快' },
  { v: 1, name: 'low', desc: '低强度推理' },
  { v: 2, name: 'med', desc: '中等强度' },
  { v: 3, name: 'high', desc: '高强度' },
  { v: 4, name: 'max', desc: '最高强度，最慢' },
];
const SANDBOX_MODES = [
  { v: 'read-only', desc: '只读：禁止任何写入/执行' },
  { v: 'edit-only', desc: '仅编辑：允许改文件，禁止执行命令' },
  { v: 'full-access', desc: '完全访问：可读写并执行命令' },
];
const TOPIC_ZH = { worker: '子代理', compact: '压缩', review: '评审', stage: '阶段', gate: '关卡', job: '任务' };

// 斜杠指令集
const COMMANDS = [
  { name: '/new', usage: '/new', desc: '为当前工作区新建一条会话', run: () => cmd('session.new', { ws: S.active }) },
  { name: '/clear', usage: '/clear', desc: '清空当前会话上下文（会中断正在进行的回合，需确认）', run: () => clearSession(S.active) },
  { name: '/session', usage: '/session [id]', desc: '切换当前工作区的会话', ctx: 'sessions' },
  { name: '/model', usage: '/model [name|fetch]', desc: '查看/切换模型，或拉取模型列表', ctx: 'models' },
  { name: '/balance', usage: '/balance', desc: '查询当前供应商的账户余额（三种 API 风格通用）', run: () => showBalance() },
  { name: '/provider', usage: '/provider [name]', desc: '切换供应商', ctx: 'providers' },
  { name: '/think', usage: '/think <level>', desc: '设置思考级别 0-4', ctx: 'think' },
  { name: '/tools', usage: '/tools <on|off>', desc: '开关工具调用', ctx: 'onoff' },
  { name: '/sandbox', usage: '/sandbox <mode>', desc: '设置沙箱模式', ctx: 'sandbox' },
  { name: '/autoallow', usage: '/autoallow <on|off>', desc: '自动放行（仅完全访问）', ctx: 'onoff' },
  { name: '/compact', usage: '/compact [auto on|off]', desc: '立即压缩当前上下文（对齐 CLI）；auto on|off 开关自动压缩', ctx: 'compact' },
  { name: '/skills', usage: '/skills', desc: '列出可用技能（.cell/skills）', run: t => listSkills(t) },
  { name: '/skill', usage: '/skill <name>', desc: '把技能正文注入当前会话（对齐 CLI）', ctx: 'skills' },
  { name: '/usages', usage: '/usages', desc: '展开左侧栏的用量统计（总览 / 按模型 / 按工作区）', run: () => openUsagePop(true) },
  { name: '/stop', usage: '/stop', desc: '停止当前工作区正在跑的回合', run: t => cmd('stop', { ws: S.active }) },
  { name: '/teamwork', usage: '/teamwork [run|resume|stop] <id>', desc: '列出/运行/恢复团队任务', ctx: 'teamwork' },
  { name: '/notice', usage: '/notice', desc: '查看通知列表', run: () => { openDock('notices'); refreshNotices(S.active); } },
  { name: '/archive', usage: '/archive', desc: '查看当前会话的历史存档（右侧面板）', run: () => { openDock('archives'); refreshArchives(S.active, true); } },
  { name: '/workspace', usage: '/workspace [path]', desc: '切换或打开工作区', ctx: 'workspaces' },
  { name: '/theme', usage: '/theme [dark|light|名称]', desc: '切换外观（内置深色/浅色 + 第三方主题）', ctx: 'theme' },
  { name: '/link', usage: '/link [status|peers|pair|join CODE|approve CODE|transfers]', desc: '互联（FlowLink）：发现同网段的 cell、双向配对、共享会话、远程工作区', run: () => openFlowLinkPage() },
  { name: '/git', usage: '/git', desc: '打开 Git / Worktree 面板', run: () => openDock('git') },
  { name: '/worktree', usage: '/worktree', desc: '管理并行工作树（Git Worktree）', run: () => openDock('git') },
  { name: '/files', usage: '/files [path]', desc: '打开工作区文件面板；Ctrl+P 快速打开', run: () => openDock('files') },
  { name: '/terminal', usage: '/terminal', desc: '打开终端面板（在工作区运行命令）', run: () => openDock('terminal') },
  { name: '/save', usage: '/save', desc: '立即把当前会话写盘（对齐 CLI）', run: () => saveSession() },
  { name: '/export', usage: '/export [path] | /export saved <name> [path]', desc: '导出会话（或某个历史存档）为自包含 HTML（默认落到工作区目录）', ctx: 'export' },
  { name: '/reload', usage: '/reload', desc: '继续被中断的回合（对齐 CLI）', run: () => resumeTurn() },
  { name: '/help', usage: '/help', desc: '显示指令帮助', run: () => toast('输入 / 查看全部指令；↑↓ 选择，Tab 补全，Enter 执行', 'ok', 4200) },
  // ---- CLI 指令名别名：候选列表里不显示，输入完整名字照常执行 ----
  { name: '/provide', alias: true, usage: '/provide [name]', desc: 'CLI 写法：/provider', ctx: 'providers' },
  { name: '/provides', alias: true, usage: '/provides', desc: 'CLI 写法：列出供应商', run: () => listProviders() },
  { name: '/sessions', alias: true, usage: '/sessions', desc: 'CLI 写法：/session', ctx: 'sessions' },
  { name: '/models', alias: true, usage: '/models', desc: 'CLI 写法：/model', ctx: 'models' },
  { name: '/notices', alias: true, usage: '/notices', desc: 'CLI 写法：/notice', run: () => { openDock('notices'); refreshNotices(S.active); } },
  { name: '/teamworks', alias: true, usage: '/teamworks [run|resume|stop] <id>', desc: 'CLI 写法：/teamwork', ctx: 'teamwork' },
  { name: '/tool', alias: true, usage: '/tool <on|off>', desc: 'CLI 写法：/tools', ctx: 'onoff' },
  { name: '/saved', alias: true, usage: '/saved', desc: 'CLI 写法：/archive', run: () => { openDock('archives'); refreshArchives(S.active, true); } },
  { name: '/ins', alias: true, usage: '/ins <message text>', desc: 'CLI 写法：插入一条消息并触发一轮（等同直接发送）', ctx: 'ins' },
];

// CLI 指令名 → WebUI 主名（execSlash 开头统一；别名不进候选列表）
const CMD_ALIAS = {
  '/provide': '/provider', '/sessions': '/session', '/models': '/model',
  '/notices': '/notice', '/teamworks': '/teamwork', '/tool': '/tools', '/saved': '/archive',
};

/* ---------- B. 工具函数 -------------------------------------------- */
function el(tag, cls, txt) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt != null) n.textContent = txt;
  return n;
}
/* 「按下即生效」的点击：流式输出时侧栏 / 页签每帧都可能被重建，
   「按下节点 → 松开时节点已被替换」会让 click 永远不发出来 —— 用户看到的
   就是「页签关不掉」「点另一条会话没反应」。所以主按钮走 pointerdown，
   随后的 click 只作为键盘（Enter/Space 没有 pointerdown）的兜底。
   子元素要吞掉事件时自己 stopPropagation（例如页签上的 ✕）。 */
function onPress(node, fn) {
  let pressed = false;
  node.addEventListener('pointerdown', ev => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return; // 右键/中键交给原处理
    pressed = true;
    fn(ev);
  });
  node.addEventListener('click', ev => {
    if (pressed) { pressed = false; return; }
    fn(ev);
  });
  return node;
}
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ---------- 内联单色图标 -------------------------------------------
   黑白灰界面里不用彩色 emoji：所有按钮/标签图标都是 24 格内联 SVG，
   形状按「一套笔画」选取，着色交给 CSS（.uico，stroke=currentColor，
   见 02-atoms.css §2.8）。iconHtml 给 innerHTML 场景，iconEl 给
   appendChild 场景；名字取不到时返回空 SVG（不抛错）。              */
const ICON_PATHS = {
  // 满格（17/24）：加号原本只占 14/24，和 search / panel 这些 71% 的图标
  // 摆在一行里明显偏小，标题栏上尤其明显
  plus: '<path d="M12 3.5v17M3.5 12h17"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20.5 20.5 16.2 16.2"/>',
  sliders: '<path d="M4 8.5h8.5M17.5 8.5H20M4 15.5h2.5M11.5 15.5H20"/><circle cx="15" cy="8.5" r="2.2"/><circle cx="9" cy="15.5" r="2.2"/>',
  pencil: '<path d="M4.6 19.4l.9-3.5L16.7 4.7a2.1 2.1 0 0 1 3 3L8.5 18.9l-3.9.5Z"/><path d="M14.9 6.5l2.8 2.8"/>',
  clip: '<path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><path d="M16 5.4a3.2 3.2 0 0 1 0 5.2M17.8 14.6a5.5 5.5 0 0 1 2.7 4.9"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  archive: '<rect x="3" y="4.5" width="18" height="4.5" rx="1.2"/><path d="M5 9v9.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
  trash: '<path d="M3.5 6.5h17"/><path d="M8.8 6.5V5a1.8 1.8 0 0 1 1.8-1.8h2.8A1.8 1.8 0 0 1 15.2 5v1.5"/><path d="M6.3 6.5l.9 12.3a2 2 0 0 0 2 1.9h5.6a2 2 0 0 0 2-1.9l.9-12.3"/><path d="M10.2 10.8v6M13.8 10.8v6"/>',
  mark: '<path d="M7 4.5h10a1 1 0 0 1 1 1V20l-6-3.5L6 20V5.5a1 1 0 0 1 1-1Z"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1.3.5 2.6 1.5 3.5.7.8 1.3 1.5 1.5 2.5"/><path d="M9.5 17.5h5M10.5 20.5h3"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  chevronUp: '<path d="m6 15 6-6 6 6"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/>',
  fileCode: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="m10 13-2 2 2 2M14 13l2 2-2 2"/>',
  filePlus: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="M12 12v6M9 15h6"/>',
  folderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.55 6a2 2 0 0 1-1.94 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  folderPlus: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/><path d="M12 10v6M9 13h6"/>',
  gitBranch: '<path d="M6 3v12"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  gitCommit: '<circle cx="12" cy="12" r="3"/><path d="M3 12h6M15 12h6"/>',
  gitMerge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  gitPullRequest: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M6 9v6"/><circle cx="18" cy="18" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/>',
  layers: '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
  terminal: '<path d="m4 17 6-6-6-6"/><path d="M12 19h8"/>',
  squareTerminal: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m7 9 3 3-3 3M13 15h4"/>',
  panelRight: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>',
  panelLeft: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6h.09A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  refresh: '<path d="M21 12a8 8 0 1 1-2.34-5.66M21 4v4h-4"/>',
  arrowLeft: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14M12 5l7 7-7 7"/>',
  arrowUp: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  home: '<path d="m3 11 9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  check: '<path d="m20 6-11 11-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
  xCircle: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>',
  alert: '<path d="m12 3 10 18H2L12 3Z"/><path d="M12 9v5M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  circle: '<circle cx="12" cy="12" r="9"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  cut: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
  paste: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 12h6M9 16h4"/>',
  selectAll: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M9 10h6M9 14h6"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
  play: '<path d="m7 4 14 8-14 8V4Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  message: '<path d="M21 15a2 2 0 0 1-2 2H8l-5 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5L16 8Z"/>',
  keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  sparkles: '<path d="m12 3 1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3Z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"/>',
  code: '<path d="m8 6-6 6 6 6M16 6l6 6-6 6"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>',
  database: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l2-2a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-2 2a5 5 0 0 0 7 7l1-1"/>',
  maximize: '<path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8L3 5Z"/>',
  command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 0 0 0-6Z"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V6l8-3Z"/>',
  gauge: '<path d="M12 21a9 9 0 1 1 9-9"/><path d="M12 12l4.5-4.5"/><circle cx="12" cy="12" r="2"/>',
  bars: '<path d="M4.5 20V11M9.75 20V5M15 20v-6M20.25 20V8.5"/><path d="M2.5 20h19"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.2-8.2M16 7l2.5 2.5M19 4l2 2"/>',
  rotate: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/>',
  // FlowLink 分享 / 撰写：share 是「三个点连线」，send 是纸飞机，
  // inbox 是收件箱（传输列表的「收到」一侧）
  share: '<circle cx="18" cy="5.5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="m8.4 10.8 7.3-3.9M8.4 13.2l7.3 3.9"/>',
  send: '<path d="M21.4 3.6 3 10.4l6.6 2.5 2.5 6.6 9.3-15.9Z"/><path d="m9.6 12.9 4.6-4.6"/>',
  inbox: '<path d="M3.5 12.5h4l1.4 2.8h6.2l1.4-2.8h4"/><path d="M5.2 12.5 7.1 5.9A2 2 0 0 1 9 4.5h6a2 2 0 0 1 1.9 1.4l1.9 6.6v4.6a2 2 0 0 1-2 2H7.2a2 2 0 0 1-2-2v-4.6Z"/>',
  image: '<rect x="3" y="4.5" width="18" height="15" rx="2.2"/><circle cx="8.6" cy="10" r="1.7"/><path d="m4 17.5 4.6-4.4 3.4 3.2 2.8-2.6 4.2 4"/>',
  mail: '<rect x="2.8" y="5" width="18.4" height="14" rx="2.2"/><path d="m3.4 6.4 8.6 6.4 8.6-6.4"/>',

};
function iconHtml(name, cls) {
  return '<svg class="uico' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true">' +
    (ICON_PATHS[name] || '') + '</svg>';
}
function iconEl(name, cls) {
  const w = document.createElement('span');
  w.innerHTML = iconHtml(name, cls);
  return w.firstChild;
}
function nowSec() { return Math.floor(Date.now() / 1000); }
function relTime(sec) {
  if (!sec) return '';
  const d = nowSec() - sec;
  if (d < 0) return '刚刚';
  if (d < 60) return '刚刚';
  if (d < 3600) return Math.floor(d / 60) + ' 分钟前';
  if (d < 86400) return Math.floor(d / 3600) + ' 小时前';
  if (d < 86400 * 30) return Math.floor(d / 86400) + ' 天前';
  return new Date(sec * 1000).toLocaleDateString();
}
function hhmm(sec) {
  const d = new Date((sec || nowSec()) * 1000);
  return d.toTimeString().slice(0, 5);
}
function fmtBytes(n) {
  if (!n && n !== 0) return '';
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(2) + ' MB';
}
function baseName(p) {
  if (!p) return '';
  const s = String(p).replace(/[\\/]+$/, '');
  const i = Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\'));
  return i >= 0 ? s.slice(i + 1) : s;
}
function shortId(id) { return id ? String(id).slice(0, 8) : ''; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function uid() { return Math.random().toString(36).slice(2, 10); }

// Markdown 渲染见 01-markdown.js（renderMarkdown / mdLite）

// 从 notice body 提取路径特征 / tw- id
function pathFeature(body) {
  const b = String(body || '');
  const q = b.match(/'([^']{3,})'/) || b.match(/`([^`]{3,})`/);
  if (q) return q[1];
  const p = b.match(/[A-Za-z]:[\\/][^\s'"]+|\/[\w.\-/]{4,}/);
  if (p) return p[0];
  const t = b.match(/tw-[A-Za-z0-9\-_]+/);
  return t ? t[0] : '';
}
function twIdOf(body) {
  const t = String(body || '').match(/tw-[A-Za-z0-9\-_]+/);
  return t ? t[0] : '';
}

/* ---------- C. 主题 / 外观 -----------------------------------------
   两层主题来源：
     ① 内置（BUILTIN_THEMES，不联网、不打补丁）：
        · 深色 = 默认外观，不写 data-theme，令牌就是 00-tokens.css 的 :root
          原值（锁定黑白灰，不跟随系统深浅，减少蓝光）；
        · 浅色 = data-theme="light"，令牌与"深色材质"的覆盖全在
          09-theme-light.css。
        两者令牌名与 cell.cpp /export 导出页同一套，因此「界面里的会话」与
        「导出的会话」同源。
     ② 第三方：放在与配置/会话/凭据相同的 <exe 目录>/.cell/theme/<名称>/ 下的
        theme.json + theme.css，经 GET /api/themes 发现、GET /api/theme/<名称>
        拉取后注入 <style id="theme-ext">。只需重定义 CSS 变量即可完整换肤。
   选择持久化于 localStorage；URL ?theme=<名称> 可临时覆盖。
   同名时内置优先（'light' 是保留名），第三方换个名字即可。             */
const BUILTIN_THEMES = [
  // name 为空串 = 默认外观：不产生 data-theme 属性，令牌走 :root 原值
  { name: '', label: '深色', type: 'dark', desc: '默认 · 黑白灰深色',
    swatch: ['#111113', '#1b1b1d', '#f2f3f5', '#6c7cff'] },
  { name: 'light', label: '浅色', type: 'light', desc: '日间浅色',
    swatch: ['#f6f6f7', '#ffffff', '#1a1a1e', '#4f5bd5'] },
];
const Theme = {
  key: 'cell.theme', animKey: 'cell.anim',
  fallback: '', // 默认外观 = 内置深色
  external: {}, // name -> {label,type,desc,swatch}
  cssCache: {},
  el: null,    // 第三方主题注入的 <style id="theme-ext">
  builtin(name) { return BUILTIN_THEMES.find(t => t.name === name) || null; },
  list() {
    const out = BUILTIN_THEMES.map(t => Object.assign({ builtin: true }, t));
    for (const n in this.external)
      out.push(Object.assign({}, this.external[n], { name: n }));
    return out;
  },
  current() { return this.list().find(t => t.name === S.theme) || null; },
  isExternal(name) { return !!this.external[name]; },
  init() {
    // URL override (dev/debug + screenshots): ?theme=<name>&anim=0|1|2
    const q = new URLSearchParams(location.search);
    const qt = q.get('theme'), qa = q.get('anim');
    const anim = (qa === '0' || qa === '1' || qa === '2') ? Number(qa) : null;
    if (qt) { this.set(qt, anim); return; }
    const t = localStorage.getItem(this.key) || this.fallback;
    const a = localStorage.getItem(this.animKey);
    this.set(t, a == null ? 2 : Number(a));
    if (!MOCK) this.loadExternal();
  },
  // 拉取第三方主题清单；当前主题是第三方时补上异步到达的样式
  async loadExternal() {
    let r;
    try { r = await fetch('api/themes'); } catch (e) { return; }
    if (!r || !r.ok) return;
    let j;
    try { j = await r.json(); } catch (e) { return; }
    if (!j || j.ok === false || !Array.isArray(j.themes)) return;
    for (const t of j.themes) {
      if (this.builtin(t.name)) continue; // 内置保留名：'light' 已被内置浅色占用
      this.external[t.name] = {
        label: t.label || t.name,
        type: t.type === 'light' ? 'light' : 'dark',
        desc: t.desc || '',
        swatch: Array.isArray(t.swatch) ? t.swatch.slice(0, 4) : null,
      };
    }
    const cur = localStorage.getItem(this.key) || this.fallback;
    if (this.external[cur] || this.builtin(cur)) this.set(cur); // 内置浅色也要保住
    else if (cur) this.set(this.fallback); // 主题目录被删了 → 回到默认外观
    if (S.settingsOpen) renderSettings();
  },
  set(name, anim) {
    if (name && !this.external[name] && !this.builtin(name)) name = this.fallback;
    if (name) document.documentElement.dataset.theme = name;
    else delete document.documentElement.dataset.theme;
    // 浏览器/窗口底色跟着换（浅色下别留一条深色标题栏）
    const mt = document.querySelector('meta[name="theme-color"]');
    if (mt) mt.content = name === 'light' ? '#f6f6f7' : '#111113';
    if (name) localStorage.setItem(this.key, name);
    else localStorage.removeItem(this.key);
    if (anim != null) {
      document.documentElement.dataset.anim = String(anim);
      localStorage.setItem(this.animKey, String(anim));
    }
    S.theme = name;
    if (this.isExternal(name)) this.inject(name);
    else this.drop();
  },
  cycle() {
    const l = this.list(); // 内置深色/浅色 + 第三方，按顺序轮换
    if (l.length < 2) return;
    const i = l.findIndex(t => t.name === S.theme);
    this.set(l[(i + 1) % l.length].name);
  },
  async inject(name) {
    let css = this.cssCache[name];
    if (css == null) {
      try {
        const r = await fetch('api/theme/' + encodeURIComponent(name));
        if (!r.ok) throw new Error('HTTP ' + r.status);
        css = await r.text();
      } catch (e) {
        toast('主题加载失败：' + name + '，已回退', 'bad');
        this.set(this.fallback);
        return;
      }
      this.cssCache[name] = css;
    }
    if (!this.el) {
      this.el = document.createElement('style');
      this.el.id = 'theme-ext';
      document.head.appendChild(this.el);
    }
    this.el.textContent = css;
  },
  drop() {
    if (this.el) { this.el.remove(); this.el = null; }
  },
};

/* ---------- E. 状态仓库 -------------------------------------------- */
// 每个工作区一个 Tab 状态；切标签只换视图，不清状态
function newTab(ws, cwd) {
  return {
    ws, cwd, session: '', busy: false, loaded: false,
    msgs: [], streamMsg: null, streamRole: null,
    tools: new Map(), roundSeq: 0,
    jobs: [], notices: [], noticeGroups: [], noticesLoaded: false,
    archives: [], archivesFor: '', // 压缩历史存档（dock 存档架）；archivesFor = 已拉取列表的会话 id
    unread: 0, approval: null,
    wins: new Map(), // worker 浮窗
    thinkingSince: 0,
    // queue：运行中按 Enter 存下来的待发消息（见 05-composer.js §I5a）
    composer: { mode: 'text', text: '', attachments: [], queue: [], workflow: defaultWorkflow() },
    draft: '',
  };
}
function defaultWorkflow() {
  return { work_type: 'serial', stages: [{ name: '分析', mode: 'serial', gate: false, agents: [{ works: '', name: '', model: '', think: 'off' }] }] };
}

const S = {
  mode: MOCK ? 'demo' : 'live',
  theme: '',
  active: '', tabOrder: [], tabs: new Map(),
  model: '', provider: '', sandbox: 'full-access', tools: true,
  // modelSet: 权威的「已选模型」标志（后端 state.model_set）。model 里只剩
  // 供应商名时它是 false —— 输入栏据此强制提醒，别再靠冒号猜字符串形状
  modelSet: true,
  providers: [], settings: {}, workspaces: [], sessions: [], sessionsTotal: 0, models: [],
  skills: [], skillsRoot: '',   // /skills、/skill 共用（启动时拉一次，/skills 强制刷新）
  usages: null, usagesLoading: false, usagesOpen: false, usagesPending: false, // 用量缓存（usages.summary）+ 左侧栏收纳浮层是否展开 + 加载中又来的强刷
  tasks: [], tasksAt: 0, tasksOpen: false, tasksShown: null, tasksOpenGroups: new Set(), // 后台任务（tasks.list / tasks 事件）+ 收到列表的时刻 + 浮层是否展开 + 展开输出的任务 id + 任务浮层里展开的分区（sec:run / sec:done / sec:other）
  connected: true, everConnected: false,
  dock: 'teamwork', dockOpen: false, settingsOpen: false, skillsOpen: false, flowlinkOpen: false,
  flowWorkspaces: [],      // FlowLink 工作区（远程工作区，执行在对端）
  recentCwds: [],
  closedTabs: [], tabMenuNode: null,
  groupsClosed: new Set(),   // 侧栏里被折叠的工作区分组（见 02-render.js）
  groupsSeeded: false,       // 折叠状态是否已经按「首次运行默认全收」播过种
  pendingApprovals: 0,
  update: null,              // 启动时的更新检查结果（见 09-boot.js），后端只查一次
  prefs: {},                 // 桌面壳偏好：tray / update_check（.cell/cell-app.json）
};

function tab(ws) {
  if (!S.tabs.has(ws)) S.tabs.set(ws, newTab(ws, ''));
  return S.tabs.get(ws);
}
function activeTab() { return S.active ? tab(S.active) : null; }
function curTab() { return S.active ? (S.tabs.get(S.active) || null) : null; }
function cwdOf(ws) {
  const t = S.tabs.get(ws);
  if (t && t.cwd) return t.cwd;
  const w = S.workspaces.find(w => w.ws === ws);
  return w ? w.cwd : '';
}

/* 技能清单（对齐 CLI /skills、/skill）：面板补全用缓存，/skills 强制刷新 ——
   技能目录是磁盘上的文件，用户可能刚改过 */
function fetchSkills(force) {
  if (!force && S.skills && S.skills.length) return Promise.resolve(S.skills);
  return api('skills.list', {}).then(out => {
    if (out && Array.isArray(out.skills)) { S.skills = out.skills; S.skillsRoot = out.root || ''; }
    return S.skills || [];
  }).catch(() => S.skills || []);
}
function listSkills() {
  return fetchSkills(true).then(list => {
    if (!list.length) { toast('没有可用技能' + (S.skillsRoot ? '（' + S.skillsRoot + '）' : '')); return; }
    toast('技能 ' + list.length + ' 个：'
      + list.map(s => s.name + (s.description ? ' — ' + s.description : '')).join('；'), 'ok', 7000);
  });
}

/* 会话类指令（对齐 CLI /save、/export、/reload、/provides） */
function saveSession(ws) {
  ws = ws || S.active;
  // FlowLink 工作区：转录在对端，写盘也得让对端写
  const rt = S.tabs.get(ws);
  if (rt && rt.remote) return saveRemoteSession(rt);
  return cmd('session.save', { ws: ws }).then(out => {
    if (!out || out.ok === false) {
      const err = String((out && out.error) || '');
      toast(err.indexOf('a turn is running') >= 0 ? '回合进行中，结束后再保存' : (err || '保存失败'), 'bad');
      return;
    }
    toast('会话已保存（' + out.msgs + ' 条消息）', 'ok');
  });
}
/* 对端页签的「立刻写盘」：对端的 session.save，消息条数来自对端的转录 */
async function saveRemoteSession(t) {
  if (t.remote.mode === 'watch') { toast('监视模式：只能看，不能改对端', 'info'); return; }
  const out = await flRemoteCall(t, 'session.save', {});
  if (!out || out.ok === false) {
    const err = String((out && out.error) || '');
    toast(err.indexOf('a turn is running') >= 0 ? '对端回合进行中，结束后再保存' : (err || '对端保存失败'), 'bad');
    return;
  }
  toast('对端会话已写盘（' + (out.msgs == null ? '?' : out.msgs) + ' 条消息）', 'ok');
}
// 导出为自包含 HTML。saved 给存档名（对齐 CLI /export saved NAME）时导出的
// 是那份压缩存档，而不是当前会话的完整转录。
function exportSession(t, path, saved) {
  const ws = (t && t.ws) || S.active;
  // FlowLink 工作区：转录在对端，导出的文件也落在对端的机器上
  if (t && t.remote) return exportRemoteSession(t, saved);
  const args = { ws: ws, path: path || '' };
  if (saved) args.saved = saved;
  return cmd('session.export', args).then(out => {
    if (!out || out.ok === false) {
      const err = String((out && out.error) || '');
      toast(err.indexOf('a turn is running') >= 0 ? '回合进行中，结束后再导出' : (err || '导出失败'), 'bad', 5200);
      return;
    }
    // 服务端回的 what 是真正命中的存档名（saved 支持前缀/子串匹配）
    const hit = out.saved ? ('存档 ' + (out.what || saved) + ' 的 ') : '';
    toast('已导出' + hit + out.msgs + ' 条消息 → ' + out.path, 'ok', 7000);
  });
}
// 存档卡 / 存档浮窗上的「导出」动作
function exportArchive(t, a) {
  if (!a || !a.name) return;
  return exportSession(t, '', a.name);
}
/* 对端页签的导出：HTML 由对端生成、落在对端的磁盘上（路径原样回显，
   免得让人以为文件在本机） */
async function exportRemoteSession(t, saved) {
  const args = {};
  if (saved) args.saved = saved;
  const out = await flRemoteCall(t, 'session.export', args, { timeout: 60000, allowWatch: true });
  if (!out || out.ok === false) {
    const err = String((out && out.error) || '');
    toast(err.indexOf('a turn is running') >= 0 ? '对端回合进行中，结束后再导出' : (err || '对端导出失败'), 'bad', 5200);
    return;
  }
  const hit = out.saved ? ('存档 ' + (out.what || saved) + ' 的 ') : '';
  toast('对端已导出' + hit + out.msgs + ' 条消息 → ' + out.path + '（在对端机器上）', 'ok', 8000);
}
// notice-* 归档是通知快照（{id,from,topic,body,state}），不是消息转录，导不出 HTML
function archiveExportable(a) {
  return !!a && !!a.name && !String(a.name).startsWith('notice-');
}
// 立刻压缩上下文（/compact 与顶栏按钮共用）；压缩在 worker 里跑，进度走
// compact_begin / compact_end 事件，这里只负责投递
function compactNow(ws) {
  ws = ws || S.active;
  // FlowLink 工作区：上下文在对端，压缩也在对端跑（进度事件不跨机回传，
  // 这里给一个明确的回执，再把重写后的转录拉回来）
  const rt = S.tabs.get(ws);
  if (rt && rt.remote) return compactRemote(rt);
  return cmd('compact.now', { ws: ws }).then(out => {
    if (!out || out.ok === false) {
      const err = String((out && out.error) || '');
      toast(err.indexOf('a turn is running') >= 0 ? '回合进行中，结束后再压缩' : (err || '压缩启动失败'), 'bad');
    }
  });
}
async function compactRemote(t) {
  if (t.remote.mode === 'watch') { toast('监视模式：只能看，不能改对端', 'info'); return; }
  const out = await flRemoteCall(t, 'compact.now', {});
  if (!out || out.ok === false) {
    const err = String((out && out.error) || '');
    toast(err.indexOf('a turn is running') >= 0 ? '对端回合进行中，结束后再压缩' : (err || '对端拒绝了压缩请求'), 'bad');
    return;
  }
  toast('已让对端压缩上下文', 'ok');
  // 压缩在对端的 worker 里跑，几百毫秒到几秒；之后把重写后的转录取回来。
  // 压缩期间页签是忙态（忙态下不重拉，否则会把正在流的正文冲掉），所以等它
  // 空下来再取，最多等六轮。
  let tries = 0;
  const pull = () => {
    if (S.tabs.get(t.ws) !== t) return;
    if (t.busy && ++tries < 6) { setTimeout(pull, 2500); return; }
    const sid = (typeof flRemoteSessionId === 'function') ? flRemoteSessionId(t) : '';
    if (sid) flLoadRemoteHistory(t.ws, t.remote.cell, t.remote.cwd, sid);
  };
  setTimeout(pull, 2500);
}
function resumeTurn(t) {
  const ws = (t && t.ws) || S.active;
  return cmd('turn.resume', { ws: ws }).then(out => {
    if (!out || out.ok === false) {
      const err = String((out && out.error) || '');
      toast(err.indexOf('no interrupted turn') >= 0 ? '没有可继续的中断回合' : (err || '无法继续'), 'bad', 4200);
      return;
    }
    toast('继续被中断的回合（' + (out.reason || '中断') + '）', 'ok');
  });
}
function listProviders() {
  const names = (S.providers || []).map(p => p.name + (p.current ? '（当前）' : ''));
  toast(names.length ? '供应商 ' + names.length + ' 个：' + names.join('、') : '还没有配置供应商', 'ok', 7000);
}

/* ---------- 剪贴板（含 Win+V 历史）-----------------------------------
   统一的文本写入口。桌面壳提供 host_clipboard_write（Win32 CF_UNICODETEXT），
   这是唯一能保证内容进 Win+V 剪贴板历史的方式；navigator.clipboard 在
   WebView2 里常因无用户手势 / 非安全上下文被拒，且不一定进历史。纯浏览器
   （预览用）没有该绑定，自动回退到 Clipboard API → execCommand。返回 boolean。 */
function writeClipboard(text) {
  text = String(text == null ? '' : text);
  if (!text) return Promise.resolve(false);
  if (typeof window.host_clipboard_write === 'function') {
    try {
      const p = window.host_clipboard_write(text);
      return Promise.resolve(p).then(r => !!(r && r.ok), () => fallbackClip(text));
    } catch (e) { return fallbackClip(text); }
  }
  return fallbackClip(text);
}
function fallbackClip(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    return navigator.clipboard.writeText(text).then(() => true, () => execCopy(text));
  }
  return Promise.resolve(execCopy(text));
}
/* 读剪贴板文本：桌面壳的 host_clipboard_read（Win32 CF_UNICODETEXT）优先，
   与写入同一条原生通道；纯浏览器没有该绑定，退回 Clipboard API。 */
function readClipboard() {
  if (typeof window.host_clipboard_read === 'function') {
    try {
      const p = window.host_clipboard_read();
      return Promise.resolve(p).then(
        r => (r && r.ok && typeof r.text === 'string') ? r.text : fallbackClipRead(),
        () => fallbackClipRead());
    } catch (e) { return fallbackClipRead(); }
  }
  return fallbackClipRead();
}
function fallbackClipRead() {
  if (navigator.clipboard && navigator.clipboard.readText)
    return navigator.clipboard.readText().then(t => String(t == null ? '' : t), () => '');
  return Promise.resolve('');
}
function execCopy(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'readonly');
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.top = '0';
    document.body.appendChild(ta);
    ta.focus(); ta.select();
    const ok = !!document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}

/* ---------- D. 传输层 ---------------------------------------------- */
async function api(name, args) {
  if (S.mode === 'demo') return Mock.api(name, args || {});
  let r;
  try {
    r = await fetch('api/cmd/' + encodeURIComponent(name), {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(args || {}),
    });
  } catch (e) {
    throw new Error('网络错误：' + e.message);
  }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.json();
}
// 命令包装：统一处理错误提示 + 演示模式提前返回
async function cmd(name, args, opts) {
  opts = opts || {};
  try {
    const out = await api(name, args || {});
    if (out && out.ok === false) {
      toast(out.error || (name + ' 失败'), 'bad');
      return out;
    }
    if (out && out.error && out.ok !== true) toast(out.error, 'bad');
    return out;
  } catch (e) {
    toast(e.message || String(e), 'bad');
    return { ok: false, error: String(e) };
  }
}

const Transport = {
  es: null,
  init() {
    if (S.mode === 'demo') return;
    if (this.es) { try { this.es.close(); } catch (e) {} }
    const es = new EventSource('api/events');
    this.es = es;
    es.onopen = () => {
      const first = !S.everConnected;
      S.everConnected = true;
      S.connected = true;
      $('#reconnect').classList.remove('show');
      renderFoot();
      if (!first) resync();
    };
    es.onmessage = ev => {
      if (!ev.data) return;
      let j; try { j = JSON.parse(ev.data); } catch (e) { return; }
      handleEvent(j);
    };
    es.onerror = () => {
      S.connected = false;
      $('#reconnect').classList.add('show');
      renderFoot();
    };
  },
  close() { if (this.es) { try { this.es.close(); } catch (e) {} this.es = null; } },
};

async function resync() {
  const out = await cmd('state', {});
  if (out && out.ok !== false) applyHello(out, true, { keepActive: true });
  if (S.active) refreshNotices(S.active);
  // 设置页是全屏浮层，上面的按钮只改了后端；不重绘的话列表要等到
  // 关掉再打开才更新（此前 providers.add/select/rm 全都这样）。
  // resync() 只由明确的用户动作触发（SSE 走 applyHello(rebuild=false)），
  // 所以在这里重绘不会打断正在进行的输入。
  if (S.settingsOpen) renderSettings();
}

/* ---------- 事件分发 ----------------------------------------------- */
function handleEvent(e) {
  if (!e || !e.t) return;
  // 终端事件（term.out / term.exit / term.error）由 08c-term.js 消费：
  // PTY 输出是 base64 字节流，必须走终端自己的流式解码器
  if (e.t === 'term.out' || e.t === 'term.exit' || e.t === 'term.error') {
    try { if (window.CellTerm && window.CellTerm.onEvent) window.CellTerm.onEvent(e); } catch (err) {}
    return;
  }
  switch (e.t) {
    case 'hello': applyHello(e, true, { keepActive: true }); break;
    case 'turn_begin': onTurnBegin(e.ws); break;
    case 'turn_end': onTurnEnd(e); break;
    case 'compact_begin': onCompactBegin(e.ws); break;
    case 'compact_end': onCompactEnd(e); break;
    case 'answer_begin': onAnswerBegin(e.ws); break;
    // 引擎等首个 token 时的 500ms 心跳：反推请求发出时刻，用于实测 TTFT
    case 'progress': if (window.RT) RT.progress(e.ws, e.ms); break;
    // 引擎的 answer 流就是助手正文：统一按 assistant 归档（其余前端同义）
    case 'answer': onStream(e.ws, 'assistant', e.d); break;
    case 'reason': onStream(e.ws, 'reason', e.d); break;
    case 'summary': onStream(e.ws, 'summary', e.d); break;
    case 'status': pushMsg(e.ws, { role: 'status', text: e.d }); break;
    // 错误行要记进本回合：turn_end 会以落盘转录为准重载，临时消息会被冲掉，
    // 而失败原因（无模型 / 无密钥 / 请求失败）根本不在转录里 —— 不补回来
    // 就变成「消息发出去后什么都没发生」的静默失败
    case 'error': {
      const t = ensureTab(e.ws);
      const m = pushMsg(e.ws, { role: 'error', text: e.d });
      // 只有回合进行中的错误会被 turn_end 的重载冲掉，才需要补回；
      // 其余场景（如 send 被拒绝）本来就留在消息流里
      if (t.busy) (t._turnErrors = t._turnErrors || []).push(m);
      break;
    }
    case 'round': onRound(e); break;
    case 'tool_begin': onToolBegin(e); break;
    case 'tool_end': onToolEnd(e); break;
    // 另一个客户端点了「终止」：这一行进入「终止中」，tool_end 收尾
    case 'tool_terminating': onToolTerminating(e); break;
    case 'notice': onNotice(e); break;
    // 后台任务（exec background=true）：后端在任务开始/结束时推全量列表
    case 'tasks': onTasksEvent(e); break;
    case 'update': S.update = e; renderUpdateChip(); break;
    case 'approval': onApproval(e); break;
    case 'approval_resolved': onApprovalResolved(e); break;
    case 'teamwork_changed': case 'workspace_state':
      if (e.ws) refreshTeamwork(e.ws); else refreshTeamwork(S.active);
      break;
    // FlowLink：设备上线/下线、收到邮件、配对完成。设置页打开时重画该分节，
    // 其他情况只把未读数记到状态里（侧栏/角标用）
    case 'flowlink':
      if (typeof onFlowlinkEvent === 'function') onFlowlinkEvent(e.ev || {});
      break;
    default: break;
  }
}

/* ---------- 渲染调度（rAF 批量） ----------------------------------- */
const jobs = new Map();
let rafId = 0;
function schedule(key, fn) {
  jobs.set(key, fn);
  if (!rafId) rafId = requestAnimationFrame(flushRender);
}
function flushRender() {
  rafId = 0;
  const list = Array.from(jobs.values());
  jobs.clear();
  for (const fn of list) { try { fn(); } catch (e) { console.error(e); } }
}
function markAll() {
  schedule('sidebar', renderSidebar);
  schedule('tabbar', renderTabbar);
  schedule('panes', renderPanes); // active pane follows S.active (hello/activate paths)
  schedule('dock', renderDock);
  schedule('foot', renderFoot);
  for (const ws of S.tabOrder) schedule('head:' + ws, () => renderChatHead(ws));
  if (S.active) markChat(S.active);
}
function markChat(ws) {
  schedule('chat:' + ws, () => renderChat(ws));
  schedule('sidebar', renderSidebar);
  schedule('tabbar', renderTabbar);
  schedule('foot', renderFoot); // 品牌标识的运行态（忙碌 ⇄ 静止）随回合切换
  syncLiveTick();               // 有工作区在跑就开始补刷侧栏数字 / 用量
}
/* 流式增量只重画消息流本身：侧栏条数 / 页签忙闲 / 品牌运行态都由
   turn_begin / turn_end 决定，每个 delta 重画一遍纯属白烧主线程
   （token 一多就把帧时间耗在跟正文无关的 DOM 上，看起来就是「卡、慢」）。 */
function markStream(ws) {
  schedule('chat:' + ws, () => renderChat(ws));
}

/* ---------- 运行中的「活数据」补刷 ----------------------------------
   侧栏的会话条数、会话标题、全局用量都只在回合开始/结束时各拉一次：新建
   的会话在跑第一轮时，侧栏永远是「0 条 + 一串 id」，用量也还是空的 ——
   看着像「明明在跑，却什么数都没有」。这里在有任何工作区忙的时候低频
   补刷一次（2.5s；用量 5s），全部空闲就立刻停表，静态界面不会有定时器
   在跑。refreshSessions / refreshUsages 都是廉价的只读命令。 */
const LIVE_TICK_MS = 2500;
const LIVE_USAGE_MS = 5000;
let liveTimer = 0, liveUsageAt = 0;
function anyTabBusy() {
  for (const [, t] of S.tabs) if (t && t.busy) return true;
  return false;
}
function syncLiveTick() {
  const busy = anyTabBusy();
  if (busy && !liveTimer) liveTimer = setInterval(liveTick, LIVE_TICK_MS);
  else if (!busy && liveTimer) { clearInterval(liveTimer); liveTimer = 0; }
}
function liveTick() {
  if (!anyTabBusy()) { syncLiveTick(); return; }  // 回合已结束：停表
  if (document.hidden) return;                    // 后台窗口不必刷
  refreshSessions();
  if (Date.now() - liveUsageAt >= LIVE_USAGE_MS) {
    liveUsageAt = Date.now();
    if (typeof refreshUsages === 'function') refreshUsages(true);
  }
}

function markComposer(ws) {
  if (ws === S.active) schedule('composer', renderComposer);
}
function markUnread(ws) {
  const t = S.tabs.get(ws);
  if (t && ws !== S.active) t.unread++;
  schedule('tabbar', renderTabbar);
  schedule('sidebar', renderSidebar);
}

/* ---------- hello：重建视图 ---------------------------------------- */
function applyHello(st, rebuild, opts) {
  if (!st) return;
  opts = opts || {};
  S.model = st.model || S.model;
  // 后端的权威标志优先；缺字段（演示/旧快照）时按「供应商:模型」形状兜底
  S.modelSet = typeof st.model_set === 'boolean'
    ? st.model_set
    : (!!st.model && String(st.model).indexOf(':') > 0);
  const prevProvider = S.provider;
  S.provider = st.provider || '';
  // 模型列表是按需拉的（state 快照里没有），换供应商后旧列表就属于上一个
  // 供应商了——不清掉的话「模型」页会继续展示别人的模型
  if (S.provider !== prevProvider) {
    S.models = [];
    // 左下角余额跟着当前供应商走：切换后立即查一次（函数由 06-settings.js 提供）
    if (typeof refreshSidebarBalance === 'function') refreshSidebarBalance();
  }
  if (st.sandbox) S.sandbox = st.sandbox;
  if (st.settings) S.settings = Object.assign({}, S.settings, st.settings);
  if (st.providers) S.providers = st.providers;
  if (Array.isArray(st.tools)) S.tools = true; else if (typeof st.tools === 'boolean') S.tools = st.tools;
  // 更新检查的结论与桌面壳偏好也是全局的（零工作区启动时唯一可能出现的提示）
  if (st.update) S.update = st.update;
  if (st.prefs) S.prefs = st.prefs;
  // FlowLink 的运行状态（设备、连接、传输列表、工作区）随每次 state 到达
  if (st.flowlink) S.flowlink = st.flowlink;
  if (Array.isArray(st.flow_workspaces)) S.flowWorkspaces = st.flow_workspaces;
  if (st.update || st.prefs) renderUpdateChip();

  let noticesReset = false;
  if (Array.isArray(st.workspaces)) {
    S.workspaces = st.workspaces;
    for (const w of st.workspaces) {
      const t = tab(w.ws);
      t.cwd = w.cwd;
      if (t.session !== w.session) {
        t.session = w.session; t.detailSession = '';
        // 通知面板按会话隔离：切了会话就不能再显示上一个的通知
        t.notices = []; t.noticesLoaded = false; rebuildNoticeGroups(t);
        noticesReset = true;
      }
      t.busy = w.busy;
      if (!S.tabOrder.includes(w.ws)) S.tabOrder.push(w.ws);
    }
    // 清理已关闭的工作区（FlowLink 工作区不在后端的 workspaces 里，跳过）
    for (const ws of Array.from(S.tabs.keys())) {
      const tb = S.tabs.get(ws);
      if (tb && tb.remote) continue;
      if (!st.workspaces.some(w => w.ws === ws)) removeTab(ws);
    }
  }

  const ws = st.ws || st.active || '';
  // FlowLink 工作区不是后端的 workspace：每次 state 都带着"本机当前活动工作区"，
  // 让它覆盖选中项的话，远程页签会在下一次刷新（回合结束、2 秒轮询、任何
  // 状态变化）时被弹回本机视图 —— 用户看到的就是"对端的主界面顶掉了会话"。
  // 只要当前选中的是远程页签且它还活着，就保持不动。
  const heldTab = S.tabs.get(S.active);
  const holdRemote = !!(heldTab && heldTab.remote);
  if (ws) {
    const t = tab(ws);
    if (st.cwd) t.cwd = st.cwd;
    if (st.session && t.session !== st.session) {
      t.session = st.session; t.detailSession = '';
      t.notices = []; t.noticesLoaded = false; rebuildNoticeGroups(t);
      noticesReset = true;
    }
    if (typeof st.busy === 'boolean') { t.busy = st.busy; if (st.busy && !t.thinkingSince) t.thinkingSince = Date.now(); }
    if (typeof st.qa === 'boolean') t.qa = st.qa; // 会话级仅问答模式（权威状态来自后端）
    if (typeof paintQaChip === 'function') paintQaChip(ws);
    // hello 里的 teamwork 就是该会话当前的权威列表：打上 jobsFor，Teamwork
    // 面板首帧直接渲染，省掉一次「正在加载」+ 重复拉取
    if (st.teamwork) { t.jobs = st.teamwork; t.jobsFor = t.session; }
    // history 回填：rebuild 时清空聊天视图
    if (rebuild && Array.isArray(st.history)) {
      t.msgs = [];
      t._live = { assistant: null, reason: null, summary: null };
      t._liveMsgId = null;
      t._md = new Map();
      for (const h of st.history) {
        if (!h || !h.text) continue;
        t.msgs.push({ id: uid(), role: h.role === 'user' ? 'user' : 'assistant', text: h.text, ts: 0 });
      }
      t.loaded = true;
      // 预览只作为瞬时填充，随后用完整 transcript 替换（含工具/存档/团队记录）
      t.detailSession = '';
      loadSessionDetail(ws, t.session);
    }
    if (!opts.keepActive && !holdRemote && (!S.active || rebuild)) S.active = ws;
  }
  if (!opts.keepActive && !holdRemote && st.active && S.tabOrder.includes(st.active)) S.active = st.active;
  // never keep a tab selected that no longer exists (workspace closed/deleted)
  if (S.active && !S.tabOrder.includes(S.active))
    S.active = (st.active && S.tabOrder.includes(st.active)) ? st.active : (S.tabOrder[0] || '');
  // 首次 hello（keepActive）可能没有活动标签：补选一个，否则输入栏/右栏会
  // 显示「没有打开的工作区」，而消息流里却有内容
  if (!S.active && (st.active && S.tabOrder.includes(st.active))) S.active = st.active;
  if (!S.active && ws && S.tabOrder.includes(ws)) S.active = ws;
  if (!S.active) S.active = S.tabOrder[0] || '';

  markAll();
  syncComposerInput();
  // 可选：拉取会话与通知（非阻塞）
  if (rebuild) {
    refreshSessions();
    refreshNotices(S.active);
  } else if (noticesReset) {
    refreshNotices(S.active); // 会话切换的广播：面板换成新会话的通知
  }
  if (noticesReset) schedule('dock', renderDock);
}

function removeTab(ws) {
  const tabState = S.tabs.get(ws);
  if (tabState) {
    // worker-transcript / archive float windows must stop polling and go away
    // with their workspace
    for (const key of Array.from(tabState.wins.keys())) closeFloatWin(tabState, key);
  }
  S.tabs.delete(ws);
  S.tabOrder = S.tabOrder.filter(k => k !== ws);
  if (S.active === ws) S.active = S.tabOrder[S.tabOrder.length - 1] || '';
  // drop the workspace from back/forward history: otherwise "back" activates
  // a workspace that no longer exists (ghost tab, commands to a dead ws)
  Nav.hist = Nav.hist.filter(k => k !== ws);
  if (Nav.idx >= Nav.hist.length) Nav.idx = Nav.hist.length - 1;
  paintNav();
  const pane = $('#pane-' + cssId(ws));
  if (pane) pane.remove();
  // 页签栏也要跟着少一个：FlowLink 工作区关掉后 tabOrder 可能变成空的，
  // 那条只剩 DOM 的旧页签会一直挂在那里（看着像"还停在对端"）
  if (typeof renderTabbar === 'function') schedule('tabbar', renderTabbar);
}

/* ---------- 回合与流式 --------------------------------------------- */
function ensureTab(ws) {
  if (!ws) ws = S.active;
  const t = tab(ws);
  if (!S.tabOrder.includes(ws)) S.tabOrder.push(ws);
  return t;
}
function onTurnBegin(ws) {
  const t = ensureTab(ws);
  t.busy = true;
  if (window.ChatTurns && ChatTurns.begin) { try { ChatTurns.begin(ws); } catch (e) {} }
  if (window.RT) { RT.begin(ws); RT.mark(ws); }  // 运行时指标：回合起点即本回合第 1 轮的请求起点上界
  t.thinkingSince = Date.now();
  t._live = { assistant: null, reason: null, summary: null };
  t._liveMsgId = null;
  t.turnRounds = 0;
  t._turnNotices = []; // 本回合的通知气泡：回合结束重载转录后要补回聊天流
  t._turnErrors = [];  // 同上：本回合的错误行（转录里没有，必须补回）
  markChat(ws); schedule('tabbar', renderTabbar); markComposer(ws); // 发送按钮切「停止」
}
function onTurnEnd(e) {
  const t = ensureTab(e.ws);
  t.busy = false;
  if (window.ChatTurns && ChatTurns.end) { try { ChatTurns.end(e); } catch (err) {} }
  t.thinkingSince = 0;
  t._live = { assistant: null, reason: null, summary: null };
  t._liveMsgId = null;
  // 回合里的上下文压缩会落下新的存档文件：让存档架下次渲染时重新拉列表
  t.archivesFor = '';
  const n = e.tool_calls || 0, r = e.rounds || 0;
  const statusText = '回合结束 · ' + r + ' 轮 · ' + n + ' 次工具调用' + (e.natural === false ? '（中断）' : '');
  const sid = t.session, notices = t._turnNotices || [], errors = t._turnErrors || [];
  // 回合里 LLM 可能通过 tw 工具创建/运行了团队任务（这一路径没有 SSE 事件）：
  // 让面板重拉内容；只有「本会话之前就有一份已知的任务列表」时，才把新出现的
  // 任务当成理由自动展开 Teamwork 面板 —— 没有基线（刚建的新会话）时这一趟
  // 拉回来的全都会被判成「新任务」，面板就会在毫无缘由的时候自己弹出来。
  const jobsKnown = !!t.jobsFor && t.jobsFor === sid;
  const beforeIds = new Set((t.jobs || []).map(j => j.id));
  t.jobsFor = '';
  // 一轮跑完总会多出 token：强刷一次用量（侧栏 chip + 本会话页顶栏的数字）。
  // 不走 20s 缓存 —— 回合结束正是用户去看「这轮花了多少」的时刻，数字必须立刻对。
  if (typeof refreshUsages === 'function') refreshUsages(true);
  refreshTeamwork(e.ws, true).then(jobs => {
    if (!jobsKnown) return; // 没有基线：只更新面板，不替用户开面板
    if (e.ws === S.active && jobs && jobs.some(j => !beforeIds.has(j.id)) && !S.dockOpen)
      openDock('teamwork');
  });
  // 工作完成 → 以落盘转录为准重载当前会话：压缩后的自动摘要、思考块、工具
  // 结果都只在磁盘上是权威形态；重载完再把回合小结与通知气泡补到流末尾
  reloadSessionDetail(e.ws, () => {
    if (S.tabs.get(e.ws) === t && t.session === sid) { // 没切走才补回合小结
      // 转录重载后已把通知按 id 渲染成通知卡的，不再补放实时气泡（同一通知
      // 只能出现一次）
      const shown = new Set(t.msgs.filter(m => m.notice && m.notice.id).map(m => m.notice.id));
      for (const m of notices) {
        const nid = m.notice && m.notice.id;
        if (nid && shown.has(nid)) continue;
        pushMsgSilent(e.ws, m);
      }
      for (const m of errors) pushMsgSilent(e.ws, m);
      pushMsg(e.ws, { role: 'status', text: statusText });
    }
    // 队列优先：回合真正收了尾（转录已重载）才把队列里的下一条发出去 ——
    // 所以这一步必须排在小结之后，否则「回合结束」会落在新消息下方。
    // 被中断的回合不发：用户按了停止，队列停在原地等他处置。
    if (e.natural !== false) pumpQueue(e.ws);
  });
  markChat(e.ws); schedule('tabbar', renderTabbar); markComposer(e.ws); // 切回「发送」
  refreshSessions();
}

// /compact 在 worker 里跑（可能要几十秒）：期间按「忙」处理 —— 发送键切停止、
// 思考指示器顶上；用户在压缩中再发消息只会排在压缩后面
function onCompactBegin(ws) {
  const t = ensureTab(ws);
  t.busy = true;
  t.thinkingSince = Date.now();
  t._live = { assistant: null, reason: null, summary: null };
  t._liveMsgId = null;
  markChat(ws); schedule('tabbar', renderTabbar); markComposer(ws);
}
// 压缩把上下文重写成「system + 最近一条用户消息 + 摘要」：只能以落盘转录为准重载
function onCompactEnd(e) {
  const t = ensureTab(e.ws);
  t.busy = false;
  t.thinkingSince = 0;
  t._live = { assistant: null, reason: null, summary: null };
  t._liveMsgId = null;
  t.archivesFor = ''; // 压缩落了一份存档：存档架下次渲染时重拉列表
  // state 与 CLI /compact 打印的字符串同源：done 真压了 / idle 消息太少 /
  // aborted+error 未改动上下文
  if (e.state === 'idle') toast('上下文还很小，不需要压缩', 'ok');
  else if (e.state === 'done') toast('上下文已压缩', 'ok');
  else toast('压缩未完成：' + (e.d || '未知原因'), 'bad', 5200);
  reloadSessionDetail(e.ws, () => pumpQueue(e.ws));
  markChat(e.ws); schedule('tabbar', renderTabbar); markComposer(e.ws);
  refreshSessions();
}
function onAnswerBegin(ws) {
  const t = ensureTab(ws);
  if (t._live) t._live.assistant = null;
}
function onStream(ws, role, d) {
  const t = ensureTab(ws);
  if (!t._live) t._live = { assistant: null, reason: null, summary: null };
  let msg = t._live[role];
  if (!msg) {
    msg = { id: uid(), role, text: '', ts: nowSec(), streaming: true };
    t._live[role] = msg;
    t.msgs.push(msg);
    t._liveMsgId = role === 'assistant' ? msg.id : t._liveMsgId;
  }
  streamAppend(ws, msg, d || '');
  if (window.RT) RT.delta(ws, role, (d || '').length);  // 运行时指标：首个 token 时刻 / 字符数
  markStream(ws);
}
function streamAppend(ws, msg, d) {
  if (!d) return;
  msg.text += d;
  const t = S.tabs.get(ws); if (!t || !t._md) return;
  const md = t._md.get(msg.id);
  if (md && md.__live && md.__tn) {
    md.__tn.appendData(d);
    return;
  }
  // DOM 尚未就绪：留待下次整块渲染补齐
}
function onRound(e) {
  const t = ensureTab(e.ws);
  t.roundSeq = (t.turnRounds = (t.turnRounds || 0) + 1);
  // 本轮 LLM 响应已完整结束：思考流随之收尾。清掉 live reason，回合间的等待
  // 才能重新显示「思考中」指示器（它只在没有流式内容时出现）
  if (t._live) t._live.reason = null;
  if (window.RT) RT.round(e.ws, e);  // 用本轮实测的用量校准 tok/s、缓存命中率
  pushMsg(e.ws, { role: 'round', round: e.round, tok_in: e.tok_in, tok_out: e.tok_out, cache: e.cache, sec: e.sec, ttft: e.ttft });
  markChat(e.ws);
}
function onToolBegin(e) {
  const t = ensureTab(e.ws);
  const tool = {
    // seq 是引擎的「本轮第几个」——跨轮次会重复（每轮都从 1 开始），消息 id
    // 必须另用单调计数器，否则 reconcile 的 key 冲突、同一张卡被建两次
    id: 'tool-' + (t._toolSeq = (t._toolSeq || 0) + 1), role: 'tool', seq: e.seq, name: e.name,
    // call 是引擎给这次调用的唯一句柄（c7）：终止按钮按它定位，seq 不行
    call: e.call || '', ws: e.ws,
    args: e.args, policy: e.policy, status: 'running', display: '', marker: '',
    sec: 0, chars: 0, expanded: false, started: Date.now(),
  };
  t.tools.set(e.seq, tool);
  t.msgs.push(tool);
  markChat(e.ws);
}
function onToolEnd(e) {
  const t = ensureTab(e.ws);
  let tool = t.tools.get(e.seq);
  if (!tool) {
    tool = { id: 'tool-' + (t._toolSeq = (t._toolSeq || 0) + 1), role: 'tool', seq: e.seq, name: e.name, args: '', expanded: false, ws: e.ws };
    t.tools.set(e.seq, tool); t.msgs.push(tool);
  }
  if (e.call) tool.call = e.call;
  tool.terminating = false;
  tool.status = e.status; tool.display = e.display; tool.marker = e.marker;
  tool.sec = e.sec; tool.chars = e.chars; tool.multimodal = e.multimodal;
  if (window.RT) RT.mark(e.ws);  // 工具跑完通常紧跟下一轮请求：作为 TTFT 的起点兜底
  markChat(e.ws);
  // LLM 通过 tw 工具建/跑团队任务时没有 SSE 事件：工具一结束就重拉一次。
  // 只有已经读过本会话的任务列表（jobsFor 对齐当前 session）时才认为「diff
  // 出来的都是新任务」并顺手展开右栏；没有基线时只静默更新数据。
  if (tool.name === 'tw' || tool.name === 'teamwork') {
    const t2 = S.tabs.get(e.ws);
    if (!t2) return;
    const jobsKnown = !!t2.jobsFor && t2.jobsFor === t2.session;
    const beforeIds = new Set((t2.jobs || []).map(j => j.id));
    t2.jobsFor = '';
    refreshTeamwork(e.ws, true).then(jobs => {
      if (e.ws !== S.active || !jobs) return;
      if (!jobsKnown) return; // 没有基线：不替用户开面板
      const fresh = jobs.filter(j => !beforeIds.has(j.id));
      if (!fresh.length) return;
      if (!S.dockOpen) openDock('teamwork');
      else if (S.dock === 'teamwork') schedule('dock', renderDock);
    });
  }
}
/* 终止单次工具调用（工具行右侧的停止按钮）
   —— 回合不结束，只这一次调用收手，引擎把结果固定成
   "User terminated this toolcall" 再继续跑其余调用。 */
function onToolTerminating(e) {
  const t = S.tabs.get(e.ws);
  if (!t || !e.call) return;
  const tool = (t.msgs || []).find(m => m.role === 'tool' && m.call === e.call);
  if (!tool) return;
  tool.terminating = true;
  markChat(e.ws);
}
async function terminateToolCall(ws, m) {
  if (!m || !m.call || m.terminating) return;
  m.terminating = true;          // 乐观标记：按钮立刻变灰，等 tool_end 收尾
  markChat(ws);
  const out = await cmd('tool.cancel', { ws: ws, call: m.call }); // 失败原因由 cmd 弹 toast
  if (out && out.ok) return;
  m.terminating = false;         // 已经跑完了 / 不属于本回合：还原按钮
  markChat(ws);
}
function onNotice(e) {
  const t = ensureTab(e.ws);
  // 实时 watcher 事件与引擎注入事件可能先后到达同一条通知：按 id 去重
  // （房间 dock 与聊天气泡都以 t.notices 为源）
  if (e.nid && t.notices.some(n => n.id === e.nid)) return;
  const n = { id: e.nid || uid(), from: e.from || '', session: e.session || '', topic: e.topic || '', body: e.body || '', d: e.d || '', created_at: e.created_at || nowSec(), pending: true, _new: true, live: true };
  t.notices.push(n);
  rebuildNoticeGroups(t);
  if (e.ws !== S.active) t.unread++;
  // 团队任务的进度只以 notice 形式广播（gate/job/stage/worker/review/compact）：
  // 防抖后重拉一次 job 列表，面板与失败详情无需等轮询/手动刷新
  if (n.topic === 'gate' || n.topic === 'job' || n.topic === 'stage' || n.topic === 'worker' || n.topic === 'review' || n.topic === 'compact')
    scheduleTeamworkRefresh(e.ws);
  schedule('dock', renderDock);
  schedule('tabbar', renderTabbar);
  schedule('sidebar', renderSidebar);
  // 也作为聊天内的通知气泡（便于回溯）；同时记入本回合列表，回合结束的
  // 转录重载会把它们冲掉，届时按名单补回
  const bubble = { role: 'notice', text: n.d || (n.from + ' · ' + n.body), ts: n.created_at, notice: n };
  (t._turnNotices = t._turnNotices || []).push(bubble);
  pushMsgSilent(e.ws, bubble);
  markChat(e.ws);
  setTimeout(() => { n._new = false; }, 700);
}

/* ---------- 审批 --------------------------------------------------- */
function onApproval(e) {
  const t = ensureTab(e.ws);
  t.approval = { id: e.id, tool: e.tool, args: e.args, ws: e.ws, note: e.note || '' };
  if (e.ws === S.active) { renderApproval(); }
  else { t.unread++; schedule('tabbar', renderTabbar); }
  S.pendingApprovals = Array.from(S.tabs.values()).filter(x => x.approval).length;
}
function onApprovalResolved(e) {
  const t = ensureTab(e.ws);
  if (t.approval && t.approval.id === e.id) t.approval = null;
  if (e.ws === S.active) renderApproval();
  S.pendingApprovals = Array.from(S.tabs.values()).filter(x => x.approval).length;
  schedule('tabbar', renderTabbar);
}

/* ---------- 消息助手 ----------------------------------------------- */
function pushMsg(ws, obj) {
  const t = ensureTab(ws);
  obj.id = obj.id || uid();
  if (obj.ts == null) obj.ts = nowSec();
  t.msgs.push(obj);
  if (ws !== S.active) t.unread++;
  markChat(ws);
  return obj;
}
function pushMsgSilent(ws, obj) {
  const t = ensureTab(ws);
  obj.id = obj.id || uid();
  if (obj.ts == null) obj.ts = nowSec();
  t.msgs.push(obj);
  return obj;
}

/* ---------- 数据刷新 ----------------------------------------------- */
async function refreshSessions() {
  const out = await cmd('sessions.list', {});
  if (out && out.sessions) {
    S.sessions = out.sessions;
    S.sessionsTotal = Number(out.total || out.sessions.length || 0);
    schedule('sidebar', renderSidebar);
  }
}
// quiet：后台轮询用（03-teamwork.js 的 dock 自动刷新）——失败不弹 toast，
// 工作区在拉取期间被删/关掉时静默放弃，等下一次渲染收掉轮询。
// jobsFor 记下已拉取的会话，切会话/回合结束会失效从而按需重拉（同存档架）；
// 返回 jobs 数组供调用方做「是否出现新任务」的判断。
async function refreshTeamwork(ws, quiet) {
  if (!ws) return null;
  let out;
  const rt = S.tabs.get(ws);
  // FlowLink 工作区：团队任务跑在对端，列表也只能问对端
  if (rt && rt.remote && typeof flRemoteCall === 'function') {
    out = await flRemoteCall(rt, 'teamwork.list', {}, { allowWatch: true });
  } else if (quiet) { try { out = await api('teamwork.list', { ws: ws }); } catch (e) { return null; } }
  else out = await cmd('teamwork.list', { ws: ws });
  const t = S.tabs.get(ws); if (!t) return null;
  if (out && out.jobs) {
    t.jobs = out.jobs;
    t.jobsFor = t.session;
    schedule('dock', renderDock);
    markChatTeamwork(ws);
    return out.jobs;
  }
  return null;
}
const _twNoticeTimers = new Map();
// 进度通知可能连续到达（一轮多个工具/子代理）：合并成一次拉取
function scheduleTeamworkRefresh(ws) {
  if (!ws) return;
  clearTimeout(_twNoticeTimers.get(ws));
  _twNoticeTimers.set(ws, setTimeout(() => {
    _twNoticeTimers.delete(ws);
    if (S.tabs.get(ws)) refreshTeamwork(ws, true);
  }, 600));
}
async function refreshNotices(ws) {
  if (!ws) return;
  // FlowLink 工作区：通知是本机总线上的一条条投递，对端的工作区在本机没有
  // 对应的 workspace，问也是一句「no workspace open」——面板留空即可
  const rt = S.tabs.get(ws);
  if (rt && rt.remote) { rt.noticesLoaded = true; schedule('dock', renderDock); return; }
  const out = await cmd('notice.list', { ws: ws });
  const t = S.tabs.get(ws); if (!t) return;
  t.noticesLoaded = true;
  if (out && out.notices) {
    // 服务端列表（待投递 + 已投递历史）是权威来源：只合并最近 120s 内、
    // 服务端可能还没落盘的实时事件 —— 只增不删会让别的客户端 clear 后
    // 本端继续显示已删除的记录
    const ids = new Set(out.notices.map(n => n.id));
    const now = nowSec();
    const fresh = t.notices.filter(n => n.live && !ids.has(n.id) && (now - (n.created_at || now)) < 120);
    t.notices = out.notices.concat(fresh);
    rebuildNoticeGroups(t);
  }
  schedule('dock', renderDock);
}
// 存档架：只列 saved/*.jsonl（不读 transcript，回合后也能廉价刷新）。
// archivesFor 记下已拉取的会话，切会话/回合结束会失效从而按需重拉。
async function refreshArchives(ws, force) {
  if (!ws) return;
  const t = S.tabs.get(ws); if (!t) return;
  // FlowLink 工作区：存档在对端，会话 id 也是对端的
  const sid = tabSessionId(t);
  if (!sid) return;
  if (!force && t.archivesFor === sid) return;
  t.archivesFor = sid; // 先占位，防止并发重复拉取
  const out = t.remote
    ? await flRemoteCall(t, 'session.archives', { id: sid }, { allowWatch: true })
    : await cmd('session.archives', { ws: ws, id: t.session });
  const t2 = S.tabs.get(ws); if (!t2) return;
  if (out && out.ok !== false && Array.isArray(out.archives)) t2.archives = out.archives;
  else t2.archivesFor = ''; // 失败允许重试
  schedule('dock', renderDock);
  // 正在敲 /export 的存档名 → 候选刚拉回来，重建一次面板
  if (t2.composer && /^\/export\b/.test(t2.composer.text || '') && typeof buildSlash === 'function') buildSlash();
}
/* 页签对应的会话 id：本机页签是 t.session，FlowLink 页签是对端的会话 */
function tabSessionId(t) {
  if (!t) return '';
  if (t.remote) return (typeof flRemoteSessionId === 'function' ? flRemoteSessionId(t) : '') || '';
  return t.session || '';
}
function markChatTeamwork(ws) { if (ws === S.active) schedule('dock', renderDock); }

function rebuildNoticeGroups(t) {
  const map = new Map();
  for (const n of t.notices) {
    const key = (n.from || '?') + '\u0000' + (n.topic || '') + '\u0000' + (pathFeature(n.body) || '');
    if (!map.has(key)) map.set(key, { key, from: n.from, topic: n.topic, items: [], pinned: n.topic === 'gate' || n.topic === 'job', newest: n.created_at });
    const g = map.get(key);
    g.items.push(n);
    g.newest = Math.max(g.newest, n.created_at || 0);
    if (n.topic === 'gate' || n.topic === 'job') g.pinned = true;
  }
  t.noticeGroups = Array.from(map.values()).sort((a, b) => (b.pinned - a.pinned) || (b.newest - a.newest));
}
