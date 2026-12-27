# Ask Dr. Martin

> 课本第 37 页 “Ask Dr. Martin” 网页的可运行实现：纯 HTML / CSS / JavaScript 前端 + Cloudflare Pages Functions API + D1 数据库。
>
> A working recreation of the “Ask Dr. Martin” page from the textbook: a plain HTML / CSS / JavaScript front end with a Cloudflare Pages Functions API and a D1 database.

**文档语言 / Languages:** [中文](#中文) · [English](#english)

---

## 中文

这份文档分两部分：**用户指南**（怎么使用网站）和**贡献者指南**（怎么修改、运行和部署）。

### 用户指南

#### 网站里有什么

| 区域 | 能做什么 |
| --- | --- |
| 顶栏 | 五个标签页 **HOME / CLUBS / NEWS / SERVICES / Q&A**，支持鼠标、键盘 `←` `→` `Home` `End` 以及 `#qa` 这样的 hash 深链接；右侧是账户表单和 ⚙ User settings |
| HOME | 医生简介、Answers on file / Clubs / Services 实时统计、Latest answer 卡片、四个入口卡片、最新两条新闻 |
| CLUBS | 示例/官方 club + 用户创建的 club；自己的 → 已加入的 → 其他，支持创建、加入审核、退出、成员与角色管理（owner/moderator/member） |
| NEWS | 诊所时间、社区活动等示例新闻 |
| SERVICES | 在线问诊、体检、营养与恢复计划、跑步损伤筛查 |
| Q&A | 默认显示公开问题列表，点某条问题进入回答视图，`← All questions` 返回列表 |
| 横幅 | 课本原图的横幅 + 可交互的提问框；提交问题会自动切到 Q&A 并显示回答 |

示例俱乐部会作为官方 club（Dr. Martin）与用户创建的 club 一起存在 D1；新闻、服务、跑步指南以及内置归档问答仍是 `public/js/data.js` 中的示例数据。

#### 快速开始

线上版部署在 Cloudflare Pages；本地运行只需：

```bash
npm start
# 打开 http://127.0.0.1:8787
```

需要 Node.js 22.5 或更高版本。运行 `npm start` 不需要先 `npm install`：项目没有 npm 依赖，前端第三方库已放在 `public/vendor/`。

不登录也能浏览全部标签页、阅读内置归档问答；提问前需要在 ⚙ **User settings** 的 **AI & API key** 标签里配置 OpenAI 兼容的 endpoint、模型和 API key。

#### 提问与回答

1. 在顶部横幅输入问题，点 `find`（或按回车），页面切到 **Q&A**。
2. **重复的问题**：如果此前已经回答过相同问题（只忽略标点、空格和大小写差异）——无论来自其他用户、你自己、本机记录还是内置归档——会直接显示先前的回答，不会调用 AI，也不会把这次提问重复加入公开 Q&A 列表。
3. **没有配置 API key**：如果问题和内置归档问答匹配，直接显示归档回答；否则提示去 User settings 配置。
4. **已配置**：浏览器直接请求 `POST {baseUrl}/chat/completions`（OpenAI 兼容接口），携带 Dr. Martin 的 system prompt 和当前用户名（开场会变成 `Hi <用户名>,`）。等待时显示 “Dr. Martin is reading your question…”，45 秒超时。
5. 出错时会区分：key 被拒绝（401/403）、endpoint 或模型不存在（404）、限流（429）、网络 / CORS 失败、超时、空回答；并提供「重试」「Open user settings」「查看归档回答」等操作。
6. 回答成功且已登录：自动存进账号（`POST /api/answers`）；未登录：只保存在当前浏览器的 `localStorage`（最多 20 条）。报错、取消以及仅命中归档的回答都不会保存。
7. 回答页底部对**自己的问题**提供 `Answer again (N left)`：用当前问题重新调用 AI，成功后覆盖原回答及其 guidelines 并消耗一次机会（每题最多 5 次）；取消或出错会保留原回答。
8. **追问与 thread**：打开任意问题的回答页面（共享问题、本机历史或内置归档都行）时，顶部提问框的提示词会变成 `Follow up ...`。提交后，追问会用与普通问题相同的 system prompt、格式和 guidelines 要求生成回答（并把同一 thread 之前的问题和回答作为多轮 user/assistant 消息一起发给 AI），然后以统一的线程样式接在上一个问题下面，显示在同一个回答界面里。每条追问都有自己的 `Answer again (N left)`（仅本人、最多 5 次）、`Delete follow-up`（仅本人）、`Copy answer` 和自己的 click here guidelines。登录用户提交的追问会保存到共享 Q&A（内置归档 thread 使用 `seed-running`），其他用户打开同一问题时也会看到按相同样式接在下面的追问；未登录时的追问只保存在本机浏览器。删除一个问题会同时删除它的所有追问；追问的取消、未配置 key、失败或超时都会显示在线程内的状态中，并提供重试。

**问题、回答与 click here guidelines 支持 Markdown 和 KaTeX 数学公式**（显示前会清洗，详见贡献者指南）：

- **问题本身**在 Q&A 列表、回答页标题、首页 Latest answer 卡片和删除确认框中也按行内 Markdown + KaTeX 渲染（`ADM.markdown.renderInline()`，经 DOMPurify 清洗）：例如 `$\ce{N2O}$`、`$E = mc^2$`、`**粗体**`、`*斜体*`、行内代码和链接都会正确显示，而不是原样显示 `$` / `**`。
- 回答正文的 Markdown：粗体/斜体、列表、表格、引用、行内代码/代码块、链接等。**AI 回答正文不使用任何标题**（没有 `#` 标题或标题行）；标题只允许出现在 **click here** 打开的 guidelines 弹窗中。追问的问题、回答和 guidelines 使用完全相同的渲染规则。
- 数学公式：`$...$`、`$$...$$`、`\(...\)`、`\[...\]`；mhchem 扩展支持 `$\ce{H2O}$`、`$$\ce{2H2 + O2 -> 2H2O}$$`，也支持不带 `$` 的 `\ce{...}` / `\pu{...}`。
- **click here 弹窗**的标题、分区标题和每条要点同样支持 Markdown + KaTeX：例如 `$p = mv$` 会渲染为公式，也支持 `**粗体**`、列表、表格、`$$...$$` 和 `\ce{...}`。弹窗的分区标题就是允许使用标题的地方。
- 结尾的 `Dr. Martin` 显示为斜体；正文里的 “click here” 会变成打开**该回答专属 guidelines 弹窗**的链接。
- 每篇 AI 回答都会附带自己的 guidelines（AI 在回答末尾的机器可读块中一并生成，与回答一起保存）：有标题和 3–4 组要点，内容与当前问题和回答相关；不同回答点开的弹窗内容不同，其他读者在公开 Q&A 里打开同一回答看到的也是同一份 guidelines。旧回答没有 guidelines 时，配置了 AI 会在点击 “click here” 时把当前问题 + 回答发给 AI 补一个 turn 生成，并把结果存回该回答：登录状态下通过 `POST /api/answers/:id/guidelines` 写入服务器（之后所有读者看到同一份），未登录的本机历史写回 `localStorage`，未登录查看共享回答时缓存在本机浏览器；未配置 AI 则回退到内置的 Running guidelines。

**回答风格**：Dr. Martin 的 system prompt 模仿课本里的回信——温暖、笃定、略用力过猛（“难绷”）的健康专栏口吻，爱用排比句、blood flow 和貌似精确的泛泛数字等标志性措辞，固定以 “click here. I hope this will help!” 结尾，然后**另起一段**写 `Best Regards,`，并在下一行写 `Dr. Martin`。现在的 prompt 会先要求**紧扣并直接回答读者真正问的问题**，根据问题使用相关事实、术语、公式或例子；同时**所有问题**（不只是健康/运动类）都要保留 Dr. Martin 的标志性口吻——民谚式泛泛之谈（必须紧接在 “Thanks for your question.” 后面、同段写出 “As people often say, ...”，然后在这句之后另起一段）、blood flow 式句子和一个貌似精确的泛泛数字——并会按主题调整措辞，不把无关问题硬拉回跑步。回答正文禁止任何 Markdown 标题，标题只保留在 click here 的 guidelines 页面。prompt 里还留了一条安全阀：描述胸痛、晕厥、大出血、自伤念头等急症时，会补一句让对方当天就医。

#### Clubs 与定位

- CLUBS 页面列出内置示例/官方 club 和所有读者创建的 club。任何已登录用户都可以点 `Create a club` 创建自己的 club，创建后立即出现在列表里，**club 本身没有审核环节**。
- **加入需要审核**：点 `Join this club` 会创建待审核申请，卡片显示 `Request pending`，可点 `Cancel request` 撤回；club 的 owner 或 moderator 在设置面板的 **Members** 标签中 `Approve` 或 `Reject`，通过后成为 `member`。内置官方示例 club 没有真人管理员，加入会立即生效。
- **角色**：`owner`（创建者，唯一；可编辑基本信息、删除 club、管理成员；不能退出、降级或移除）、`moderator`（可审核加入申请、把 member 设为 moderator / 把 moderator 设为 member、移除成员；不能修改 owner 或 club 基本信息）、`member`（可查看成员列表并 `Leave club`）。**只有已加入该 club 的成员（owner/moderator/member）可以查看成员列表**；未登录访客和待审核申请者不能查看（服务端同样拒绝）。
- **Club settings 设置面板**（没有单独的 Members 按钮）：自己的 club 卡片显示 `Your club` 以及 `Club settings`、`Delete club`；已加入的 club 显示 `Joined` 标记以及 `Club settings`、`Leave club`（moderator 另有 `Moderator` 标记）；未加入或待审核时不显示 `Club settings`，只能 `Join this club` / `Request pending` / `Cancel request`。面板包含 **Club details**（仅 owner 可编辑名称、城市/完全线上、级别、时间、地点、描述；moderator 和 member 只读）和 **Members**（owner/moderator 可 Approve/Reject、调整角色、移除成员；member 只读查看，普通非成员无法打开）。
- **排序**：自己的 club → 自己加入的 club（active）→ 其他 club；同一组内再按定位排序。打开 CLUBS 页面时会请求浏览器定位（Geolocation API），并通过 `/api/geo/reverse` 反查城市名：能获取定位时**同城市的线下 club 优先**，定位不可用或被拒绝时**完全线上 club 优先**。可用 `Use my location` / `Try again` 手动重试。
- **创建**时必须二选一：**In a city** 并填写城市（只填城市名，例如 `London`），或选择 **Fully online**（完全线上，不需要城市）。级别、时间、地点/加入方式、描述是可选项。
- **城市名标准化（地图解析，非硬编码别名表）**：owner 填写的城市名在输入框失焦时会被送到地图前向地理编码（Photon，失败时回退 Nominatim）查找地点，再对返回坐标做反向地理编码得到标准英文城市名并回填输入框（例如 `北京市` / `北京` / `Peking` 都会解析为 `Beijing`）。保存创建/修改 club 时服务端也会执行同样解析，找不到城市会提示检查拼写；已有 club 的城市名会在部署后首次访问时自动做一次地图标准化迁移；定位排序使用相同的标准城市名匹配。

#### 账户

- 点 `Sign Up`：按 **Email → Username → Password → Repeat Password** 填写，再点一次 `Sign Up` 完成注册。用户名 3–20 位字母、数字、`.`、`_`、`-`，全站唯一（不区分大小写），会显示在 Q&A 的作者名和 Dr. Martin 的问候语里。
- 点 `Login`：只用 **Email + Password**（密码至少 8 位）；用户名不能用来登录。
- 登录后顶栏显示 `Hi, 用户名` 和 `Log out`；会话保存在浏览器 `localStorage`，30 天过期。
- **修改账户**：点顶栏 ⚙ 打开 **User settings** 的 **Account** 标签，可以修改用户名、邮箱和密码。修改用户名不需要密码；修改邮箱或设置新密码需要输入当前密码。修改密码后当前设备保持登录，其他设备的会话会失效。系统没有邮件服务，修改邮箱不会验证新地址，之后请用新邮箱登录。
- 注册目前**不需要**邮箱验证码，也还没有找回密码流程。
- 同一账号保存的回答会一直在 Q&A 里；换浏览器登录同一账号也能看到，自己的条目显示为 `You · 日期`。
- **删除自己的问题**：打开自己保存的问题（Q&A 列表或首页 “Latest answer”），点 `Delete question`，在确认弹窗里确认即可。只有提问者本人能删除，删除后该问题会从公开 Q&A 中移除；内置归档不能删除。未登录时保存在本机的记录也可以删除，但只从当前浏览器移除。
- **重新回答自己的问题**：打开自己的问题（共享问题或未登录时保存在本机的记录），回答底部会显示 `Answer again (N left)`。点击后会用当前 AI 设置再次回答该问题，更新回答和 guidelines 并覆盖旧回答，每成功一次消耗 1 次，**每个问题最多 5 次**（达到上限后按钮显示 `Answer again (0 left)` 并禁用）。只有提问者本人能看到和使用（服务端也会以 403 拒绝其他人），别人的问题没有该按钮；重新回答过程中可取消，取消或失败会恢复原回答且不消耗次数。

> **Q&A 是公开的**：`GET /api/questions` 汇总所有已登录用户被回答过的问题，任何访客（包括未登录）都能看到问题、回答和提问者的**用户名**。回答开头的 `Hi <名字>,` 只对提问者自己显示，别人看到的是去掉称呼后的正文。未登录用户的本机历史不会进入公共列表。如果不希望这些内容公开，可在 `src/api/handler.js` 中给 `/questions` 加鉴权或移除该路由。

#### User settings

点顶栏右侧的 ⚙ 打开 **User settings**，弹窗分两个标签：

- **Account**（登录后可用）：修改用户名、邮箱和密码。修改用户名不需要当前密码；修改邮箱或设置新密码需要填写 `Current password`；新密码至少 8 位并重复输入。密码修改后其他设备会被登出，当前设备保持登录。未登录时该标签只显示登录提示。
- **AI & API key**：配置回答新问题所用的 OpenAI 兼容服务。

| 字段 | 说明 |
| --- | --- |
| Endpoint base URL | 默认 `https://api.openai.com/v1`；任何 OpenAI 兼容服务均可，必须 http(s) 开头 |
| Model | 默认 `gpt-4o-mini` |
| API key | 服务商提供的密钥 |

- **已登录**：设置通过 `GET/POST /api/settings` 存在账号里，按账户隔离，换设备登录也会带过来；保存到账号后会清除本机副本。服务器会先用 `SETTINGS_KEY` 做 AES-256-GCM 加密再写进 D1。
- **未登录**：只写入本机 `localStorage("adm.ai.settings")`。首次登录或注册时，如果账号里还没有设置，会把本机这份上传到账号并删除本机副本；如果账号已有设置则以账号为准。
- 浏览器会**直接从页面请求你填写的 endpoint**，因此该服务必须允许来自本站的 **CORS** 请求；否则页面会提示网络错误。
- 服务器会把 key 解密后只返回给已登录的本人（浏览器需要它直连服务商），传输走 HTTPS。没有配置 `SETTINGS_KEY` 时，密钥会以明文存进 D1；公开部署时请按贡献者指南配置好它。

#### 用户常见问题

| 现象 | 处理 |
| --- | --- |
| 提示 “AI answers need a key” | 点 ⚙ 打开 **User settings** → **AI & API key**，填入 endpoint、模型和 API key 并保存 |
| 提示网络错误 / CORS | 确认 endpoint 地址正确、服务商允许跨域，或换一个支持浏览器 CORS 的服务 |
| 提示 endpoint or model not found | 检查 Base URL（通常以 `/v1` 结尾）和模型名 |
| 看不到刚问过的回答 | 登录后才会保存到账号；未登录只存在当前浏览器，且最多 20 条 |
| 想看别的用户问了什么 | 打开 Q&A 标签页；超过 50 条时点 `Show older questions` |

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
  js/markdown.js               Markdown + KaTeX(mhchem) 渲染（块级与行内 `renderInline`）、DOMPurify 清洗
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
schema.sql                     users / sessions / answers / user_settings / answer_guidelines / clubs / club_members / app_meta
wrangler.toml                  Pages 项目配置与 D1 绑定
package.json                   npm scripts（无 dependencies）
README.md                      本文件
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
| `POST /api/auth/register` | 否 | `{email, username, password}` → 201 `{token, expiresAt, user}`。邮箱需合法、用户名匹配 `/^[a-zA-Z0-9._-]{3,20}$/`、密码 8–200 字符；重复返回 409 `email_taken` / `username_taken` |
| `POST /api/auth/login` | 否 | `{email, password}`（不接受用户名）→ 200，响应同上。同一 IP + 邮箱 15 分钟内失败 8 次后返回 429 `too_many_attempts`（按 isolate 计数，尽力而为） |
| `POST /api/auth/logout` | 可选 | 删除当前会话，返回 `{ok:true}` |
| `GET /api/auth/me` | 是 | `{user}`；令牌无效或过期返回 401 `invalid_session` |
| `PUT /api/auth/account` | 是 | 更新本人账户：`{username?, email?, currentPassword?, newPassword?}`。用户名/邮箱规则同注册；修改邮箱或设置新密码时必须提供正确的 `currentPassword`，新密码 8–200 字符。成功返回 200 `{user, passwordChanged}`；当前会话保持有效，修改密码会删除该用户的其他会话。错误：400 `invalid_username` / `invalid_email` / `invalid_password` / `current_password_required` / `invalid_current_password`，409 `username_taken` / `email_taken` |
| `GET /api/questions` | 否（公开） | 所有用户被回答过的**根问题**（不含追问）。`?limit=`（1–100，默认 50）`&offset=`（默认 0）。返回 `{questions:[{id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}], total, limit, offset}`；带令牌时 `mine` 标出本人条目，别人的回答会去掉开头的 `Hi <名字>,` 问候语。`total` 统计根问题数量 |
| `GET /api/questions/lookup` | 否（公开） | `?question=...` 按归一化规则（忽略标点、空格和大小写）查找已存在的**根问题**，返回 `{question: {id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining} 或 null}` |
| `GET /api/questions/:id/followups` | 否（公开） | 列出某个 thread 下的追问（按 `created_at` 升序）：`{threadId, followUps:[{id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`。`:id` 可以是共享根问题 id，也可以是内置归档 thread id（`seed-running`）；带令牌时 `mine` 标出本人追问，别人的回答去掉开头问候语；未知或已删除 thread 返回空数组 |
| `POST /api/questions/:id/followups` | 是 | 为共享根问题或内置归档 thread 添加追问：`{question, answer, guidelines?}`，校验规则同 `POST /api/answers`。成功返回 201 `{followUp}`（含 `threadId` 与 reanswer 字段）；未登录 401 `invalid_session`；`:id` 不存在或是追问而非根问题时 404 `answer_not_found`；问题/回答长度非法 400 `invalid_question` / `invalid_answer` |
| `GET /api/answers` | 是 | 当前用户自己的**根问题**：`{answers:[{id,question,answer,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`（Q&A 页面现在用 `/api/questions`） |
| `POST /api/answers` | 是 | 新增根问题：`{question, answer, guidelines?}`（问题 3–500 字符、回答 1–8000 字符；`guidelines` 是可选对象 `{title, sections:[{title, items:[string]}]}`）。如果已有相同**根问题**（忽略标点、空格和大小写），不会插入也不会更新，返回 200 `{answer, duplicate:true, updated:false}`；新插入返回 201 `{answer, duplicate:false, updated:false}`，`answer` 含 `author`/`mine`/`guidelines`/`threadId`/`reanswerCount`/`reanswersRemaining` |
| `POST /api/answers/:id/guidelines` | 是 | 为缺少 guidelines 的已有回答（包括追问）补存 guidelines：`{guidelines:{title, sections:[{title, items:[string]}]}}`。任意已登录用户可填，但只在该回答尚无 guidelines 时写入（已有则原样返回、不覆盖）；返回 200 `{answer, updated}`，`updated` 表示本次是否写入；未登录 401、回答不存在 404 `answer_not_found`、空/非法 guidelines 400 `invalid_guidelines` |
| `POST /api/answers/:id/reanswer` | 是（仅提问者本人） | 重新回答自己的问题（根问题或自己的追问）：`{answer, guidelines?}`（回答 1–8000 字符；guidelines 可选）。仅提问者本人可调用，否则 403 `forbidden`；每次成功后 `reanswer_count` 加 1，**每个问题最多 5 次**，已用完返回 409 `reanswer_limit_reached`；用新的 `guidelines` 覆盖旧指南（未提供时删除旧指南）。返回 200 `{ok:true, updated:true, answer}`，`answer` 含新的 `reanswerCount`/`reanswersRemaining`。未登录 401 `invalid_session`、不存在 404 `answer_not_found`、空/过长回答 400 `invalid_answer` |
| `DELETE /api/answers/:id` | 是 | 删除自己保存的问题或追问：成功返回 200 `{ok:true, id}`；删除根问题时会同时级联删除它的所有追问及其 guidelines，删除追问只删该条追问；未登录 401、不是自己的问题 403 `forbidden`、不存在 404 `answer_not_found` |
| `GET /api/clubs` | 否（公开） | 所有 club（包含官方示例 club 与用户创建的 club）：`{clubs:[{id,name,mode,city,level,schedule,place,blurb,author,mine,memberCount,pendingCount,myRole,myStatus,canManage,createdAt}]}`。`mine` 表示当前用户是 owner；`myStatus` 为 `active` / `pending` / `null`，`myRole` 为 `active` 时的 `owner` / `moderator` / `member`；`pendingCount` 仅对 owner/moderator 返回，其他人恒为 0；官方示例 club 的 `author` 为 `Dr. Martin` |
| `POST /api/clubs` | 是 | `{name, mode, city?, level?, schedule?, place?, blurb?}`：`name` 3–80 字符；`mode` 必须是 `in_person` 或 `online`；`in_person` 时 `city` 必填（2–80 字符，精确到城市，保存前会通过地图解析为标准城市名，如 `北京市` → `Beijing`），`online` 忽略 `city`；`level` 为 `All levels` / `Beginner friendly` / `Intermediate` / `Advanced`（默认 `All levels`）；`schedule` ≤120、`place` ≤160、`blurb` ≤600。创建者自动成为 `owner` 成员；返回 201 `{club}`，未登录 401 `invalid_session` |
| `PUT /api/clubs/:id` | 是 | 修改自己创建的 club，字段与校验同 `POST /api/clubs`；成功返回 200 `{club}`。未登录 401 `invalid_session`、club 不存在 404 `club_not_found`、不是创建者 403 `forbidden`（message: `You can only edit your own clubs.`） |
| `DELETE /api/clubs/:id` | 是 | 删除自己创建的 club（同时删除所有成员/申请记录）；成功返回 200 `{ok:true, id}`。未登录 401 `invalid_session`、club 不存在 404 `club_not_found`、不是创建者 403 `forbidden` |
| `GET /api/clubs/:id/members` | 是（仅 club 成员） | 查看 club 成员；只有该 club 的 active 成员（owner/moderator/member）可访问：未登录 401 `invalid_session`，已登录但不是 active 成员（包括 pending 申请者和非成员）403 `forbidden`，club 不存在 404 `club_not_found`。返回 `{club, myRole, myStatus, canManage, isOwner, members:[{userId,username,role,isSelf,joinedAt}], pending:[{userId,username,isSelf,requestedAt}]}`。`members` 只含 active 成员（按 owner → moderator → member 排序）；`pending` 仅对 owner/moderator 返回，其他人恒为空数组 |
| `POST /api/clubs/:id/join` | 是 | 申请加入 club：普通 club 创建 `pending` 申请（`requestPending:true`），官方示例 club 立即成为 `member`（`requestPending:false, autoApproved:true`）。已申请/已是成员时幂等返回 200；新申请返回 201。返回体含 `club` 和当前用户状态（`myStatus` / `myRole` / `canManage`）；待审核（pending）时 `members` 与 `pending` 均为空数组，不泄露成员名单；官方示例 club 自动通过后返回完整成员列表。未登录 401 `invalid_session`、不存在 404 `club_not_found`、owner 自己 400 `already_owner` |
| `DELETE /api/clubs/:id/membership` | 是 | 退出已加入的 club（active）或撤回待审核申请（pending）：返回 200 `{ok, left, cancelled, club}`（不再包含成员列表）；未登录 401、不存在 404 `club_not_found`、owner 400 `owner_cannot_leave`、非成员/无申请 404 `membership_not_found` |
| `POST /api/clubs/:id/members/:userId/approve` | 是 | owner 或 moderator 通过某人的待审核申请（设为 active `member`）；返回 200 成员列表数据。未登录 401、非 owner/moderator 403 `forbidden`、目标不存在或不是待审核 404 `request_not_found`、目标是 owner 403 `owner_role_fixed` |
| `PUT /api/clubs/:id/members/:userId` | 是 | owner 或 moderator 修改非 owner 成员角色：`{role}` 可为 `member` 或 `moderator`；返回 200 成员列表数据。未登录 401、非 owner/moderator 403 `forbidden`、目标 owner 403 `owner_role_fixed`、目标不存在/非 active 404 `member_not_found`、非法角色 400 `invalid_role` |
| `DELETE /api/clubs/:id/members/:userId` | 是 | owner 或 moderator 移除成员或拒绝待审核申请；返回 200 `{ok, removed, rejected, ...}`。未登录 401、非 owner/moderator 403 `forbidden`、目标是 owner 403 `owner_cannot_be_removed`、目标不存在 404 `member_not_found` |
| `GET /api/geo/reverse` | 否（公开） | `?lat=纬度&lon=经度&lang=语言`，返回 `{city, cityEn}`。服务端调用 BigDataCloud 反向地理编码（失败时回退 Photon；非英文语言会同时查英文城市名作 `cityEn`）；坐标非法返回 400 `invalid_coordinates`；查询失败返回空 `city`，前端回退为优先线上 club |
| `GET /api/geo/geocode` | 否（公开） | `?city=城市名`：先调用 Photon 前向地理编码（`osm_tag=place`、英文；不可用时回退 Nominatim）找到地点坐标，再反向地理编码该位置得到标准英文城市名（前向/反向名称只差行政区前缀或 `City` 后缀时取较短者，如 Greater London → London、New York City → New York）；返回 200 `{city, cityEn, lat, lon}`。输入长度 2–80 字符；找不到城市 404 `city_not_found`；地图服务不可用 503 `city_lookup_failed`；非法输入 400 `invalid_city` |
| `GET /api/settings` | 是 | `{settings: {baseUrl, model, apiKey} 或 null, encrypted: boolean}`；`apiKey` 为解密后的值（仅返回给本人） |
| `POST /api/settings` | 是 | `{baseUrl, model, apiKey}`：baseUrl 为 http(s) 且 ≤300 字符、model ≤120、apiKey ≤400；按 `user_id` upsert 后返回 `{settings, encrypted}` |
| `GET /api/health` | 否 | `{ok:true}` |

数据库缺表时任意接口返回 503 `schema_missing`，message 里会写明要执行的 `wrangler d1 execute` 命令；D1 未绑定返回 500 `db_unbound`。

#### 数据模型

`schema.sql` 里全部是 `CREATE TABLE IF NOT EXISTS`，重复执行安全：

| 表 | 关键列 | 说明 |
| --- | --- | --- |
| `users` | `id`, `email` (UNIQUE NOCASE), `username` (UNIQUE NOCASE), `password_hash`, `created_at` | 账户；密码哈希格式 `pbkdf2$sha256$100000$<salt>$<hash>` |
| `sessions` | `token_hash` (PK), `user_id`, `created_at`, `expires_at` | 会话；只存令牌的 SHA-256 摘要，30 天过期 |
| `answers` | `id` (PK), `user_id`, `question`, `answer`, `reanswer_count`, `thread_id`, `created_at` | 用户问答；根问题 `thread_id` 为 `NULL`，追问指向根问题 id 或内置归档 thread id（如 `seed-running`）；`reanswer_count` 记录已被重新回答的次数（默认 0，上限 5）；根问题唯一索引 `(user_id, lower(question)) WHERE thread_id IS NULL` 与追问索引 `(thread_id, created_at)` 由 `ensureAnswerSchema()` 在补齐列后创建（`schema.sql` 不直接引用新列，便于应用到旧库）；索引 `(user_id, created_at DESC)` |
| `user_settings` | `user_id` (PK), `base_url`, `model`, `api_key`, `updated_at` | 每用户一行 AI 设置；`api_key` 为密文（见下） |
| `answer_guidelines` | `answer_id` (PK, FK→`answers.id`), `content`, `created_at` | 每条回答的 `click here` 内容；`content` 是 JSON `{title, sections:[{title, items}]}`，删除回答时级联删除 |
| `clubs` | `id` (PK), `user_id`, `name`, `mode`, `city`, `level`, `schedule`, `place`, `blurb`, `created_at` | club；`mode` 为 `in_person`（`city` 必填）或 `online`（`city` 为空）；外键 `user_id` 指向 `users.id`；索引 `clubs_created`。4 个内置示例 club 会以官方账号（`Dr. Martin`，不可登录的系统账户）为 owner 写入此表 |
| `club_members` | `club_id`, `user_id`（联合主键）, `role`, `status`, `created_at`, `updated_at` | 成员与加入申请；`role` 为 `owner` / `moderator` / `member`，`status` 为 `active` / `pending`；外键级联删除；索引 `club_members_user`、`club_members_club` |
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
| `adm.ai.settings` | **仅未登录时**的 AI 设置；登录后上传到账号并清除 |
| `adm.qa.history` | 未登录时的本机问答（最多 20 条） |
| `adm.qa.followups` | 未登录/本机追问，按根问题 id（含 `h-...` 本机历史与 `seed-running`）分组的数组，保存题面、回答、guidelines、重答次数和时间 |
| `adm.api.base` | （可选）覆盖 API 地址；`window.ADM_API_BASE` 优先级更高 |

**User settings**：`#settings-modal` 内含 **Account** 与 **AI & API key** 两个面板；`openSettings(preferredTab)` 根据登录状态默认打开 Account（未登录默认 AI & API key），`fillAccountForm()` 回填当前用户名/邮箱并清空密码输入框，提交时调用 `ADM.auth.updateAccount()` → `PUT /api/auth/account`；成功后 `persist()` 更新本地会话并触发 `applyAccount()` 刷新顶栏、Q&A 与 clubs，同时清空密码字段。AI 部分沿用 `ai.saveSettings()` 与 `GET/POST /api/settings`；Q&A 里的 `Open user settings` 快捷按钮通过 `openSettings('ai')` 直接打开 AI 标签。

**答案渲染管线**（`public/js/markdown.js`）：

1. 先把结尾 `Best Regards,\nDr. Martin` 之类的署名拆成独立段落；
2. `extractMath` 在 Markdown 解析前把数学段抽成占位符：支持 `$...$`、`$$...$$`、`\(...\)`、`\[...\]` 以及不带 `$` 的 `\ce{...}`/`\pu{...}`；代码跨度/代码块里的 `$` 不处理；`$5 and $10` 这类金额按普通文本；公式内的 `*`、`_`、反斜杠不会干扰 Markdown；
3. marked GFM 解析 → DOMPurify 清洗（`USE_PROFILES: html`；禁止 `style`/`id` 属性以及 `script`/`form`/`img`/`video`/`iframe` 等标签；外链自动加 `target="_blank" rel="noopener noreferrer"`）；`markdown.js` 初始化时关闭 marked 的 block-HTML tokenizer，避免 `<script>...</script>**bold**` 这类行首原始 HTML 把同行后面的 Markdown 当成原始块文本吞掉，Markdown 照常解析后再由 DOMPurify 移除危险标签；`renderInline()` 走 `marked.parseInline` + 同样的清洗，供 guidelines 的弹窗标题、分区标题以及问题显示（`formatQuestion()`：Q&A 列表、回答页标题、首页 Latest answer 卡片、删除确认框）使用；
4. 占位符用 `katex.renderToString` 还原（`throwOnError: false`，`trust: false`，错误公式显示为错误文本而不是让页面崩溃）；
5. DOM 后处理：把最后一个 `Dr. Martin` 段落标为 `.answer-signature`，把正文中的 “click here” 和 `#guidelines` 链接接到 guidelines 弹窗；
6. 首页 “Latest answer” 预览先用 `ADM.markdown.toPlainText()` 去掉格式；宽屏双栏时 `fitLatestPreview()` 会把预览区设为 `flex: 1` 撑满卡片剩余高度，并通过二分查找截到恰好能放下的最长文字（末尾加 `…`），窗口缩放或切回 HOME 标签时会重新适配；窄屏单栏时最多显示约 420 个字符，避免卡片过长。

**每条回答的 guidelines**：`SYSTEM_PROMPT` 第 12 步要求模型在 `Dr. Martin` 署名后输出 `<<<GUIDELINES>>> ... <<<END GUIDELINES>>>` 的 JSON 块；`ai.js` 的 `parseAnswerWithGuidelines()` 把答案和 guidelines 拆开，如果首轮没有有效块，`ask()` 会调用 `generateGuidelines()` 把当前问题和回答作为上下文发第二个 turn（使用 `GUIDELINES_SYSTEM_PROMPT`）补生成。`ADM.normalizeGuidelines()`（`js/data.js`）统一裁剪校验 `{title, sections:[{title, items}]}`；`POST /api/answers` 和 `POST /api/questions/:id/followups` 把 guidelines 存进 `answer_guidelines`，公开列表/详情/追问按回答返回。`app.js` 的 `openGuidelinesModal(entryKey)` 用 `renderGuidelines()` 渲染对应条目（根问题或某条追问）的 guidelines：弹窗标题和分区标题用 `ADM.markdown.renderInline()`，每条要点用 `ADM.markdown.render()`（完整 Markdown + KaTeX，DOMPurify 清洗），所以 `$p = mv$`、`\ce{...}`、粗体、列表、表格等都会正确渲染；`GUIDELINES_SYSTEM_PROMPT` 与 `SYSTEM_PROMPT` 第 12 步都要求模型在 guidelines 的 JSON 字符串里按需使用 Markdown/LaTeX，并正确转义 JSON 反斜杠。旧回答缺失时会按需调用 `generateGuidelines()`（追问会额外传入之前的问题和回答作为上下文），生成后由 `persistGeneratedGuidelines()` 存回：登录用户调用 `POST /api/answers/:id/guidelines` 写入 D1，本机历史/本机追问更新 `localStorage`，未登录查看共享回答时缓存在 `adm.qa.guidelines`（并更新内存 feed）；未配置 AI 时回退到内置 `ADM.guidelines`，内置归档问题自带 Running guidelines。

**追问线程（follow-up threads）**：`app.js` 用 `currentThread` 保存 `{rootId, serverBacked, entries, status, rootReadyPromise}`；`renderThread()` 把根条目和 `.thread-followups` 里的追问条目渲染成同一个 `.qa-thread`（沿用 `.answer-eyebrow` / `.answer-question` / `.answer-body` / `.answer-foot` 样式，与根问题左对齐，没有左侧竖线或缩进）。`isFollowUpMode()` / `syncHeroPlaceholder()` 在回答页把 `#hero-question` 的 placeholder 切换为 `Follow up ...`，离开回答页或切到其他标签时恢复为 `Your questions ...`；`runHeroSearch()` 在切换标签前捕获当前是否为追问模式。`askFollowUp()` 先显示线程内 pending 状态，等待根问题保存完成（`rootReadyPromise`）后用 `buildThreadHistory()` 把同一 thread 之前的问题和回答作为多轮 user/assistant 消息，连同同一 system prompt 一起交给 `ai.ask(question, {history})`，结果以线程内 pending/setup/error/cancelled 状态显示并可重试/取消；登录且根在服务器上时调用 `POST /api/questions/:id/followups`，否则写入 `adm.qa.followups`。`showAnswer()` 打开共享或内置归档 thread 时调用 `GET /api/questions/:id/followups` 与本地未登录追问合并。每条 entry 的 Answer again / Delete follow-up / Copy answer 通过 `data-thread-action` 绑定，guidelines 的 “click here” 链接通过最近的 `[data-entry-key]` 找到对应条目。

**Clubs、成员与排序**：`public/js/data.js` 的 `ADM.clubs` 仅作为 API 未返回时的示例后备；`GET /api/clubs` 会把官方示例 club 与用户创建的 club 一起加载到 `remoteClubs`（`allClubs()` 按 id 去重合并）。`renderClubs()` 使用 `orderedClubs()`：先按 `membershipRank`（自己/owner → `myStatus === 'active'` 的已加入 → 其他，pending 归入其他），再按定位 `locationRank`（有定位：同城线下 → 线上 → 其他城市；无定位：线上 → 线下）。进入 CLUBS 页时 `requestClubLocation()` 调用 `navigator.geolocation.getCurrentPosition`，再通过 `ADM.auth.reverseGeocode()` → `GET /api/geo/reverse` 取城市（客户端优先使用英文 `cityEn` 作为显示和匹配的标准名）。城市标准化不维护硬编码别名表：服务端 `GET /api/geo/geocode` 与 `resolveCityByMap()` 先用 Photon 前向地理编码（`osm_tag=place`、`lang=en`）找到地点坐标，Photon 不可用时回退 Nominatim；再用 `fetchPhotonReverseCity()` / `fetchReverseCity()` 反向地理编码该坐标，`chooseStandardCity()` 在前向与反向名称互为包含关系时取较短者（如 Greater London → London、New York City → New York），并用 `cityLookupCache` 在 isolate 内缓存结果；`parseClubInput()` 在创建/更新 club 时调用它，找不到城市返回 `invalid_city`、地图不可用返回 503 `city_lookup_failed`。客户端城市输入框失焦时调用 `ADM.auth.resolveCity()` 并回填标准名（`#club-city-status` 显示解析状态），提交时由服务端再次确认。定位与排序用 `normalizeCityName()` 对标准名做大小写、重音、标点和 `City`/`市` 后缀的宽松比较。卡片按 `mine/myRole/myStatus/canManage` 渲染 `Joined`/`Moderator`/`Request pending` 标记以及 `Join this club`、`Leave club`、`Cancel request`、`Club settings`、`Delete club` 按钮（没有单独的 Members 按钮）。`openClubSettings(club, preferredTab)` 只对 owner 和 active 成员开放（其他人即使调用也会被提示阻止）：owner 看到可编辑的 **Club details** 与可管理的 **Members**；moderator 看到只读 details 和可管理的 Members；普通 member 看到只读 details 和只读 Members。`renderMembersPanel()` / `runMemberAction()` 处理 Approve/Reject、角色 select 与 Remove，并通过 `applyClubPayload(payload.club)` 同步 `remoteClubs`；`openCreateClub()` 复用同一个 `#club-modal` 创建 club。服务端 `ensureClubsSchema()` 首次使用时自动创建 `clubs`、`club_members` 与 `app_meta`，写入官方示例 club，并为已有 club 补 owner 行，方便先上线后迁移。它还会在 `app_meta` 中检查 `clubs.city.normalized.v1` 标记，首次触发时把现有线下 club 的城市名逐个通过地图解析更新（如 `北京市` → `Beijing`）；地图服务暂时不可用时不写标记，后续请求会重试，规范化完成后同一 isolate 和后续实例都不会重复调用地图。

**重复问题与删除**：`app.js` 的 `normalizeQuestionKey()` 先检查内置归档、本机历史和已加载的 `feed.items`，未命中再调用 `ADM.auth.findQuestion()`（公开的 `GET /api/questions/lookup`）；命中就显示旧回答并跳过 AI 调用与保存。`POST /api/answers` 在服务端也会用同样的归一化规则拦截跨用户或并发的重复（只针对根问题）。删除通过详情页的 `Delete question` / `Delete follow-up` → `#delete-modal` 确认后调用 `DELETE /api/answers/:id`；删除服务端根问题会级联删除它的所有追问与 guidelines，未登录的本机历史/根问题直接改 `localStorage`（并清理 `adm.qa.followups` 中对应追问），删除单条追问不会影响根问题和 thread 里的其他追问。

**重新回答**：回答页的 `#reanswer-answer` 按钮只在 `canDelete && id`（自己的共享问题或未登录本机历史）时渲染，文字显示 `Answer again (N left)`，达到 5 次后变为禁用的 `Answer again (0 left)`。`startReanswer()` 复用 `ADM.ai.ask()`（带 45 秒超时和取消），成功后 `saveReansweredAnswer()` 调用 `POST /api/answers/:id/reanswer` 覆盖回答；未登录的本机历史直接更新 `adm.qa.history` 条目的 `answer`/`guidelines` 并把 `reanswers` 加 1。取消或失败时恢复旧回答且不计数。服务端 `ensureAnswerGuidelinesTable()` 除了补建 `answer_guidelines` 还会检测旧库缺少 `answers.reanswer_count` 时自动执行 `ALTER TABLE answers ADD COLUMN reanswer_count INTEGER NOT NULL DEFAULT 0`；`reanswerAnswer()` 先校验登录、存在性和 `user_id` 归属（非本人 403），再用 `UPDATE ... WHERE reanswer_count < 5` 原子更新并返回 409 `reanswer_limit_reached` 限制第 6 次，新 guidelines 用 `INSERT OR REPLACE` 覆盖（无 guidelines 则删除旧记录）；`mapAnswer()`/`mapPublicAnswer()` 统一返回 `reanswerCount` 与 `reanswersRemaining`。

**修改 prompt / 风格**：在 `public/js/ai.js` 顶部的 `SYSTEM_PROMPT`（其中第 12 步定义 guidelines 块）和 `GUIDELINES_SYSTEM_PROMPT`（第二个 turn / 旧回答补生成）。`systemPromptFor(readerName)` 会在登录时追加 `Hi <用户名>,` 指示；请求参数为 `temperature: 0.7`（guidelines 为 `0.4`），前端 45 秒超时。修改 prompt 时请保持回答紧扣问题、保留 Dr. Martin 的口吻与急症安全阀；回答正文禁止标题，标题只允许出现在 guidelines 的 section titles 中，并确认正文与 guidelines 弹窗里的 Markdown/KaTeX 都能正常渲染。

**新增或升级第三方库**：本项目没有 npm 依赖。把可直接在浏览器加载的构建产物放进 `public/vendor/`，附上 LICENSE 到 `public/vendor/licenses/`，并在 `index.html` 按依赖顺序引入；不要改用运行时 CDN。KaTeX 字体目前只带了 `.woff2`。

#### 代码约定与修改流程

- 前端保持无构建：ES5 风格的 IIFE + `var`，页面通过 `window.ADM` 共享；API / 服务端使用原生 ES 模块（`package.json` 是 `"type": "module"`）。
- 改 `schema.sql`：同步更新本地库（`npm run db:init:local`）和远端库（`npm run db:init`），否则接口会报 503 `schema_missing`。
- 新接口：在 `src/api/handler.js` 的 `switch (route)` 中添加路由和 handler，校验输入并返回 `json` / `fail`，同时更新本 README 的 API 表。
- 新页面功能：优先改 `public/js/data.js`（纯数据）和 `app.js`（视图）；样式集中在 `styles.css`。
- 不提交密钥：`.dev.vars`、`.env*`、`server/data/`、`*.db`、`*.log`、`.wrangler/` 均在 `.gitignore` 中；代码里不要硬编码 key。
- **目前没有自动化测试套件**。提交前至少手工验证：注册/登录/登出、设置保存（登录后加密 / 未登录本机）、提问（有 key / 无 key / 取消 / 超时）、公开列表翻页、追问（共享/本机历史/归档回答页 placeholder 为 `Follow up ...`、提交后接在上一个问题下面、追问有独立的 `Answer again` / `Delete follow-up` / `Copy answer` 和 click here、登录后追问对其他用户可见且刷新后仍在、未登录追问保存在本机、删除根问题级联删除追问、取消/失败/无 key 显示线程内状态并可重试）、Create a club（城市必填 / 完全线上 / 未登录提示 / 地图解析城市名：北京、北京市、Peking → Beijing；无效城市提示）、Club settings（owner 改基本信息 / 删除 club；moderator 只读 details 管理成员；member 只读查看；访客/pending 无入口且 API 返回 401/403）、加入审核（Join → Request pending → Approve/Reject、刷新保持、Cancel request、Leave club）、角色切换（moderator/member）与权限拦截、定位排序（同城优先 / 拒绝定位时线上优先）、重新回答（自己的问题才显示按钮、生成成功覆盖回答/guidelines 并刷新次数、取消/失败恢复原回答、第 6 次被禁用/拒绝、别人的问题无按钮）、问题显示与回答、click here 弹窗的 Markdown/KaTeX（问题中的 `$\ce{N2O}$`/粗体/行内代码/链接，弹窗中的 `$p = mv$`、`\ce{}`、粗体/列表/表格，回答正文无标题）、恶意 HTML 被清洗、移动端无横向溢出。

#### 部署到 Cloudflare Pages

项目按 **Pages 全栈**（静态资源 + Functions + D1）组织，`wrangler.toml` 中 `pages_build_output_dir = "public"`。

1. 创建数据库（若还没有）：

```bash
npx wrangler login
npx wrangler d1 create ask-dr-martin-db
```

把输出的 `database_id` 填进 `wrangler.toml` 的 `[[d1_databases]]`（binding 必须是 `DB`）。首次或改过 `schema.sql` 后应用表结构：

```bash
npm run db:init          # 远端 D1：wrangler d1 execute ask-dr-martin-db --remote --file=./schema.sql
```

> `answer_guidelines`、`answers.reanswer_count`、`clubs`、`club_members` 和 `app_meta` 表带有兼容兜底：API 首次用到时会自动 `CREATE TABLE IF NOT EXISTS`/`ALTER TABLE ADD COLUMN`，clubs 初始化还会写入官方示例 club、为已有 club 补 owner 成员行，并通过 `app_meta` 标记执行一次现有城市名地图标准化，所以即使先上线代码、忘了立刻跑迁移，对应接口也不会因为缺表报 `schema_missing`；`schema.sql` 仍是新数据库的权威定义，建议照常执行 `npm run db:init`。

2. 设置加密密钥：

```bash
openssl rand -base64 32
npx wrangler pages secret put SETTINGS_KEY --project-name ask-dr-martin
```

3. 部署，二选一：

- **直接上传**：`npm run deploy`，或 `npx wrangler pages deploy public --project-name ask-dr-martin`。
- **接 GitHub（推荐）**：Dashboard → Workers & Pages → Create → Pages → Connect to Git，选择仓库后设置：

| 设置 | 值 |
| --- | --- |
| Framework preset | None |
| Build command | 留空 |
| Build output directory | `public` |

`functions/` 必须留在仓库根目录（不能放进 `public/`），Pages 会自动把它编译成 `/api/*`；`functions/` 可以用相对路径 import `src/api/`。如果 D1 是在 Dashboard 创建的，到 **Settings → Bindings → D1 database** 确认变量名是 `DB`。

4. 验证：`GET https://<项目>.pages.dev/api/health` 返回 `{"ok":true}`；打开页面后 `GET /api/questions` 能取到 `{questions:[], total:0, ...}`；注册一个测试账号、保存 AI 设置并提一个问题。

**部署常见问题**

| 现象 | 原因 / 处理 |
| --- | --- |
| `{"error":{"code":"db_unbound"}}` | 没有绑定 D1，或绑定变量名不是 `DB` |
| `no such table: xxx` | 本地/远端搞混了，或改了 schema 没重新应用；远端跑 `npm run db:init` |
| `{"error":{"code":"schema_missing"}}` | 同上，按 message 里的命令执行 |
| 静态页面 404 | Pages 的 Build output directory 不是 `public` |
| 保存设置返回 500 | 查看 Pages 日志；多数是远端 D1 缺表，跑 `npm run db:init` |
| 登录一直 401 | 密码哈希只支持 `pbkdf2`；旧的 scrypt 本地库需要重建（删除本地 DB） |

#### 发布到 GitHub 之前

可以提交：`public/`（含 `vendor/`）、`functions/`、`src/`、`server/`、`schema.sql`、`wrangler.toml`、`package.json`、`README.md`。`wrangler.toml` 里的 `database_id` 不是密钥，可以提交。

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

This document has two parts: a **user guide** (how to use the site) and a **contributor guide** (how to run, change and deploy it).

### User guide

#### What is on the site

| Area | What it does |
| --- | --- |
| Header | Five tabs **HOME / CLUBS / NEWS / SERVICES / Q&A**, with mouse, keyboard `←` `→` `Home` `End` and hash deep links such as `#qa`; the account form and ⚙ User settings sit on the right |
| HOME | Introduction, live Answers on file / Clubs / Services counts, a Latest answer card, four destination cards and the two most recent news items |
| CLUBS | Sample/official clubs plus reader-created clubs; own → joined → others ordering, creation, join approval, leaving and member/role management (owner/moderator/member) |
| NEWS | Sample clinic hours and community news |
| SERVICES | Consultations, health checks, nutrition/recovery plans and running injury screening |
| Q&A | Shows the public question list first; opening a question switches to the answer view, and `← All questions` goes back |
| Hero | Textbook banner image with a live question box; submitting switches to Q&A and shows the answer |

Sample clubs are seeded into D1 (hosted by an official Dr. Martin account) alongside reader-created clubs; news, services, guidelines and the archived Q&A remain sample content in `public/js/data.js`.

#### Quick start

The live site is deployed on Cloudflare Pages. To run it locally:

```bash
npm start
# open http://127.0.0.1:8787
```

Requires Node.js 22.5 or newer. `npm start` needs no `npm install`: the project has no npm dependencies and the front-end libraries are vendored in `public/vendor/`.

You can browse every tab and read the archived answer without an account. Asking a new question requires an OpenAI-compatible endpoint, model and API key in ⚙ **User settings** → **AI & API key**.

#### Asking questions

1. Type a question in the hero box and press `find` (or Enter). The page switches to **Q&A**.
2. **Duplicate questions**: if the same question has been answered before (ignoring punctuation, whitespace and letter case only) — by another reader, by you, in this browser's history or in the built-in archive — the earlier answer is shown immediately. No AI call is made and the question is not added to the shared Q&A list again.
3. **No API key configured**: if the question matches the built-in archive entry, its answer is shown; otherwise you are asked to configure User settings.
4. **Key configured**: the browser calls `POST {baseUrl}/chat/completions` (OpenAI-compatible) directly with Dr. Martin's system prompt and the signed-in username (so the reply opens with `Hi <username>,`). While waiting it shows “Dr. Martin is reading your question…”, with a 45-second timeout.
5. Errors are distinguished: rejected key (401/403), missing endpoint or model (404), rate limit (429), network/CORS failure, timeout and empty answer, with actions such as retry, open user settings or show the archived answer.
6. On success, a signed-in user's question and answer are saved to the account (`POST /api/answers`); signed-out visitors keep up to 20 entries in this browser's `localStorage`. Errors, cancellations and archive-only hits are not saved.
7. The answer page shows `Answer again (N left)` for **your own questions**: it asks the AI again, replaces the answer and its guidelines on success, and uses one of at most 5 re-answers per question; cancelling or failing keeps the previous answer.
8. **Follow-ups and threads**: opening the answer page for any question (shared, local history or built-in archive) changes the hero input placeholder to `Follow up ...`. Submitting a follow-up asks the AI with the same system prompt, formatting and guidelines requirements as a normal question (sending the earlier questions and answers in the thread as multi-turn user/assistant messages to the AI), then stacks the answer below the previous question in a single threaded answer page. Each follow-up has its own `Answer again (N left)` (own entries only, still capped at 5), `Delete follow-up` (own entries only), `Copy answer` and its own click-here guidelines. Signed-in follow-ups are stored in the shared Q&A (the built-in archive thread uses `seed-running`), so other readers see the same thread in the same stacked style; signed-out follow-ups stay in this browser only. Deleting a root question also deletes its follow-ups; follow-up cancellations, missing keys, errors and timeouts appear as in-thread statuses with retry actions.

**Questions, answers and click-here guidelines support Markdown and KaTeX math** (sanitized before display; see the contributor guide for details):

- **Questions themselves** render inline Markdown + KaTeX in the Q&A list, the answer page heading, the home Latest answer card and the delete confirmation box (via `ADM.markdown.renderInline()`, sanitised by DOMPurify): for example `$\ce{N2O}$`, `$E = mc^2$`, `**bold**`, `*italic*`, inline code and links display properly instead of showing raw `$` / `**`.
- Markdown in the answer body: bold/italic, lists, tables, block quotes, inline code/code blocks, links. **AI answers never use headings** (no `#` headings or title lines); headings are allowed only in the **click here** guidelines modal. Follow-up questions, answers and guidelines follow exactly the same rendering rules.
- Math: `$...$`, `$$...$$`, `\(...\)`, `\[...\]`; the mhchem extension supports `$\ce{H2O}$`, `$$\ce{2H2 + O2 -> 2H2O}$$`, and bare `\ce{...}` / `\pu{...}` without dollar signs.
- The **click here modal** renders its title, section titles and every item with Markdown + KaTeX too: for example `$p = mv$` becomes a formula, and `**bold**`, lists, tables, `$$...$$` and `\ce{...}` all work. Its section titles are the one place headings are allowed.
- The trailing `Dr. Martin` is shown in italics; “click here” in the body opens the guidelines modal **for that answer**.
- Every AI answer carries its own guidelines (generated together with the answer in a machine-readable block and saved with it): a title plus 3–4 sections, specific to the question and answer, so different answers open different content. Other readers opening the same shared answer see the same guidelines. Older answers without guidelines ask the AI for a follow-up turn using the current question + answer when “click here” is clicked (when AI is configured), then save the result back to the answer: signed-in users persist it to the server via `POST /api/answers/:id/guidelines` (all readers then see the same content), signed-out local history stores it in `localStorage`, and signed-out shared answers cache it in this browser; without AI, they fall back to the built-in Running guidelines.

**Voice**: Dr. Martin's system prompt mirrors the textbook reply — warm, confident, slightly over-earnest (“unintentionally funny”) health-column tone, parallel `It will…` clauses, blood-flow lines and oddly specific but generic numbers, ending with “click here. I hope this will help!”, then a **separate paragraph** starting with `Best Regards,` and `Dr. Martin` on the next line. The prompt now requires the reply to **directly answer the question actually asked**, using relevant facts, terms, formulas or examples, while keeping the signature register — a folksy generalisation that must directly follow “Thanks for your question.” in the same paragraph as “As people often say, ...”, with a new paragraph started only after that sentence, blood-flow lines and one oddly specific but generic figure — in **every** answer, not only health or exercise questions, adapted to the topic instead of forcing unrelated topics back to running. The answer body forbids all Markdown headings; headings stay only on the click-here guidelines page. A safety valve tells readers with urgent symptoms (chest pain, fainting, heavy bleeding, suicidal thoughts) to see a doctor today.

#### Clubs and location

- The CLUBS page lists the sample/official clubs plus every club created by readers. Any signed-in user can press `Create a club` to add their own; club creation appears straight away with **no review or approval step**.
- **Joining requires approval**: pressing `Join this club` creates a pending request, shown as `Request pending` with a `Cancel request` option. The club's owner or a moderator can `Approve` or `Reject` it from the **Members** tab of the settings panel; approval makes the requester a `member`. The built-in official sample clubs have no human moderator, so joining them takes effect immediately.
- **Roles**: `owner` (the creator, one per club; can edit details, delete the club and manage members; cannot leave, be demoted or be removed), `moderator` (can approve/reject requests, switch members between `member` and `moderator`, and remove members; cannot change the owner or edit club details), `member` (can view the member list and `Leave club`). **Only active members of the club (owner, moderator or member) can view its member list**; signed-out visitors and pending applicants cannot (the server rejects them too).
- **Club settings panel** (there is no separate Members button): your own clubs show `Your club` plus `Club settings` and `Delete club`; joined clubs show `Joined` plus `Club settings` and `Leave club` (moderators also get a `Moderator` badge); visitors and pending applicants get only `Join this club` / `Request pending` / `Cancel request` and no `Club settings`. The panel has **Club details** (only the owner can edit name, city/online mode, level, schedule, place and description; moderators and members see it read-only) and **Members** (owner/moderator can Approve/Reject, change roles and remove; members view read-only; non-members cannot open it).
- **Ordering**: your own clubs → clubs you have joined (active) → all other clubs; within each group location priority applies. Opening CLUBS asks the browser for location (Geolocation API) and resolves the city through `/api/geo/reverse`: with a location, **in-person clubs in your city come first**; without one (unavailable or denied), **fully online clubs come first**. Use `Use my location` / `Try again` to retry.
- Creating a club requires **In a city** with a city (city-level only, e.g. `London`) or **Fully online** (no city). Level, schedule, place/join details and description are optional.
- **City canonicalisation (map lookup, no hardcoded alias table)**: when a club owner leaves the city field, the typed name is sent to forward map geocoding (Photon, falling back to Nominatim when unavailable) to find a place, then reverse-geocoded at those coordinates to get the standard English city name, which is written back into the field (for example `北京市` / `北京` / `Peking` all resolve to `Beijing`). The server performs the same lookup when creating or updating a club and asks the owner to check the spelling if no city is found; existing club cities are normalised once by a map-backed migration on the first request after deploy; location ordering matches with the same standard names.

#### Accounts

- `Sign Up` shows **Email → Username → Password → Repeat Password**; press `Sign Up` again to finish. Usernames are 3–20 characters of letters, digits, `.`, `_` or `-`, unique site-wide (case-insensitive), and appear as the Q&A author and in Dr. Martin's greeting.
- `Login` takes **email + password only** (password at least 8 characters); usernames cannot be used to log in.
- When signed in the header shows `Hi, username` and `Log out`; the session lives in browser `localStorage` and expires after 30 days.
- **Editing your account**: open ⚙ **User settings** → **Account** to change your username, email and password. Changing the username needs no password; changing the email or setting a new password requires your current password. A password change keeps this device signed in and signs out your other devices. There is no mail service, so changing your email does not verify ownership of the new address — use the new address to log in afterwards.
- Sign-up currently needs **no email verification code**, and there is no password-reset flow yet.
- Answers saved to an account stay in Q&A across browsers; your own entries are labelled `You · date`.
- **Deleting your own questions**: open one of your saved questions (from the Q&A list or the home “Latest answer” card), press `Delete question` and confirm in the dialog. Only the asker can delete it, and the question disappears from the shared Q&A; built-in archive entries cannot be deleted. Signed-out local history entries can be deleted too, but only from this browser.
- **Answering your own questions again**: opening your own question (a shared one, or a signed-out local history entry) shows `Answer again (N left)` at the bottom of the answer. Clicking it asks the AI again with the same question using your current settings, replaces the answer and its guidelines, and uses one of **at most 5 re-answers per question** (the button then reads `Answer again (0 left)` and is disabled). Only the asker sees and can use it (the server also rejects everyone else with 403); other people's questions never show it. Cancelling or failing restores the previous answer without using one of the 5 attempts.

> **Q&A is public**: `GET /api/questions` collects answered questions from all signed-in users, so any visitor (including signed-out ones) can see the question, answer and the asker's **username**. The opening `Hi <name>,` line is hidden from everyone except the asker. Signed-out local history never enters the public list. If you do not want this, add authentication to `/questions` in `src/api/handler.js` or remove the route.

#### User settings

Click the ⚙ button in the header to open **User settings**; the modal has two tabs:

- **Account** (signed in only): change your username, email and password. Username changes need no password; email changes and new passwords require `Current password`; new passwords must be at least 8 characters and repeated. A password change signs out your other devices while keeping this session signed in. Signed-out visitors see a sign-in notice here.
- **AI & API key**: configure the OpenAI-compatible service used to answer new questions.

| Field | Meaning |
| --- | --- |
| Endpoint base URL | Defaults to `https://api.openai.com/v1`; any OpenAI-compatible service, starting with http(s) |
| Model | Defaults to `gpt-4o-mini` |
| API key | Your provider key |

- **Signed in**: settings are stored per account through `GET/POST /api/settings`, follow you across devices, and replace the local copy on save. The server encrypts the key with `SETTINGS_KEY` using AES-256-GCM before writing to D1.
- **Signed out**: settings are written only to `localStorage("adm.ai.settings")`. On the first sign-in or sign-up, if the account has no settings yet, the local copy is uploaded and removed; otherwise the account's settings win.
- The browser **calls your endpoint directly**, so that service must allow **CORS** from this page; otherwise you will see a network error.
- The server decrypts the key only for the authenticated owner (the browser needs it to call the provider) over HTTPS. Without `SETTINGS_KEY` the key is stored as plaintext in D1; configure it before a public deployment.

#### User troubleshooting

| Symptom | What to do |
| --- | --- |
| “AI answers need a key” | Open ⚙ **User settings** → **AI & API key** and save an endpoint, model and API key |
| Network error / CORS | Check the endpoint URL and that the provider allows cross-origin requests, or use one that does |
| “Endpoint or model not found” | Check the base URL (usually ends in `/v1`) and model name |
| A recent answer is missing | Answers are saved only for signed-in users; signed-out history is per browser and capped at 20 |
| Read other readers' questions | Open the Q&A tab; use `Show older questions` past the first 50 |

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
schema.sql                     users / sessions / answers / user_settings / answer_guidelines / clubs / club_members / app_meta
wrangler.toml                  Pages project config and D1 binding
package.json                   npm scripts (no dependencies)
README.md                      this file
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
| `POST /api/auth/register` | no | `{email, username, password}` → 201 `{token, expiresAt, user}`. Valid email, username matching `/^[a-zA-Z0-9._-]{3,20}$/`, password 8–200 chars; duplicates return 409 `email_taken` / `username_taken` |
| `POST /api/auth/login` | no | `{email, password}` (email only) → 200, same body as register. 8 failures per IP + email in 15 minutes returns 429 `too_many_attempts` (per-isolate, best effort) |
| `POST /api/auth/logout` | optional | Deletes the current session; returns `{ok:true}` |
| `GET /api/auth/me` | yes | `{user}`; invalid or expired token returns 401 `invalid_session` |
| `PUT /api/auth/account` | yes | Updates the caller's account: `{username?, email?, currentPassword?, newPassword?}`. Username/email rules match registration; changing the email or setting a new password requires a valid `currentPassword`, and new passwords are 8–200 characters. Returns 200 `{user, passwordChanged}`; the current session stays valid and a password change deletes the user's other sessions. Errors: 400 `invalid_username` / `invalid_email` / `invalid_password` / `current_password_required` / `invalid_current_password`, 409 `username_taken` / `email_taken` |
| `GET /api/questions` | no (public) | All users' answered **root questions** (follow-ups excluded). `?limit=` (1–100, default 50) and `&offset=` (default 0). Returns `{questions:[{id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}], total, limit, offset}`; with a token, `mine` marks the caller's own rows and other people's answers have the opening `Hi <name>,` removed. `total` counts root questions only |
| `GET /api/questions/lookup` | no (public) | `?question=...` looks up an answered **root question** using the normalised key (punctuation, whitespace and case ignored); returns `{question: {id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining} or null}` |
| `GET /api/questions/:id/followups` | no (public) | Lists the follow-ups in one thread (ordered by `created_at` ascending): `{threadId, followUps:[{id,question,answer,author,mine,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}`. `:id` may be a shared root answer id or the built-in archive thread id (`seed-running`); with a token, `mine` marks the caller's own follow-ups and other people's answers have the opening greeting removed; unknown/deleted threads return an empty array |
| `POST /api/questions/:id/followups` | yes | Adds a follow-up to a shared root question or the built-in archive thread: `{question, answer, guidelines?}`, validated like `POST /api/answers`. Returns 201 `{followUp}` (including `threadId` and re-answer fields); 401 `invalid_session` when signed out; 404 `answer_not_found` when `:id` is missing or is itself a follow-up; 400 `invalid_question` / `invalid_answer` for bad lengths |
| `GET /api/answers` | yes | The caller's own **root questions**: `{answers:[{id,question,answer,guidelines,threadId,createdAt,reanswerCount,reanswersRemaining}]}` (the Q&A UI now uses `/api/questions`) |
| `POST /api/answers` | yes | Adds a root question: `{question, answer, guidelines?}` (question 3–500 chars, answer 1–8000 chars; `guidelines` is an optional `{title, sections:[{title, items:[string]}]}` object). If an equivalent **root question** exists (punctuation, whitespace and case ignored) nothing is inserted or updated: returns 200 `{answer, duplicate:true, updated:false}`; a new row returns 201 `{answer, duplicate:false, updated:false}` with `author`/`mine`/`guidelines`/`threadId`/`reanswerCount`/`reanswersRemaining` on `answer` |
| `POST /api/answers/:id/guidelines` | yes | Backfills guidelines for an existing answer (including follow-ups) that lacks them: `{guidelines:{title, sections:[{title, items:[string]}]}}`. Any signed-in user may fill a missing set, but existing guidelines are returned untouched and never overwritten; returns 200 `{answer, updated}` where `updated` says whether this call inserted them; 401 when signed out, 404 `answer_not_found` for unknown answers, 400 `invalid_guidelines` for empty/invalid input |
| `POST /api/answers/:id/reanswer` | yes (asker only) | Answers one of the caller's own questions again (a root question or one of their follow-ups): `{answer, guidelines?}` (answer 1–8000 chars; guidelines optional). Only the asker may call it, otherwise 403 `forbidden`; each success increments `reanswer_count`, with **at most 5 re-answers per question** and 409 `reanswer_limit_reached` after that; replaces `answer_guidelines` with the new guidelines (deletes the old ones when none are supplied). Returns 200 `{ok:true, updated:true, answer}` where `answer` carries the updated `reanswerCount`/`reanswersRemaining`. 401 `invalid_session` when signed out, 404 `answer_not_found` when missing, 400 `invalid_answer` for empty/oversized answers |
| `DELETE /api/answers/:id` | yes | Deletes one of the caller's own questions or follow-ups: 200 `{ok:true, id}`; deleting a root question also cascades its follow-ups and their guidelines, while deleting a follow-up removes only that row; 401 when signed out, 403 `forbidden` for someone else's entry, 404 `answer_not_found` when missing |
| `GET /api/clubs` | no (public) | All clubs (official sample clubs plus reader-created ones): `{clubs:[{id,name,mode,city,level,schedule,place,blurb,author,mine,memberCount,pendingCount,myRole,myStatus,canManage,createdAt}]}`. `mine` means the caller is the owner; `myStatus` is `active` / `pending` / `null`, `myRole` is `owner` / `moderator` / `member` when active; `pendingCount` is returned only for owners/moderators (0 otherwise); official sample clubs report `Dr. Martin` as `author` |
| `POST /api/clubs` | yes | `{name, mode, city?, level?, schedule?, place?, blurb?}`: `name` 3–80 chars; `mode` must be `in_person` or `online`; `in_person` requires `city` (2–80 chars, city-level; resolved on the map to a standard city name such as `北京市` → `Beijing` before saving), `online` ignores `city`; `level` must be `All levels` / `Beginner friendly` / `Intermediate` / `Advanced` (default `All levels`); `schedule` ≤120, `place` ≤160, `blurb` ≤600. The creator becomes an `owner` member; returns 201 `{club}`; 401 `invalid_session` when signed out |
| `PUT /api/clubs/:id` | yes | Updates one of the caller's own clubs; same payload and validation as `POST /api/clubs`. Returns 200 `{club}`. 401 `invalid_session` when signed out, 404 `club_not_found` when missing, 403 `forbidden` (`You can only edit your own clubs.`) when not the owner |
| `DELETE /api/clubs/:id` | yes | Deletes one of the caller's own clubs (and all of its membership/request rows): 200 `{ok:true, id}`. 401 when signed out, 404 `club_not_found` when missing, 403 `forbidden` when not the owner |
| `GET /api/clubs/:id/members` | yes (club members only) | Views club members. Only active members (owner/moderator/member) can access it: 401 `invalid_session` when signed out, 403 `forbidden` for a signed-in user who is not an active member (including pending applicants and non-members), 404 `club_not_found` when missing. Returns `{club, myRole, myStatus, canManage, isOwner, members:[{userId,username,role,isSelf,joinedAt}], pending:[{userId,username,isSelf,requestedAt}]}`. `members` holds active members only (ordered owner → moderator → member); `pending` is populated only for owners/moderators and is always `[]` otherwise |
| `POST /api/clubs/:id/join` | yes | Requests to join: creates a `pending` request (`requestPending:true`) for ordinary clubs, or joins immediately as a `member` for official sample clubs (`requestPending:false, autoApproved:true`). Idempotent 200 if already pending/active; 201 for a new request. Responses include `club` and the caller's state (`myStatus` / `myRole` / `canManage`); while pending, `members` and `pending` are empty arrays so the member list is not exposed; an auto-approved official club returns the full member list. 401 `invalid_session`, 404 `club_not_found`, 400 `already_owner` for the owner |
| `DELETE /api/clubs/:id/membership` | yes | Leaves an active club or cancels a pending request: 200 `{ok, left, cancelled, club}` (no member list is returned); 401 when signed out, 404 `club_not_found`, 400 `owner_cannot_leave` for the owner, 404 `membership_not_found` when not a member/has no request |
| `POST /api/clubs/:id/members/:userId/approve` | yes | Owner or moderator approves a pending request (sets it active as `member`); returns 200 member-list payload. 401 when signed out, 403 `forbidden` for non-managers, 404 `request_not_found` when missing/not pending, 403 `owner_role_fixed` for the owner |
| `PUT /api/clubs/:id/members/:userId` | yes | Owner or moderator changes a non-owner member's role: `{role}` is `member` or `moderator`; returns 200 member-list payload. 401 when signed out, 403 `forbidden` for non-managers, 403 `owner_role_fixed` for the owner, 404 `member_not_found` when missing/inactive, 400 `invalid_role` for other values |
| `DELETE /api/clubs/:id/members/:userId` | yes | Owner or moderator removes a member or rejects a pending request; returns 200 `{ok, removed, rejected, ...}`. 401 when signed out, 403 `forbidden` for non-managers, 403 `owner_cannot_be_removed` for the owner, 404 `member_not_found` when missing |
| `GET /api/geo/reverse` | no (public) | `?lat=...&lon=...&lang=...` returns `{city, cityEn}`. The server calls BigDataCloud reverse geocoding (falling back to Photon on failure; non-English languages also look up the English city name as `cityEn`); invalid coordinates return 400 `invalid_coordinates`; lookup failures return an empty `city`, so the client falls back to online-first ordering |
| `GET /api/geo/geocode` | no (public) | `?city=...`: forward-geocodes the input with Photon (`osm_tag=place`, English, falling back to Nominatim when Photon is unavailable), reverse-geocodes the resulting coordinates for the place's standard English city name (choosing the shorter name when forward/reverse differ only by an administrative prefix or `City` suffix, e.g. Greater London → London, New York City → New York); 200 `{city, cityEn, lat, lon}`. Requires 2–80 characters; 404 `city_not_found` when no place matches; 503 `city_lookup_failed` when the map service is unavailable; 400 `invalid_city` for bad input |
| `GET /api/settings` | yes | `{settings: {baseUrl, model, apiKey} or null, encrypted: boolean}`; `apiKey` is decrypted and returned only to the owner |
| `POST /api/settings` | yes | `{baseUrl, model, apiKey}`: http(s) base URL ≤300 chars, model ≤120, api key ≤400; upserts by `user_id` and returns `{settings, encrypted}` |
| `GET /api/health` | no | `{ok:true}` |

Any missing table turns into a 503 `schema_missing` whose message contains the `wrangler d1 execute` command to run; a missing D1 binding returns 500 `db_unbound`.

#### Data model

Everything in `schema.sql` uses `CREATE TABLE IF NOT EXISTS`, so re-applying it is safe:

| Table | Key columns | Notes |
| --- | --- | --- |
| `users` | `id`, `email` (UNIQUE NOCASE), `username` (UNIQUE NOCASE), `password_hash`, `created_at` | Accounts; password hash format `pbkdf2$sha256$100000$<salt>$<hash>` |
| `sessions` | `token_hash` (PK), `user_id`, `created_at`, `expires_at` | Sessions; only the SHA-256 of the token is stored, valid for 30 days |
| `answers` | `id` (PK), `user_id`, `question`, `answer`, `reanswer_count`, `thread_id`, `created_at` | User Q&A; root questions have `thread_id` `NULL`, follow-ups point at the root answer id or an archive thread id (such as `seed-running`); `reanswer_count` records how many times the entry was answered again (default 0, capped at 5); the root unique index `(user_id, lower(question)) WHERE thread_id IS NULL` and the thread index `(thread_id, created_at)` are created by `ensureAnswerSchema()` after adding the column (`schema.sql` does not reference the new column directly, so it stays safe on older databases); index `(user_id, created_at DESC)` |
| `user_settings` | `user_id` (PK), `base_url`, `model`, `api_key`, `updated_at` | One row of AI settings per user; `api_key` is ciphertext (see below) |
| `answer_guidelines` | `answer_id` (PK, FK→`answers.id`), `content`, `created_at` | Per-answer “click here” content; `content` is JSON `{title, sections:[{title, items}]}` and is deleted with the answer |
| `clubs` | `id` (PK), `user_id`, `name`, `mode`, `city`, `level`, `schedule`, `place`, `blurb`, `created_at` | Clubs; `mode` is `in_person` (requires `city`) or `online` (empty `city`); `user_id` references `users.id`; index `clubs_created`. The four built-in sample clubs are seeded into this table with an official, non-loginable `Dr. Martin` system account as owner |
| `club_members` | `club_id`, `user_id` (composite PK), `role`, `status`, `created_at`, `updated_at` | Memberships and join requests; `role` is `owner` / `moderator` / `member`, `status` is `active` / `pending`; cascading foreign keys; indexes `club_members_user`, `club_members_club` |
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
| `adm.ai.settings` | AI settings **while signed out only**; uploaded to the account and removed on sign-in |
| `adm.qa.history` | Signed-out local Q&A history (up to 20) |
| `adm.qa.followups` | Signed-out/local follow-ups grouped by root id (including `h-...` local history and `seed-running`), storing question, answer, guidelines, re-answer count and timestamp |
| `adm.api.base` | (Optional) API origin override; `window.ADM_API_BASE` wins |

**User settings**: `#settings-modal` contains two panels, **Account** and **AI & API key**. `openSettings(preferredTab)` defaults to Account when signed in (AI & API key when signed out); `fillAccountForm()` fills the current username/email and clears the password inputs, and submit calls `ADM.auth.updateAccount()` → `PUT /api/auth/account`. On success `persist()` updates the local session and triggers `applyAccount()` to refresh the header, Q&A and clubs, while the password fields are cleared. The AI section keeps using `ai.saveSettings()` and `GET/POST /api/settings`; Q&A's `Open user settings` shortcut calls `openSettings('ai')` to open the AI tab directly.

**Answer rendering pipeline** (`public/js/markdown.js`):

1. Split a trailing sign-off such as `Best Regards,\nDr. Martin` into separate paragraphs.
2. `extractMath` replaces maths with placeholders before Markdown parsing: `$...$`, `$$...$$`, `\(...\)`, `\[...\]` and bare `\ce{...}` / `\pu{...}`; `$` inside code spans/blocks is untouched; money such as `$5 and $10` stays text; `*`, `_` and backslashes inside formulas no longer confuse Markdown.
3. Parse GFM with marked → sanitise with DOMPurify (`USE_PROFILES: html`; forbids `style`/`id` attributes and tags such as `script`, `form`, `img`, `video`, `iframe`; external links get `target="_blank" rel="noopener noreferrer"`). `markdown.js` disables marked's block-HTML tokenizer on startup so raw HTML at the start of a line (e.g. `<script>...</script>**bold**`) no longer swallows the Markdown after it as opaque block text: Markdown is parsed normally and DOMPurify then removes unsafe tags. `renderInline()` uses `marked.parseInline` with the same sanitising and powers the guidelines modal title and section headings plus question display (`formatQuestion()` in the Q&A list, answer heading, home Latest answer card and delete confirmation box).
4. Restore placeholders with `katex.renderToString` (`throwOnError: false`, `trust: false`), so broken formulas render as error text instead of crashing.
5. DOM post-processing marks the final `Dr. Martin` paragraph as `.answer-signature` and wires “click here” and `#guidelines` links to the guidelines modal.
6. The home “Latest answer” preview first strips formatting with `ADM.markdown.toPlainText()`; in the wide two-column layout `fitLatestPreview()` makes the preview a `flex: 1` area filling the card's remaining height and binary-searches for the longest text that fits (ending with `…`), refitting on resize or when returning to the HOME tab; in the narrow single-column layout it shows up to about 420 characters.

**Per-answer guidelines**: step 12 of `SYSTEM_PROMPT` asks the model to append a JSON block after the `Dr. Martin` signature between `<<<GUIDELINES>>>` and `<<<END GUIDELINES>>>`; `parseAnswerWithGuidelines()` in `ai.js` splits answer and guidelines (and `generateGuidelines()` sends a follow-up turn with the current question + answer using `GUIDELINES_SYSTEM_PROMPT` when the first reply had no valid block). `ADM.normalizeGuidelines()` (`js/data.js`) trims and validates `{title, sections:[{title, items}]}`; `POST /api/answers` and `POST /api/questions/:id/followups` store guidelines in `answer_guidelines` and the public feed/details/follow-ups return them per row. `renderGuidelines()` / `openGuidelinesModal(entryKey)` in `app.js` render guidelines for the selected entry (root or a follow-up) with `ADM.markdown.renderInline()` for the modal title and section headings and `ADM.markdown.render()` for every item (full Markdown + KaTeX with DOMPurify sanitising), so `$p = mv$`, `\ce{...}`, bold text, lists and tables all render properly; both `SYSTEM_PROMPT` step 12 and `GUIDELINES_SYSTEM_PROMPT` ask the model to use Markdown/LaTeX inside the JSON strings and escape JSON backslashes. Legacy answers lacking them generate on demand (follow-ups also pass the earlier thread context), then `persistGeneratedGuidelines()` saves the result back: signed-in users call `POST /api/answers/:id/guidelines` (D1), local history and local follow-ups update `localStorage`, and signed-out views of shared answers cache under `adm.qa.guidelines` (plus the in-memory feed); without AI they fall back to the built-in `ADM.guidelines`; the built-in archive carries the Running guidelines.

**Follow-up threads**: `app.js` keeps `currentThread` as `{rootId, serverBacked, entries, status, rootReadyPromise}`; `renderThread()` renders the root entry and the follow-up entries inside `.thread-followups` as one `.qa-thread` (reusing `.answer-eyebrow` / `.answer-question` / `.answer-body` / `.answer-foot` styles, aligned with the root question and with no left rail or indentation). `isFollowUpMode()` / `syncHeroPlaceholder()` switch the `#hero-question` placeholder to `Follow up ...` on the answer page and back to `Your questions ...` after leaving the answer or switching tabs; `runHeroSearch()` captures follow-up mode before activating the tab. `askFollowUp()` immediately shows an in-thread pending status, waits for the root save (`rootReadyPromise`), then uses `buildThreadHistory()` to send the earlier questions and answers in the thread as multi-turn user/assistant messages alongside the same system prompt to `ai.ask(question, {history})`; results render as in-thread pending/setup/error/cancelled statuses with retry/cancel actions. Signed-in follow-ups on server-backed roots call `POST /api/questions/:id/followups`; otherwise they are stored in `adm.qa.followups`. `showAnswer()` calls `GET /api/questions/:id/followups` for shared/archive threads and merges them with local signed-out follow-ups. Each entry's Answer again / Delete follow-up / Copy answer buttons use `data-thread-action`, and “click here” links resolve the nearest `[data-entry-key]` to open that entry's guidelines.

**Clubs, membership and ordering**: `ADM.clubs` in `public/js/data.js` is now only a fallback for when the API has not answered; `GET /api/clubs` loads official sample clubs and reader-created clubs into `remoteClubs`, and `allClubs()` merges them by id without duplicates. `renderClubs()` sorts via `orderedClubs()`: first `membershipRank` (own/owner → joined with `myStatus === 'active'` → others, with pending requests kept in others), then `locationRank` (with a location: same-city in-person → online → other cities; without one: online → in-person). Opening CLUBS calls `requestClubLocation()` (`navigator.geolocation.getCurrentPosition`) and then `ADM.auth.reverseGeocode()` → `GET /api/geo/reverse` (the client prefers the English `cityEn` as the display/matching standard). City canonicalisation does not use a hardcoded alias table: server `GET /api/geo/geocode` and `resolveCityByMap()` forward-geocode with Photon (`osm_tag=place`, `lang=en`), falling back to Nominatim when Photon is unavailable, then reverse-geocode the coordinates through `fetchPhotonReverseCity()` / `fetchReverseCity()`; `chooseStandardCity()` picks the shorter name when the forward and reverse names contain each other (Greater London → London, New York City → New York); results are cached per isolate in `cityLookupCache`; `parseClubInput()` calls it on create/update and returns `invalid_city` when no city matches or 503 `city_lookup_failed` when the map service is unavailable. Client city-field blur calls `ADM.auth.resolveCity()` and writes the standard name back (`#club-city-status` shows lookup status), while submit is confirmed by the server; location matching and ordering use `normalizeCityName()` for loose case/accent/punctuation/suffix comparison of standard names. Cards render `Joined`/`Moderator`/`Request pending` badges plus the `Join this club`, `Leave club`, `Cancel request`, `Club settings` and `Delete club` actions from `mine/myRole/myStatus/canManage` (there is no standalone Members button). `openClubSettings(club, preferredTab)` only opens for the owner and active members (others are blocked even if called): the owner gets an editable **Club details** form plus the manageable **Members** tab, moderators get read-only details plus the manageable Members tab, and regular members get read-only details plus a read-only Members tab. `renderMembersPanel()` / `runMemberAction()` handle Approve/Reject, the role `<select>` and Remove, and call `applyClubPayload(payload.club)` to keep `remoteClubs` in sync; `openCreateClub()` reuses the same `#club-modal`. On the server, `ensureClubsSchema()` lazily creates `clubs`, `club_members` and `app_meta`, seeds official sample clubs and backfills owner rows for pre-existing clubs so code can ship before a manual migration. It also checks the `clubs.city.normalized.v1` marker in `app_meta` and, on first run, normalises existing in-person club cities through the map resolver (e.g. `北京市` → `Beijing`); if the map service is temporarily unavailable it leaves the marker unset so later requests retry, and once complete neither that isolate nor later instances repeat the lookups.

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
- **There is no automated test suite.** Before submitting, manually verify: register/login/logout, settings save (encrypted when signed in / local when signed out), asking (with key / without key / cancel / timeout), public feed pagination, follow-ups (answer page placeholder `Follow up ...` on shared/local history/archive questions, new follow-up stacked under the previous question, independent `Answer again` / `Delete follow-up` / `Copy answer` and click-here guidelines, signed-in follow-ups visible to other readers and persisted across reloads, signed-out follow-ups kept locally, deleting a root removes its follow-ups, cancel/error/missing-key in-thread statuses with retry), Create a club (required city / fully online / logged-out prompt / map-resolved city names: 北京, 北京市, Peking → Beijing; invalid city error), Club settings (owner edits details / deletes club; moderator read-only details and member management; member read-only; guests/pending have no entry point and get 401/403 from the API), join approval (Join → Request pending → Approve/Reject, persists on reload, Cancel request, Leave club), role changes (moderator/member) and permission checks, User settings (username change / email change requiring current password / password change signing out other sessions / AI key), location ordering (city first / online first when location is denied), re-answer (button only on own questions, replaces answer/guidelines and updates the count, cancel/error restores the old answer, sixth attempt disabled/rejected, no button on others' questions), Markdown/KaTeX in question displays, answers and the click-here modal (question `$\ce{N2O}$`/bold/code/links, modal `$p = mv$`, `\ce{}`, bold/lists/tables, no headings in the answer body), malicious HTML sanitised, and no horizontal overflow on mobile.

#### Deploying to Cloudflare Pages

The project is a **full-stack Pages** app (static assets + Functions + D1); `wrangler.toml` sets `pages_build_output_dir = "public"`.

1. Create the database (if you do not have one):

```bash
npx wrangler login
npx wrangler d1 create ask-dr-martin-db
```

Copy the printed `database_id` into `[[d1_databases]]` in `wrangler.toml` (the binding must be named `DB`). Apply the schema on the first deploy and after every `schema.sql` change:

```bash
npm run db:init          # remote D1: wrangler d1 execute ask-dr-martin-db --remote --file=./schema.sql
```

> `answer_guidelines`, `answers.reanswer_count`, `clubs`, `club_members` and `app_meta` have a compatibility fallback: the API runs `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ADD COLUMN` on first use, and club initialisation seeds the official sample clubs, backfills owner rows for existing clubs and runs the one-off map normalisation of existing club cities tracked in `app_meta`, so shipping code before running the migration will not make those endpoints fail with `schema_missing`. `schema.sql` is still the canonical definition for fresh databases, so running `npm run db:init` remains the recommended step.

2. Set the encryption secret:

```bash
openssl rand -base64 32
npx wrangler pages secret put SETTINGS_KEY --project-name ask-dr-martin
```

3. Deploy, either way:

- **Direct upload**: `npm run deploy`, or `npx wrangler pages deploy public --project-name ask-dr-martin`.
- **Connect GitHub (recommended)**: Dashboard → Workers & Pages → Create → Pages → Connect to Git, pick the repository, then use:

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | leave empty |
| Build output directory | `public` |

Keep `functions/` at the repository root (not inside `public/`); Pages compiles it into `/api/*` and it can import `src/api/` via relative paths. If D1 was created in the dashboard, check **Settings → Bindings → D1 database** uses the variable name `DB`.

4. Verify: `GET https://<project>.pages.dev/api/health` returns `{"ok":true}`; `GET /api/questions` returns `{questions:[], total:0, ...}` on a fresh database; register a test account, save AI settings and ask a question.

**Deployment troubleshooting**

| Symptom | Cause / fix |
| --- | --- |
| `{"error":{"code":"db_unbound"}}` | D1 not bound, or the binding is not named `DB` |
| `no such table: xxx` | Wrong local/remote database, or schema not re-applied; run `npm run db:init` for remote |
| `{"error":{"code":"schema_missing"}}` | Same as above; run the command in the message |
| Static page 404 | Pages Build output directory is not `public` |
| Saving settings returns 500 | Check Pages logs; usually a missing remote table — run `npm run db:init` |
| Login always 401 | Password hashes support `pbkdf2` only; rebuild old scrypt local databases (delete the local DB) |

#### Before publishing to GitHub

Safe to commit: `public/` (including `vendor/`), `functions/`, `src/`, `server/`, `schema.sql`, `wrangler.toml`, `package.json`, `README.md`. `database_id` in `wrangler.toml` is not a secret and can be committed.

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
