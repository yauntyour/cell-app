# cell-app UI 全面升级 · 设计规范与协作契约（v1）

> 目标：把 cell-app 的 WebUI 从「能用」提升到 DeepSeek Harness 级别的完成度：
> 视觉语言统一、层次清晰、交互顺手，并补齐 Git Worktree / 文件浏览 / 终端
> 等桌面工作台必备能力。界面文案中文，品牌与代码保持等宽小写英文。
>
> 参考图（只读）：
> - `_scratch/ref/dsh-gui.png` —— 目标风格（深色、分层表面、圆角卡片、蓝色强调、右侧「开始」面板）
> - `_scratch/ref/edited-files.png` —— 回合结束的「已编辑 N 个文件 +A -D」卡与用量行
> - `_scratch/shots/baseline.png` —— 改造前的现状截图
>
> 本文是协作契约：所有成员按 §8 的文件所有权写代码，按 §6/§7 的接口对接。

## 1. 原则

1. **一个视觉语言**：只用 §2 的令牌；不写死颜色/圆角/字号（第三方主题靠覆盖令牌换肤）。
2. **分层表面**：主画布最暗，侧栏/面板次之，卡片更亮，悬浮输入卡最亮；用 1px 极淡描边表达边界，不堆阴影。
3. **克制的色彩**：中性灰为底；强调色（靛蓝）只给「可交互 / 激活 / 发送」；语义色只给 diff、状态、终端。
4. **密度**：正文 14px、UI 标签 13px、元信息 11.5px；行高 1.6；信息流留白大于列表留白。
5. **原生、零依赖**：vanilla JS + 内联 SVG（ICON_PATHS），无 CDN / 无外部字体 / 无 emoji / 无框架。
6. **不丢功能**：现有工作区/会话/流式/Teamwork/通知/审批/设置/搜索/主题全部保留；键盘可达性与 reduced-motion 保留。
7. **可验证**：每个面板都要能在 `?mock=1` 演示模式下截图验收（见 §9）。

## 2. 设计令牌（css/00-tokens.css；内置浅色的令牌覆盖见 §5.13 / css/09-theme-light.css）

```css
:root{
  color-scheme: dark;
  /* surfaces */
  --bg:#111113; --bg2:#17171a; --bg3:#1c1c1f;
  --panel:#1b1b1d; --panel2:#202023;
  --raise:#26262a; --raise2:#2e2e33;
  --elev-1:#232324; --elev-2:#2a2a2d;
  --line:#26262a; --line2:#36363b;
  /* text */
  --fg:#f2f3f5; --fg2:#a8abb2; --fg3:#7b7e86; --fg4:#585b63;
  /* accent & semantics */
  --accent:#6c7cff; --accent-hi:#8a97ff; --accent-soft:rgba(108,124,255,.13);
  --link:#9aa6ff;
  --ok:#3fb950; --warn:#d29922; --bad:#f85149; --info:#58a6ff;
  --add:#3fb950; --del:#f85149;
  --code-bg:#1a1a1d;
  /* shape & type */
  --radius:14px; --radius-s:9px; --radius-lg:20px; --radius-xl:24px; --radius-full:999px;
  --sans:"Segoe UI Variable Text","Segoe UI",-apple-system,system-ui,"Noto Sans SC","Microsoft YaHei","PingFang SC",sans-serif;
  --sans-display:"Segoe UI Variable Display","Segoe UI Variable Text","Segoe UI",system-ui,"Noto Sans SC","Microsoft YaHei",sans-serif;
  --mono:"Cascadia Code","Cascadia Mono",ui-monospace,"JetBrains Mono",Consolas,"Liberation Mono",monospace;
  --ease:cubic-bezier(.22,.7,.2,1); --dur:170ms;
  --shadow:0 16px 48px rgba(0,0,0,.55),0 1px 2px rgba(0,0,0,.5);
  --shadow-sm:0 1px 2px rgba(0,0,0,.45);
  --chat-max:880px; --composer-max:880px;
  --stream-pad:24px; --stream-gap:26px; --composer-h:156px;
}
```

兼容旧令牌（旧 CSS/第三方主题仍引用）：`--bg --bg2 --bg3 --panel --panel2 --raise --line --line2 --fg --fg2 --fg3 --link --accent --accent-soft --ok --run --bad --warn --user --assistant --tool --system --other --code-bg --line-soft --radius --radius-s --mono --sans --ease --dur --shadow --shadow-sm --stream-pad --stream-gap --chat-max --composer-max --composer-h`。新代码优先用新令牌；旧名字只在兼容处沿用。

**字号**：display 28px/600（仅空态标题）；h2 17px/600；section 12.5px/600；正文 14px/1.6；列表主行 13.5px；元信息 11.5px；等宽 12.5px。数字用 `font-variant-numeric:tabular-nums`。
**间距**：4 / 6 / 8 / 10 / 12 / 14 / 16 / 20 / 24 / 32。
**图标**：全部 `iconHtml(name)` / `iconEl(name)` + `.uico`（stroke 1.7，16/18/20px）。图标名见 `00-core.js` 的 ICON_PATHS；缺图标找 Lead 加。
**交互**：hover 用 `background:var(--raise)`，过渡 `var(--dur) var(--ease)`；focus-visible 统一 `outline:2px solid var(--accent-soft)` + `border-color:var(--accent)`；reduced-motion 时关动效。

## 3. 外壳布局（css/01-base.css、04-layout.css、index.html、02-render.js）

去掉顶部浏览器式导航条（`#navbar` 删除），改为 DSH 式三区：

```
#app (100vh)
└ #shell (flex)
  ├ #sidebar (默认 ~20vw，min 264px / max 440px，可拖拽)
  │  ├ .sb-head：logo + "cell" 字标 + PREVIEW 徽标
  │  ├ #btnNewSession（主按钮，整行「＋ 新会话」）
  │  ├ .sb-nav：会话搜索 / 工作区文件 / Git Worktree / 终端（图标+标签+右侧快捷键，hover 显示）
  │  ├ #flowWsSection：「FlowLink 工作区」段（.sb-sec-toggle 折叠 + #btnFlowWsRefresh 刷新 + #btnFlowWsManage 管理）+ #flowWsList
  │  ├ #wsSection：「工作区」段（.sb-sec-toggle 折叠 + #btnWsFilter 筛选 + #btnOpenWs 新建）+ #sessionList
  │  └ .sb-foot：导航行（#navBack #navFwd #navRefresh #navHome #navUsage + #navDock）+ 账户行（#btnSettings）
  ├ #rzSidebar（拖拽）
  └ #main
     ├ #banner（连接/演示模式横幅，保留）
     ├ #topbar：左侧 #tabbar（工作区标签）+ 右侧 #topActions（#btnTopSearch、#btnTopDock）
     ├ #workarea
     │  ├ #centre → #tabview（消息流）+ 悬浮 #composer（底部居中）
     │  ├ #rzDock
     │  └ #rightdock（默认 26vw，min 320 / max 560）：.dockhead（#dockTabs 图标页签 + #dockClose）+ #dockBody
     └ #reconnect
```

