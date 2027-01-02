# Contributing to Ask Dr. Martin

> 如何本地运行、修改和测试 “Ask Dr. Martin”。
>
> How to run, change, and test “Ask Dr. Martin”.

**文档语言 / Languages:** [中文](#中文) · [English](#english) · [README](README.md)

---

## 中文

### 贡献者指南

#### 技术栈与架构

- **前端**：原生 HTML + CSS + JavaScript，无打包器、无构建步骤、无运行时 npm 依赖。
- **后端**：一套共享业务逻辑 `src/api/`，由两个很薄的适配层复用：
  - `functions/api/[[path]].js` → Cloudflare Pages Functions（线上 `/api/*`）；
  - `server/dev.mjs` + `server/d1-node.mjs` → 本地 Node 开发服务器（`node:sqlite` 模拟 D1）。
- **数据库**：Cloudflare D1（SQLite 兼容），schema 在 `schema.sql`。
- **第三方前端库**：`public/vendor/` 本地托管（marked、DOMPurify、KaTeX + mhchem），不走 CDN。

```
浏览器 (public/)
   │  fetch /api/*
   ▼
functions/api/[[path]].js ──► src/api/handler.js ──► D1 (binding: DB)
                                   ▲
          server/dev.mjs ──────────┘  （本地：node:sqlite，经 server/d1-node.mjs 适配）
```

#### 目录结构

```
public/                        Cloudflare Pages 的构建输出目录
  index.html                   页面结构：顶栏、横幅、五个标签页、弹窗
  styles.css                   全部样式（响应式、Markdown/KaTeX 样式等）
  assets/hero-banner.jpg       横幅图（课本页面裁切修复，已获授权）
  js/config.js                 可选：window.ADM_API_BASE 指向另一个 API 域名
  js/data.js                   静态数据：归档问答、示例 club 后备、新闻、服务、指南
  js/ai.js                     AI 设置读写/迁移、system prompt、OpenAI 兼容请求与错误映射
  js/auth.js                   账户/问答/设置接口客户端、会话持久化
  js/markdown.js               Markdown + KaTeX (with mhchem) 渲染（块级与行内 `renderInline`）、DOMPurify 清洗
  js/app.js                    标签页路由、账户表单、Q&A 视图、Home 渲染、弹窗、toast
  vendor/                      本地第三方库（含 licenses/）
    marked.umd.js              marked 18.4.2（Markdown）
    purify.min.js              DOMPurify 3.5.2（HTML 清洗）
    katex/                     KaTeX 0.19.1：katex.min.js/.css、mhchem.min.js、fonts/*.woff2

functions/api/[[path]].js      Pages Function 入口，把请求交给 handleApi
src/api/                       可在 Workers 与 Node 间共享的 ES 模块
  handler.js                   路由、校验、D1 查询、限流、设置加解密
  http.js                      JSON/错误/CORS、请求体读取、邮箱与 Bearer 解析
  crypto.js                    PBKDF2 密码哈希、AES-GCM、随机令牌、SHA-256
server/                        本地开发用（不部署）
  dev.mjs                      静态文件服务 + 调同一个 handler
  d1-node.mjs                  node:sqlite → D1 prepare/bind 适配
schema.sql                     users / sessions / answers / user_settings / answer_guidelines / clubs / club_members / soul_entries / app_meta
wrangler.toml                  Pages 项目配置与 D1 绑定
package.json                   npm scripts（无 dependencies）
README.md                      用户指南（中 / 英）
CONTRIBUTING.md                贡献者指南（中 / 英，本文件）
```

#### 本地开发

##### 方式 A：Node 开发服务器（推荐，最轻量）

```bash
npm start        # node server/dev.mjs，默认 http://127.0.0.1:8787
```

- 使用 Node 内置 `node:sqlite`（要求 Node ≥ 22.5），启动时会自动对本地库执行 `schema.sql`。
- 跑的 `src/api/` 代码与线上**完全相同**。
- 会读取项目根目录的 `.dev.vars`（shell 中已导出的同名变量优先）；`.dev.vars` 已被 `.gitignore` 忽略。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `SETTINGS_KEY` | 空 | 加密 `user_settings.api_key` 的主密钥；为空则明文存储并在启动时提示 |
| `PORT` | `8787` | 监听端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `ADM_DB` | `server/data/ask-dr-martin.db` | 本地 SQLite 文件路径 |

删除 `server/data/`（或 `ADM_DB` 指向的文件）即可重置本地账户与问答。

##### 方式 B：Wrangler / 真实 Workers 运行时

```bash
npm run db:init:local   # 首次：wrangler d1 execute ask-dr-martin-db --local --file=./schema.sql
npm run dev             # wrangler pages dev，终端会打印实际地址（默认 8788）
```

`.dev.vars` 用于给 Wrangler 提供 `SETTINGS_KEY`。本地 D1 状态在 `.wrangler/`（已忽略）。首次装 Wrangler 需要网络。

##### 直接打开 `public/index.html`

双击用 `file://` 打开也能用页面；`auth.js` 会把 API 请求指向 `http://127.0.0.1:8787`（需要本地服务已启动，接口允许 CORS）。也可以在 `public/js/config.js` 设置 `window.ADM_API_BASE`（或 `localStorage["adm.api.base"]`）指向其他域名。

#### API 参考

所有接口都在 `/api` 下，成功返回 JSON；错误统一为：

```json
{ "error": { "code": "invalid_credentials", "message": "Wrong email or password." } }
```

需要登录的接口带 `Authorization: Bearer <token>`。请求体上限 64 KB；JSON 解析失败返回 400 `invalid_json`，过大返回 413 `payload_too_large`。

| 方法 & 路径 | 登录 | 请求 / 说明 |
| --- | --- | --- |
| `POST /api/auth/register` | 否 | `{email, username, password}` → 201 `{token, expiresAt, user}`，`user` 含 `role`（`user` / `admin` / `owner`）。注册**只创建普通账号**（请求体里的 `role` 会被忽略），唯一例外是固定 Owner 邮箱 `david90062010@163.com` 在尚无 Owner 账号时注册会得到 `owner`。邮箱需合法、用户名匹配 `/^[a-zA-Z0-9._-]{3,20}$/`、密码 8–200 字符；重复返回 409 `email_taken` / `username_taken` |
| `POST /api/auth/login` | 否 | `{email, password}`（不接受用户名）→ 200，响应同上（含 `user.role` 与 `banned`/`bannedAt`）。被封禁账号即使密码正确也返回 403 `account_banned`；同一 IP + 邮箱 15 分钟内失败 8 次后返回 429 `too_many_attempts`（按 isolate 计数，尽力而为） |
| `POST /api/auth/logout` | 可选 | 删除当前会话，返回 `{ok:true}` |
| `GET /api/auth/me` | 是 | `{user}`（含 `id`/`email`/`username`/`role`/`banned`/`bannedAt`/`createdAt`）；令牌无效、过期或账号被封禁返回 401 `invalid_session` |
| `PUT /api/auth/account` | 是 | 更新本人账户：`{username?, email?, currentPassword?, newPassword?}`。用户名/邮箱规则同注册；修改邮箱或设置新密码时必须提供正确的 `currentPassword`，新密码 8–200 字符。成功返回 200 `{user, passwordChanged}`（`user` 含 `role`）；当前会话保持有效，修改密码会删除该用户的其他会话。错误：400 `invalid_username` / `invalid_email` / `invalid_password` / `current_password_required` / `invalid_current_password`，409 `username_taken` / `email_taken` |
| `GET /api/admin/users` | 是（仅 `admin` / `owner`） | 列出账号（不含官方 `Dr. Martin` 系统账号，Owner 排最前）：`{users:[{id,email,username,role,banned,bannedAt,createdAt}], total}`，可选 `?q=` 按用户名/邮箱模糊搜索（最多 500 条）。未登录 401 `invalid_session`；普通账号 403 `forbidden` |
| `PUT /api/admin/users/:id/role` | 是（仅 `admin` / `owner`） | 修改其他账号的角色：`{role}` 只能是 `admin` 或 `user`。成功返回 200 `{user, updated}`（`user.role` 为新角色；角色未变化时 `updated:false`）。未登录 401 `invalid_session`；非管理员 403 `forbidden`；目标不存在或为系统账号 404 `user_not_found`；目标是 Owner 403 `owner_role_fixed`（管理员无法改变 Owner 权限）；修改自己的角色 403 `cannot_change_own_role`；目标已被封禁 403 `user_banned`；非法角色 400 `invalid_role` |
| `POST /api/admin/users/:id/ban` | 是（仅 `admin` / `owner`） | 永久封禁其他账号：设置 `users.banned_at` 并立即删除该用户的所有会话，返回 200 `{user, banned:true}`（重复封禁返回 `alreadyBanned:true`）；被封禁账号之后登录返回 403 `account_banned`，已有令牌失效。未登录 401 `invalid_session`；非管理员 403 `forbidden`；目标是 Owner 403 `owner_cannot_be_banned`；封禁自己 403 `cannot_ban_self`；目标不存在或为系统账号 404 `user_not_found` |
| `GET /api/questions` | 否（公开） | 所有用户被回答过的**根问题**（不含追问）。`?limit=`（1–100，默认 50）`&offset=`（默认 0）。返回 `{questions:[{id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}], total, limit, offset}`；带令牌时 `mine` 标出本人条目，别人的回答会去掉开头的 `Hi <名字>,` 问候语。`total` 统计根问题数量 |
| `GET /api/questions/lookup` | 否（公开） | `?question=...` 按归一化规则（忽略标点、空格和大小写）查找已存在的**根问题**，返回 `{question: {id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining} 或 null}` |
| `GET /api/questions/:id/followups` | 否（公开） | 列出某个 thread 下的追问（按 `created_at` 升序）：`{threadId, followUps:[{id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`。`:id` 可以是共享根问题 id，也可以是内置归档 thread id（`seed-running`）；带令牌时 `mine` 标出本人追问，别人的回答去掉开头问候语；未知或已删除 thread 返回空数组 |
| `POST /api/questions/:id/followups` | 是 | 为共享根问题或内置归档 thread 添加追问：`{question, answer, guidelines?}`，校验规则同 `POST /api/answers`。成功返回 201 `{followUp}`（含 `threadId` 与 reanswer 字段）；未登录 401 `invalid_session`；`:id` 不存在或是追问而非根问题时 404 `answer_not_found`；问题/回答长度非法 400 `invalid_question` / `invalid_answer` |
| `GET /api/answers` | 是 | 当前用户自己的**根问题**：`{answers:[{id,question,answer,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`（Q&A 页面现在用 `/api/questions`） |
| `POST /api/answers` | 是 | 新增根问题：`{question, answer, guidelines?}`（问题 3–500 字符、回答 1–8000 字符；`guidelines` 是可选对象 `{title, sections:[{title, items:[string]}]}`）。如果已有相同**根问题**（忽略标点、空格和大小写），不会插入也不会更新，返回 200 `{answer, duplicate:true, updated:false}`；新插入返回 201 `{answer, duplicate:false, updated:false}`，`answer` 含 `author`/`authorRole`/`mine`/`guidelines`/`threadId`/`reanswerCount`/`reanswersRemaining` |
| `POST /api/answers/:id/guidelines` | 是 | 为缺少 guidelines 的已有回答（包括追问）补存 guidelines：`{guidelines:{title, sections:[{title, items:[string]}]}}`。任意已登录用户可填，但只在该回答尚无 guidelines 时写入（已有则原样返回、不覆盖）；返回 200 `{answer, updated}`，`updated` 表示本次是否写入；未登录 401、回答不存在 404 `answer_not_found`、空/非法 guidelines 400 `invalid_guidelines` |
| `POST /api/answers/:id/reanswer` | 是（仅提问者本人） | 重新回答自己的问题（根问题或自己的追问）：`{answer, guidelines?}`（回答 1–8000 字符；guidelines 可选）。仅提问者本人可调用，否则 403 `forbidden`；每次成功后 `reanswer_count` 加 1，**每个问题最多 5 次**，已用完返回 409 `reanswer_limit_reached`；用新的 `guidelines` 覆盖旧指南（未提供时删除旧指南）。返回 200 `{ok:true, updated:true, answer}`，`answer` 含新的 `reanswerCount`/`reanswersRemaining`。未登录 401 `invalid_session`、不存在 404 `answer_not_found`、空/过长回答 400 `invalid_answer` |
| `DELETE /api/answers/:id` | 是 | 删除自己保存的问题或追问：成功返回 200 `{ok:true, id}`；删除根问题时会同时级联删除它的所有追问及其 guidelines，删除追问只删该条追问；未登录 401、不是自己的问题 403 `forbidden`、不存在 404 `answer_not_found` |
| `GET /api/clubs` | 否（公开） | 当前用户能看到的 club（官方示例 club + 用户创建的 club）：public club 全部返回；private club 只在当前用户是成员（`myStatus` 为 `active`/`pending`）或是 owner 时返回。`{clubs:[{id,name,mode,city,level,schedule,place,blurb,visibility,inviteToken,author,authorRole,mine,memberCount,pendingCount,myRole,myStatus,canManage,createdAt}]}`。`visibility` 为 `public` / `private`；`inviteToken` 只对 owner 返回（其他人恒为空字符串）；`mine` 表示当前用户是 owner；`myStatus` 为 `active` / `pending` / `null`，`myRole` 为 `active` 时的 `owner` / `moderator` / `member`；`pendingCount` 仅对 owner/moderator 返回，其他人恒为 0；官方示例 club 的 `author` 为 `Dr. Martin` |
| `GET /api/clubs/:id` | 否（public club 或成员 / 带有效邀请 token） | 查看单个 club：`{club, invited}`。public club 任何人可看；private club 只有 owner/成员可看，其他人必须带 `?invite=<inviteToken>`，否则 404 `club_not_found`。`invited` 表示调用者正凭有效邀请链接访问一个尚未加入的 private club。`club` 结构与列表一致（`inviteToken` 仍只对 owner 返回） |
| `POST /api/clubs` | 是 | `{name, mode, city?, level?, schedule?, place?, blurb?, visibility?}`：`name` 3–80 字符；`mode` 必须是 `in_person` 或 `online`；`in_person` 时 `city` 必填（2–80 字符，精确到城市，保存前会通过地图解析为标准城市名，如 `北京市` → `Beijing`），`online` 忽略 `city`；`level` 为 `All levels` / `Beginner friendly` / `Intermediate` / `Advanced`（默认 `All levels`）；`schedule` ≤120、`place` ≤160、`blurb` ≤600；`visibility` 为 `public` / `private`，省略时默认 `public`，其他值 400 `invalid_visibility`。创建时会生成一个 `inviteToken`（用于 private club 的邀请链接）。创建者自动成为 `owner` 成员；返回 201 `{club}`，未登录 401 `invalid_session` |
| `PUT /api/clubs/:id` | 是 | 修改自己创建的 club，字段与校验同 `POST /api/clubs`（可在 public / private 之间切换；省略 `visibility` 时保持原值，已有 `inviteToken` 会保留，旧的邀请链接继续有效）；成功返回 200 `{club}`。未登录 401 `invalid_session`、club 不存在 404 `club_not_found`、不是创建者 403 `forbidden`（message: `You can only edit your own clubs.`） |
| `DELETE /api/clubs/:id` | 是 | 删除自己创建的 club（同时删除所有成员/申请记录）；成功返回 200 `{ok:true, id}`。未登录 401 `invalid_session`、club 不存在 404 `club_not_found`、不是创建者 403 `forbidden` |
| `GET /api/clubs/:id/members` | 是（仅 club 成员） | 查看 club 成员；只有该 club 的 active 成员（owner/moderator/member）可访问：未登录 401 `invalid_session`，已登录但不是 active 成员（包括 pending 申请者和非成员）403 `forbidden`，club 不存在 404 `club_not_found`。返回 `{club, myRole, myStatus, canManage, isOwner, members:[{userId,username,accountRole,role,isSelf,joinedAt}], pending:[{userId,username,accountRole,isSelf,requestedAt}]}`。`members` 只含 active 成员（按 owner → moderator → member 排序）；`pending` 仅对 owner/moderator 返回，其他人恒为空数组 |
| `POST /api/clubs/:id/join` | 是 | 申请加入 club：public club 创建 `pending` 申请（`requestPending:true`），官方示例 club 立即成为 `member`（`requestPending:false, autoApproved:true`）；private club 必须在请求体带上 owner 分享的邀请 token `{invite}`，缺失或不匹配 403 `invite_required`（public club 忽略该字段），带有效 token 时直接成为 `member`（`requestPending:false, autoApproved:true`）。已申请/已是成员时幂等返回 200；新申请返回 201。返回体含 `club` 和当前用户状态（`myStatus` / `myRole` / `canManage`）；待审核（pending）时 `members` 与 `pending` 均为空数组，不泄露成员名单；自动通过后返回完整成员列表。未登录 401 `invalid_session`、不存在 404 `club_not_found`、owner 自己 400 `already_owner` |
| `DELETE /api/clubs/:id/membership` | 是 | 退出已加入的 club（active）或撤回待审核申请（pending）：返回 200 `{ok, left, cancelled, club}`（不再包含成员列表）。active 成员退出会给 club 主人发一条 `club_member_left` 通知（`details: {type:'club_members', clubId, clubName}`），撤回 pending 申请则清理对应的待审核通知；未登录 401、不存在 404 `club_not_found`、owner 400 `owner_cannot_leave`、非成员/无申请 404 `membership_not_found` |
| `POST /api/clubs/:id/members/:userId/approve` | 是 | owner 或 moderator 通过某人的待审核申请（设为 active `member`）；返回 200 成员列表数据。通过待审核申请会给申请人发一条 `club_join_approved` 通知，并清理对应的待审核通知。未登录 401、非 owner/moderator 403 `forbidden`、目标不存在或不是待审核 404 `request_not_found`、目标是 owner 403 `owner_role_fixed` |
| `PUT /api/clubs/:id/members/:userId` | 是 | owner 或 moderator 修改非 owner 成员角色：`{role}` 可为 `member` 或 `moderator`；返回 200 成员列表数据。未登录 401、非 owner/moderator 403 `forbidden`、目标 owner 403 `owner_role_fixed`、目标不存在/非 active 404 `member_not_found`、非法角色 400 `invalid_role` |
| `DELETE /api/clubs/:id/members/:userId` | 是 | owner 或 moderator 移除成员或拒绝待审核申请；返回 200 `{ok, removed, rejected, ...}`。拒绝待审核申请会给申请人发一条 `club_join_rejected` 通知，并清理对应的待审核通知；移除 active 成员会给被移除者发一条无详情（`details: null`）的 `club_member_removed` 通知。未登录 401、非 owner/moderator 403 `forbidden`、目标是 owner 403 `owner_cannot_be_removed`、目标不存在 404 `member_not_found` |
| `GET /api/notifications` | 是 | 当前用户的通知（最新在前，最多 50 条）：`{notifications:[{id,kind,title,body,details,read,createdAt}], unreadCount}`。`kind` 是事件名（当前有 `club_join_request` / `club_join_approved` / `club_join_rejected` / `club_member_left` / `club_member_removed`）；`details` 是可选 JSON 对象，没有详情时为 `null`（客户端只在 `details` 非空时显示 `Check details`，没有详情时显示垃圾桶图标）。通知中心是通用的：当前 club 通知使用 `{type:'club_review'|'club_members'|'club', clubId, clubName, ...}`，`club_join_request` 另带 `actorId`/`actorName` 便于清理；未来功能可以自定义 `details`（客户端支持 `type`、`href`、`tab` 等通用跳转）。未登录 401 `invalid_session` |
| `POST /api/notifications/:id/read` | 是 | 将自己的某条通知标记为已读，返回 200 `{ok:true}`；未登录 401 `invalid_session` |
| `POST /api/notifications/read-all` | 是 | 将自己的全部未读通知标记为已读，返回 200 `{ok:true}`；未登录 401 `invalid_session` |
| `DELETE /api/notifications/:id` | 是 | 删除自己的某条通知，返回 200 `{ok:true, id}`；只会删除属于当前用户的通知，未登录 401 `invalid_session` |
| `GET /api/geo/reverse` | 否（公开） | `?lat=纬度&lon=经度&lang=语言`，返回 `{city, cityEn}`。服务端调用 BigDataCloud 反向地理编码（失败时回退 Photon；非英文语言会同时查英文城市名作 `cityEn`）；坐标非法返回 400 `invalid_coordinates`；查询失败返回空 `city`，前端回退为优先线上 club |
| `GET /api/geo/geocode` | 否（公开） | `?city=城市名`：先调用 Photon 前向地理编码（`osm_tag=place`、英文；不可用时回退 Nominatim）找到地点坐标，再反向地理编码该位置得到标准英文城市名（前向/反向名称只差行政区前缀或 `City` 后缀时取较短者，如 Greater London → London、New York City → New York）；返回 200 `{city, cityEn, lat, lon}`。输入长度 2–80 字符；找不到城市 404 `city_not_found`；地图服务不可用 503 `city_lookup_failed`；非法输入 400 `invalid_city` |
| `GET /api/soul-entries` | 否（公开） | Services → Cultivate Your Soul 的条目列表（最新在前）：`{entries:[{id,title,content,author,authorRole,mine,createdAt}]}`；`title` 即条目上显示的标签；带令牌时 `mine` 标出本人条目；未登录也能查看 |
| `POST /api/soul-entries` | 是 | 新增条目：`{title, content}`（`title` 为标签，1–120 字符、压成单行；`content` 1–4000 字符、保留换行）；返回 201 `{entry}`（含 `author`、`authorRole` 与 `mine:true`）；未登录 401 `invalid_session`，空/超长输入 400 `invalid_soul_title` / `invalid_soul_content` |
| `PUT /api/soul-entries/:id` | 是（仅创建者） | 修改自己创建的条目：`{title, content}`（校验同 `POST /api/soul-entries`）；成功返回 200 `{entry}`；未登录 401 `invalid_session`、条目不存在 404 `soul_entry_not_found`、不是创建者 403 `forbidden` |
| `DELETE /api/soul-entries/:id` | 是（仅创建者） | 删除自己创建的条目：成功返回 200 `{ok:true, id}`；未登录 401 `invalid_session`、条目不存在 404 `soul_entry_not_found`、不是创建者 403 `forbidden` |
| `GET /api/news` | 否（公开） | NEWS 页文章列表（日期、创建时间倒序）：`{news:[{id,title,body,date,createdAt}]}`；`date` 为 `YYYY-MM-DD`；`ensureNewsSchema()` 会在旧库首次访问时自动建表 |
| `POST /api/news` | 是（仅管理员 / Owner） | 新增新闻文章：`{title, body, date?}`（`title` 1–200 字符、压成单行；`body` 1–12000 字符、保留换行；`date` 为 `YYYY-MM-DD`，省略时用当天日期）；成功返回 201 `{article}`；未登录 401 `invalid_session`，普通账号 403 `forbidden`，非法输入 400 `invalid_news_title` / `invalid_news_body` / `invalid_news_date` |
| `GET /api/settings` | 是 | `{settings: {baseUrl, model, apiKey} 或 null, encrypted: boolean}`；`apiKey` 为解密后的值（仅返回给本人） |
| `POST /api/settings` | 是 | `{baseUrl, model, apiKey}`：baseUrl 为 http(s) 且 ≤300 字符、model ≤120、apiKey ≤400；按 `user_id` upsert 后返回 `{settings, encrypted}` |
| `GET /api/health` | 否 | `{ok:true}` |

数据库缺表时任意接口返回 503 `schema_missing`，message 里会写明要执行的 `wrangler d1 execute` 命令；D1 未绑定返回 500 `db_unbound`。

回答、追问和 Soul 条目的作者对象带 `authorRole`，Club 带 `authorRole`，Club 成员与待审核申请带 `accountRole`，取值均为 `user` / `admin` / `owner`。

#### 数据模型

`schema.sql` 里全部是 `CREATE TABLE IF NOT EXISTS`，重复执行安全：

| 表 | 关键列 | 说明 |
| --- | --- | --- |
| `users` | `id`, `email` (UNIQUE NOCASE), `username` (UNIQUE NOCASE), `password_hash`, `role`, `banned_at`, `created_at` | 账户；`role` 为 `user`（默认）/ `admin` / `owner`（固定 Owner 邮箱为 `david90062010@163.com`，见 `OWNER_EMAIL`）；密码哈希格式 `pbkdf2$sha256$100000$<salt>$<hash>`。`ensureUserSchema()` 会在旧库首次访问时自动补齐 `role`（`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`）和 `banned_at`（`ALTER TABLE users ADD COLUMN banned_at TEXT`；非空表示永久封禁），并把尚无 Owner 时的 Owner 邮箱账号设为 `owner`、把未知角色归为 `user` |
| `sessions` | `token_hash` (PK), `user_id`, `created_at`, `expires_at` | 会话；只存令牌的 SHA-256 摘要，30 天过期 |
| `answers` | `id` (PK), `user_id`, `question`, `answer`, `reanswer_count`, `thread_id`, `created_at` | 用户问答；根问题 `thread_id` 为 `NULL`，追问指向根问题 id 或内置归档 thread id（如 `seed-running`）；`reanswer_count` 记录已被重新回答的次数（默认 0，上限 5）；根问题唯一索引 `(user_id, lower(question)) WHERE thread_id IS NULL` 与追问索引 `(thread_id, created_at)` 由 `ensureAnswerSchema()` 在补齐列后创建（`schema.sql` 不直接引用新列，便于应用到旧库）；索引 `(user_id, created_at DESC)` |
| `user_settings` | `user_id` (PK), `base_url`, `model`, `api_key`, `updated_at` | 每用户一行 AI 设置；`api_key` 为密文（见下） |
| `answer_guidelines` | `answer_id` (PK, FK→`answers.id`), `content`, `created_at` | 每条回答的 `click here` 内容；`content` 是 JSON `{title, sections:[{title, items}]}`，删除回答时级联删除 |
| `clubs` | `id` (PK), `user_id`, `name`, `mode`, `city`, `level`, `schedule`, `place`, `blurb`, `visibility`, `invite_token`, `created_at` | club；`mode` 为 `in_person`（`city` 必填）或 `online`（`city` 为空）；`visibility` 为 `public`（默认）/ `private`；`invite_token` 是 private club 邀请链接里的随机 token（唯一索引 `clubs_invite_token`）；外键 `user_id` 指向 `users.id`；索引 `clubs_created`。4 个内置示例 club 会以官方账号（`Dr. Martin`，不可登录的系统账户）为 owner 写入此表 |
| `club_members` | `club_id`, `user_id`（联合主键）, `role`, `status`, `created_at`, `updated_at` | 成员与加入申请；`role` 为 `owner` / `moderator` / `member`，`status` 为 `active` / `pending`；外键级联删除；索引 `club_members_user`、`club_members_club` |
| `soul_entries` | `id` (PK), `user_id`, `title`, `content`, `created_at` | Services → Cultivate Your Soul 页面添加的条目；外键 `user_id` 指向 `users.id`（级联删除）；索引 `soul_entries_created`；`ensureSoulSchema()` 会在旧库首次访问该接口时自动建表 |
| `news` | `id` (PK), `created_by`, `title`, `body`, `date`, `created_at` | 管理员 / Owner 在 NEWS 页发布的文章；`created_by` 指向 `users.id`（账号删除时置空）；`body` 保留换行；索引 `news_date`（`date DESC, created_at DESC`）；`ensureNewsSchema()` 会在旧库首次访问 `/api/news` 时自动建表 |
| `app_meta` | `key` (PK), `value` | 一次性迁移标记与小型全局元数据；`clubs.city.normalized.v1` 表示现有 club 城市名已完成地图标准化 |

`schema.sql` 改动后要重新应用：本地 `npm run db:init:local`，线上 `npm run db:init`。旧数据库在首次调用回答相关接口时，`ensureAnswerSchema()` 会自动 `ALTER TABLE answers ADD COLUMN` 补齐 `reanswer_count` / `thread_id`，并重建根问题唯一索引与追问索引，因此无需手工迁移即可保留已有数据。
问题重复判断在应用层完成：`normalizeQuestionKey()` 优先用 Unicode 归一化，去掉标点、空白并忽略大小写后比较（只检查根问题；不需要改表结构）。

**设置加密**（`src/api/crypto.js`）：`SETTINGS_KEY` 经 SHA-256 得到 AES-256-GCM 密钥；每次写入使用随机 12 字节 IV，格式为 `enc.v1.<iv-b64url>.<ciphertext-b64url>`。

| 情况 | 结果 |
| --- | --- |
| 有 `SETTINGS_KEY` | 新写入加密；响应 `encrypted: true` |
| 没有 `SETTINGS_KEY` | 退回明文，响应 `encrypted: false`，本地启动时会警告 |
| 历史明文值（无 `enc.v1.` 前缀） | 仍可读取；下次保存时改写为密文 |
| 更换或丢失 `SETTINGS_KEY` | 旧密文解不开，对该用户返回空 `apiKey`（保留 `baseUrl`、`model`），需重新填写 key |

密码使用 PBKDF2-SHA256 100,000 次迭代（WebCrypto）。**不要提高迭代次数**：Cloudflare Workers 的 WebCrypto 拒绝超过 100000（`Pbkdf2 failed: iteration counts above 100000 are not supported`）。迭代次数存在每个哈希串内部，旧密码仍可校验。会话令牌是 32 字节随机数，数据库只存其 SHA-256。

#### 前端结构与回答渲染

- 脚本加载顺序：`vendor/marked.umd.js` → `vendor/purify.min.js` → `vendor/katex/katex.min.js` → `vendor/katex/mhchem.min.js` → `js/config.js` → `js/data.js` → `js/ai.js` → `js/auth.js` → `js/markdown.js` → `js/app.js`。
- 前端模块均为 IIFE，公开内容挂在 `window.ADM` 上；`app.js` 负责路由与视图，`auth.js` 是接口客户端，`ai.js` 负责设置作用域和模型请求，`markdown.js` 负责答案渲染。
- 本地存储键：

| key | 内容 |
| --- | --- |
| `adm.session` | 登录令牌与用户信息（30 天） |
| `adm.ai.settings` | **仅未登录时**的 AI 设置：`baseUrl`、`model` 和加密后的 API key（`sealed`，Web Crypto AES-GCM；加密密钥是 IndexedDB `adm-ai-keys` 中不可导出的 `CryptoKey`）；登录后上传到账号并清除。密钥只以密文写入 localStorage，旧版明文值会在页面加载时立即移除并迁移加密；浏览器不支持 Web Crypto/IndexedDB 时 key 只保留在页面内存中 |
| `adm.qa.history` | 未登录时的本机问答（最多 20 条） |
| `adm.qa.followups` | 未登录/本机追问，按根问题 id（含 `h-...` 本机历史与 `seed-running`）分组的数组，保存题面、回答、guidelines、重答次数和时间 |
| `adm.api.base` | （可选）覆盖 API 地址；`window.ADM_API_BASE` 优先级更高 |

**User settings**：`#settings-modal` 内含 **Account**、**AI & API key** 面板，管理员/Owner 还会多一个 **Users** 面板（`#settings-tab-users` 默认 `hidden`，`syncSettingsAccess()` 按 `user.role` 显示/隐藏并重置非管理员的账号列表）；`openSettings(preferredTab)` 根据登录状态默认打开 Account（未登录默认 AI & API key），`fillAccountForm()` 回填当前用户名/邮箱并清空密码输入框，提交时调用 `ADM.auth.updateAccount()` → `PUT /api/auth/account`；成功后 `persist()` 更新本地会话并触发 `applyAccount()` 刷新顶栏、Q&A 与 clubs，同时清空密码字段。AI 部分沿用 `ai.saveSettings()` 与 `GET/POST /api/settings`；Q&A 里的 `Open user settings` 快捷按钮通过 `openSettings('ai')` 直接打开 AI 标签。**Users** 面板通过 `ADM.auth.listAdminUsers()` → `GET /api/admin/users` 加载 `adminUsers`，`renderAdminUsers()` 为每个可管理账号渲染 `User / Admin` 选择栏和右侧 `Ban` 按钮（Owner 行只有 `Owner` 徽标，自己的一行带 `(you)` 且没有控件，被封禁的账号显示 `Banned` 徽标且不显示控件）；切换选择栏调用 `ADM.auth.setUserRole()` → `PUT /api/admin/users/:id/role`，点击 `Ban` 打开 `#ban-user-modal` 确认后调用 `ADM.auth.banUser()` → `POST /api/admin/users/:id/ban`。顶栏 `#account-name` 的 `role-user` / `role-admin` / `role-owner` 类分别显示白色、金色（`#ffd700`）和紫色（`#d8b4fe`）用户名。

**用户名角色颜色**：`app.js` 的 `userNameHtml(username, role)` 生成已转义的 `.role-name` 用户名，普通账号（`user`）沿用加入角色功能之前的原有文字颜色，浅色内容区里 `admin` 为金色（`#C2B067`）、`owner` 为较深的紫色（`#6b21a8`），顶栏深色背景仍用 `#ffd700` / `#d8b4fe`；`styles.css` 只为管理员和 Owner 设置字体颜色（无背景、无阴影）。首页 Latest answer、Q&A 列表、回答/追问 eyebrow 与 meta、Soul 条目、Club 作者/成员和 Users 面板都使用它渲染用户名。

**新闻列表与 15 行折叠**：`allNews()` 合并 `GET /api/news` 的文章与 `public/js/data.js` 的示例新闻，按 `date`、`createdAt` 倒序；`newsArticleHtml()` 输出 `.news-body`，CSS `.news-body.is-collapsed` 用 `max-height: 24.75em` 限制为 15 行并保留换行（`white-space: pre-line`），再用 `mask-image` 底部渐变隐去，不显示省略号；`refreshNewsToggles()` 在渲染、切换标签与窗口缩放时测量完整高度，仅当超过 15 行才显示 `Read more` / `Show less`，并在首页最新两条新闻与 NEWS 页之间共享展开状态。NEWS 页的 `#open-add-news` 由 `syncNewsAccess()` 只对管理员和 Owner 显示，弹窗表单调用 `ADM.auth.createNews()` → `POST /api/news`，成功后更新列表和首页。

**答案渲染管线**（`public/js/markdown.js`）：

1. 先把结尾 `Best Regards,\nDr. Martin` 之类的署名拆成独立段落；
2. `extractMath` 在 Markdown 解析前把数学段抽成占位符：支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]` 以及不带 `$` 的 `\ce{...}`/`\pu{...}`；代码跨度/代码块里的 `$` 不处理；`$5 and $10` 这类金额按普通文本；公式内的 `*`、`_`、反斜杠不会干扰 Markdown；
3. marked GFM 解析 → DOMPurify 清洗（`USE_PROFILES: html`；禁止 `style`/`id` 属性以及 `script`/`form`/`img`/`video`/`iframe` 等标签；外链自动加 `target="_blank" rel="noopener noreferrer"`）；`markdown.js` 初始化时关闭 marked 的 block-HTML tokenizer，避免 `<script>...</script>**bold**` 这类行首原始 HTML 把同行后面的 Markdown 当成原始块文本吞掉，Markdown 照常解析后再由 DOMPurify 移除危险标签；`renderInline()` 走 `marked.parseInline` + 同样的清洗，供 guidelines 的弹窗标题、分区标题以及问题显示（`formatQuestion()`：Q&A 列表、回答页标题、首页 Latest answer 卡片、删除确认框）使用；
4. 占位符用 `katex.renderToString` 还原（`throwOnError: false`，`trust: false`，错误公式显示为错误文本而不是让页面崩溃）；
5. DOM 后处理：把最后一个 `Dr. Martin` 段落标为 `.answer-signature`，把正文中的 “click here” 和 `#guidelines` 链接接到 guidelines 弹窗；
6. 首页 “Latest answer” 预览先用 `ADM.markdown.toPlainText()` 去掉格式；宽屏双栏时 `fitLatestPreview()` 会把预览区设为 `flex: 1` 撑满卡片剩余高度，并通过二分查找截到恰好能放下的最长文字（末尾加 `…`），窗口缩放或切回 HOME 标签时会重新适配；窄屏单栏时最多显示约 420 个字符，避免卡片过长。

