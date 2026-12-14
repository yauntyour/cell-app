# cell-app 桌面工作台命令（git.* / fs.* / term.*）

> 实现在 src/cell-app-tools.hpp，由 src/cell-app-core.hpp 的 exec_command 在
> 原有命令之后分发。契约来源：docs/ui-redesign.md 第 6 节。
> 前端面板（js/08b-panels.js）按本文件的 JSON 形状对接。

## 调用方式

所有命令都走现有的命令总线（桌面 WebView 与 HTTP 服务共用）：

- POST /api/cmd/<name>，body 为 JSON 对象（Content-Type: application/json）
- 返回 JSON 对象：{"ok":true, ...} 或 {"ok":false,"error":"..."}

请求的公共字段：

| 字段 | 类型 | 说明 |
|---|---|---|
| ws   | string? | 工作区 key；缺省 = 活动工作区。未知 ws 返回 {"ok":false,"error":"unknown workspace: ..."} |
| cwd  | string? | 绝对目录；缺省 = 该工作区的 cwd。传 cwd 时可以在"尚未作为工作区打开"的目录上直接操作（Git/文件面板浏览用） |

响应里的绝对路径使用本机风格（Windows 反斜杠）；fs.* 返回的工作区内部路径使用
相对 cwd 的 generic 路径（正斜杠），可直接回传给 fs.* 命令。

## 命令表

### git.status {cwd?}

~~~
-> {ok, repo, root, branch, detached, ahead, behind, dirty_count,
    files:[{path,status,add,del,staged}],
    worktrees:[{path,branch,head,current,is_main,detached,locked,prunable}],
    is_main}
~~~

- repo: 主仓库目录名；root: 主 worktree 绝对路径（linked worktree 里也返回主仓库根）
- branch: 当前分支名；detached 时返回短 sha；detached: bool
- ahead/behind: 相对 upstream 的提交数（无 upstream 时为 0）
- files: 工作区变更，path 为仓库根相对路径；status 是单个字母
  （M/A/D/R/C，未跟踪与冲突都为 U）；add/del 为行数（二进制/未跟踪大文件为 0）；
  staged = 是否有已暂存部分
- worktrees: 与 git.worktrees 的条目相同；is_main = 当前目录是否主 worktree
- 不是 git 仓库时返回 {"ok":false,"error":"fatal: not a git repository ..."}

### git.worktrees {cwd?}

~~~
-> {ok, root, repo_name, current, worktrees:[{path,branch,head,current,is_main,detached,locked,prunable}]}
~~~

- root: 主 worktree 绝对路径；repo_name: root 的目录名
- current: 当前 worktree 的绝对路径
- 每个条目: path 绝对路径；branch 分支名（detached 时为空）；head 完整 40 位 sha；
  current/is_main/detached/locked/prunable 均为 bool

### git.worktree.add {cwd?, branch, base?, path?, create_branch?}

~~~
-> {ok, path, branch}
~~~

- branch 必须匹配 ^[A-Za-z0-9][A-Za-z0-9._/-]{0,120}$ 且不含 ".."、不以 ".lock" 结尾
- base: 新分支的起点（默认 HEAD），同样按分支名白名单校验
- path: 缺省 <主仓库根>/.worktrees/<branch 中的 '/' 换成 '-'>；相对路径按主仓库根解析；
  必须不存在；不允许落在 .git 内
- create_branch: 该分支不存在时默认 true（新建）；已存在时默认 false（挂到已有分支）。
  显式 create_branch=true 且分支已存在、或 false 且分支不存在，都返回错误
- 成功后往 <git-common-dir>/info/exclude 追加 ".worktrees/"（已有则不重复）

### git.worktree.remove {cwd?, path, force?}

~~~
-> {ok}
~~~

- path 必须是已注册的 worktree（相对路径按主仓库根解析）；主 worktree 拒绝移除
- force=true 时透传 git 的 --force（丢弃未提交改动）

### git.branches {cwd?}

~~~
-> {ok, current, local:[names]}
~~~

- current: 当前分支名（detached 时为空字符串）；local: 本地分支名列表（字典序）

### git.log {cwd?, limit?=20, skip?=0}

~~~
-> {ok, commits:[{hash,short,subject,author,email,time,rel,parents:[sha],refs:[name]}], skip}
~~~

- limit 取值 1..500（默认 20）；skip 跳过前 N 条（分页：面板请求 limit+1 判断还有没有更多）
- hash: 完整 sha；short: 前 10 位；time: UTC ISO 8601（YYYY-MM-DDTHH:MM:SSZ）；
  rel: 中文相对时间（刚刚 / N 分钟前 / N 小时前 / N 天前 / N 个月前 / N 年前）