- 右栏页签：`start 开始 / files 文件 / git Git / terminal 终端 / teamwork 团队 / notices 通知 / archives 存档`，用 `<button class="docktab" data-dock="…">` 静态写在 skeleton 里（图标 + 文字，窄宽降级为纯图标）；`#dockBody` 由 `renderDock()` 按 `S.dock` 分发。**用量统计不在右栏**：入口是侧栏底部的 `#navUsage` chip（见 §5.10）。
- 侧栏收起后，顶栏左上角常驻「展开侧栏」按钮（也可 Ctrl+B）；右栏默认打开 `start`（首次/无记忆时），开合与页签记在 localStorage `cell.dock`；`?dock=<name>` 可覆盖。
- 输入卡：宽度 `min(calc(100% - 56px), var(--composer-max))`，底部 18px，圆角 `--radius-xl`；**材质是液态玻璃**（见 §5.11）：无填充色的透镜玻璃 —— 边缘 `backdrop-filter: url(#cmp-lens)` 做真实折射、同一串滤镜里加磨砂、`::before` 一圈 1.25px 渐变亮边表达厚度；聚焦只把边缘提亮，**不撤环、不加外环**。卡片下不再有状态行。
- 消息流列宽 `min(100% - 48px, var(--chat-max))` 居中；底部留白 `var(--composer-h) + 28px`。
- 消息流**不画滚动条**（`scrollbar-width:none` + `::-webkit-scrollbar{width:0}`）：`.chat` 铺满主区，
  滚动条会贴着窗口右缘、正好落在透明输入卡外侧，看起来像一条悬空的细线/胶囊（2026-10-31 的
  「右侧渲染错误」）。离底提示由「回到底部」按钮负责。
- 分隔条 `.rz` 悬停只给一道很淡的中性线（`--fg4`，26%），强调色只在拖动时出现；也不画聚焦 outline
  —— 6px 宽的全高元素上一个圆角框，在窗口边缘同样是「悬空紫线」的观感。
- 响应式：<1100px 侧栏可降到 240px；<980px 右栏改为覆盖式且首次启动默认收起（宽->窄跨档时自动收起）；侧栏容器查询的阈值按 **content-box** 计（侧栏有 10px 内边距，264px 最小宽度对应 content 244px，阈值 224px），避免未最大化窗口被误判成窄态而隐藏全部文字标签。
- 拖拽分隔条机制沿用 `03-layout.js`（比例 + 像素护栏），只调默认值与上下限。

## 4. 组件规范（css/02-atoms.css、03-molecules.css）

**按钮**
- `.btn`：h 30、px 12、radius 9、1px `--line`、transparent、fg2；hover `--raise` + fg。
- `.btn.primary`：h 38、整宽、bg `--raise`、border `--line2`、fg、hover `--raise2`。
- `.btn.accent`：bg `--accent`、fg #fff、hover `--accent-hi`（发送/创建等唯一主操作）。
- `.btn.ghost`：无边框无底色、hover `--raise`。`.btn.sm` h 26 px 9 字号 12。
- `.icon-btn`：30×30、radius 8、fg3、hover `--raise`/fg、`.on` 用 accent 淡底。
- 侧栏导航项 `.sb-nav-item`：h 34、px 10、radius 9、gap 10，icon 16 fg3，label 13.5 fg2；hover `--raise`+fg；右侧 `.sb-kbd` 默认 opacity 0，hover 显示（11px、fg4）。
- 标签页 `.tab`：h 30、radius 9、px 10、gap 7，图标 14；选中 `--raise2` + fg；hover `--raise`；关闭钮 hover 才显示。
- 卡片 `.card`：`--elev-1` + 1px `--line` + radius 14；`.card-hover:hover` → `--elev-2`/border `--line2`。
- 快捷卡 `.quick-card`（右栏「开始」）：h 66、radius 14、px 14、gap 12；左侧 34×34 图标砖（radius 10，底色 = 主题色 12% 透明，图标 = 主题色）；标题 14.5/600、副标题 11.5 fg3、右侧 kbd；hover 上浮 1px + `--elev-2`（reduced-motion 关闭）。
- 快捷卡主题色：文件 `#e5b567`、Git `#f0883e`、终端 `#58a6ff`、搜索 `#a8abb2`。
- 页签 `.docktab`：h 30、px 9、radius 8、icon 15 + 12.5px 标签；选中 accent 淡底 + accent 字；hover `--raise`。
- 面板头 `.pnl-head`：h 40、px 14、底部 1px `--line`；标题 13/600，右侧 ghost 图标按钮。
- 输入控件：h 32、bg `--bg3`、1px `--line2`、radius 9、px 10；focus 边框 accent。
- 滚动条：10px、thumb `--line2` 圆角，hover `--fg4`。
- 徽标 `.badge`：h 18、px 6、radius 5、bg `--raise`、fg2、11px；`.badge.accent` 用 accent 淡底/accent。
- kbd：h 18、px 5、radius 5、border `--line`、bg `--bg2`、mono 10.5px、fg3。
- 工具类沿用：`.row .grow .dim .mut .small .tiny .trunc .uico .pulse` 等（旧 JS 大量使用，必须保留）。

**侧栏会话列表**：工作区分组头（folder 图标 + 目录 basename + 数量 + 悬浮操作：新会话/更多）；会话行（h 46、radius 9、px 9）：标题 13.5 单行省略；副行 11.5 fg3（相对时间 · N 条消息 · 分支/Worktree 徽标）；选中行 `--raise2`；运行中标题右侧 6px accent 呼吸点；未读 badge。分组折叠状态沿用 `S.groupsClosed` / localStorage。

**侧栏两段**（`#flowWsSection` / `#wsSection`，2026-11 增补）：两段列表抢同一块高度，所以每段段头左侧有一个折叠三角 `.sb-sec-toggle`（点标题即可折叠；三角朝下=展开、朝右=收起）。折叠后这一段 `flex:none`、只留 26px 段头，高度让给另一段；列表 DOM 不重建，展开时滚动位置与分组折叠状态都还在。状态记在 localStorage `cell.sbSecClosed`（`{flowWsSection:bool,wsSection:bool}`），默认两段都展开。点「工作区」段的筛选时会先把这一段展开，否则筛选框会插进一段看不见的容器里。FlowLink 段的段头另有 `#btnFlowWsRefresh`：对端新开的会话不会推事件过来、对端会话缓存又有 30s TTL，这个按钮强制重拉 `flowlink.status` + 每个对端工作区的 `flowlink.ws.sessions`；转圈用 `.icon-btn.spin`，结果用 toast 说明（「已刷新 N 个对端工作区」/ 失败原样报出，不假装对端没有会话）。