**每条回答的 guidelines**：`SYSTEM_PROMPT` 第 12 步要求模型在 `Dr. Martin` 署名后输出 `<<<GUIDELINES>>> ... <<<END GUIDELINES>>>` 的 JSON 块；`ai.js` 的 `parseAnswerWithGuidelines()` 把答案和 guidelines 拆开，如果首轮没有有效块，`ask()` 会调用 `generateGuidelines()` 把当前问题和回答作为上下文发第二个 turn（使用 `GUIDELINES_SYSTEM_PROMPT`）补生成。`ADM.normalizeGuidelines()`（`js/data.js`）统一裁剪校验 `{title, sections:[{title, items}]}`；`POST /api/answers` 和 `POST /api/questions/:id/followups` 把 guidelines 存进 `answer_guidelines`，公开列表/详情/追问按回答返回。`app.js` 的 `openGuidelinesModal(entryKey)` 用 `renderGuidelines()` 渲染对应条目（根问题或某条追问）的 guidelines：弹窗标题和分区标题用 `ADM.markdown.renderInline()`，每条要点用 `ADM.markdown.render()`（完整 Markdown + KaTeX，DOMPurify 清洗），所以 `$p = mv$`、`\ce{...}`、粗体、列表、表格等都会正确渲染；`GUIDELINES_SYSTEM_PROMPT` 与 `SYSTEM_PROMPT` 第 12 步都要求模型在 guidelines 的 JSON 字符串里按需使用 Markdown/LaTeX，并正确转义 JSON 反斜杠。旧回答缺失时会按需调用 `generateGuidelines()`（追问会额外传入之前的问题和回答作为上下文），生成后由 `persistGeneratedGuidelines()` 存回：登录用户调用 `POST /api/answers/:id/guidelines` 写入 D1，本机历史/本机追问更新 `localStorage`，未登录查看共享回答时缓存在 `adm.qa.guidelines`（并更新内存 feed）；未配置 AI 时回退到内置 `ADM.guidelines`，内置归档问题自带 Running guidelines。