- refs: 指向该提交的本地分支 / 远端跟踪分支 / 标签短名（如 main、origin/main、v1.2）
- 空仓库（还没有 commit）返回 {"ok":true,"commits":[]}

### git.show {cwd?, hash, path?, patch?}

~~~
-> {ok, hash, short, author, email, time, rel, subject, body, parents:[sha], refs:[name],
    files:[{path,status,add,del,binary}], patch?, truncated?, binary?}
~~~

- hash: 4..40 位十六进制 sha（不接受任意 revision 文本）
- 缺省只返回元信息与逐文件统计（合并提交可能没有逐文件差异）
- path: 仓库根相对或绝对路径，必须留在仓库内 → 额外返回该文件在这次提交里的 patch
- patch=true: 返回整次提交的 unified diff（上限 256 KiB，truncated:true；二进制 binary:true）
- body: 完整提交信息（raw 的 4 空格缩进已去掉）

### git.stage {cwd?, paths? | path?, all?}

~~~
-> {ok, count}
~~~

- paths: 仓库根相对或绝对路径数组；path: 单个路径；all=true: 全部改动
- 等价于 `git add -A -- <paths>`；每个路径都做 canonical 校验，越界返回
  "path escapes the repository: ..."

### git.unstage {cwd?, paths? | path?, all?}

~~~
-> {ok, count}
~~~

- 等价于 `git restore --staged -- <paths>`（老版本 git 退到 `git reset -q HEAD --`；
  空仓库没有 HEAD 时用 `git rm --cached`）

### git.discard {cwd?, paths? | path?, all?}

~~~
-> {ok, paths:[...]}
~~~

- 已跟踪文件：`git restore --worktree --`（老版本退到 `git checkout --`）
- 未跟踪文件：`git clean -f --`（all=true 时 `clean -fd`）
- **不可恢复**：面板在调用前会弹确认框

### git.commit {cwd?, message, all?, amend?}

~~~
-> {ok, hash?, short?, subject?, output}
~~~

- message 必填（去掉首尾空白后为空 → "commit message is empty"）；支持多行
- all=true: 先 `git add -A` 再提交；amend=true: `git commit --amend`
- 提交信息经临时文件传给 `git commit -F`（cmd.exe 会改写引号、%…%、换行）
- 钩子（pre-commit/commit-msg）照常运行，失败原样返回；不跳过任何钩子

### git.checkout {cwd?, branch, create?}

~~~
-> {ok, branch, created}
~~~

- branch 走严格白名单（同 worktree.add）；create=true 时 `git checkout -b`
- 工作区有冲突改动时 git 自己会拒绝，错误原文返回

### git.fetch {cwd?, remote?}

~~~
-> {ok, output}
~~~

- `git fetch --prune [remote]`；remote 白名单（A-Z a-z 0-9 . _ -，≤64）
- 网络命令设置 `GIT_TERMINAL_PROMPT=0`：不会卡在凭据提示上，失败立即返回

### git.pull {cwd?, remote?, branch?}

~~~
-> {ok, output}
~~~

- `git pull --no-edit [remote [branch]]`（非交互，冲突时返回 git 的错误原文）

### git.push {cwd?, remote?="origin", branch?, set_upstream?}

~~~
-> {ok, output}
~~~

- 缺省 `git push`（用已有 upstream）；set_upstream=true 时 `git push -u <remote> <branch>`
- 没有 upstream 时 git 的报错会返回给前端，面板据此提示"推送并设置上游"
- 网络命令同 fetch：`GIT_TERMINAL_PROMPT=0`

### git.numstat {cwd?}

~~~
-> {ok, files:[{path,add,del,binary}]}
~~~

- 相对 HEAD 的全部改动（暂存 + 未暂存）+ 未跟踪文件（add = 行数）
- path 为仓库根相对路径；binary: true 时 add/del 为 0

### git.diff {cwd?, path?, staged?}

~~~
-> {ok, diff, truncated, binary}
~~~

- 缺省为工作区 vs 暂存区（git diff）；staged=true 为暂存区 vs HEAD（git diff --cached）
- path: 仓库根相对或绝对路径，必须留在仓库内；缺省 = 整个 diff
- 未跟踪文件会合成一个 "new file" 的 unified diff（便于面板点击 U 条目查看内容）
- diff 上限 256 KiB（truncated:true）；二进制文件 binary:true

### git.init {cwd?}