**空态（hero）**：垂直居中，logo 40px（灰阶描边）+「构建未至之境」28px/600 + `预览版` 胶囊徽标；下方一行两个 chip：工作区（folder + 目录名 + chevron）、模式（shield + 当前沙箱模式 + chevron）；再下方为悬浮输入卡；无工作区时改为「打开一个工作区开始」+ 打开按钮。

**设置页**：整页浮层（top:0），左侧 220px 导航（外观 / 模型 / 供应商 / 代理 / 沙箱 / 上下文 / 性能 / 关于），右侧内容列 max 720 居中、卡片分节。「模型」分节末尾还有一张 **账户余额** 卡片（`balance.fetch`，与 CLI 的 `/balance` 同一条查询：三种 API 风格各用自己的账户接口，核心归一化成 `{ok,kind,items[],summary,endpoint}`）；按需查询、不缓存，`kind:cost`（Anthropic Admin 成本报表）会标注「消费额而非余额」。
**弹窗 / 搜索 / 审批 / Toast**：居中卡片 `--panel2` + `--line2` + `--shadow`；搜索框顶部对齐（top 12vh）；Toast 右下角堆叠、`--panel2` + 左侧 2px 语义色条。

## 5. 新功能（验收口径）

### 5.1 右栏「开始」页
- 4 张快捷卡：工作区文件 `Ctrl+P`、Git Worktree `Ctrl+G`、新建终端 `Ctrl+反引号`、会话搜索 `Ctrl+Shift+F`；点击分别打开对应面板/弹窗。顶部居中一个大号 `compass` 水印图标（opacity .12）。
- 无打开工作区时卡片禁用并提示「先打开一个工作区」。

### 5.2 文件面板（files）
- 面包屑（仓库/目录层级，可点击回退）+ 刷新；单层列表：文件夹优先、名称、大小、修改时间；文件图标按扩展名着色（js/ts/html/css/json/md/py/cpp 等各一色，未知灰）。
- 单击文件夹进入；文件点击打开「文件预览」浮层（等宽行号、前 5000 行、.md 渲染 markdown、.json 格式化、二进制提示）；头部有路径、复制内容。
- `Ctrl+P` 全局快速打开：输入即搜（fs.find），↑↓ 选择、Enter 打开预览、Esc 关闭。
- 验收：mock 下可见目录/文件，预览正常，Ctrl+P 可键盘选择。

### 5.3 Git / Worktree 面板（git）
- 仓库头：分支图标 + **分支按钮**（点开切换/新建分支）+ 仓库 basename + ahead/behind 徽标 + `fetch / pull / push` 图标 + 刷新；非仓库时显示「不是 Git 仓库」+「初始化仓库」。
- 「工作区变更」：文件列表（M/A/D/U 徽标色、+add/-del、点击看 diff）；已暂存文件点 `✓` 取消暂存，未暂存点 `✓` 暂存，`↺` 丢弃该文件改动（确认框）；小节头 `+` 暂存全部、`×` 取消全部暂存；空则「工作区干净」。
- **提交框**：多行提交信息（Ctrl+Enter 提交）、「含未暂存改动」与「amend」开关、「提交/修订提交」按钮；草稿存在 `PNL.git.msg`，面板重绘不丢。
- 「Worktrees」：每行分支名 + 路径（相对仓库缩短）+ 当前/主仓库徽标 + 操作（打开为工作区 / 移除）；顶部「＋ 新建 Worktree」打开创建弹窗。
- 创建弹窗：分支名、基于分支（git.branches 下拉）、路径（默认 `<repo>/.worktrees/<branch>`，可改）、「创建新分支」开关、「创建后打开为工作区」开关；校验分支名（[A-Za-z0-9._/-]，不以 - 开头、不含 ..）。
- 「提交历史」：默认 20 条（短 hash + subject + ref 徽标 + 相对时间），「加载更多」每次 +30（上限 500）；**点任意一行打开提交详情浮层**：完整 hash（可复制）、作者/时间/refs、完整提交信息、逐文件 +/- 列表（点文件看该文件在这次提交里的 diff）、「完整补丁」按钮（整次提交 patch，256 KiB 截断）。浮层内分层返回：文件 diff / 完整补丁页「← 提交详情」，提交详情页「← 提交历史」（关闭浮层回到面板）；工作区改动的 diff 预览浮层左上角同样有「←」返回按钮（Esc / X 也能关）。
- 分支弹窗：本地分支列表（当前分支带「当前」徽标，点击切换）+ 新分支输入框（创建并切换）。
- 远端同步：`fetch` 直接执行；`pull` / `push` 先确认；push 因「没有上游分支」失败时提示「推送并设置上游」（`git push -u origin <branch>`）。
- 验收：mock 数据下能暂存/取消暂存/提交（列表实时变化）、分页加载历史、点开提交详情与单文件 diff、分支弹窗可切换/新建。

### 5.4 终端面板（terminal）—— 真实终端 · 多终端（2026-10 重做）
- **默认是空的**：面板打开时不自动起 shell，正文是「还没有终端 + 新建终端」空态；
  用户点按钮（或标题栏 `+`）才有第一个终端。
- 头部：`▣` + **终端下拉**（当前终端名 + 终端数量徽标 + caret；点开列出本工作区的
  所有终端，行内可切换、行尾 `■` 单独终止，底部一行「新建终端」）+ 当前工作区路径
  （trunc）+ 会话状态徽标（连接中/就绪/已退出(exit N)/不可用）+ `+` 新建 / 复制选中 /
  清屏 / 重启 / **终止**（`■`，danger）图标按钮；底部一行快捷键提示。
- 多终端：每个页签 = 一个后端会话（`term.open {new:true}`，各自一个读线程），互相
  独立运行；**切换只是 detach**——非当前终端的 `.ct-root` 从文档里摘掉，输出照常写进
  它自己的 VT 历史，切回来立刻整屏重绘（不重放 backlog、不重启 shell）。
  同名终端自动补序号（powershell 1 / powershell 2）。
- **终止**：头部 `■` 或下拉行尾 `■` → `term.close {id}`，后端关掉 pty 并 join 读线程
  （整棵进程树一起结束），页签消失、焦点落到相邻终端；关掉最后一个回到空态。
- 正文不再是「命令表单 + 执行按钮」，而是**真终端**：后端在伪终端（Windows ConPTY /
  POSIX forkpty）上跑常驻 shell，输出以 `term.out`（base64 字节）流式送到页面，
  由 `src/ui/src/js/08c-term.js` 的 VT 模拟器渲染（VT100/xterm 子集：CSI 光标/擦除/
  SGR 16+256+truecolor/滚动区/备用屏/DECSTCEM 等）。
