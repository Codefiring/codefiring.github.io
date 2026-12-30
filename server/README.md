# 对话自动发布服务

网页通过 GitHub OAuth 验证站主身份；Node.js 服务使用仅限当前仓库的 fine-grained PAT，将单篇对话合并进 `data/content.json` 并创建提交。前端无需下载文件、访问终端或手动运行 Git。

## 本站部署参数

- 网站：`https://codefiring.github.io`
- 服务：`https://www.cyberic.top/publisher`
- GitHub OAuth 回调：`https://www.cyberic.top/publisher/auth/callback`
- 仓库：`Codefiring/codefiring.github.io`，发布分支 `master`
- 允许发布的 GitHub 数字用户 ID：`25953563`（Codefiring）
- 服务目录：`/opt/codefiring-publisher`
- 凭据文件：`/opt/codefiring-publisher/server/.env`（服务器本地，禁止提交）
- systemd 单元：`codefiring-publisher.service`
- 监听：`127.0.0.1:8787`，由现有 Nginx 的 HTTPS `/publisher/` 转发

## 一次性 GitHub 配置

1. 在 [GitHub OAuth Apps](https://github.com/settings/developers) 创建 OAuth App：
   - Application name：`Codefiring Conversation Publisher`
   - Homepage URL：`https://codefiring.github.io`
   - Authorization callback URL：`https://www.cyberic.top/publisher/auth/callback`
   - 不需要开启 Device Flow。
2. 把 Client ID 和新生成的 Client Secret 分别填入服务器 `.env` 的 `GITHUB_CLIENT_ID` 和 `GITHUB_CLIENT_SECRET`。OAuth 不申请 repo 写入权限，仅调用 `/user` 确认数字用户 ID。
3. 在 [Fine-grained tokens](https://github.com/settings/personal-access-tokens/new) 创建一个有有效期的 token：
   - Resource owner：Codefiring。
   - Repository access：Only select repositories → `codefiring.github.io`。
   - Repository permissions：Contents → Read and write，Metadata 为默认读取。
   - 将 token 填入服务器 `.env` 的 `GITHUB_WRITE_TOKEN`。不需要 Actions、Workflows 或账户管理权限。
4. `SESSION_SECRET` 使用 `openssl rand -base64 32` 生成。服务器部署脚本会自动生成；不要把它或任何 GitHub token 发到聊天、提交到仓库或写进 `publisher-config.js`。
5. 保存后执行 `systemctl restart codefiring-publisher`。检查 `https://www.cyberic.top/publisher/health` 返回 `{"ok":true}`；若返回 503，查看 `journalctl -u codefiring-publisher -n 20 --no-pager`，日志只报告缺失配置名称，不输出凭据。
6. 将新版静态网站部署到 GitHub Pages（`master` 根目录），确保仓库已有新版 `data/content.json`，再登录整理页发布第一篇对话。

不想手动编辑 `.env`，可在你自己的终端运行：

```sh
ssh -t root@47.108.161.97 'python3 /opt/codefiring-publisher/server/configure.py'
```

依次填写 Client ID、Client Secret 和 fine-grained token。两个密钥输入不会回显，也不会进入 shell 命令历史。配置脚本会保存并重启服务。

配置完成后，每次使用只需：登录 → 上传／粘贴 → 预览 → 发布。登录保留一小时，仅存在当前标签页内存；刷新需重新登录，但无需重新配置。

## 运行与部署

Node.js 24：

```sh
npm ci --omit=dev
cp server/.env.example server/.env
# 在编辑器中填写 server/.env；不要在命令行参数中传入 token。
chmod 600 server/.env
npm run start:publisher
```

正式部署推荐非 root 的 systemd 用户；模板见 `publisher.service`。Nginx 的 HTTPS server 内加入 `nginx-location.conf` 对应规则，`proxy_pass` 末尾的 `/` 保留，让 `/publisher/` 前缀被剥离。修改后先 `nginx -t`，通过后再 reload。不要覆盖已有站点配置。

也可在仓库根目录执行 `docker compose -f server/compose.yml up -d --build`。容器仅绑定宿主机回环地址，仍需 HTTPS 反向代理。

无凭据时服务返回 503 并拒绝所有登录与发布请求，不提供匿名写入。公网只需已有 443 端口，8787 无需开放。

## 保存、冲突与部署状态

- 服务器每次先读取 GitHub 中最新的内容文件，只合并提交的单篇对话，不接收客户端传来的 profile、projects、仓库、分支或文件路径。
- 客户端带上开始编辑时的对话版本。如果同一篇已被其他操作修改，返回 409，并保留当前草稿。
- 不同对话的同时更新通过文件 SHA 检查及有限重试合并。重复提交相同内容不创建重复提交。
- 若 GitHub 请求超时但提交实际已成功，重试会识别已存在的相同内容。
- “已保存到 GitHub”不代表已部署。点击“检查上线状态”会读取公开站点内容，确认其与提交的对话一致后才显示“网站已更新”。
- 个人资料、项目和对话的总文件限制 900 KB（GitHub Contents API 的 Base64 读取限制）；单篇正文最多 250,000 字符。更大的档案需要迁移到分文件存储。
- 退出登录只清除当前标签页会话。服务端签名会话最长一小时有效；如需立即使所有会话失效，轮换 `SESSION_SECRET` 并重启服务。
- PAT 到期后更新服务端 token 并重启。不要把旧 token 复制到浏览器。

## 安全与验证

登录使用 OAuth state + PKCE、HttpOnly/Secure/SameSite Cookie、数字用户 ID 白名单、短时签名会话及精确来源 CORS。GitHub OAuth token 只用于服务端身份查询，不传给浏览器；写入 token 始终保留在服务端。回调页面不加载第三方资源；Nginx 不记录该路径的访问 URL。

运行 `npm test` 验证权限、OAuth、冲突与合并逻辑；`npm run test:browser` 验证登录、发布、上线检查和失败草稿保留。测试 mock GitHub，不会写真实仓库。只有凭据配置后，才能完成真实 OAuth 与提交的端到端验证。

参考：[GitHub OAuth](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)、[Contents API](https://docs.github.com/en/rest/repos/contents)。