**追问线程（follow-up threads）**：`app.js` 用 `currentThread` 保存 `{rootId, serverBacked, entries, status, rootReadyPromise}`；`renderThread()` 把根条目和 `.thread-followups` 里的追问条目渲染成同一个 `.qa-thread`（沿用 `.answer-eyebrow` / `.answer-question` / `.answer-body` / `.answer-foot` 样式，与根问题左对齐，没有左侧竖线或缩进）。`isFollowUpMode()` / `syncHeroPlaceholder()` 在回答页把 `#hero-question` 的 placeholder 切换为 `Follow up ...`，离开回答页或切到其他标签时恢复为 `Your questions ...`；`runHeroSearch()` 在切换标签前捕获当前是否为追问模式。`askFollowUp()` 先显示线程内 pending 状态，等待根问题保存完成（`rootReadyPromise`）后用 `buildThreadHistory()` 把同一 thread 之前的问题和回答作为多轮 user/assistant 消息，连同同一 system prompt 一起交给 `ai.ask(question, {history})`，结果以线程内 pending/setup/error/cancelled 状态显示并可重试/取消；登录且根在服务器上时调用 `POST /api/questions/:id/followups`，否则写入 `adm.qa.followups`。`showAnswer()` 打开共享或内置归档 thread 时调用 `GET /api/questions/:id/followups` 与本地未登录追问合并。每条 entry 的 Answer again / Delete follow-up / Copy answer 通过 `data-thread-action` 绑定，guidelines 的 “click here” 链接通过最近的 `[data-entry-key]` 找到对应条目。

