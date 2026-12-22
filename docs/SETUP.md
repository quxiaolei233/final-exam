# 配置账号同步

仅使用离线版时无需配置。自行部署网站时，请使用自己的 Supabase 项目。复用仓库内的公开配置会连到原站点。

1. 在 [Supabase](https://supabase.com/dashboard) 建立项目，启用 Data API。数据库密码自行保存，无需填写到网页或仓库中。
2. 在 **SQL Editor → New query** 依次运行 [setup.sql](../supabase/setup.sql) 和 [companion.sql](../supabase/companion.sql)。进度表以用户和课程作为联合主键。墨镜偏好表按用户保存，所有课程共用。两张表均开启 RLS，匿名用户没有表权限，登录用户只能读写自己的行。已有进度表的站点只需补跑第二个脚本。
3. 在 **Connect** 获取 Project URL 和以 `sb_publishable_` 开头的 Publishable key，填入 [config.js](../config.js)。同时把[首页模板](../src/home.html) 和[课程模板](../src/course.html) 顶部 CSP 的 `connect-src` 地址替换为新项目的域名，运行 `npm run build` 更新首页和两门课程。严禁把数据库密码、secret、service_role 放入前端。若不启用账号，清空这两个配置值。
4. 在 **Authentication → Users → Add user → Create new user** 创建自己的刷题账号，确认邮箱属于自己后可勾选 **Auto Confirm User**。仅个人使用时，可在 **Authentication → Sign In / Providers** 关闭新用户注册。若开放注册，请配置[自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)，默认邮件服务仅向项目团队邮箱发信。
5. 在 **Authentication → URL Configuration** 将 Site URL 设为站点根地址（含仓库名和末尾斜杠），Redirect URLs 加入该地址后接 `**` 的规则。对于公开注册的正式站点，建议只允许首页、首页的 `index.html` 和实际课程页面的完整 URL。
6. 在 GitHub **Settings → Pages → Deploy from a branch** 选择 `main` 和 `/(root)`，保存。网站首页提供课程选择。请确保同一域名下的其他站点也可信，浏览器的本地存储按域名和协议隔离，同域名下不同路径会共用存储。
7. 用两个不同浏览器登录同一账号。先在一端标记一道题并等到「已同步」，在另一端确认题号和标记。在 Supabase **Table Editor → exam_progress** 可以看到相应行，继续作答后版本号会递增。若显示「同步失败」，点右上角查看原因并重试，先备份再排查。

## 本地验证

仓库已包含生成好的静态页面。首页源文件为 [src/home.html](../src/home.html)，课程源文件为 [src/course.html](../src/course.html)。修改 `src/` 或 `assets/` 后，在根目录执行 `npm run build` 更新首页和各课程的离线单文件，再一同提交。

在仓库根目录使用 Node.js 22 或更新版本。执行 `npm ci` 和 `npx playwright install chromium`，然后运行 `npm test`。若系统已有 Chromium，可用 `CHROMIUM_PATH=/usr/bin/chromium npm test`。测试用内存 PostgreSQL 验证 SQL 和 RLS，用官方浏览器 SDK 配合模拟接口验证跨设备操作，不访问真实账号。

客户端文件来自锁定版本的 `@supabase/supabase-js/dist/umd/supabase.js`。升级时同步更新 vendor 文件、许可证、加载路径、SHA-384 校验值和浏览器测试中的文件名。无需打包即可部署，生产站点不需要 node_modules。

## 可选的 AI 答疑

发布时一并保留根目录的 [answer.js](../answer.js)、`vendor/` 下的 markdown-it、KaTeX 脚本、样式及 `fonts/` 中的 WOFF2 字体。浏览器在提问时按需从本站加载这些文件，回答由本地解析，禁用原始 HTML、链接和远程图片。离线练习无需这些依赖。

1. 在同一个 Supabase 项目启用 Vault，运行 [tutor.sql](../supabase/tutor.sql)。已有站点也要在部署新版函数前重跑脚本，以补齐服务商和读图选项。升级保留已有密钥和原读图设置。不要将 `study_private` 或 `vault` 加入 Data API 的公开 schema。私有表启用了 RLS，刻意不设置面向客户端的访问策略。
2. 把 [study-tutor](../supabase/functions/study-tutor) 文件夹下的两个文件一起部署为同名 Edge Function，入口为 `index.ts`，开启 JWT 验证。函数使用运行环境中的 `SUPABASE_URL`、`SUPABASE_ANON_KEY` 和 `SUPABASE_SERVICE_ROLE_KEY`。将函数环境变量 `STUDY_ORIGIN` 设为你的 HTTPS 站点来源，只含协议、主机和可选端口，末尾不带斜线或仓库路径。默认值是本仓库的 Pages 域名。
3. 登录后从伙伴的「AI 聊天与答疑」进入，检查首次绑定、换设备读取绑定状态和删除。保存时仅检查格式，首次发送消息才访问供应商并可能计费。用另一个账号验证看不到前一个账号的配置。自托管请单独使用可信域名，同域下的其他站点会共享浏览器存储和来源权限。
4. 浏览器只在保存密钥时提交一次明文给 HTTPS 后端，服务端验证当前会话，根据 Auth 返回的 ID 选择账户，使用 [Vault](https://supabase.com/docs/guides/database/vault) 加密存储。状态查询只返回模型、版本号和选项。换钥、解绑或删除账号会清理旧密钥的活动记录，历史备份仍受项目保留策略约束。服务端可在调用时解密，管理员有相应权限，登录凭据泄露也可能导致盗用额度。用户应设置专用低额度密钥并在供应商处撤销不再使用的密钥。
5. 函数按已绑定的服务商选择固定的 HTTPS 地址，拒绝重定向。自填的模型 ID 只出现在请求体中。切换服务商必须重新提供密钥，同一服务商可以沿用原密钥。首次绑定默认使用 DeepSeek 官方 `deepseek-flash`，允许附图。自定义模型需兼容所选服务商的 Chat Completions 接口，支持读图时再勾选相应选项。
6. 单次请求最多输出 900 tokens。每个绑定的账号限制每分钟 6 次、每天 60 次调用尝试，解绑后重绑会重置计数。限制用于减少误触，费用仍以供应商为准。服务端代码不记录请求体、密钥、原始错误或聊天内容，部署时也不要在网关、日志或监控中采集请求体及认证头。用户主动发送的内容受相应服务商的数据政策约束。
7. 更新聊天功能时先部署函数，再发布前端。浏览器按用户选择区分聊天和讲题，分别保留简短历史。聊天请求不含题干、选项或图片。服务端只按需添加相关背景、经过校验的桌宠状态和各类讲题规则，不额外请求模型来判断话题。