~~~
-> {ok, root}
~~~

- 已是仓库：直接返回主 worktree 路径；否则在 cwd 执行 git init 并返回该目录

### fs.list {cwd?, path?=""}

~~~
-> {ok, path, entries:[{name,path,dir,size,mtime}], truncated}
~~~

- path 为 cwd 相对路径（"" = cwd 本身），绝对路径必须在 cwd 内
- entries 单层列表：目录优先，再按名称（不区分大小写）排序；path 为 cwd 相对 generic 路径
- size: 文件字节数（目录 0）；mtime: Unix 秒（last_write_time 换算）
- 最多 2000 条（truncated:true）

### fs.read {cwd?, path}

~~~
-> {ok, path, size, text, binary, truncated, lines}
~~~

- 上限 512 KiB / 5000 行；超过时截断并 truncated:true
- 含 NUL 字节视为二进制：binary:true、text:""、lines:0
- path 为 cwd 相对 generic 路径；size 为文件真实大小；lines 为返回文本的行数

### fs.find {cwd?, q, limit?=80}

~~~
-> {ok, files:[{name,path}]}
~~~

- 在 cwd 下递归找文件（跳过 .git node_modules build .cell .worktrees .cache dist out target
  __pycache__ .venv venv .idea .vscode .next .gradle）；有 rg 时用 rg --files，否则 std::filesystem
- q 为路径子串（不区分大小写，空串 = 列出前 limit 个文件）；最多扫描 3000 个文件
- limit 取值 1..500；path 为 cwd 相对 generic 路径

### term.open {cwd?, cols?=80, rows?=24, shell?, force?, new?, id?, name?, ws?}

~~~
-> {ok, id, ws, cwd, shell, name, cols, rows, pid, alive, reused, seq, backlog}
~~~

- 启动（或复用/接管）一个**真实终端会话**：常驻 shell 跑在伪终端上（Windows ConPTY /
  POSIX forkpty），Windows 缺省用 `%COMSPEC%`（cmd.exe），可用 `shell` 覆盖；
  `name` 是该会话的显示名（缺省取 shell 文件名，如 `powershell`）
- **一个 ws 可以同时拥有多个 shell**（终端面板每个页签一个，各自一个读线程）：
  - `new:true` → 一定新开一个（并成为该 ws 的「最新」会话），页签「+」用这个
  - `id:"t3"` → 接管已在运行的会话：登记新的监听者、必要时 resize，返回
    `reused:true` 与 `backlog`（页面刷新 / 切页签靠它重放画面）。id 不存在或已退出
    返回 `{"ok":false,"error":"unknown terminal session: t3"}`
  - 两者都不传 → 老行为：复用该 ws 最新存活会话（未传 ws 时以 cwd 为键），
    返回 `reused:true` 与 `backlog`（最近 ≤512 KiB 原始输出字节的 base64，可为 ""）
- 并发 open 同一个 ws 且都用缺省复用语义时，注册表只保留一个 shell，后到者拿到同一
  id（被丢弃的候选进程会被关闭）；`new:true` 不参与这个仲裁
- `force:true` 表示强制换新 shell：旧会话先从注册表移除并关闭，它的订阅者会收到一条
  `term.exit (code 0)`；之后输入旧 id 返回 `unknown terminal session`
- cols 取值 2..1000（缺省 80；数字字符串也接受），rows 2..500（缺省 24）
- `ws` 与事件里的 `ws` 一致（cwd_key），前端据此路由

### term.input {id, data | text, ws?}

~~~
-> {ok}
~~~

- `data` = base64(原始字节)；`text` = 原始 UTF-8 字符串（调试用，二者取一）
- 一次调用可以是一整段按键序列：`"echo hi\r"`、`"\u0003"`(Ctrl+C)、
  `"\u001b[A"`(↑)、`"\u0009"`(Tab，交给 shell 做补全)
- 会话不存在返回 `{"ok":false,"error":"unknown terminal session"}`

### term.resize {id, cols, rows, ws?} → {ok, cols, rows}
### term.close {id?|ws?, ws?} → {ok, closed:true}
- 关闭是显式结束会话：其它仍连着该会话的客户端会收到一条 `term.exit (code 0)`；
  同一会话的 exit 事件最多一条（子进程自然退出与 close 竞争时不会重复）
### term.list {ws?} → {ok, sessions:[{id, ws, cwd, shell, name, cols, rows, pid, alive}]}
- 列出会话（`ws` 相同才返回；可能包含已退出但尚未关闭的会话，`alive:false`）：
  页面刷新后前端用它把同一工作区的 shell 接管成页签