**Clubs、成员与排序**：`public/js/data.js` 的 `ADM.clubs` 仅作为 API 未返回时的示例后备；`GET /api/clubs` 会把官方示例 club 与用户创建的 club 一起加载到 `remoteClubs`（`allClubs()` 按 id 去重合并）。`renderClubs()` 使用 `orderedClubs()`：先按 `membershipRank`（自己/owner → `myStatus === 'active'` 的已加入 → 其他，pending 归入其他），再按定位 `locationRank`（有定位：同城线下 → 线上 → 其他城市；无定位：线上 → 线下）。进入 CLUBS 页时 `requestClubLocation()` 调用 `navigator.geolocation.getCurrentPosition`，再通过 `ADM.auth.reverseGeocode()` → `GET /api/geo/reverse` 取城市（客户端优先使用英文 `cityEn` 作为显示和匹配的标准名）。城市标准化不维护硬编码别名表：服务端 `GET /api/geo/geocode` 与 `resolveCityByMap()` 先用 Photon 前向地理编码（`osm_tag=place`、`lang=en`）找到地点坐标，Photon 不可用时回退 Nominatim；再用 `fetchPhotonReverseCity()` / `fetchReverseCity()` 反向地理编码该坐标，`chooseStandardCity()` 在前向与反向名称互为包含关系时取较短者（如 Greater London → London、New York City → New York），并用 `cityLookupCache` 在 isolate 内缓存结果；`parseClubInput()` 在创建/更新 club 时调用它，找不到城市返回 `invalid_city`、地图不可用返回 503 `city_lookup_failed`。客户端城市输入框失焦时调用 `ADM.auth.resolveCity()` 并回填标准名（`#club-city-status` 显示解析状态），提交时由服务端再次确认。定位与排序用 `normalizeCityName()` 对标准名做大小写、重音、标点和 `City`/`市` 后缀的宽松比较。卡片按 `mine/myRole/myStatus/canManage` 渲染 `Joined`/`Moderator`/`Request pending` 标记以及 `Join this club`、`Leave club`、`Cancel request`、`Club settings`、`Delete club` 按钮（没有单独的 Members 按钮）。`openClubSettings(club, preferredTab)` 只对 owner 和 active 成员开放（其他人即使调用也会被提示阻止）：owner 看到可编辑的 **Club details** 与可管理的 **Members**；moderator 看到只读 details 和可管理的 Members；普通 member 看到只读 details 和只读 Members。`renderMembersPanel()` / `runMemberAction()` 处理 Approve/Reject、角色 select 与 Remove，并通过 `applyClubPayload(payload.club)` 同步 `remoteClubs`；`openCreateClub()` 复用同一个 `#club-modal` 创建 club。服务端 `ensureClubsSchema()` 首次使用时自动创建 `clubs`、`club_members` 与 `app_meta`，写入官方示例 club，并为已有 club 补 owner 行，方便先上线后迁移。它还会在 `app_meta` 中检查 `clubs.city.normalized.v1` 标记，首次触发时把现有线下 club 的城市名逐个通过地图解析更新（如 `北京市` → `Beijing`）；地图服务暂时不可用时不写标记，后续请求会重试，规范化完成后同一 isolate 和后续实例都不会重复调用地图。**通知中心**：`notifications` 表是通用的（`id,user_id,kind,title,body,details,read_at,created_at`，旧的旧表会自动补 `details` 列）；`details` 是可选 JSON，客户端只在 `details` 非空时渲染 `Check details`。未登录时 `#header-left` 带 `is-signed-out` 且 `#notification-center` 保持 `hidden`（桌面端仍作为占位，移动端隐藏占位），登录后才显示左上角铃铛（`#notification-bell`）。`public/js/app.js` 的 `loadNotifications()` 在登录后、打开面板、窗口聚焦和每 15 秒拉取 `GET /api/notifications`，新未读通知会弹出 toast 并让铃铛抖动。有详情的通知点击 `Check details` 时会调用 `deleteNotification()` 自动删除（`DELETE /api/notifications/:id`），再调用 `openNotificationDetails()` 按 `item.details` 分发：`{type:'club_review'|'club_members', clubId}` 切到 CLUBS 并打开对应 club 的 **Club settings → Members**（数据还没加载时先 `loadClubs()`），`{type:'club', clubId}` 跳到 CLUBS 并滚动到该 club 卡片，也支持通用的 `href` / `tab`；没有详情的通知不显示按钮，只在右侧显示小垃圾桶图标（`[data-notification-delete]`），点击后同样调用 `deleteNotification()` 删除。未来功能只需写入通知并附带自己的 `details`。服务端在 `requestJoinClub()` / `approveClubMember()` / `leaveClub()` / `removeClubMember()` 中通过 `notify()` 写入通知（`ensureClubsSchema()` 会顺带创建 `notifications` 表）；撤回待审核申请、通过或拒绝后 `clearJoinRequestNotifications()` 会按 `details.clubId` + `details.actorId` 清理对应的 `club_join_request` 通知，删除 club 时 `clearClubNotifications()` 清理该 club 的通知。

**重复问题与删除**：`app.js` 的 `normalizeQuestionKey()` 先检查内置归档、本机历史和已加载的 `feed.items`，未命中再调用 `ADM.auth.findQuestion()`（公开的 `GET /api/questions/lookup`）；命中就显示旧回答并跳过 AI 调用与保存。`POST /api/answers` 在服务端也会用同样的归一化规则拦截跨用户或并发的重复（只针对根问题）。删除通过详情页的 `Delete question` / `Delete follow-up` → `#delete-modal` 确认后调用 `DELETE /api/answers/:id`；删除服务端根问题会级联删除它的所有追问与 guidelines，未登录的本机历史/根问题直接改 `localStorage`（并清理 `adm.qa.followups` 中对应追问），删除单条追问不会影响根问题和 thread 里的其他追问。

**重新回答**：回答页的 `#reanswer-answer` 按钮只在 `canDelete && id`（自己的共享问题或未登录本机历史）时渲染，文字显示 `Answer again (N left)`，达到 5 次后变为禁用的 `Answer again (0 left)`。`startReanswer()` 复用 `ADM.ai.ask()`（带 45 秒超时和取消），成功后 `saveReansweredAnswer()` 调用 `POST /api/answers/:id/reanswer` 覆盖回答；未登录的本机历史直接更新 `adm.qa.history` 条目的 `answer`/`guidelines` 并把 `reanswers` 加 1。取消或失败时恢复旧回答且不计数。服务端 `ensureAnswerGuidelinesTable()` 除了补建 `answer_guidelines` 还会检测旧库缺少 `answers.reanswer_count` 时自动执行 `ALTER TABLE answers ADD COLUMN reanswer_count INTEGER NOT NULL DEFAULT 0`；`reanswerAnswer()` 先校验登录、存在性和 `user_id` 归属（非本人 403），再用 `UPDATE ... WHERE reanswer_count < 5` 原子更新并返回 409 `reanswer_limit_reached` 限制第 6 次，新 guidelines 用 `INSERT OR REPLACE` 覆盖（无 guidelines 则删除旧记录）；`mapAnswer()`/`mapPublicAnswer()` 统一返回 `reanswerCount` 与 `reanswersRemaining`。

**修改 prompt / 风格**：在 `public/js/ai.js` 顶部的 `SYSTEM_PROMPT`（其中第 12 步定义 guidelines 块）和 `GUIDELINES_SYSTEM_PROMPT`（第二个 turn / 旧回答补生成）。`systemPromptFor(readerName)` 会在登录时追加 `Hi <用户名>,` 指示；请求参数为 `temperature: 0.7`（guidelines 为 `0.4`），前端 45 秒超时。修改 prompt 时请保持回答紧扣问题、保留 Dr. Martin 的口吻与急症安全阀；回答正文禁止标题，标题只允许出现在 guidelines 的 section titles 中，并确认正文与 guidelines 弹窗里的 Markdown/KaTeX 都能正常渲染。

**新增或升级第三方库**：本项目没有 npm 依赖。把可直接在浏览器加载的构建产物放进 `public/vendor/`，附上 LICENSE 到 `public/vendor/licenses/`，并在 `index.html` 按依赖顺序引入；不要改用运行时 CDN。KaTeX 字体目前只带了 `.woff2`。

#### 代码约定与修改流程

- 前端保持无构建：ES5 风格的 IIFE + `var`，页面通过 `window.ADM` 共享；API / 服务端使用原生 ES 模块（`package.json` 是 `"type": "module"`）。
- 改 `schema.sql`：同步更新本地库（`npm run db:init:local`）和远端库（`npm run db:init`），否则接口会报 503 `schema_missing`。
- 新接口：在 `src/api/handler.js` 的 `switch (route)` 中添加路由和 handler，校验输入并返回 `json` / `fail`，同时更新本文件的 API 表。
- 新页面功能：优先改 `public/js/data.js`（纯数据）和 `app.js`（视图）；样式集中在 `styles.css`。
- 不提交密钥：`.dev.vars`、`.env*`、`server/data/`、`*.db`、`*.log`、`.wrangler/` 均在 `.gitignore` 中；代码里不要硬编码 key。
- **目前没有自动化测试套件**。提交前至少手工验证：注册/登录/登出（注册传入 `role` 仍为普通账号；Owner 邮箱 `david90062010@163.com` 为 Owner）、账号角色（普通账号无 Users 标签且 `GET /api/admin/users` 返回 403；管理员/Owner 可在 User settings → Users 用选择栏切换 User/Admin，并用 Ban 永久封禁其他账号（被封禁账号立即退出且无法登录、列表显示 Banned）；管理员无法修改 Owner 角色（403 `owner_role_fixed`）或封禁 Owner（403 `owner_cannot_be_banned`）、无法修改或封禁自己；旧库自动补 `users.role` 与 `users.banned_at`；全站用户名颜色：普通账号沿用角色功能前颜色（顶栏为白色）/ 管理员金色 / Owner 紫色、新闻（超过 15 行折叠为底部渐变隐去且无省略号、可展开/收起、普通访客与普通账号无 Add news 按钮、管理员/Owner 可发布并刷新首页与 NEWS））、设置保存（登录后加密 / 未登录本机）、提问（有 key / 无 key / 取消 / 超时）、公开列表翻页、追问（共享/本机历史/归档回答页 placeholder 为 `Follow up ...`、提交后接在上一个问题下面、追问有独立的 `Answer again` / `Delete follow-up` / `Copy answer` 和 click here、登录后追问对其他用户可见且刷新后仍在、未登录追问保存在本机、删除根问题级联删除追问、取消/失败/无 key 显示线程内状态并可重试）、Create a club（城市必填 / 完全线上 / 未登录提示 / 地图解析城市名：北京、北京市、Peking → Beijing；无效城市提示）、Club settings（owner 改基本信息 / 删除 club；moderator 只读 details 管理成员；member 只读查看；访客/pending 无入口且 API 返回 401/403）、加入审核（Join → Request pending → Approve/Reject、刷新保持、Cancel request、Leave club）、角色切换（moderator/member）与权限拦截、定位排序（同城优先 / 拒绝定位时线上优先）、重新回答（自己的问题才显示按钮、生成成功覆盖回答/guidelines 并刷新次数、取消/失败恢复原回答、第 6 次被禁用/拒绝、别人的问题无按钮）、问题显示与回答、click here 弹窗的 Markdown/KaTeX（问题中的 `$\ce{N2O}$`/粗体/行内代码/链接，弹窗中的 `$p = mv$`、`\ce{}`、粗体/列表/表格，回答正文无标题）、恶意 HTML 被清洗、移动端无横向溢出。

#### 发布到 GitHub 之前

可以提交：`public/`（含 `vendor/`）、`functions/`、`src/`、`server/`、`schema.sql`、`wrangler.toml`、`package.json`、`README.md`、`CONTRIBUTING.md`。`wrangler.toml` 里的 `database_id` 不是密钥，可以提交。

**不要提交**（`.gitignore` 已覆盖）：

| 路径 | 原因 |
| --- | --- |
| `server/data/`、`*.db`、`*.db-shm`、`*.db-wal` | 本地 SQLite，含注册邮箱与密码哈希 |
| `.env`、`.env.*`、`.dev.vars` | 本地密钥/环境变量（`SETTINGS_KEY` 等） |
| `*.pem`、`*.key` | 私钥/密钥文件 |
| `node_modules/`、`.wrangler/`、`*.log`、`.DS_Store` | 依赖缓存、Wrangler 本地状态、日志、系统文件 |

