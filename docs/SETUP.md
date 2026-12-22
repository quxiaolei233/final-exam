# 配置账号同步

仅使用离线版时无需配置。自行部署网站时，请使用自己的 Supabase 项目。复用仓库内的公开配置会连到原站点。

1. 在 [Supabase](https://supabase.com/dashboard) 建立项目，启用 Data API。数据库密码自行保存，无需填写到网页或仓库中。
2. 在 **SQL Editor → New query** 运行 [setup.sql](../supabase/setup.sql) 的全部内容。进度表以用户和课程作为联合主键，开启 RLS。匿名用户没有表权限，登录用户只能读写自己的行。
3. 在 **Connect** 获取 Project URL 和以 `sb_publishable_` 开头的 Publishable key，填入 [config.js](../config.js)。同时把[首页模板](../src/home.html) 和[课程模板](../src/course.html) 顶部 CSP 的 `connect-src` 地址替换为新项目的域名，运行 `npm run build` 更新首页和两门课程。严禁把数据库密码、secret、service_role 放入前端。若不启用账号，清空这两个配置值。
4. 在 **Authentication → Users → Add user → Create new user** 创建自己的刷题账号，确认邮箱属于自己后可勾选 **Auto Confirm User**。仅个人使用时，可在 **Authentication → Sign In / Providers** 关闭新用户注册。若开放注册，请配置[自定义 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)，默认邮件服务仅向项目团队邮箱发信。
5. 在 **Authentication → URL Configuration** 将 Site URL 设为站点根地址（含仓库名和末尾斜杠），Redirect URLs 加入该地址后接 `**` 的规则。对于公开注册的正式站点，建议只允许首页、首页的 `index.html` 和实际课程页面的完整 URL。
6. 在 GitHub **Settings → Pages → Deploy from a branch** 选择 `main` 和 `/(root)`，保存。网站首页提供课程选择。请确保同一域名下的其他站点也可信，浏览器的本地存储按域名和协议隔离，同域名下不同路径会共用存储。
7. 用两个不同浏览器登录同一账号。先在一端标记一道题并等到「已同步」，在另一端确认题号和标记。在 Supabase **Table Editor → exam_progress** 可以看到相应行，继续作答后版本号会递增。若显示「同步失败」，点右上角查看原因并重试，先备份再排查。

## 本地验证

仓库已包含生成好的静态页面。首页源文件为 [src/home.html](../src/home.html)，课程源文件为 [src/course.html](../src/course.html)。修改 `src/` 或 `assets/` 后，在根目录执行 `npm run build` 更新首页和各课程的离线单文件，再一同提交。

在仓库根目录使用 Node.js 22 或更新版本。执行 `npm ci` 和 `npx playwright install chromium`，然后运行 `npm test`。若系统已有 Chromium，可用 `CHROMIUM_PATH=/usr/bin/chromium npm test`。测试用内存 PostgreSQL 验证 SQL 和 RLS，用官方浏览器 SDK 配合模拟接口验证跨设备操作，不访问真实账号。

客户端文件来自锁定版本的 `@supabase/supabase-js/dist/umd/supabase.js`。升级时同步更新 vendor 文件、许可证、加载路径、SHA-384 校验值和浏览器测试中的文件名。无需打包即可部署，生产站点不需要 node_modules。