- 交互：块状闪烁光标（DECTCEM 可隐藏、DECSCUSR 形状）、UTF-8 流式解码 + CJK 宽字符、
  ≥2000 行回看（Shift+PgUp/PgDn、滚轮）、Tab 发 0x09 交由 shell 补全、方向键 CSI/SS3、
  Home/End/PgUp/PgDn/Ins/Del/F1-F12、Ctrl+字母、Alt 前缀、Ctrl+Shift+C/V 复制粘贴
  （bracketed paste）、中文 IME（隐藏 textarea 承接 composition）。
- 生命周期：切页签/切工作区不重启 shell（终端按 ws 分组，别的 ws 的后台终端也在跑）；
  面板重绘（包括流式事件触发的 renderDock）就地更新头部、复用同一个 `.ct-root`，
  不重建终端本体，键盘焦点与选区不丢；页面刷新时先 `term.list` 把该 ws 仍在跑的
  shell 接管成页签，按 id `term.open {id}`（reused + backlog 重放，seq 去重）；
  面板宽度变化同步 `term.resize` 到 pty。首次挂载时右栏可能还没布局（宽度 0），终端
  等尺寸就绪后再测量格宽 / 启动 shell，第一帧就按真实 cols 渲染，不会出现 20 列硬折行。
- 演示模式（`?mock=1` / file://）：08c-term.js 自带本地假 shell（echo/ls/dir/cd/pwd/
  date/clear/color + Tab 补全 + ↑↓ 历史 + Ctrl+C），不依赖后端；多终端同样成立
  （每个页签一个假 shell），与真实终端共用完全相同的键盘/渲染路径。
- 验收：`_scratch/tmp/term-multi.py`（42 项：默认空 / 新建 / 切换 / 后台继续跑 /
  原地重绘保焦点 / 终止 / 回到空态），另有 `_scratch/term/*` 的后端与浏览器用例。

### 5.5 回合产物与用量（消息流）
- 每轮结束后：若本回合有文件改动，在消息流末尾（回合状态行之前）插入「已编辑 N 个文件」卡：头部 </> 图标砖 + 标题 + 汇总 +A -D；分隔线；每行文件名 + 右侧 +A -D（绿/红）；点击行打开 diff 预览（有 git.diff 时）。样式对齐 `_scratch/ref/edited-files.png`。
- 助手消息/回合尾部：用量行（用量 <tok> tok、时间 hh:mm；hover 显示输入/输出/缓存细分）+ 操作（复制、重试＝把该回合用户消息填回输入栏）。
- 数据来源：round 事件的 tok_in/tok_out/cache 聚合 + git.numstat 前后快照（见 §6）。

### 5.6 消息流重设计（详见 05-stream.css）
用户消息右对齐气泡（--raise2、radius 18、max-width 78%、14px）；助手消息无气泡、左侧 22px logo 头像 + 正文 14.5/1.75；工具调用为紧凑行卡（图标 + 中文名 + mono 名 + 状态点 + 耗时 + 展开）；行卡在最右端还带一个**终止按钮**（仅调用进行中显示，点击只终止这一次调用，回合继续，结果固定为 "User terminated this toolcall"）；思考过程折叠行；轮次条 11px fg3；通知/审批为卡内卡片。流式光标为 1px accent 竖条闪烁。

工具调用现在会**并行**出现多行同时「运行中」（同一回合里 read/write/edit/exec 一起跑）：一次发出多个独立文件的调用是预期行为，同文件调用按顺序执行。

### 5.7 键盘
Ctrl+N 新会话、Ctrl+, 设置、Ctrl+Shift+F 会话搜索、Ctrl+P 快速打开文件、Ctrl+G Git 面板、Ctrl+反引号 终端面板、Ctrl+B 收起/展开侧栏、Esc 关闭浮层（优先级：搜索 > 通用弹窗 > 审批 > 斜杠/@ 提示面板 > 设置 > 预览 > 面板）。

### 5.8 交互反馈（2026-10 增补）

- **滚动跟底**：贴底阈值 28px；流式期间向上滚动/滚轮立即脱离自动跟底，显示「回到底部」悬浮按钮；新用户消息或点击按钮恢复贴底；回合结束的转录重载保留用户阅读位置。
- **等待阶段**：等待指示器改为「标题 + 副标题 + 秒表」，按 等待审批 → 正在推理 → 正在输出 → 正在执行 <工具中文名> → 最近 status → 等待模型响应（第 N 轮）→ 准备上下文 排序，busy 期间常驻。
- **Teamwork 刷新**：create/run/resume/stop 后立即刷新；tw 工具结束与 gate/job/stage/worker 进度 notice 都会防抖触发刷新；面板打开即拉取；刷新保持滚动位置与卡片展开状态。
- **Teamwork 删除 / 清空**：任务卡操作行最右的「删除」，以及标题栏垃圾桶（清空本会话的任务记录）。两者都先弹 `confirmDlg`，再走 `teamwork.delete` / `teamwork.clear`——后端落到同一份 `cell::teamwork::remove_job`（store 记录 + 任务目录里的子代理对话 + 文件租约 + 停止标志），所以删完不会留下孤儿对话或残留的停止请求。运行中的任务不允许删除（后台 runner 还在往任务目录里写）：单删给一句提示不弹框，清空跳过它们并在返回里报 `removed` / `skipped`，面板据此提示「已删除 X 个，Y 个运行中的已跳过」。被删任务的子代理浮窗随命令一起关掉，存档浮窗（`arch|…`）与还在跑的任务窗口不动。
- **子代理浮窗**：显示任务 works、状态/阶段/轮次/工具数、notice 进度时间线；首轮 transcript 未落盘时显示带秒表的等待卡；transcript 到达无缝替换；失败显示完整 job.error+最后进度并停止轮询。
- **tw 工具结果**：create/config 渲染为结构化「团队任务已创建」卡（阶段/子代理 works/模型/思考/gate/跳转面板），其他动作给紧凑摘要卡。

### 5.9 输入栏 @ 引用（文件 / 目录 / 会话）

输入行里出现「空白之后的 `@…`」时，斜杠面板换成为引用候选（同一个 `#slashPanel`，
↑↓/Tab/Enter/Esc 键位与斜杠面板一致，底部提示改为「←→ 翻页 · Tab Enter 插入」）。

候选分**两页**，面板表头就是页签（`文件` / `会话`，各带本页候选条数）：

- **翻页**：`←` `→` 或鼠标点页签。两页的选中行分开记（翻回来还停在原处）；
  点页签不会把焦点从输入框抢走，翻完页可以直接接着打字。默认落在文件页；
  这段片段还没手动翻过页时，文件页没有候选而会话页有，会自动跟随到会话页。
  输入框里不再是 `@…` 片段（打完文件/目录、清空）时两页状态复位；`Esc` 只收起面板，
  片段还在时按下一次键会重新弹在同一页。