其他说明：

- 代码里没有硬编码密钥；AI API key 由用户在页面上输入，登录后加密存进 D1，未登录只存在浏览器。
- `public/assets/hero-banner.jpg` 是课本素材（已获授权），对外公开时请确认授权范围允许公开托管；`public/vendor/` 内各库的许可证在 `public/vendor/licenses/`。
- 仓库本身没有附带项目许可证文件；如需开源请自行补充。

#### 已知限制

- 没有邮箱验证、找回密码或多因素认证；修改邮箱不会验证新地址所有权（没有邮件服务）。
- `GET /api/questions` 是公开的，Q&A 会向所有人显示提问者用户名、问题和回答。
- 登录限流是每个 Worker isolate 内存里的计数，不是全局精确限流。
- 会话令牌和未登录时的 AI key 存在浏览器 `localStorage`；登录后 AI key 由服务器保管并以加密形式存 D1（未配置 `SETTINGS_KEY` 时为明文），浏览器需要拿到解密后的 key 直连服务商。
- Club 本身仍没有创建审核：任何登录用户都可以立即创建并公开显示；加入用户创建的 club 需要 owner/moderator 审核，内置官方示例 club 因没有真人管理员而自动通过；只有创建者可以编辑/删除 club（暂不支持所有权转让），moderator 只能管理成员；没有加入申请/审批的邮件或推送通知；成员名单仅 club 的活跃成员（owner/moderator/member）可见，未登录访客和 pending 申请者无法查看（API 返回 401/403）；成员角色也只对 club 成员可见。
- 定位功能需要浏览器授权，且只在 HTTPS 或 localhost 下可用；反向地理编码依赖第三方 BigDataCloud（失败时回退 Photon；会把坐标发送给它们），外网不可用时按“无法获取位置”处理，优先显示线上 club。
- 城市标准化依赖 Photon（前向失败时回退 Nominatim）与反向地图服务（需要服务器可访问外网）：地图服务不可用时无法解析城市或创建/修改线下 club（返回 503 `city_lookup_failed`）；同名城市按 Photon 返回的首条 place 结果解析，可能需要更具体的写法；地图返回的城市名用于匹配，而不是行政区划 ID。
- 没有自动化测试，只有手工验证流程。

---

## English

### Contributor guide

#### Stack and architecture

- **Front end**: plain HTML + CSS + JavaScript, no bundler, no build step, no runtime npm dependencies.
- **Back end**: one shared implementation in `src/api/`, reused by two thin adapters:
  - `functions/api/[[path]].js` → Cloudflare Pages Functions (production `/api/*`);
  - `server/dev.mjs` + `server/d1-node.mjs` → local Node dev server (`node:sqlite` pretending to be D1).
- **Database**: Cloudflare D1 (SQLite-compatible), schema in `schema.sql`.
- **Third-party front-end libraries**: vendored under `public/vendor/` (marked, DOMPurify, KaTeX + mhchem); no CDN at runtime.

```
Browser (public/)
   │  fetch /api/*
   ▼
functions/api/[[path]].js ──► src/api/handler.js ──► D1 (binding: DB)
                                   ▲
          server/dev.mjs ──────────┘  (local: node:sqlite via server/d1-node.mjs)
```

#### Project layout

```
public/                        Cloudflare Pages build output directory
  index.html                   page structure: header, hero, five tab panels, modals
  styles.css                   all styles (responsive, Markdown/KaTeX styling, ...)
  assets/hero-banner.jpg       hero image (cropped from the textbook page, with permission)
  js/config.js                 optional: window.ADM_API_BASE for a separate API origin
  js/data.js                   static data: archived Q&A, sample-club fallback, news, services, guidelines
  js/ai.js                     AI settings read/migrate, system prompt, OpenAI-compatible request, errors
  js/auth.js                   account/questions/settings API client, session persistence
  js/markdown.js               Markdown + KaTeX (mhchem) rendering (block and inline `renderInline`) and DOMPurify sanitising
  js/app.js                    tab routing, account form, Q&A views, Home rendering, modals, toasts
  vendor/                      vendored libraries (with licenses/)
    marked.umd.js              marked 18.4.2 (Markdown)
    purify.min.js              DOMPurify 3.5.2 (HTML sanitising)
    katex/                     KaTeX 0.19.1: katex.min.js/.css, mhchem.min.js, fonts/*.woff2

functions/api/[[path]].js      Pages Function entry, delegates to handleApi
src/api/                       ES modules shared by Workers and Node
  handler.js                   routing, validation, D1 queries, throttling, settings encryption
  http.js                      JSON/error/CORS, body reader, email and Bearer parsing
  crypto.js                    PBKDF2 password hashing, AES-GCM, random tokens, SHA-256
server/                        local development only (not deployed)
  dev.mjs                      static file server + the same handler
  d1-node.mjs                  node:sqlite → D1 prepare/bind adapter
schema.sql                     users / sessions / answers / user_settings / answer_guidelines / clubs / club_members / soul_entries / app_meta
wrangler.toml                  Pages project config and D1 binding
package.json                   npm scripts (no dependencies)
README.md                      user guide (Chinese / English)
CONTRIBUTING.md                contributor guide (Chinese / English, this file)
```

#### Local development

##### Option A: Node dev server (recommended, lightest)

```bash
npm start        # node server/dev.mjs, http://127.0.0.1:8787 by default
```

- Uses built-in `node:sqlite` (Node ≥ 22.5) and applies `schema.sql` to the local database on start-up.
- Runs exactly the same `src/api/` code as production.
- Also reads `.dev.vars` at the project root (exported shell variables take precedence); `.dev.vars` is gitignored.

| Variable | Default | Meaning |
| --- | --- | --- |
| `SETTINGS_KEY` | empty | Master key for encrypting `user_settings.api_key`; empty means plaintext plus a start-up warning |
| `PORT` | `8787` | Listen port |
| `HOST` | `127.0.0.1` | Listen host |
| `ADM_DB` | `server/data/ask-dr-martin.db` | Local SQLite file path |

Delete `server/data/` (or the file `ADM_DB` points at) to reset local accounts and questions.

##### Option B: Wrangler / real Workers runtime

```bash
npm run db:init:local   # first time: wrangler d1 execute ask-dr-martin-db --local --file=./schema.sql
npm run dev             # wrangler pages dev; it prints the URL (port 8788 by default)
```

Put `SETTINGS_KEY` in `.dev.vars` for Wrangler. Local D1 state lives in `.wrangler/` (gitignored). The first Wrangler run downloads Wrangler through `npx` and needs network access.

##### Opening `public/index.html` directly

Double-clicking the file (`file://`) also works: `auth.js` points API calls at `http://127.0.0.1:8787` (start the local server first; the API allows CORS). You can also set `window.ADM_API_BASE` in `public/js/config.js` (or `localStorage["adm.api.base"]`) to another origin.

#### API reference

Every endpoint lives under `/api` and returns JSON on success. Errors share one shape:

```json
{ "error": { "code": "invalid_credentials", "message": "Wrong email or password." } }
```

Authenticated endpoints take `Authorization: Bearer <token>`. Request bodies are capped at 64 KB; invalid JSON returns 400 `invalid_json` and an oversized body returns 413 `payload_too_large`.