会话输出**不**通过命令响应返回，而是走既有事件流（`GET /api/events`，即
core.bus）：前端 `handleEvent` 把 `term.*` 交给 `window.CellTerm.onEvent`。

~~~
{"t":"term.out",  "ws":"<cwd_key>","id":"<sid>","seq":N,"d":"<base64 字节>"}
{"t":"term.exit", "ws":"<cwd_key>","id":"<sid>","code":N}
{"t":"term.error","ws":"<cwd_key>","id":"<sid>","error":"..."}
~~~

`d` 是原始字节的 base64，**不保证 UTF-8 边界完整**：前端必须流式解码
（`TextDecoder('utf-8',{stream:true})`），否则多字节字符/汉字会被截断。

### term.exec {cwd?, cmd, timeout_s?=120}

~~~
-> {ok, exit_code, output, stderr, duration_ms, truncated}
~~~

- 通过 cell::plat::spawn_cmd 执行（Windows 自动 cmd.exe /c，POSIX /bin/sh -c），
  超时整棵进程树被杀，exit_code = 124
- timeout_s 取值 1..600；duration_ms 为实际耗时
- output/stderr 各上限 256 KiB（truncated:true 表示任一被截断）
- 进程启动失败才返回 ok:false；命令非零退出仍是 ok:true，由 exit_code 表达

### tasks.list {ws?} → {ok, running, tasks:[...]}

~~~
tasks: [{id, tid, cmd, wd, session, running, killed, exit, elapsed, tail}]
~~~

- 数据源是引擎的 `cell::bg` 注册表：`exec` 工具带 `background:true` 时，命令被挂到
  **一条独立线程**上（不是工具线程池的槽位），这里列出的就是那些进程
- `id` 形如 `t1`/`t2`（进程内单调、不复用）；`tid` 是挂载线程的 id（十六进制，仅供展示）；
  `exit` 运行中为 -1，结束后是真实退出码；`elapsed` 是**下发这一刻**已跑的秒数
  （前端自己加上之后流逝的时间）；`tail` 是最近 2 KB 的输出
- 任务开始/结束时后端会向事件流推一条 `{"t":"tasks", ...}`（同样带全量列表），
  前端据此刷新，不必轮询
- 同时最多 32 个后台任务；后台任务没有超时，随应用退出被统一终止

### tasks.output {ws?, id} → {ok, text}

某个后台任务的输出尾巴（stdout+stderr 按到达顺序交织，最多 8 KB）。

### tasks.kill {ws?, id} → {ok, message, running, tasks}

~~~
-> {ok:true, message:"task t2 killed (exit=130)", running:0, tasks:[...]}
~~~

- 先终止再取快照（返回的 tasks 已经反映结果），`exit=130` 表示被取消
- 杀的是整棵进程树（Windows job object / POSIX 进程组），孙子进程一并回收
- 任务已经结束时 message 为 "already finished"，仍然返回 ok:true
- **用户终止**会和「自己跑完」区分开：`kill` 会先给任务打上 user-kill 标记，任务线程
  随后往**产生它的会话**投一条 notice（`from=user`、`topic=bg-task-terminated`，
  内容以 `TERMINATED BY THE USER` 开头，附退出码与终止前的输出尾巴），模型下一
  轮就会看到「这条后台任务是被用户停掉的，不要再等它、也不要擅自重跑」。
  正常退出仍走原来的 `from=bg-task`、`topic=background-task-finished`
- notice 以 **user 角色消息**注入转录（带 `notice` 记录字段，UI 仍渲染成通知卡）：
  回合跑到一半时在下一个轮次边界送达；会话空闲时通知会**自动唤醒**一轮，让模型
  继续处理后台任务的结果（桌面壳的 notice watcher 负责排唤醒回合）
- 通知**在 `kill` 返回之前**就已写进会话的待投队列：用户停掉任务后立刻发下一条消息，
  那一回合也能拿到这条 notice（不会漏到再下一轮）
- 快照里的 `killed:true` 表示该任务是用户终止的（面板据此显示「已终止」而不是退出码）

### tool.cancel {ws?, call} → {ok}

终止**单个正在运行的工具调用**（工具列表行右侧的停止按钮），回合本身继续：

~~~json
POST /api/cmd/tool.cancel   {"call":"c7"}
-> {"ok":true}
~~~

- `call` 是 `tool_begin` / `tool_end` 事件里的调用句柄（`c1`、`c2`… 每回合单调递增）；
  它只在该批工具执行期间有效，跑完后再发会得到
  `{"ok":false,"error":"no running tool call 'c7' - it may already have finished"}`