- **文件页**：复用 ls 工具（`fs.list`）列一层目录，按输入片段模糊过滤；选目录 =
  把 `@dir/` 写回输入框并继续列出该目录（可一路下钻，表头右上角显示当前目录），
  选文件 = 写入 `@相对路径 ` 并收起面板（模型再用 fs 工具读内容）。
- **会话页**：空查询列最近会话（当前工作区在前、其余标注「其他工作区」）；有查询走
  `sessions.search`（rg 深度检索转录/存档/团队任务/通知）按内容命中，行内显示命中片段。
  路径形态的查询（含 `/`）默认不搜会话，省掉一次全库 rg；停在会话页时照搜。
- **空页**：候选为 0 时面板不收起，列一行灰字提示（「没有匹配的文件或目录」等），
  页签上的条数照旧，用户能一眼看出该换页还是该改查询。
- **选中会话**：调只读命令 `session.digest {ws?, id}` 取该会话的上下文摘要——优先用
  会话自己压缩出的摘要（compact 落盘的 assistant 摘要消息，老会话可能折叠在 system 块里），
  没有就现场摘录最近 10 轮（并保留会话开头的用户目标），不调模型、不改动被引用的会话。
  结果以内容块形式插入输入框：

  ````
  session:```
  会话「标题」· N 条消息 · 已有压缩摘要
  - 用户：…
  ```
  ````

  会话可以来自其他工作区（ws 由会话 id 反推），选中的是「当时那份上下文」的快照。
- 普通文本里的 `@`（如邮箱 `a@b.com`）不触发面板；team 模式（工作流编辑器）下同样不弹。
- 输入卡的工具条分成两组（中间留白自然分开）：
  **左**`+ 附件 · 模式 · 访问权限 · 工具开关`，**右**`供应商 · 模型 · 思考强度 · 发送`。
  工具开关紧挨访问权限（两者都是「这一回合能做什么」的边界），点一下直接开/关，状态靠文字右侧的
  小圆点（亮=开）；供应商与思考强度各有一枚 chip，读数分别是供应商名与档位中文（关/低/中/高/极高），
  点开是各自的菜单（`providers.select` / `think_level`，与 `/provider`、`/think` 同一命令路径）。
  **模型 chip 只显示模型名**：状态里的 `model` 是 `model_label()` 的「供应商:模型」，供应商已经有
  自己的 chip，带上只会把名字挤成省略号。
- 文字标签逐级收缩（`applyComposerWidthClass` 按实测宽度选档，不用媒体查询）：`.cmp-snug` 收掉
  chevron 与内边距（文字全留）→ `.cmp-narrow` 文字收成图标（模型名保留）→ `.cmp-tiny` 模型名再压短。
  chip 不参与 flex 收缩，所以永远不会出现「完…」这种半截字。

### 5.10 用量统计（左侧栏收纳入口，2026-10 从右栏搬过来）

- **入口**：侧栏底部导航行里紧挨 `⌂` 主页按钮的 `#navUsage` chip —— 条形图图标 + 总
  tokens（如 `9.4M`，还没取到数据时是 `—`）。它不再占右栏页签，右栏只剩
  `开始 / 文件 / Git / 终端 / 团队 / 通知 / 存档` 七个。
- **收纳浮层** `.usage-pop`：点 chip 贴在 chip **上方**展开（340px 宽，超视口高时正文
  内部滚动）：头部「用量统计 · 更新于 N 前 · 重新统计 · 收起」，正文是总览方块
  （总 tokens 一大 + 请求 / 入 / 出 / 消息四小）→ 按模型占比条 → **按工作区**明细
  （每个工作区一行：目录名、按模型分账的占比 chip、合计 tokens、会话数 / 请求数；
  浮层里最多 12 个工作区，超出提示「另有 N 个工作区未列出」）。点工作区行展开该
  工作区下的会话行（最多 30 条）；点会话行调 `session.select` 切过去（跨工作区也行）。
- **收起**：再点 chip / 点浮层外面 / `Esc` / 收起侧栏，任一种都收回；`Esc` 只收浮层，
  不会顺手把右侧面板也关掉。
- **数据**：`usages.summary`（§6）里的 `workspaces`（会话 id 前缀 = 工作区键，工作区内
  按模型分账；老记录没有 models 明细时整条会话归到它最后一次使用的模型）。缓存 20s；
  启动时后台拉一次只为把数字填进 chip；`/usages` 指令与 `?dock=usages`（截图/调试）
  都直接展开这个浮层。
- 极窄侧栏（容器查询降级态）里 chip 只留图标，数字让位给导航按钮。
- 验收：`_scratch/tmp/usage-sidebar.py`（位置在 `⌂` 右侧、数值、浮层贴边与宽度、
  5 块总览 / 3 条模型 / 工作区行与展开、零用量空态、开关 / `Esc` / 点外面 / 侧栏收起 /
  点会话行后自动收起、窄侧栏降级、`?dock=usages`、无脚本错误）；
  `_scratch/tmp/usage-e2e.py`（真实后端 + 内嵌 UI，预置 `.cell/usages.json` 后 chip 与
  浮层数字一致）；`_scratch/verify-cli-parity/verify.py` 追加「右栏不再有用量标签」与
  「`/usages` 展开收纳浮层」两项。

### 5.11 液态玻璃输入卡 + 流式运行时指标（2026-10-31）

**材质（css/05b-composer.css §5b.1）** —— 复刻 shuding/liquid-glass
（github.com/shuding/liquid-glass）的透镜玻璃，三件事叠出来：
1. **边缘折射** `backdrop-filter: url(#cmp-lens) …`：贴边一圈把背后的内容沿内法线
   压向中心 —— 文字在边缘被弯折、放大、出现重影，中间保持原样。这是"液态"的来源。
2. **磨砂** 同一串滤镜里的 `blur(var(--cmp-glass-blur))`，强度由设置页
   「外观 → 输入卡材质 → 输入卡磨砂」控制（0% = 完全通透、只剩折射；100% = 20px
   强磨砂；默认 40% ≈ 5.1px）。偏好存本机 localStorage `cell.glass.v2`。
   后面再跟参考实现那串 `contrast(1.2) brightness(1.05) saturate(1.1)`。
3. **厚度** 只有顶部柔光（`inset 0 20px 24px -20px`）+ 参考那条
   `inset 0 -10px 25px rgba(0,0,0,.15)` + 两层投影（贴地接触影 + 大而散的远影）。
   **一条描边都没有**（2026-10-31 用户要求「去掉输入栏液态玻璃的所有边框」）：
   没有 `border`、没有内环 `inset 0 0 0 1px`、没有外暗线 `0 0 0 1px`，也没有
   `::before` 的 conic 亮边环；卡内控件（`.cmp-add` / `.cmp-chip` / `.cmp-send` /
   `.cf-chip`）同样 `border:0`，展开/报警这类状态改用外发光（`0 0 0 2px` 的半透明
   accent / bad）而不是染色描边。边界只由折射带 + 顶部柔光 + 投影交代。
   顶部受光不能用 `inset 0 1px 0`：它在圆角处会描出一圈 1px 亮弧，看起来仍是描边。