| Method & path | Auth | Request / notes |
| --- | --- | --- |
| `POST /api/auth/register` | no | `{email, username, password}` → 201 `{token, expiresAt, user}` where `user` includes `role` (`user` / `admin` / `owner`). Registration **only creates normal accounts** (any `role` in the body is ignored); the one exception is the fixed Owner email `david90062010@163.com` when no Owner account exists yet, which receives `owner`. Valid email, username matching `/^[a-zA-Z0-9._-]{3,20}$/`, password 8–200 chars; duplicates return 409 `email_taken` / `username_taken` |
| `POST /api/auth/login` | no | `{email, password}` (email only) → 200, same body as register (including `user.role` and `banned`/`bannedAt`). Banned accounts return 403 `account_banned` even with the right password; 8 failures per IP + email in 15 minutes returns 429 `too_many_attempts` (per-isolate, best effort) |
| `POST /api/auth/logout` | optional | Deletes the current session; returns `{ok:true}` |
| `GET /api/auth/me` | yes | `{user}` (with `id`/`email`/`username`/`role`/`banned`/`bannedAt`/`createdAt`); invalid or expired tokens and banned accounts return 401 `invalid_session` |
| `PUT /api/auth/account` | yes | Updates the caller's account: `{username?, email?, currentPassword?, newPassword?}`. Username/email rules match registration; changing the email or setting a new password requires a valid `currentPassword`, and new passwords are 8–200 characters. Returns 200 `{user, passwordChanged}` (`user` includes `role`); the current session stays valid and a password change deletes the user's other sessions. Errors: 400 `invalid_username` / `invalid_email` / `invalid_password` / `current_password_required` / `invalid_current_password`, 409 `username_taken` / `email_taken` |
| `GET /api/admin/users` | yes (`admin` / `owner` only) | Lists accounts (excluding the official `Dr. Martin` system account, Owner first): `{users:[{id,email,username,role,banned,bannedAt,createdAt}], total}`, with optional `?q=` username/email search (up to 500 rows). 401 `invalid_session` when signed out; 403 `forbidden` for normal accounts |
| `PUT /api/admin/users/:id/role` | yes (`admin` / `owner` only) | Changes another account's role: `{role}` must be `admin` or `user`. Returns 200 `{user, updated}` (`user.role` is the new role; `updated:false` when unchanged). 401 `invalid_session` when signed out; 403 `forbidden` for non-admins; 404 `user_not_found` when missing or a system account; 403 `owner_role_fixed` when targeting the Owner (admins cannot change the Owner's role); 403 `cannot_change_own_role` for the caller's own row; 403 `user_banned` for a banned target; 400 `invalid_role` for other values |
| `POST /api/admin/users/:id/ban` | yes (`admin` / `owner` only) | Permanently bans another account: sets `users.banned_at` and immediately deletes all of that user's sessions, returning 200 `{user, banned:true}` (`alreadyBanned:true` if already banned). A banned account gets 403 `account_banned` on login afterwards and existing tokens stop working. 401 `invalid_session` when signed out; 403 `forbidden` for non-admins; 403 `owner_cannot_be_banned` for the Owner; 403 `cannot_ban_self` for the caller; 404 `user_not_found` when missing or a system account |
| `GET /api/questions` | no (public) | All users' answered **root questions** (follow-ups excluded). `?limit=` (1–100, default 50) and `&offset=` (default 0). Returns `{questions:[{id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}], total, limit, offset}`; with a token, `mine` marks the caller's own rows and other people's answers have the opening `Hi <name>,` removed. `total` counts root questions only |
| `GET /api/questions/lookup` | no (public) | `?question=...` looks up an answered **root question** using the normalised key (punctuation, whitespace and case ignored); returns `{question: {id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining} or null}` |
| `GET /api/questions/:id/followups` | no (public) | Lists the follow-ups in one thread (ordered by `created_at` ascending): `{threadId, followUps:[{id,question,answer,author,authorRole,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`. `:id` may be a shared root answer id or the built-in archive thread id (`seed-running`); with a token, `mine` marks the caller's own follow-ups and other people's answers have the opening greeting removed; unknown/deleted threads return an empty array |
| `POST /api/questions/:id/followups` | yes | Adds a follow-up to a shared root question or the built-in archive thread: `{question, answer, guidelines?}`, validated like `POST /api/answers`. Returns 201 `{followUp}` (including `threadId` and re-answer fields); 401 `invalid_session` when signed out; 404 `answer_not_found` when `:id` is missing or is itself a follow-up; 400 `invalid_question` / `invalid_answer` for bad lengths |
| `GET /api/answers` | yes | The caller's own **root questions**: `{answers:[{id,question,answer,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}` (the Q&A UI now uses `/api/questions`) |
| `POST /api/answers` | yes | Adds a root question: `{question, answer, guidelines?}` (question 3–500 chars, answer 1–8000 chars; `guidelines` is an optional `{title, sections:[{title, items:[string]}]}` object). If an equivalent **root question** exists (punctuation, whitespace and case ignored) nothing is inserted or updated: returns 200 `{answer, duplicate:true, updated:false}`; a new row returns 201 `{answer, duplicate:false, updated:false}` with `author`/`authorRole`/`mine`/`guidelines`/`threadId`/`reanswerCount`/`reanswersRemaining` on `answer` |
| `POST /api/answers/:id/guidelines` | yes | Backfills guidelines for an existing answer (including follow-ups) that lacks them: `{guidelines:{title, sections:[{title, items:[string]}]}}`. Any signed-in user may fill a missing set, but existing guidelines are returned untouched and never overwritten; returns 200 `{answer, updated}` where `updated` says whether this call inserted them; 401 when signed out, 404 `answer_not_found` for unknown answers, 400 `invalid_guidelines` for empty/invalid input |
| `POST /api/answers/:id/reanswer` | yes (asker only) | Answers one of the caller's own questions again (a root question or one of their follow-ups): `{answer, guidelines?}` (answer 1–8000 chars; guidelines optional). Only the asker may call it, otherwise 403 `forbidden`; each success increments `reanswer_count`, with **at most 5 re-answers per question** and 409 `reanswer_limit_reached` after that; replaces `answer_guidelines` with the new guidelines (deletes the old ones when none are supplied). Returns 200 `{ok:true, updated:true, answer}` where `answer` carries the updated `reanswerCount`/`reanswersRemaining`. 401 `invalid_session` when signed out, 404 `answer_not_found` when missing, 400 `invalid_answer` for empty/oversized answers |
| `DELETE /api/answers/:id` | yes | Deletes one of the caller's own questions or follow-ups: 200 `{ok:true, id}`; deleting a root question also cascades its follow-ups and their guidelines, while deleting a follow-up removes only that row; 401 when signed out, 403 `forbidden` for someone else's entry, 404 `answer_not_found` when missing |
| `GET /api/clubs` | no (public) | Clubs the caller can see (official sample clubs plus reader-created ones): every public club, plus private clubs only when the caller is a member (`myStatus` is `active`/`pending`) or the owner. `{clubs:[{id,name,mode,city,level,schedule,place,blurb,visibility,inviteToken,author,authorRole,mine,memberCount,pendingCount,myRole,myStatus,canManage,createdAt}]}`. `visibility` is `public` / `private`; `inviteToken` is returned to the owner only (empty string for everyone else); `mine` means the caller is the owner; `myStatus` is `active` / `pending` / `null`, `myRole` is `owner` / `moderator` / `member` when active; `pendingCount` is returned only for owners/moderators (0 otherwise); official sample clubs report `Dr. Martin` as `author` |
| `GET /api/clubs/:id` | no (public clubs, members, or a valid invite token) | Views one club: `{club, invited}`. Public clubs are readable by anyone; a private club is readable by its owner/members and by anyone carrying `?invite=<inviteToken>`, otherwise 404 `club_not_found`. `invited` means the caller reached a private club they have not joined yet through a valid invite link. `club` has the same shape as in the list (`inviteToken` stays owner-only) |
| `POST /api/clubs` | yes | `{name, mode, city?, level?, schedule?, place?, blurb?, visibility?}`: `name` 3–80 chars; `mode` must be `in_person` or `online`; `in_person` requires `city` (2–80 chars, city-level; resolved on the map to a standard city name such as `北京市` → `Beijing` before saving), `online` ignores `city`; `level` must be `All levels` / `Beginner friendly` / `Intermediate` / `Advanced` (default `All levels`); `schedule` ≤120, `place` ≤160, `blurb` ≤600; `visibility` is `public` / `private` and defaults to `public` when omitted (any other value: 400 `invalid_visibility`). A random `inviteToken` is created for every club (used by private invite links). The creator becomes an `owner` member; returns 201 `{club}`; 401 `invalid_session` when signed out |
| `PUT /api/clubs/:id` | yes | Updates one of the caller's own clubs; same payload and validation as `POST /api/clubs` (it can switch between public and private; omitting `visibility` keeps the current value and the existing `inviteToken` is kept so earlier invite links keep working). Returns 200 `{club}`. 401 `invalid_session` when signed out, 404 `club_not_found` when missing, 403 `forbidden` (`You can only edit your own clubs.`) when not the owner |
| `DELETE /api/clubs/:id` | yes | Deletes one of the caller's own clubs (and all of its membership/request rows): 200 `{ok:true, id}`. 401 when signed out, 404 `club_not_found` when missing, 403 `forbidden` when not the owner |
| `GET /api/clubs/:id/members` | yes (club members only) | Views club members. Only active members (owner/moderator/member) can access it: 401 `invalid_session` when signed out, 403 `forbidden` for a signed-in user who is not an active member (including pending applicants and non-members), 404 `club_not_found` when missing. Returns `{club, myRole, myStatus, canManage, isOwner, members:[{userId,username,accountRole,role,isSelf,joinedAt}], pending:[{userId,username,accountRole,isSelf,requestedAt}]}`. `members` holds active members only (ordered owner → moderator → member); `pending` is populated only for owners/moderators and is always `[]` otherwise |
| `POST /api/clubs/:id/join` | yes | Requests to join: public clubs create a `pending` request (`requestPending:true`), official sample clubs join immediately as a `member` (`requestPending:false, autoApproved:true`); private clubs require the owner's invite token in the body `{invite}` and answer 403 `invite_required` when it is missing or wrong (public clubs ignore the field) — with a valid token the caller becomes a `member` straight away (`requestPending:false, autoApproved:true`). Idempotent 200 if already pending/active; 201 for a new request. Responses include `club` and the caller's state (`myStatus` / `myRole` / `canManage`); while pending, `members` and `pending` are empty arrays so the member list is not exposed; an auto-approved club returns the full member list. 401 `invalid_session`, 404 `club_not_found`, 400 `already_owner` for the owner |
| `DELETE /api/clubs/:id/membership` | yes | Leaves an active club or cancels a pending request: 200 `{ok, left, cancelled, club}` (no member list is returned). An active member leaving sends the club owner a `club_member_left` notification (`details: {type:'club_members', clubId, clubName}`), while cancelling a pending request clears the matching pending-request notifications; 401 when signed out, 404 `club_not_found`, 400 `owner_cannot_leave` for the owner, 404 `membership_not_found` when not a member/has no request |
| `POST /api/clubs/:id/members/:userId/approve` | yes | Owner or moderator approves a pending request (sets it active as `member`); returns 200 member-list payload. Approving a pending request sends a `club_join_approved` notification to the applicant and clears the matching pending-request notifications. 401 when signed out, 403 `forbidden` for non-managers, 404 `request_not_found` when missing/not pending, 403 `owner_role_fixed` for the owner |
| `PUT /api/clubs/:id/members/:userId` | yes | Owner or moderator changes a non-owner member's role: `{role}` is `member` or `moderator`; returns 200 member-list payload. 401 when signed out, 403 `forbidden` for non-managers, 403 `owner_role_fixed` for the owner, 404 `member_not_found` when missing/inactive, 400 `invalid_role` for other values |
| `DELETE /api/clubs/:id/members/:userId` | yes | Owner or moderator removes a member or rejects a pending request; returns 200 `{ok, removed, rejected, ...}`. Rejecting a pending request sends a `club_join_rejected` notification to the applicant and clears the matching pending-request notifications; removing an active member sends them a `club_member_removed` notification with `details: null`. 401 when signed out, 403 `forbidden` for non-managers, 403 `owner_cannot_be_removed` for the owner, 404 `member_not_found` when missing |
| `GET /api/notifications` | yes | The caller's notifications, newest first (at most 50): `{notifications:[{id,kind,title,body,details,read,createdAt}], unreadCount}`. `kind` names the event (currently `club_join_request` / `club_join_approved` / `club_join_rejected` / `club_member_left` / `club_member_removed`); `details` is an optional JSON object and is `null` when there are no details (the client renders `Check details` when `details` is present and a trash-can icon otherwise). The center is feature-agnostic: current club notifications use `{type:'club_review'|'club_members'|'club', clubId, clubName, ...}`, with `actorId`/`actorName` on `club_join_request` for cleanup; future features can define their own `details` (the client also understands generic `type`, `href` and `tab` destinations). 401 `invalid_session` when signed out |
| `POST /api/notifications/:id/read` | yes | Marks one of the caller's notifications as read; returns 200 `{ok:true}`; 401 `invalid_session` when signed out |
| `POST /api/notifications/read-all` | yes | Marks all of the caller's unread notifications as read; returns 200 `{ok:true}`; 401 `invalid_session` when signed out |
| `DELETE /api/notifications/:id` | yes | Deletes one of the caller's notifications; returns 200 `{ok:true, id}`. Only the caller's own row is deleted; 401 `invalid_session` when signed out |
| `GET /api/geo/reverse` | no (public) | `?lat=...&lon=...&lang=...` returns `{city, cityEn}`. The server calls BigDataCloud reverse geocoding (falling back to Photon on failure; non-English languages also look up the English city name as `cityEn`); invalid coordinates return 400 `invalid_coordinates`; lookup failures return an empty `city`, so the client falls back to online-first ordering |
| `GET /api/geo/geocode` | no (public) | `?city=...`: forward-geocodes the input with Photon (`osm_tag=place`, English, falling back to Nominatim when Photon is unavailable), reverse-geocodes the resulting coordinates for the place's standard English city name (choosing the shorter name when forward/reverse differ only by an administrative prefix or `City` suffix, e.g. Greater London → London, New York City → New York); 200 `{city, cityEn, lat, lon}`. Requires 2–80 characters; 404 `city_not_found` when no place matches; 503 `city_lookup_failed` when the map service is unavailable; 400 `invalid_city` for bad input |
| `GET /api/soul-entries` | no (public) | Lists Services → Cultivate Your Soul entries, newest first: `{entries:[{id,title,content,author,authorRole,mine,createdAt}]}`; `title` is the tag shown on the entry; with a token, `mine` marks the caller's own rows; readable while signed out |
| `POST /api/soul-entries` | yes | Adds an entry: `{title, content}` (`title` is the tag, 1–120 chars, collapsed to one line; `content` 1–4000 chars, keeps newlines); returns 201 `{entry}` with `author`, `authorRole` and `mine:true`; 401 `invalid_session` when signed out, 400 `invalid_soul_title` / `invalid_soul_content` for missing or oversized input |
| `PUT /api/soul-entries/:id` | yes (creator only) | Updates one of the caller's own entries: `{title, content}` (same validation as `POST /api/soul-entries`); returns 200 `{entry}`; 401 `invalid_session` when signed out, 404 `soul_entry_not_found` when missing, 403 `forbidden` for someone else's entry |
| `DELETE /api/soul-entries/:id` | yes (creator only) | Deletes one of the caller's own entries: returns 200 `{ok:true, id}`; 401 `invalid_session` when signed out, 404 `soul_entry_not_found` when missing, 403 `forbidden` for someone else's entry |
| `GET /api/news` | no (public) | News articles for the NEWS page, ordered by date/creation time descending: `{news:[{id,title,body,date,createdAt}]}`; `date` is `YYYY-MM-DD`; `ensureNewsSchema()` creates the table lazily on older databases |
| `POST /api/news` | yes (administrators / Owner only) | Adds a news article: `{title, body, date?}` (`title` 1–200 chars collapsed to one line; `body` 1–12000 chars keeps newlines; `date` is `YYYY-MM-DD`, defaulting to today); returns 201 `{article}`; 401 `invalid_session` when signed out, 403 `forbidden` for normal accounts, 400 `invalid_news_title` / `invalid_news_body` / `invalid_news_date` for bad input |
| `GET /api/settings` | yes | `{settings: {baseUrl, model, apiKey} or null, encrypted: boolean}`; `apiKey` is decrypted and returned only to the owner |
| `POST /api/settings` | yes | `{baseUrl, model, apiKey}`: http(s) base URL ≤300 chars, model ≤120, api key ≤400; upserts by `user_id` and returns `{settings, encrypted}` |
| `GET /api/health` | no | `{ok:true}` |

Any missing table turns into a 503 `schema_missing` whose message contains the `wrangler d1 execute` command to run; a missing D1 binding returns 500 `db_unbound`.

Answer, follow-up and Soul entry authors include `authorRole`; clubs include `authorRole`; club members and pending requests include `accountRole`; values are `user` / `admin` / `owner`.

#### Data model

