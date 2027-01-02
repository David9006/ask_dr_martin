# Ask Dr. Martin

> 课本第 37 页 “Ask Dr. Martin” 网页的可运行实现：纯 HTML / CSS / JavaScript 前端 + Cloudflare Pages Functions API + D1 数据库。
>
> A working recreation of the “Ask Dr. Martin” page from the textbook: a plain HTML / CSS / JavaScript front end with a Cloudflare Pages Functions API and a D1 database.

**文档语言 / Languages:** [中文](#中文) · [English](#english)

---

## 中文

这份文档是**用户指南**（怎么使用网站）。

### 用户指南

#### 网站里有什么

| 区域 | 能做什么 |
| --- | --- |
| 顶栏 | 五个标签页 **HOME / CLUBS / NEWS / SERVICES / Q&A**，支持鼠标、键盘 `←` `→` `Home` `End` 以及 `#qa`、`#soul` 这样的 hash 深链接；右侧是账户表单和 ⚙ User settings |
| HOME | 医生简介、Answers on file / Clubs / Services 实时统计、Latest answer 卡片、最新两条新闻 |
| CLUBS | 示例/官方 club + 用户创建的 club；自己的 → 已加入的 → 其他，支持创建、加入审核、退出、成员与角色管理（owner/moderator/member） |
| NEWS | 诊所时间、社区活动等示例新闻 |
| SERVICES | 2 张服务卡片：**Soul cultivating** 与 **Online consultation**。点击 **Soul cultivating** 进入世界文学详情页（`#soul`）：顶部为搜索框与 **Add entry** 按钮，点击按钮在弹窗中填写标签与内容创建条目（仅登录用户可创建），下方条目列表按标签+内容展示并支持搜索过滤；条目的创建者可以用 **Edit** / **Delete** 修改或删除自己的条目 |
| Q&A | 默认显示公开问题列表，点某条问题进入回答视图，`← All questions` 返回列表 |
| 横幅 | 课本原图的横幅 + 可交互的提问框；提交问题会自动切到 Q&A 并显示回答 |

示例俱乐部会作为官方 club（Dr. Martin）与用户创建的 club 一起存在 D1；服务、跑步指南以及内置归档问答仍是 `public/js/data.js` 中的示例数据；NEWS 页保留示例新闻，并显示管理员和 Owner 发布到 D1 的新文章。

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
- **通知中心**：只有登录后才会在页面左上角显示铃铛图标和未读通知数量（未登录时不显示按钮）。通知中心是通用的：每条通知都带有可选的详情目标 `details`，只有存在详情目标时才显示 `Check details` 按钮，点击后会跳转到对应详情并自动删除该通知；没有详情时只显示标题和正文，并在右侧提供一个小垃圾桶图标，点击即可删除通知。未来其他功能也可以直接复用通知中心，写入自己的通知并附带对应详情。有人申请加入你的 club 时，主人会收到通知（并弹出提示），点 `Check details` 会跳到 CLUBS 页面并直接打开该 club 的 **Club settings → Members** 审核面板；申请被通过或被拒绝后，发出申请的用户也会收到通知。即时加入（官方示例 club 或邀请链接）也会给加入者一条确认通知。成员主动退出 club 后，club 主人会收到通知，点 `Check details` 会打开该 club 的 **Club settings → Members** 成员名单；成员被主人或 moderator 移出 club 后，被移出的用户会收到一条没有详情的通知（只显示正文和删除图标）。通知每 15 秒刷新一次，打开面板或切回页面时也会刷新。
- **Public / Private**：创建 club 时默认 **Public**，可在创建表单里选 **Private**，创建后也能在 **Club settings → Club details** 里随时切换。Public club 出现在所有人的 CLUBS 列表里，任何人都能看到并申请加入（流程不变）。Private club 不会出现在列表里，只有成员（owner/moderator/member）能在自己的列表里看到它；其他人只能通过 owner 分享的邀请链接加入 —— owner 打开自己的 private club 的 `Club settings` 时，在 **Who can see this club?** 的 Public / Private 选项下方会出现 **Invite link** 输入框和 `Copy` 按钮（选中 Private 时显示，切回 Public 时隐藏），链接形如 `/?club=<clubId>&invite=<token>#clubs`。打开该链接的访客会看到这张 private club 的邀请卡片（未登录时显示 `Log in to join`），点 `Join this club` 即直接成为 `member`（邀请链接来自 owner，所以无需再审核）；不是成员又没带有效 token 的请求会被服务端拒绝（`GET /api/clubs/:id` 返回 404，`POST /api/clubs/:id/join` 返回 403 `invite_required`）。private club 的邀请 token 只有 owner 能看到，卡片上会带 `Private` 标记。
- **角色**：`owner`（创建者，唯一；可编辑基本信息、删除 club、管理成员；不能退出、降级或移除）、`moderator`（可审核加入申请、把 member 设为 moderator / 把 moderator 设为 member、移除成员；不能修改 owner 或 club 基本信息）、`member`（可查看成员列表并 `Leave club`）。**只有已加入该 club 的成员（owner/moderator/member）可以查看成员列表**；未登录访客和待审核申请者不能查看（服务端同样拒绝）。
- **Club settings 设置面板**（没有单独的 Members 按钮）：自己的 club 卡片显示 `Your club` 以及 `Club settings`、`Delete club`；已加入的 club 显示 `Joined` 标记以及 `Club settings`、`Leave club`（moderator 另有 `Moderator` 标记）；未加入或待审核时不显示 `Club settings`，只能 `Join this club` / `Request pending` / `Cancel request`。面板包含 **Club details**（仅 owner 可编辑名称、城市/完全线上、级别、时间、地点、描述；moderator 和 member 只读）和 **Members**（owner/moderator 可 Approve/Reject、调整角色、移除成员；member 只读查看，普通非成员无法打开）。
- **排序**：自己的 club → 自己加入的 club（active）→ 其他 club；同一组内再按定位排序。打开 CLUBS 页面时会请求浏览器定位（Geolocation API），并通过 `/api/geo/reverse` 反查城市名：能获取定位时**同城市的线下 club 优先**，定位不可用或被拒绝时**完全线上 club 优先**。可用 `Use my location` / `Try again` 手动重试。
- **创建**时必须二选一：**In a city** 并填写城市（只填城市名，例如 `London`），或选择 **Fully online**（完全线上，不需要城市）。级别、时间、地点/加入方式、描述是可选项。
- **城市名标准化（地图解析，非硬编码别名表）**：owner 填写的城市名在输入框失焦时会被送到地图前向地理编码（Photon，失败时回退 Nominatim）查找地点，再对返回坐标做反向地理编码得到标准英文城市名并回填输入框（例如 `北京市` / `北京` / `Peking` 都会解析为 `Beijing`）。保存创建/修改 club 时服务端也会执行同样解析，找不到城市会提示检查拼写；已有 club 的城市名会在部署后首次访问时自动做一次地图标准化迁移；定位排序使用相同的标准城市名匹配。

#### 账户

- 点 `Sign Up`：按 **Email → Username → Password → Repeat Password** 填写，再点一次 `Sign Up` 完成注册。用户名 3–20 位字母、数字、`.`、`_`、`-`，全站唯一（不区分大小写），会显示在 Q&A 的作者名和 Dr. Martin 的问候语里。
- 点 `Login`：只用 **Email + Password**（密码至少 8 位）；用户名不能用来登录。
- 登录后顶栏显示 `Hi, 用户名` 和 `Log out`；会话保存在浏览器 `localStorage`，30 天过期。
- **账号角色**：每个账号有普通账号（`user`，默认）、管理员（`admin`）和 Owner（`owner`）三档。**注册只能创建普通账号**（请求里带任何角色都会被忽略）；管理员可以在 Users 面板用选择栏把其他账号在普通账号和管理员之间切换，也可以用 `Ban` 永久封禁其他账号（不能修改或封禁自己的账号，也不能封禁 Owner）。被封禁的账号会立即退出登录、之后无法再次登录，并在 Users 列表中显示 `Banned` 标记。Owner 账号固定为 `david90062010@163.com`，权限与管理员相同，但管理员无法改变 Owner 的权限，Owner 也不会被降级。管理员和 Owner 可以在 NEWS 页点击 **Add news** 发布新的新闻文章。全站所有显示用户名的地方（顶栏、Q&A 与追问、Soul 条目、Club 作者/成员、Users 列表等）都按账号角色显示颜色：**普通账号保持加入角色功能之前的原有文字颜色，管理员为金色，Owner 为紫色**；只改字体颜色，不加背景框或阴影。
- **修改账户**：点顶栏 ⚙ 打开 **User settings** 的 **Account** 标签，可以修改用户名、邮箱和密码。修改用户名不需要密码；修改邮箱或设置新密码需要输入当前密码。修改密码后当前设备保持登录，其他设备的会话会失效。系统没有邮件服务，修改邮箱不会验证新地址，之后请用新邮箱登录。
- 注册目前**不需要**邮箱验证码，也还没有找回密码流程。
- 同一账号保存的回答会一直在 Q&A 里；换浏览器登录同一账号也能看到，自己的条目显示为 `You · 日期`。
- **删除自己的问题**：打开自己保存的问题（Q&A 列表或首页 “Latest answer”），点 `Delete question`，在确认弹窗里确认即可。只有提问者本人能删除，删除后该问题会从公开 Q&A 中移除；内置归档不能删除。未登录时保存在本机的记录也可以删除，但只从当前浏览器移除。
- **重新回答自己的问题**：打开自己的问题（共享问题或未登录时保存在本机的记录），回答底部会显示 `Answer again (N left)`。点击后会用当前 AI 设置再次回答该问题，更新回答和 guidelines 并覆盖旧回答，每成功一次消耗 1 次，**每个问题最多 5 次**（达到上限后按钮显示 `Answer again (0 left)` 并禁用）。只有提问者本人能看到和使用（服务端也会以 403 拒绝其他人），别人的问题没有该按钮；重新回答过程中可取消，取消或失败会恢复原回答且不消耗次数。

> **Q&A 是公开的**：`GET /api/questions` 汇总所有已登录用户被回答过的问题，任何访客（包括未登录）都能看到问题、回答和提问者的**用户名**。回答开头的 `Hi <名字>,` 只对提问者自己显示，别人看到的是去掉称呼后的正文。未登录用户的本机历史不会进入公共列表。如果不希望这些内容公开，可在 `src/api/handler.js` 中给 `/questions` 加鉴权或移除该路由。

#### User settings

点顶栏右侧的 ⚙ 打开 **User settings**，弹窗默认有 **Account** 与 **AI & API key** 两个标签；管理员和 Owner 还会多一个 **Users** 标签：

- **Account**（登录后可用）：修改用户名、邮箱和密码。修改用户名不需要当前密码；修改邮箱或设置新密码需要填写 `Current password`；新密码至少 8 位并重复输入。密码修改后其他设备会被登出，当前设备保持登录。未登录时该标签只显示登录提示。
- **AI & API key**：配置回答新问题所用的 OpenAI 兼容服务。
- **Users**（仅管理员和 Owner 可见）：列出所有账号（Owner 排在首位，自己的账号带 `(you)` 标记）。每个可管理的账号右侧有 `User / Admin` 选择栏，切换后立即更新角色；选择栏右侧的 `Ban` 按钮会打开确认弹窗，确认后永久封禁该账号。被封禁的账号显示 `Banned` 标记、不再显示选择栏和 `Ban` 按钮。Owner 账号和自己的账号没有操作控件，管理员无法改变 Owner 的权限。

| 字段 | 说明 |
| --- | --- |
| Endpoint base URL | 默认 `https://api.openai.com/v1`；任何 OpenAI 兼容服务均可，必须 http(s) 开头 |
| Model | 默认 `gpt-4o-mini` |
| API key | 服务商提供的密钥 |

- **已登录**：设置通过 `GET/POST /api/settings` 存在账号里，按账户隔离，换设备登录也会带过来；保存到账号后会清除本机副本。服务器会先用 `SETTINGS_KEY` 做 AES-256-GCM 加密再写进 D1。
- **未登录**：设置保存在本机浏览器。`localStorage("adm.ai.settings")` 只保存 base URL、模型和加密后的 API key（Web Crypto AES-GCM，加密密钥是 IndexedDB 中不可导出的 `CryptoKey`），不会把 key 以明文写入 localStorage；浏览器不支持 Web Crypto / IndexedDB 时 key 仅保留在当前页面内存中。首次登录或注册时，如果账号里还没有设置，会把本机这份上传到账号并删除本机副本；如果账号已有设置则以账号为准。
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

---

## English

This document is the **user guide** (how to use the site).

### User guide

#### What is on the site

| Area | What it does |
| --- | --- |
| Header | Five tabs **HOME / CLUBS / NEWS / SERVICES / Q&A**, with mouse, keyboard `←` `→` `Home` `End` and hash deep links such as `#qa` and `#soul`; the account form and ⚙ User settings sit on the right |
| HOME | Introduction, live Answers on file / Clubs / Services counts, a Latest answer card and the two most recent news items |
| CLUBS | Sample/official clubs plus reader-created clubs; own → joined → others ordering, creation, join approval, leaving and member/role management (owner/moderator/member) |
| NEWS | Sample clinic hours and community news |
| SERVICES | Two service cards: **Soul cultivating** and **Online consultation**. **Soul cultivating** opens the world literature detail page (`#soul`): a search box and **Add entry** button sit at the top, the button opens a dialog to create an entry with a tag and content (signed-in readers only), and the entries below show each tag and content and can be filtered by the search box. The creator of an entry can edit or delete it with the **Edit** / **Delete** buttons |
| Q&A | Shows the public question list first; opening a question switches to the answer view, and `← All questions` goes back |
| Hero | Textbook banner image with a live question box; submitting switches to Q&A and shows the answer |

Sample clubs are seeded into D1 (hosted by an official Dr. Martin account) alongside reader-created clubs; services, guidelines and the archived Q&A remain sample content in `public/js/data.js`; the NEWS page keeps sample articles and also shows new articles published to D1 by administrators and the Owner.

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
- **Notification center**: the bell icon and unread count in the top-left corner are only shown when signed in (the button is hidden when signed out). The notification center is feature-agnostic: every notification can carry an optional `details` target, and `Check details` is only rendered when the notification has details — pressing it jumps to the destination and automatically deletes the notification. Notifications without details show only the title and body plus a small trash-can icon on the right for deleting them. Future features can reuse the center by writing their own notifications with their own details. When someone asks to join your club, the owner gets a notification (with a pop-up alert); pressing `Check details` jumps to the CLUBS page and opens that club's **Club settings → Members** review panel. When a request is approved or rejected, the applicant is notified as well. Instant joins (official sample clubs or invite links) also send a confirmation notification to the joiner. When a member leaves a club, the owner is notified and `Check details` opens that club's **Club settings → Members** list; when a member is removed by the owner or a moderator, the removed user receives a notification without details (body and trash-can icon only). Notifications refresh every 15 seconds and whenever the panel is opened or the page regains focus.
- **Public / private clubs**: new clubs are **Public** by default and can be created as **Private** instead; the owner can switch between the two at any time in **Club settings → Club details**. Public clubs are listed for everyone and join the usual way. Private clubs are hidden from the listing; only their members (owner, moderator or member) can see them. Everyone else joins through a link the owner shares — open `Club settings` on a private club and the **Invite link** box with a `Copy` button appears right below the Public / Private option in **Club details** (shown when Private is selected and hidden when Public is selected) (the link looks like `/?club=<clubId>&invite=<token>#clubs`). Opening that link shows an invite card for the club (`Log in to join` when signed out); pressing `Join this club` makes the visitor a `member` straight away because the link comes from the owner. Requests without a valid token are rejected (`GET /api/clubs/:id` → 404, `POST /api/clubs/:id/join` → 403 `invite_required`). The invite token is returned to the owner only, and private clubs carry a `Private` badge.
- **Roles**: `owner` (the creator, one per club; can edit details, delete the club and manage members; cannot leave, be demoted or be removed), `moderator` (can approve/reject requests, switch members between `member` and `moderator`, and remove members; cannot change the owner or edit club details), `member` (can view the member list and `Leave club`). **Only active members of the club (owner, moderator or member) can view its member list**; signed-out visitors and pending applicants cannot (the server rejects them too).
- **Club settings panel** (there is no separate Members button): your own clubs show `Your club` plus `Club settings` and `Delete club`; joined clubs show `Joined` plus `Club settings` and `Leave club` (moderators also get a `Moderator` badge); visitors and pending applicants get only `Join this club` / `Request pending` / `Cancel request` and no `Club settings`. The panel has **Club details** (only the owner can edit name, city/online mode, level, schedule, place and description; moderators and members see it read-only) and **Members** (owner/moderator can Approve/Reject, change roles and remove; members view read-only; non-members cannot open it).
- **Ordering**: your own clubs → clubs you have joined (active) → all other clubs; within each group location priority applies. Opening CLUBS asks the browser for location (Geolocation API) and resolves the city through `/api/geo/reverse`: with a location, **in-person clubs in your city come first**; without one (unavailable or denied), **fully online clubs come first**. Use `Use my location` / `Try again` to retry.
- Creating a club requires **In a city** with a city (city-level only, e.g. `London`) or **Fully online** (no city). Level, schedule, place/join details and description are optional.
- **City canonicalisation (map lookup, no hardcoded alias table)**: when a club owner leaves the city field, the typed name is sent to forward map geocoding (Photon, falling back to Nominatim when unavailable) to find a place, then reverse-geocoded at those coordinates to get the standard English city name, which is written back into the field (for example `北京市` / `北京` / `Peking` all resolve to `Beijing`). The server performs the same lookup when creating or updating a club and asks the owner to check the spelling if no city is found; existing club cities are normalised once by a map-backed migration on the first request after deploy; location ordering matches with the same standard names.

#### Accounts

- `Sign Up` shows **Email → Username → Password → Repeat Password**; press `Sign Up` again to finish. Usernames are 3–20 characters of letters, digits, `.`, `_` or `-`, unique site-wide (case-insensitive), and appear as the Q&A author and in Dr. Martin's greeting.
- `Login` takes **email + password only** (password at least 8 characters); usernames cannot be used to log in.
- When signed in the header shows `Hi, username` and `Log out`; the session lives in browser `localStorage` and expires after 30 days.
- **Account roles**: every account is a normal account (`user`, the default), an administrator (`admin`) or the Owner (`owner`). **Sign-up only creates normal accounts** (any role in the request is ignored); an administrator can switch other accounts between normal user and administrator with a select control, or permanently ban them with `Ban` (you cannot change or ban your own account, or ban the Owner). Banned accounts are signed out immediately, cannot log in again, and show a `Banned` badge in the Users list. The Owner account is fixed to `david90062010@163.com` and has the same permissions as an administrator, except administrators cannot change the Owner's role and the Owner cannot be demoted. Administrators and the Owner can press **Add news** on the NEWS page to publish new articles. Everywhere a username appears (header, Q&A and follow-ups, Soul entries, club hosts/members, Users list and so on) it is coloured by account role: **normal accounts keep the same text colour they had before account roles, administrators are gold and the Owner is purple**; font colour only, with no background box or shadow.
- **Editing your account**: open ⚙ **User settings** → **Account** to change your username, email and password. Changing the username needs no password; changing the email or setting a new password requires your current password. A password change keeps this device signed in and signs out your other devices. There is no mail service, so changing your email does not verify ownership of the new address — use the new address to log in afterwards.
- Sign-up currently needs **no email verification code**, and there is no password-reset flow yet.
- Answers saved to an account stay in Q&A across browsers; your own entries are labelled `You · date`.
- **Deleting your own questions**: open one of your saved questions (from the Q&A list or the home “Latest answer” card), press `Delete question` and confirm in the dialog. Only the asker can delete it, and the question disappears from the shared Q&A; built-in archive entries cannot be deleted. Signed-out local history entries can be deleted too, but only from this browser.
- **Answering your own questions again**: opening your own question (a shared one, or a signed-out local history entry) shows `Answer again (N left)` at the bottom of the answer. Clicking it asks the AI again with the same question using your current settings, replaces the answer and its guidelines, and uses one of **at most 5 re-answers per question** (the button then reads `Answer again (0 left)` and is disabled). Only the asker sees and can use it (the server also rejects everyone else with 403); other people's questions never show it. Cancelling or failing restores the previous answer without using one of the 5 attempts.

> **Q&A is public**: `GET /api/questions` collects answered questions from all signed-in users, so any visitor (including signed-out ones) can see the question, answer and the asker's **username**. The opening `Hi <name>,` line is hidden from everyone except the asker. Signed-out local history never enters the public list. If you do not want this, add authentication to `/questions` in `src/api/handler.js` or remove the route.

#### User settings

Click the ⚙ button in the header to open **User settings**; the modal has two tabs by default (**Account** and **AI & API key**), plus a **Users** tab for administrators and the Owner:

- **Account** (signed in only): change your username, email and password. Username changes need no password; email changes and new passwords require `Current password`; new passwords must be at least 8 characters and repeated. A password change signs out your other devices while keeping this session signed in. Signed-out visitors see a sign-in notice here.
- **AI & API key**: configure the OpenAI-compatible service used to answer new questions.
- **Users** (administrators and the Owner only): lists every account (the Owner first, your own row marked `(you)`). Each manageable row has a `User / Admin` select that updates the role immediately, followed by a `Ban` button that opens a confirmation dialog and permanently bans the account. Banned accounts show a `Banned` badge with no select or `Ban` button. The Owner row and your own row have no controls, so administrators cannot change the Owner's role.

| Field | Meaning |
| --- | --- |
| Endpoint base URL | Defaults to `https://api.openai.com/v1`; any OpenAI-compatible service, starting with http(s) |
| Model | Defaults to `gpt-4o-mini` |
| API key | Your provider key |

- **Signed in**: settings are stored per account through `GET/POST /api/settings`, follow you across devices, and replace the local copy on save. The server encrypts the key with `SETTINGS_KEY` using AES-256-GCM before writing to D1.
- **Signed out**: settings are kept in this browser. `localStorage("adm.ai.settings")` holds only the base URL, model and an encrypted API key (Web Crypto AES-GCM with a non-extractable `CryptoKey` stored in IndexedDB); the key is never written to localStorage as plaintext. When Web Crypto or IndexedDB is unavailable, the key is kept in memory for the current page only. On the first sign-in or sign-up, if the account has no settings yet, the local copy is uploaded and removed; otherwise the account's settings win.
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