**折射层（js/05-composer.js `setupLens` / `paintLens`）** 与参考实现同一条管线：
1. canvas 逐像素算**圆角矩形 SDF**，离边越近采样点沿内法线推得越多（带宽 = 短边
   12%，夹在 10–22px；贴边位移 = 带宽 × 0.6），编成 R/G 位移贴图（0.5 = 不动），
   按 2×最大偏移归一化，`feDisplacementMap scale` 取同一个值；
2. SVG 滤镜 `feImage → feDisplacementMap`，经 `backdrop-filter` 作用在**真实背景**上；
3. 贴图在尺寸/圆角变化时重建（`ResizeObserver`），大卡片按 1/2 分辨率算
   （位移场平滑，肉眼无差；678×600 的重绘从 18ms 降到 4ms）。

⚠️ **踩过的坑（别重犯）**：
- `<filter>` 必须 `filterUnits="userSpaceOnUse"` 并给出**像素**的 `x/y/width/height`。
  用默认的 `objectBoundingBox` + `width="100%"` 时 Chromium 会把整条滤镜吞掉 ——
  既不模糊也不折射，背后文字原样透上来，看着就是"上界没固定、两端没渲染好"。
  不要再据此判定"Chromium 不支持 backdrop-filter:url()"（它支持，见
  `_scratch/composer-glass-2026-10-31/t-lens2.py` 的最小复现）。
- 引用 `url(#…)` 的那条 `backdrop-filter` 单独挂在 `.glass-lens` 上：滤镜元素是 JS
  建的，在它存在之前引用会让整条声明失效、首帧直接变透明。基类是纯 blur 降级。
- 位移剖面必须**单调**（带内缘 0 → 边界 1）。若在边界回落到 0，压缩到一半又弹回去，
  会折出一道硬缝。
- 卡片上内边距给到 16px：折射带约 19px 高，文字压在带内会被"从下面拉上来"的
  背后内容糊住。

**流式运行时指标（js/02-render2-chat.js `RT`）**：卡片上方的「正在输出 / 正在推理」
指示器多一行等宽读数 —— `tok/s · ITL · TTFT · 缓存命中`；等首个 token 时只显示
`等待首字 Ns`。数据全部真实：
- `progress`（引擎等首 token 时每 ~500ms 上报已等毫秒）→ 反推请求发出时刻 → 实测 **TTFT**；
- 流中的 `reason/answer` 增量 → 首 token 时刻与已输出字符数；
- `round`（本轮结束）→ 供应商回报的 `tok_in/tok_out/cache/sec/ttft`。

流里没有 token 数，所以 **tok/s 与 ITL 用上一轮实测的「字符/词元」比换算**，每轮结束
自动校准（`RT_DEFAULT_CPT=1.6` 只是首次兜底）；**缓存命中率沿用上一轮**（本轮的命中率要
等本轮结束才回来）。指标行 tooltip 写明了这三条口径。轮次条（`.roundbar`）同样补上
`tok/s · ITL`，`ttft` 按引擎契约是**秒**，显示时统一乘 1000 成毫秒。

- 验收：`_scratch/composer-glass-2026-10-31/verify3.py`（两端材质/上界固定/拖拽/
  空态，断言卡片上界与「回到底部」gap 恒为 16px）、`verify4.py`（聚焦/Teamwork/
  旧存储超限高度）、`zoom4.py`（4x 两端）、`lens-probe.py`（把高对比背景塞到卡片
  背后看折射）、`t-lens2.py`（backdrop-filter:url 的最小复现）。

**流式运行时指标（js/02-render2-chat.js `RT`）**：卡片上方的「正在输出 / 正在推理」
指示器多一行等宽读数 —— `tok/s · ITL · TTFT · 缓存命中`；等首个 token 时只显示
`等待首字 Ns`。数据全部真实：
- `progress`（引擎等首 token 时每 ~500ms 上报已等毫秒）→ 反推请求发出时刻 → 实测 **TTFT**；
- 流中的 `reason/answer` 增量 → 首 token 时刻与已输出字符数；
- `round`（本轮结束）→ 供应商回报的 `tok_in/tok_out/cache/sec/ttft`。

流里没有 token 数，所以 **tok/s 与 ITL 用上一轮实测的「字符/词元」比换算**，每轮结束
自动校准（`RT_DEFAULT_CPT=1.6` 只是首次兜底）；**缓存命中率沿用上一轮**（本轮的命中率要
等本轮结束才回来）。指标行 tooltip 写明了这三条口径。轮次条（`.roundbar`）同样补上
`tok/s · ITL`，`ttft` 按引擎契约是**秒**，显示时统一乘 1000 成毫秒。

- 验收：`_scratch/composer-glass-2026-10-31/verify.py`（50 项：工具条顺序与紧邻关系、chip
  读数与点击行为、无半截字、无填充/无描边/无阴影/无 ::before/::after、折射层与「滤镜里
  只有模糊+位移」、0%→100% 磨砂的像素锐度对照、偏好刷新后保留、无状态行、指标行四项读数
  与随流刷新、轮次条 tok/s+ITL、四档宽度不溢出不重叠、无脚本错误）。

### 5.12 回到顶部 / 回到底部（2026-10-31）

- 消息流离开端点时，在输入卡上界之上出现两枚同族玻璃胶囊（`.jump-top` / `.jump-bottom`，
  见 `05-stream.css` §5.13b、`02-render2-chat.js` 的 `paintJump/placeJump`）：
  `回到底部` 贴基线，`回到顶部` 叠在它上面 38px（30 高 + 8 间隙）；下面那枚不显示时
  上面那枚落回基线，不会在卡片上方留一块空位。
- 出现条件：`回到底部` = 内容可滚动且已脱离贴底（`CHAT_STICK_PX=28`）；`回到顶部` =
  距顶超过 `CHAT_TOP_PX=240`。两者可同时在场（滚在中间时上下各一枚）。
- 位置一律由 JS 按 `#composerInner` 的**实测**矩形写 inline `bottom`，不读 `--composer-h`
  推算；`paintJump` 每个 scroll 帧都会调用，所以两个按钮共用一次测量（`placeJump(btnB,
  btnT, pane, bottomShown)`）。
- 点「回到顶部」= 脱离跟底（`_stick=false`，流式输出期间不会被拉回）+ `scrollTo({top:0,
  behavior:'smooth'})`；点「回到底部」仍是瞬时贴底 + `markChat` 重排末尾窗口。

### 5.13 内置浅色主题（2026-10-31）