Everything in `schema.sql` uses `CREATE TABLE IF NOT EXISTS`, so re-applying it is safe:

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `id`, `email` (UNIQUE NOCASE), `username` (UNIQUE NOCASE), `password_hash`, `role`, `banned_at`, `created_at` | Accounts; `role` is `user` (default) / `admin` / `owner` (fixed to the Owner email `david90062010@163.com`, see `OWNER_EMAIL`); password hash format `pbkdf2$sha256$100000$<salt>$<hash>`. On the first request to an older database, `ensureUserSchema()` adds `role` (`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`) and `banned_at` (`ALTER TABLE users ADD COLUMN banned_at TEXT`; non-null marks a permanent ban), assigns `owner` to the Owner-email account when no Owner exists yet, and normalises unknown roles to `user` |
| `sessions` | `token_hash` (PK), `user_id`, `created_at`, `expires_at` | Sessions; only the SHA-256 of the token is stored, valid for 30 days |
| `answers` | `id` (PK), `user_id`, `question`, `answer`, `reanswer_count`, `thread_id`, `created_at` | User Q&A; root questions have `thread_id` `NULL`, follow-ups point at the root answer id or an archive thread id (such as `seed-running`); `reanswer_count` records how many times the entry was answered again (default 0, capped at 5); the root unique index `(user_id, lower(question)) WHERE thread_id IS NULL` and the thread index `(thread_id, created_at)` are created by `ensureAnswerSchema()` after adding the column (`schema.sql` does not reference the new column directly, so it stays safe on older databases); index `(user_id, created_at DESC)` |
| `user_settings` | `user_id` (PK), `base_url`, `model`, `api_key`, `updated_at` | One row of AI settings per user; `api_key` is ciphertext (see below) |
| `answer_guidelines` | `answer_id` (PK, FK→`answers.id`), `content`, `created_at` | Per-answer “click here” content; `content` is JSON `{title, sections:[{title, items}]}` and is deleted with the answer |
| `clubs` | `id` (PK), `user_id`, `name`, `mode`, `city`, `level`, `schedule`, `place`, `blurb`, `visibility`, `invite_token`, `created_at` | Clubs; `mode` is `in_person` (requires `city`) or `online` (empty `city`); `visibility` is `public` (default) / `private`; `invite_token` is the random token embedded in a private club's invite link (unique index `clubs_invite_token`); `user_id` references `users.id`; index `clubs_created`. The four built-in sample clubs are seeded into this table with an official, non-loginable `Dr. Martin` system account as owner |
| `club_members` | `club_id`, `user_id` (composite PK), `role`, `status`, `created_at`, `updated_at` | Memberships and join requests; `role` is `owner` / `moderator` / `member`, `status` is `active` / `pending`; cascading foreign keys; indexes `club_members_user`, `club_members_club` |
| `soul_entries` | `id` (PK), `user_id`, `title`, `content`, `created_at` | Entries added on the Services → Cultivate Your Soul page; `user_id` references `users.id` (cascading delete); index `soul_entries_created`; `ensureSoulSchema()` creates the table lazily on older databases |
| `news` | `id` (PK), `created_by`, `title`, `body`, `date`, `created_at` | Articles published by administrators / the Owner on the NEWS page; `created_by` references `users.id` (set to null if the account is deleted); `body` keeps newlines; index `news_date` (`date DESC, created_at DESC`); `ensureNewsSchema()` creates the table lazily when `/api/news` is first used on an older database |
| `app_meta` | `key` (PK), `value` | One-off migration markers and small app-wide metadata; `clubs.city.normalized.v1` marks existing club city names as map-normalised |

After changing `schema.sql`, re-apply it: locally `npm run db:init:local`, remotely `npm run db:init`. On existing databases, the first call to an answer endpoint runs `ensureAnswerSchema()`, which adds the missing `reanswer_count` / `thread_id` columns with `ALTER TABLE answers ADD COLUMN` and rebuilds the root unique index and thread index automatically, keeping existing data.
Duplicate detection happens in application code: `normalizeQuestionKey()` applies Unicode normalisation, strips punctuation and whitespace and lowercases before comparing (root questions only; no schema change needed).

**Settings encryption** (`src/api/crypto.js`): `SETTINGS_KEY` is hashed with SHA-256 to an AES-256-GCM key; each write uses a fresh 12-byte IV and stores `enc.v1.<iv-b64url>.<ciphertext-b64url>`.

| Case | Result |
| --- | --- |
| `SETTINGS_KEY` set | New writes are encrypted; responses report `encrypted: true` |
| `SETTINGS_KEY` missing | Falls back to plaintext, `encrypted: false`, with a local start-up warning |
| Legacy plaintext value (no `enc.v1.` prefix) | Still readable; rewritten as ciphertext on the next save |
| `SETTINGS_KEY` changed or lost | Old ciphertext cannot be decrypted; that user gets an empty `apiKey` (keeping `baseUrl` and `model`) and must re-enter it |

Passwords use PBKDF2-SHA256 with 100,000 iterations (WebCrypto). **Do not raise the count**: Cloudflare Workers' WebCrypto rejects more than 100000 (`Pbkdf2 failed: iteration counts above 100000 are not supported`). The count is stored inside each hash, so existing passwords stay verifiable. Session tokens are 32 random bytes; only their SHA-256 is stored.

#### Front-end structure and answer rendering

- Script order: `vendor/marked.umd.js` → `vendor/purify.min.js` → `vendor/katex/katex.min.js` → `vendor/katex/mhchem.min.js` → `js/config.js` → `js/data.js` → `js/ai.js` → `js/auth.js` → `js/markdown.js` → `js/app.js`.
- Front-end modules are IIFEs exposing things on `window.ADM`; `app.js` owns routing and views, `auth.js` is the API client, `ai.js` owns settings scope and model calls, and `markdown.js` renders answers.
- Local storage keys:

| Key | Contents |
| --- | --- |
| `adm.session` | Login token and user (30 days) |
| `adm.ai.settings` | AI settings **while signed out only**: `baseUrl`, `model` and the encrypted API key (`sealed`, Web Crypto AES-GCM with a non-extractable `CryptoKey` in the IndexedDB database `adm-ai-keys`); uploaded to the account and removed on sign-in. Only ciphertext is ever written to localStorage; legacy plaintext values are removed and migrated to encrypted storage as soon as the page loads, and when Web Crypto/IndexedDB are unavailable the key stays in page memory only |
| `adm.qa.history` | Signed-out local Q&A history (up to 20) |
| `adm.qa.followups` | Signed-out/local follow-ups grouped by root id (including `h-...` local history and `seed-running`), storing question, answer, guidelines, re-answer count and timestamp |
| `adm.api.base` | (Optional) API origin override; `window.ADM_API_BASE` wins |

**User settings**: `#settings-modal` contains the **Account** and **AI & API key** panels, plus a **Users** panel for admins/owner (`#settings-tab-users` starts `hidden`; `syncSettingsAccess()` shows or hides it from `user.role` and resets the account list for non-admins). `openSettings(preferredTab)` defaults to Account when signed in (AI & API key when signed out); `fillAccountForm()` fills the current username/email and clears the password inputs, and submit calls `ADM.auth.updateAccount()` → `PUT /api/auth/account`. On success `persist()` updates the local session and triggers `applyAccount()` to refresh the header, Q&A and clubs, while the password fields are cleared. The AI section keeps using `ai.saveSettings()` and `GET/POST /api/settings`; Q&A's `Open user settings` shortcut calls `openSettings('ai')` to open the AI tab directly. The **Users** panel loads `adminUsers` through `ADM.auth.listAdminUsers()` → `GET /api/admin/users`; `renderAdminUsers()` renders a `User / Admin` select and a `Ban` button for each manageable row (the Owner row has only the `Owner` badge, your own row shows `(you)` and no controls, and banned accounts show a `Banned` badge with no controls); changing the select calls `ADM.auth.setUserRole()` → `PUT /api/admin/users/:id/role`, while `Ban` opens `#ban-user-modal` and confirms through `ADM.auth.banUser()` → `POST /api/admin/users/:id/ban`. The header `#account-name` uses the `role-user` / `role-admin` / `role-owner` classes for white, gold (`#ffd700`) and purple (`#d8b4fe`) usernames.

**Role-coloured usernames**: `userNameHtml(username, role)` in `app.js` returns the escaped username as `.role-name`, normal accounts (`user`) keep their pre-role text colour, on light content backgrounds `admin` uses gold (`#C2B067`) and `owner` a darker purple (`#6b21a8`), while the dark header keeps `#ffd700` / `#d8b4fe`; `styles.css` only colours administrators and the Owner (no background or shadow). The home Latest answer card, Q&A list, answer/follow-up eyebrows and metadata, Soul entries, club hosts/members and the Users panel all render usernames with it.

**News list and 15-line collapse**: `allNews()` merges articles from `GET /api/news` with the sample items in `public/js/data.js`, ordered by `date` then `createdAt` descending; `newsArticleHtml()` renders `.news-body`, and `.news-body.is-collapsed` in CSS limits it to 15 lines with `max-height: 24.75em` while preserving newlines (`white-space: pre-line`), then fades the bottom with `mask-image` instead of showing an ellipsis; `refreshNewsToggles()` measures the full height on render, tab changes and window resizes, showing `Read more` / `Show less` only when the article exceeds 15 lines and sharing expanded state between the home latest-news card and the NEWS page. The NEWS page's `#open-add-news` button is shown only to administrators and the Owner by `syncNewsAccess()`; its dialog calls `ADM.auth.createNews()` → `POST /api/news` and refreshes the list and home card on success.

**Answer rendering pipeline** (`public/js/markdown.js`):

1. Split a trailing sign-off such as `Best Regards,\nDr. Martin` into separate paragraphs.
2. `extractMath` replaces maths with placeholders before Markdown parsing: `$...$`, `$$...$$`, `\(...\)`, `\[...\]` and bare `\ce{...}` / `\pu{...}`; `$` inside code spans/blocks is untouched; money such as `$5 and $10` stays text; `*`, `_` and backslashes inside formulas no longer confuse Markdown.
3. Parse GFM with marked → sanitise with DOMPurify (`USE_PROFILES: html`; forbids `style`/`id` attributes and tags such as `script`, `form`, `img`, `video`, `iframe`; external links get `target="_blank" rel="noopener noreferrer"`). `markdown.js` disables marked's block-HTML tokenizer on startup so raw HTML at the start of a line (e.g. `<script>...</script>**bold**`) no longer swallows the Markdown after it as opaque block text: Markdown is parsed normally and DOMPurify then removes unsafe tags. `renderInline()` uses `marked.parseInline` with the same sanitising and powers the guidelines modal title and section headings plus question display (`formatQuestion()` in the Q&A list, answer heading, home Latest answer card and delete confirmation box).
4. Restore placeholders with `katex.renderToString` (`throwOnError: false`, `trust: false`), so broken formulas render as error text instead of crashing.
5. DOM post-processing marks the final `Dr. Martin` paragraph as `.answer-signature` and wires “click here” and `#guidelines` links to the guidelines modal.
6. The home “Latest answer” preview first strips formatting with `ADM.markdown.toPlainText()`; in the wide two-column layout `fitLatestPreview()` makes the preview a `flex: 1` area filling the card's remaining height and binary-searches for the longest text that fits (ending with `…`), refitting on resize or when returning to the HOME tab; in the narrow single-column layout it shows up to about 420 characters.

**Per-answer guidelines**: step 12 of `SYSTEM_PROMPT` asks the model to append a JSON block after the `Dr. Martin` signature between `<<<GUIDELINES>>>` and `<<<END GUIDELINES>>>`; `parseAnswerWithGuidelines()` in `ai.js` splits answer and guidelines (and `generateGuidelines()` sends a follow-up turn with the current question + answer using `GUIDELINES_SYSTEM_PROMPT` when the first reply had no valid block). `ADM.normalizeGuidelines()` (`js/data.js`) trims and validates `{title, sections:[{title, items}]}`; `POST /api/answers` and `POST /api/questions/:id/followups` store guidelines in `answer_guidelines` and the public feed/details/follow-ups return them per row. `renderGuidelines()` / `openGuidelinesModal(entryKey)` in `app.js` render guidelines for the selected entry (root or a follow-up) with `ADM.markdown.renderInline()` for the modal title and section headings and `ADM.markdown.render()` for every item (full Markdown + KaTeX with DOMPurify sanitising), so `$p = mv$`, `\ce{...}`, bold text, lists and tables all render properly; both `SYSTEM_PROMPT` step 12 and `GUIDELINES_SYSTEM_PROMPT` ask the model to use Markdown/LaTeX inside the JSON strings and escape JSON backslashes. Legacy answers lacking them generate on demand (follow-ups also pass the earlier thread context), then `persistGeneratedGuidelines()` saves the result back: signed-in users call `POST /api/answers/:id/guidelines` (D1), local history and local follow-ups update `localStorage`, and signed-out views of shared answers cache under `adm.qa.guidelines` (plus the in-memory feed); without AI they fall back to the built-in `ADM.guidelines`; the built-in archive carries the Running guidelines.

**Follow-up threads**: `app.js` keeps `currentThread` as `{rootId, serverBacked, entries, status, rootReadyPromise}`; `renderThread()` renders the root entry and the follow-up entries inside `.thread-followups` as one `.qa-thread` (reusing `.answer-eyebrow` / `.answer-question` / `.answer-body` / `.answer-foot` styles, aligned with the root question and with no left rail or indentation). `isFollowUpMode()` / `syncHeroPlaceholder()` switch the `#hero-question` placeholder to `Follow up ...` on the answer page and back to `Your questions ...` after leaving the answer or switching tabs; `runHeroSearch()` captures follow-up mode before activating the tab. `askFollowUp()` immediately shows an in-thread pending status, waits for the root save (`rootReadyPromise`), then uses `buildThreadHistory()` to send the earlier questions and answers in the thread as multi-turn user/assistant messages alongside the same system prompt to `ai.ask(question, {history})`; results render as in-thread pending/setup/error/cancelled statuses with retry/cancel actions. Signed-in follow-ups on server-backed roots call `POST /api/questions/:id/followups`; otherwise they are stored in `adm.qa.followups`. `showAnswer()` calls `GET /api/questions/:id/followups` for shared/archive threads and merges them with local signed-out follow-ups. Each entry's Answer again / Delete follow-up / Copy answer buttons use `data-thread-action`, and “click here” links resolve the nearest `[data-entry-key]` to open that entry's guidelines.