- 命中后引擎把这一次调用的结果**固定**为 `User terminated this toolcall`（状态
  `terminated`，前端按「已终止」的黄点显示），其余调用与后续轮次照常
- `exec` 的等待循环每 ~50 ms 轮询令牌，命中即杀掉整棵进程树；`edit`/`write` 这类
  短调用会在开始前/结束后检查令牌
- 同一消息里的多个 `exec` 会排队请求审批（一次只问一张卡）；若某次调用在**排队期间**
  被终止，轮到它时不再弹卡，直接按已终止结算
- 事件流会先推一条 `{"t":"tool_terminating","ws":…,"call":"c7"}`（多客户端同步「终止中」），
  随后照常推 `tool_end`
- 与 `stop` 的区别：`stop` 是整回合停止（含杀掉正在跑的 exec、拒绝后续调用），
  `tool.cancel` 只针对一行

## 安全约定
- fs.*：路径先 canonical（跟随 symlink/junction）再做 cwd 前缀校验；".." 或绝对路径越界返回
  "path escapes the workspace: ..."
- git.*：分支/远端名严格白名单；所有交给 shell 的参数都会加引号；git.diff 的 path 与
  git.stage/unstage/discard/show 的 paths 都必须留在仓库内；提交信息经临时文件传给
  `git commit -F`（cmd.exe 会改写引号、%…%、换行），钩子照常运行、不跳过
- 所有子进程都有超时与进程树清理；输出有硬上限，事件流不会被超大输出拖死；网络命令
  （fetch/pull/push）设置 `GIT_TERMINAL_PROMPT=0`，不会卡在凭据提示上
- 这些命令只读为主；git.worktree.add/remove、git.init、git.stage/unstage/discard/commit/
  checkout、git.fetch/pull/push、term.exec 会写文件系统或访问网络（文件面板 / 终端 / Git
  面板的用户显式操作），命令总线本身仍受 loopback Host/Origin 校验保护（同其它命令）
- term.open/input/resize/close 会启动并驱动一个**真实 shell 进程**（权限与用户终端相同）：
  仍只对 loopback + 同源客户端开放；应用退出时所有会话被统一关闭（`app::term::shutdown_all`）

## 示例

HTTP（curl，在仓库目录 D:/Developments/CXX/cell-app 上）：

~~~
curl -s -X POST http://127.0.0.1:8787/api/cmd/git.status \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app"}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/git.worktrees \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app"}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/git.log \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","limit":3}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/fs.list \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","path":"src"}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/fs.read \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","path":"docs/ui-redesign.md"}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/fs.find \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","q":"panel","limit":10}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/term.exec \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","cmd":"git status --short"}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/git.worktree.add \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","branch":"feat/demo","create_branch":true}'

curl -s -X POST http://127.0.0.1:8787/api/cmd/git.worktree.remove \
     -H "Content-Type: application/json" \
     -d '{"cwd":"D:/Developments/CXX/cell-app","path":"D:/Developments/CXX/cell-app/.worktrees/feat-demo"}'
~~~

未打开工作区时也能用（传 cwd）：

~~~
curl -s -X POST http://127.0.0.1:8787/api/cmd/git.status \
     -H "Content-Type: application/json" -d '{"cwd":"D:/some/other/repo"}'
~~~

返回样例（git.status，节选）：

~~~
{"ok":true,"repo":"cell-app","root":"D:\\Developments\\CXX\\cell-app","branch":"main",
 "detached":false,"ahead":0,"behind":1,"dirty_count":2,"is_main":true,
 "files":[{"path":"README.md","status":"M","add":3,"del":1,"staged":false},
          {"path":"docs/new.md","status":"U","add":12,"del":0,"staged":false}],
 "worktrees":[{"path":"D:\\Developments\\CXX\\cell-app","branch":"main",
               "head":"1233c743ffc4f082178cf28347ae30b5af30714b","current":true,
               "is_main":true,"detached":false,"locked":false,"prunable":false}]}
~~~

## 错误约定

- 参数错误（缺 path/cmd/branch，分支名非法等）：{"ok":false,"error":"<说明>"}
- 不是 git 仓库：{"ok":false,"error":"fatal: not a git repository ..."}（前端显示非仓库态）
- 路径越界：{"ok":false,"error":"path escapes the workspace: ..."}
- git 失败：{"ok":false,"error":"<git stderr 首部，上限 2KB>"}
- 未知子命令：{"ok":false,"error":"unknown command: <name>"}