- 默认外观仍是深色（`:root`，不跟随系统深浅）；浅色是内置第二套，`<html data-theme="light">`
  时生效，全部在 `css/09-theme-light.css`：① 令牌（表面/描边/文本/强调/语义/`--glass-*`/阴影）
  ② 深色材质覆盖（输入卡三层玻璃、卡内控件投影、悬浮按钮、遮罩）③ 例外（终端保持深色底）。
- 切换入口：设置 → 外观的两张卡、`/theme [light|default]`（无参轮换）、URL `?theme=light`；
  选择存 `localStorage['cell.theme']`（`light` / 空=深色）。`light` 是保留名，第三方同名主题
  会被忽略（`Theme.loadExternal` 跳过）。
- 为什么浅色不是"纯令牌换肤"：输入卡的液态玻璃在深色版里是"白透明叠在黑上"，浅色底照抄会
  白成一片；文件类型图标色、`.badge` 与停止钮的白字也都是按深底选的。这些集中在 09 文件里，
  第三方主题只覆盖令牌时不受影响。
- **通透度**（2026-10-31 用户反馈"浅色下太不透"）：卡片面从 `rgba(255,255,255,.95→.74)`
  降到 `.62→.38`，`--glass-face`（chip 等小控件）从 `.94/.74` 降到 `.78/.48`；背后内容
  明显透出、靠磨砂与折射糊开，输入文字仍然清晰。再想更透/更糊就走设置页的「输入卡磨砂」
  滑块（0% = 只剩折射），不必改 CSS。
- 验收：`_scratch/theme-light-2026-10-31/`（chat / hero / settings / terminal / files / 2x 输入卡
  截图，`eval-theme.js` 切主题与持久化、`eval-jump.js` 两按钮显隐与叠放、`eval-click.js` 点击后
  滚动位置、`eval-noborder.js` 断言卡片与卡内控件 `border-width` 全 0 且无 `::before`）。

## 6. 后端命令契约（src/cell-app-tools.hpp，T-core 实现）

所有命令沿用现有 `exec_command` 协议：入参 JSON、返回 `{"ok":true,...}` 或 `{"ok":false,"error":"..."}`，可选 `ws`（缺省=活动工作区）；以下命令还接受 `cwd`（绝对路径，缺省=该 ws 的 cwd，便于对未打开目录操作 git）。

```
git.status    {cwd?}  -> {ok, repo, root, branch, detached, ahead, behind, dirty_count,
                          files:[{path,status,add,del,staged}], worktrees:[…], is_main}
git.worktrees {cwd?}  -> {ok, root, repo_name, current, worktrees:[{path,branch,head,current,is_main,detached,locked,prunable}]}
git.worktree.add {cwd?, branch, base?, path?, create_branch?} -> {ok, path, branch}
git.worktree.remove {cwd?, path, force?} -> {ok}
git.branches  {cwd?}  -> {ok, current, local:[names]}
git.log       {cwd?, limit?=5} -> {ok, commits:[{hash,short,subject,author,time,rel}]}
git.numstat   {cwd?}  -> {ok, files:[{path,add,del,binary}]}
git.diff      {cwd?, path?, staged?} -> {ok, diff, truncated, binary}
git.init      {cwd?}  -> {ok, root}
fs.list       {cwd?, path?=""} -> {ok, path, entries:[{name,path,dir,size,mtime}], truncated}
fs.read       {cwd?, path} -> {ok, path, size, text, binary, truncated, lines}
fs.find       {cwd?, q, limit?=80} -> {ok, files:[{name,path}]}
term.exec     {cwd?, cmd, timeout_s?=120} -> {ok, exit_code, output, stderr, duration_ms, truncated}
term.open     {cwd?, cols?=80, rows?=24, shell?, force?, new?, id?, name?} -> {ok, id, ws, cwd, shell, name, cols, rows, pid, alive, reused, seq, backlog}
term.input    {id, data|text}         -> {ok}          # data = base64 字节
term.resize   {id, cols, rows}        -> {ok, cols, rows}
term.close    {id?|ws?}               -> {ok, closed}
term.list     {ws?}                   -> {ok, sessions:[{id, ws, cwd, shell, name, cols, rows, pid, alive}]}
# 事件（SSE /api/events）：term.out {ws,id,seq,d:base64} / term.exit {ws,id,code} / term.error {ws,id,error}
```

安全/实现约束：
- 全部路径限制在 cwd 内（fs.list/read/find 拒绝 .. 或绝对越界；resolve canonical 后前缀校验）。
- 命令拼接走 `cell::plat::spawn_cmd(cmdline, timeout, out, code, err, cwd)`（cell.cpp 已提供；Windows 自动 cmd.exe /c，POSIX /bin/sh -c）。
- git 参数白名单 + 引号转义：分支名 `^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$` 且不含 ..、不以 .lock 结尾；路径必须是合法子目录。
- worktree 默认路径 `<root>/.worktrees/<sanitize(branch)>`；成功后在 `<root>/.git/info/exclude` 追加 `.worktrees/`（不存在才加）。
- fs.find 用 `rg --files`（若可用）或 std::filesystem 遍历；跳过 .git node_modules build .cell .worktrees 等目录；限 3000 文件/80 结果。
- fs.read 上限 512KB / 5000 行；二进制（含 NUL）只回 binary:true。
- term.exec 输出上限 256KB（截断标记 truncated:true）；超时返回 exit_code 124。
- 编译接入：在 `src/cell-app-core.hpp` 的 `exec_command` 末尾（`unknown command` 之前）加 `if (auto r = tools::try_handle(name, args, this)) return *r;`（T-core 自己写这 2 行 + include；不要动别的分支）。
- 文档：`docs/api-tools.md` 写命令表与示例 curl（不写 README，Lead 收尾合并）。

## 7. 前端集成契约

### 7.1 稳定性要求
- 所有现有全局函数名/签名保留（其他模块会调用），尤其：
  `renderComposer/syncComposerInput/setComposerMode/sendCurrent/focusInput/autosize/buildSlash/renderChips`；
  `openSettings/closeSettings/toggleSettings/renderSettings`；
  `openSearch/closeSearch/searchOpen/showModal/closeModal/modalOpen/confirmDlg/openWsDialog/toast/renderApproval/approve`；
  `renderDockTeamwork/renderDockArchives/renderDockNotices/syncTwPoll/openWorkerWindow/showReport`；
  `renderChat/renderChatHead/renderPanes/loadSessionDetail/emptyState`。
- 只改自己拥有的文件（§8）；生成物 `src/ui/index.html`、`src/cell-ui.hpp` 只由 `python build_ui.py` 产出。
- 新 CSS 走新文件（按文件名排序追加在旧层之后），不要改别人的 CSS 文件。

### 7.1b 流式输出期间不许重建列表（2026-11 修复）