**Clubs, membership and ordering**: `ADM.clubs` in `public/js/data.js` is now only a fallback for when the API has not answered; `GET /api/clubs` loads official sample clubs and reader-created clubs into `remoteClubs`, and `allClubs()` merges them by id without duplicates. `renderClubs()` sorts via `orderedClubs()`: first `membershipRank` (own/owner → joined with `myStatus === 'active'` → others, with pending requests kept in others), then `locationRank` (with a location: same-city in-person → online → other cities; without one: online → in-person). Opening CLUBS calls `requestClubLocation()` (`navigator.geolocation.getCurrentPosition`) and then `ADM.auth.reverseGeocode()` → `GET /api/geo/reverse` (the client prefers the English `cityEn` as the display/matching standard). City canonicalisation does not use a hardcoded alias table: server `GET /api/geo/geocode` and `resolveCityByMap()` forward-geocode with Photon (`osm_tag=place`, `lang=en`), falling back to Nominatim when Photon is unavailable, then reverse-geocode the coordinates through `fetchPhotonReverseCity()` / `fetchReverseCity()`; `chooseStandardCity()` picks the shorter name when the forward and reverse names contain each other (Greater London → London, New York City → New York); results are cached per isolate in `cityLookupCache`; `parseClubInput()` calls it on create/update and returns `invalid_city` when no city matches or 503 `city_lookup_failed` when the map service is unavailable. Client city-field blur calls `ADM.auth.resolveCity()` and writes the standard name back (`#club-city-status` shows lookup status), while submit is confirmed by the server; location matching and ordering use `normalizeCityName()` for loose case/accent/punctuation/suffix comparison of standard names. Cards render `Joined`/`Moderator`/`Request pending` badges plus the `Join this club`, `Leave club`, `Cancel request`, `Club settings` and `Delete club` actions from `mine/myRole/myStatus/canManage` (there is no standalone Members button). `openClubSettings(club, preferredTab)` only opens for the owner and active members (others are blocked even if called): the owner gets an editable **Club details** form plus the manageable **Members** tab, moderators get read-only details plus the manageable Members tab, and regular members get read-only details plus a read-only Members tab. `renderMembersPanel()` / `runMemberAction()` handle Approve/Reject, the role `<select>` and Remove, and call `applyClubPayload(payload.club)` to keep `remoteClubs` in sync; `openCreateClub()` reuses the same `#club-modal`. On the server, `ensureClubsSchema()` lazily creates `clubs`, `club_members` and `app_meta`, seeds official sample clubs and backfills owner rows for pre-existing clubs so code can ship before a manual migration. It also checks the `clubs.city.normalized.v1` marker in `app_meta` and, on first run, normalises existing in-person club cities through the map resolver (e.g. `北京市` → `Beijing`); if the map service is temporarily unavailable it leaves the marker unset so later requests retry, and once complete neither that isolate nor later instances repeat the lookups. **Notification center**: the `notifications` table is feature-agnostic (`id,user_id,kind,title,body,details,read_at,created_at`; legacy tables get the `details` column added automatically). `details` is optional JSON, and the client only renders `Check details` when `details` is present. While signed out, `#header-left` carries `is-signed-out` and `#notification-center` stays `hidden` (desktop keeps the spacer, mobile hides it), so the top-left bell (`#notification-bell`) only appears after sign-in. `loadNotifications()` in `public/js/app.js` fetches `GET /api/notifications` after sign-in, when the panel opens, on window focus and every 15 seconds, showing a toast and ringing the bell when new unread notifications arrive. For notifications with details, pressing `Check details` calls `deleteNotification()` (`DELETE /api/notifications/:id`) to auto-delete the notification, then `openNotificationDetails()`, which dispatches on `item.details`: `{type:'club_review'|'club_members', clubId}` switches to CLUBS and opens that club's **Club settings → Members** (calling `loadClubs()` first when needed), `{type:'club', clubId}` switches to CLUBS and scrolls the club card into view, and generic `href` / `tab` destinations are supported too. Notifications without details render no button, only a small trash-can icon on the right (`[data-notification-delete]`) that deletes the notification through the same `deleteNotification()`. Future features only need to write notifications with their own `details`. On the server, `requestJoinClub()` / `approveClubMember()` / `leaveClub()` / `removeClubMember()` write notifications through `notify()` (`ensureClubsSchema()` also creates the `notifications` table); cancelling a pending request, approving or rejecting uses `clearJoinRequestNotifications()` to clear matching `club_join_request` notifications by `details.clubId` + `details.actorId`, and deleting a club uses `clearClubNotifications()`.

**Duplicates and deletion**: `normalizeQuestionKey()` in `app.js` checks the built-in archive, local history and the loaded `feed.items` first, then `ADM.auth.findQuestion()` (the public `GET /api/questions/lookup`); a hit shows the old answer and skips both the AI call and saving. `POST /api/answers` enforces the same normalisation server-side against cross-user or concurrent duplicates of root questions only. Deleting goes through `Delete question` / `Delete follow-up` → `#delete-modal` → `DELETE /api/answers/:id`; deleting a root on the server cascades its follow-ups and guidelines, signed-out local history/root entries are removed from `localStorage` (and their local follow-ups from `adm.qa.followups`) directly, and deleting a single follow-up leaves the root and the rest of the thread intact.

**Answering again**: the `#reanswer-answer` button renders only when `canDelete && id` (an own shared question or signed-out local history) and reads `Answer again (N left)`; at 5 it becomes the disabled `Answer again (0 left)` state. `startReanswer()` reuses `ADM.ai.ask()` (45-second timeout and cancel), then `saveReansweredAnswer()` calls `POST /api/answers/:id/reanswer` to replace the answer; signed-out local history updates the `adm.qa.history` entry's `answer`/`guidelines` and increments its `reanswers` count. Cancelling or failing restores the previous answer without using one of the 5 attempts. Server-side `ensureAnswerGuidelinesTable()` also detects a legacy database missing `answers.reanswer_count` and runs `ALTER TABLE answers ADD COLUMN reanswer_count INTEGER NOT NULL DEFAULT 0`; `reanswerAnswer()` checks sign-in, existence and `user_id` ownership (403 otherwise), updates atomically with `UPDATE ... WHERE reanswer_count < 5` and returns 409 `reanswer_limit_reached` for the sixth attempt, and replaces guidelines with `INSERT OR REPLACE` (deleting old guidelines when none are supplied); `mapAnswer()` / `mapPublicAnswer()` always return `reanswerCount` and `reanswersRemaining`.

**Changing the prompt / voice**: edit `SYSTEM_PROMPT` at the top of `public/js/ai.js` (step 12 defines the guidelines block) and `GUIDELINES_SYSTEM_PROMPT` (follow-up / legacy generation). `systemPromptFor(readerName)` appends the `Hi <username>,` instruction when signed in; requests use `temperature: 0.7` (`0.4` for guidelines) with a 45-second client timeout. Keep answers focused on the question, preserve Dr. Martin's voice and the urgent-symptom safety valve, forbid headings in the answer body (headings live only in guidelines section titles), and verify Markdown/KaTeX renders in both the answer and the guidelines modal.

**Adding or upgrading third-party libraries**: the project has no npm dependencies. Drop a browser-ready build into `public/vendor/`, add its LICENSE under `public/vendor/licenses/`, and include it in `index.html` in dependency order; do not switch to a runtime CDN. Only `.woff2` KaTeX fonts are included.

#### Conventions and change workflow

- Keep the front end build-free: ES5-style IIFEs with `var`, sharing through `window.ADM`; API/server code uses native ES modules (`"type": "module"` in `package.json`).
- Changing `schema.sql`: update both local (`npm run db:init:local`) and remote (`npm run db:init`) databases, or endpoints return 503 `schema_missing`.
- New endpoint: add the route and handler to `src/api/handler.js`'s `switch (route)`, validate input, return `json` / `fail`, and update the API table here.
- New UI feature: prefer `public/js/data.js` for data and `app.js` for views; styles live in `styles.css`.
- Never commit secrets: `.dev.vars`, `.env*`, `server/data/`, `*.db`, `*.log`, `.wrangler/` are gitignored; do not hard-code keys.
- **There is no automated test suite.** Before submitting, manually verify: register/login/logout (passing `role` on sign-up still yields a normal account; the Owner email `david90062010@163.com` is the Owner), account roles (normal accounts have no Users tab and get 403 from `GET /api/admin/users`; admins/Owner can switch accounts between User/Admin with the select and permanently ban them with Ban in User settings → Users (banned accounts are signed out, cannot log in and show a Banned badge); admins cannot change the Owner's role (403 `owner_role_fixed`), ban the Owner (403 `owner_cannot_be_banned`), or change/ban themselves; legacy databases gain `users.role` and `users.banned_at` automatically; username colours across the site: normal accounts keep their pre-role colour (white in the header) / gold admin / purple Owner, news (articles over 15 lines collapse with a bottom fade and no ellipsis, can expand, visitors/normal accounts have no Add news button, administrators/Owner can publish and refresh home and NEWS)), settings save (encrypted when signed in / local when signed out), asking (with key / without key / cancel / timeout), public feed pagination, follow-ups (answer page placeholder `Follow up ...` on shared/local history/archive questions, new follow-up stacked under the previous question, independent `Answer again` / `Delete follow-up` / `Copy answer` and click-here guidelines, signed-in follow-ups visible to other readers and persisted across reloads, signed-out follow-ups kept locally, deleting a root removes its follow-ups, cancel/error/missing-key in-thread statuses with retry), Create a club (required city / fully online / logged-out prompt / map-resolved city names: 北京, 北京市, Peking → Beijing; invalid city error), Club settings (owner edits details / deletes club; moderator read-only details and member management; member read-only; guests/pending have no entry point and get 401/403 from the API), join approval (Join → Request pending → Approve/Reject, persists on reload, Cancel request, Leave club), role changes (moderator/member) and permission checks, User settings (username change / email change requiring current password / password change signing out other sessions / AI key), location ordering (city first / online first when location is denied), re-answer (button only on own questions, replaces answer/guidelines and updates the count, cancel/error restores the old answer, sixth attempt disabled/rejected, no button on others' questions), Markdown/KaTeX in question displays, answers and the click-here modal (question `$\ce{N2O}$`/bold/code/links, modal `$p = mv$`, `\ce{}`, bold/lists/tables, no headings in the answer body), malicious HTML sanitised, and no horizontal overflow on mobile.

#### Before publishing to GitHub

Safe to commit: `public/` (including `vendor/`), `functions/`, `src/`, `server/`, `schema.sql`, `wrangler.toml`, `package.json`, `README.md`, `CONTRIBUTING.md`. `database_id` in `wrangler.toml` is not a secret and can be committed.

**Do not commit** (already covered by `.gitignore`):

| Path | Why |
| --- | --- |
| `server/data/`, `*.db`, `*.db-shm`, `*.db-wal` | Local SQLite with registered emails and password hashes |
| `.env`, `.env.*`, `.dev.vars` | Local secrets/environment (`SETTINGS_KEY`, etc.) |
| `*.pem`, `*.key` | Private keys |
| `node_modules/`, `.wrangler/`, `*.log`, `.DS_Store` | Dependency cache, Wrangler local state, logs, OS files |

Other notes:

- No secrets are hard-coded. Users enter their own AI API key; it is encrypted into D1 when signed in and kept only in the browser when signed out.
- `public/assets/hero-banner.jpg` comes from the textbook (used with permission); confirm that permission covers public hosting before publishing. Licences for vendored libraries live in `public/vendor/licenses/`.
- The repository does not include a project licence file; add one if you open-source it.

#### Known limitations

- No email verification, password reset or multi-factor authentication; changing the email does not verify ownership of the new address (there is no mail service).
- `GET /api/questions` is public: Q&A exposes asker usernames, questions and answers to everyone.
- Login throttling is an in-memory counter per Worker isolate, not a precise global rate limit.
- Session tokens and signed-out AI keys live in `localStorage`; signed-in AI keys are held by the server in encrypted form in D1 (plaintext without `SETTINGS_KEY`), and the browser receives the decrypted key to call the provider directly.
- Clubs themselves still have no creation review: any signed-in user can publish one immediately. Joining reader-created clubs requires owner/moderator approval, while the built-in official sample clubs approve instantly because they have no human moderator. Only the creator can edit/delete the club (ownership transfer is not supported); moderators can only manage members. There are no email or push notifications for join requests. Member lists are visible only to active members (owner/moderator/member); signed-out visitors and pending applicants cannot view them (the API returns 401/403), and member roles are visible only to club members.
- Geolocation needs browser permission and only works on HTTPS or localhost; reverse geocoding uses the third-party BigDataCloud service with Photon as a fallback (coordinates are sent to them). If outbound network access fails, the app treats location as unavailable and shows online clubs first.
- City canonicalisation depends on Photon forward geocoding (with Nominatim as fallback) and reverse map services (the server needs outbound internet access): when the map is unavailable, city resolution and creating/updating in-person clubs fail with 503 `city_lookup_failed`; ambiguous names follow Photon's first place result and may need a more specific query. Matching uses the map's city name rather than administrative IDs.
- No automated tests; verification is a manual checklist.