`markChat(ws)` 每条 SSE 事件都会调度一次 `renderSidebar` / `renderTabbar` /
`renderFoot`。旧实现每次都 `replaceChildren`，于是「按下 ✕ → 松开时节点已被换掉」
的 click 永远不会发出，用户看到的是**页签关不掉、点另一条会话没反应、分组点不开**。
两条规矩：

1. **指纹守卫**：`renderSidebar(force)` / `renderTabbar(force)` /
   `renderFlowWsSidebar(force)` 先算一份内容指纹（`sidebarSig` / `tabbarSig` /
   `flowWsSig`），不变就直接 return，一个节点都不碰。真正变了（运行态、未读、活动
   页、标题、条数、折叠状态）才重建 —— 那是 O(回合) 级别，不是 O(事件)。
   需要无条件重建的调用点显式传 `true`（例：折叠分组的 press 处理里）。
2. **按下即生效**：列表里的可点元素（页签本体与 ✕、会话行与删除、分组头、FlowLink
   对端会话行）一律走 `onPress(node, fn)`（`00-core.js`）：`pointerdown` 就执行，
   随后的 `click` 只作为键盘（Enter/Space 没有 pointerdown）的兜底。子元素要吞掉
   事件时自己 `stopPropagation`（页签上的 ✕）。

配套的两处「显示的是假的」：

* **运行中的活数据**：`syncLiveTick()` 只在**有工作区忙**的时候起一个 2.5s 的表，
  补刷 `sessions.list`（侧栏标题/条数）与 `usages.summary`（5s 一次）——新建的会话
  在第一轮里也能看到真实的条数与用量；全部空闲立刻停表，静态界面没有轮询。
* **右侧栏不自己弹**：Teamwork 面板只在「本会话的任务列表此前已经读过」
  （`t.jobsFor === t.session`）时，才因为「出现了新任务」自动展开。没有基线时
  （刚建的新会话）那一趟拉回来的全部会被判成新任务，面板就会毫无缘由地弹出来。
* `sessions.list` 的 `busy` 是「当前这条会话在跑」，不是整条工作区：同组其它会话
  不该跟着亮「运行中」。

### 7.2 面板注册（T-panels）
```js
// js/08b-panels.js（加载顺序在 08-mock.js 之后、09-boot.js 之前）
window.Panels = {
  names: ['files', 'git', 'terminal'],
  has(name),
  render(name, body, tab),   // 渲染进 #dockBody；body 每次 renderDock 时清空重建
  refresh(name),             // 面板可见时强制重拉
  init(),                    // boot 时调用一次
};
window.openFilePanel = () => openDock('files');
window.openGitPanel  = () => openDock('git');
window.openTerminal  = () => openDock('terminal');
window.openQuickOpen = null; // 由 T-panels 赋值
```
Lead 的 `renderDock()` 分发：`start` → 内置开始页；`Panels.has(name)` → `Panels.render`；其余走旧 `renderDockTeamwork/Notices/Archives`。boot 在 wireEvents 后调用 `Panels.init()`。

### 7.3 快照/演示（T-chat + T-panels）
- `08-mock.js`（T-chat）默认演示数据应展示「有内容的会话」：2 个工作区、当前会话含用户/助手/思考/工具/通知消息与一条流式回答；`?demo=empty` 才回到空态 hero；`?demo=stream` 停在流式中。
- 新面板 mock：T-panels 在 `08b-panels.js` 里包装 `Mock.api`（加 git.* fs.* term.* 分支），数据要真实（仓库 cell-app、分支 main、2 个 worktree、3 个变更文件、5 条提交、目录树、终端示例输出）。
- 截图 URL 约定：`file:///…/src/ui/index.html?mock=1&dock=start|files|git|terminal|teamwork|notices|archives`、`&demo=empty|stream`、`&settings=1`（Lead 的 boot 负责解析 dock/settings；demo 参数由 mock 处理）。`&dock=usages` 是例外：它不开右栏，而是展开侧栏的用量收纳浮层（§5.10），保留给截图/调试。

### 7.4 后端就绪前
T-panels 先按 §6 契约 + mock 开发；T-core 完成后联调（真实 `?mock=0` + `cell-app.exe --headless 8787 --ui src/ui/index.html`）。

## 8. 文件所有权（唯一写者）

| 成员 | 文件 |
|---|---|
| **lead** | `docs/ui-redesign.md`、`src/ui/src/index.html`、`css/00-tokens.css 01-base.css 02-atoms.css 03-molecules.css 04-layout.css 07-motion.css`、`js/00-core.js 02-render.js 03-layout.js 09-boot.js`、README.md（收尾） |
| **chat** | `js/02-render2-chat.js、css/05-stream.css、css/06-flow.css、css/06b-sidepanels.css（新）、js/03-teamwork.js、js/04-notices.js、js/08-mock.js` |
| **composer** | `js/05-composer.js、css/05b-composer.css（新）` |
| **settings** | `js/06-settings.js、js/07-overlays.js、css/06b-settings.css（新）、css/07b-overlays.css（新）` |
| **panels** | `js/08b-panels.js（新）、css/08-panels.css（新）` |
| **core** | `src/cell-app-tools.hpp（新）、src/cell-app-core.hpp（仅 dispatch 2~3 行 + include）、docs/api-tools.md（新）` |
| **verify** | `_scratch/tools/**、_scratch/shots/**`（只读源码） |

新文件会被 build_ui.py 自动按文件名排序拼装；不要手工改 `src/ui/index.html` / `src/cell-ui.hpp`。

## 9. 验证协议

1. UI 构建：`python build_ui.py --html`（exit 0；`--check` 校验生成物）。
2. 截图：T-verify 提供 `_scratch/tools/shot.mjs`（Edge headless + CDP）：
   `node _scratch/tools/shot.mjs --url <file://…> --out _scratch/shots/<name>.png [--wait 1200] [--eval "js"] [--w 1600 --h 1000]`。
   统一场景：hero、chat、files、git、terminal、teamwork、notices、settings、quickopen、approval、narrow(1180x820)。
3. C++：T-core 用 `cmake --build build`；完成后跑 `build/cell-app.exe --smoke` 与 `--headless 8787 --ui src/ui/index.html` 冒烟（curl /api/cmd/git.status）。T-verify 不并发编译（等 core 完成）。
4. 视觉验收：Lead 按参考图检查层级/留白/字号/色彩；截图归档 `_scratch/shots/`。
5. 功能验收：mock 面板可交互；真实后端命令有返回；快捷键不冲突；prefers-reduced-motion 下不抖。

## 10. 协作纪律

- 只改所有权内的文件；要动别人的文件先发消息给 Lead。
- 小步前进：先保证 `python build_ui.py --html` 通过；页面 JS 报错会让整个 mock 白屏。
- 不引入依赖、不改 CMake/构建脚本、不跑 git checkout/reset/clean、不提交 commit。
- 完成/受阻时向 Lead 报告：任务 id、改了哪些文件、自测命令与结果、剩余风险、需要谁配合。