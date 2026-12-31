# 对话数据库服务

GitHub Pages 只提供页面；对话由服务器的 SQLite 数据库保存。管理员登录后可直接新增、修改、删除对话，保存完成后立即可读，无需 GitHub OAuth、token 或 Git 提交。

## 已配置的部署位置

- 公开网站：`https://codefiring.github.io`
- HTTPS 接口：`https://www.cyberic.top/publisher`
- 服务器目录：`/opt/codefiring-publisher`
- 数据库：`/var/lib/codefiring-publisher/site.sqlite`
- 管理员用户名：`admin`
- 服务：`codefiring-publisher.service`，仅监听 `127.0.0.1:8787`
- 备份：`/var/backups/codefiring-publisher`，每日 03:30，保留最近 30 份

## 首次登录

部署脚本生成高强度随机密码，保存在服务器 `/root/.codefiring-admin-password`，权限为 600；不会把密码写入代码、日志或聊天。

在你自己的终端读取初始密码：

```sh
ssh root@47.108.161.97 'cat /root/.codefiring-admin-password'
```

打开网站的「整理对话」，使用 `admin` 和该密码登录。之后可以在「账号与备份」修改密码；修改后所有旧会话失效，初始密码文件中的旧密码也不再有效。

忘记密码时，在 SSH 终端重置（输入不回显）：

```sh
ssh -t root@47.108.161.97 'python3 /opt/codefiring-publisher/server/configure.py'
```

## 日常使用

1. 登录管理员。
2. 上传 Markdown／TXT／ChatGPT JSON，或者粘贴正文。
3. 检查预览，点击「保存并公开」。对话存入数据库，立即显示。
4. 在下拉框选择已有对话继续编辑或删除。
5. 「账号与备份」可下载全部公开对话的 JSON 备份。

所有已保存对话均公开，未保存草稿只在当前标签页内存。访客无需登录即可阅读，只有管理员能写入。会话最长 8 小时，仅保留在标签页内存，刷新后需重新登录；退出登录在服务端立即撤销会话。

每次修改、删除都有服务器端 revision 记录。编辑使用版本检查，防止不同设备互相覆盖；冲突时先下载 Markdown 保存草稿，再重新选择最新对话合并。

## 运行与备份

运行环境为 Node.js 24，无第三方后端依赖。`.env` 只需 SITE_ORIGIN、DATABASE_PATH、HOST、PORT，不再需要 GitHub 密钥。

```sh
npm run start:publisher
```

正式实例由 systemd 管理，程序为独立非 root 用户；StateDirectory 为数据库提供可写目录，程序目录只读。数据库和备份不进入 Git 仓库。

```sh
systemctl status codefiring-publisher
systemctl list-timers codefiring-publisher-backup.timer
systemctl start codefiring-publisher-backup.service
```

备份使用 SQLite 在线备份 API，可包含 WAL 中尚未 checkpoint 的数据。备份与数据库在同一服务器，可用于误删或程序故障恢复，但不能代替异机备份；重要数据应定期下载另存。

恢复数据库前先停止服务，将当前数据库及其 `-wal` / `-shm` 文件整体移到另一个目录留存，再把选定备份复制为 `site.sqlite`，设置属主 `codefiring-publisher` 和权限 600，然后启动服务。不要直接覆盖正在运行的 SQLite 文件。

部署时会从旧 `data/content.json` 一次性导入对话；迁移标志确保后续部署不会重新插入已删除内容。

## 接口与保护

- GET `/health`：服务及管理员初始化状态。
- GET `/api/conversations`：公开对话列表（含正文）。
- GET `/api/conversations/:id`：公开单篇对话。
- POST `/api/login`：用户名、密码登录。
- POST `/api/logout`：撤销会话。
- POST `/api/conversations`：保存；请求为 conversation 与 baseVersion。
- POST `/api/conversations/delete`：删除；请求为 id 与 baseVersion。
- POST `/api/password`：验证旧密码并设置新密码。
- GET `/api/export`：管理员导出全部公开对话。

密码使用 scrypt 加盐派生；数据库只存会话 token 的散列。登录有 IP 及全局速率限制；所有写接口要求精确 Origin 和有效会话；SQL 使用参数化语句。单篇正文上限 250,000 字符，公开内容合计上限 50 MB。

Nginx 保留 HTTPS `/publisher/` 代理，覆盖 X-Real-IP 为真实连接地址，API 不记录访问日志中的账号操作。8787 不对公网开放。

`npm test` 验证认证、版本冲突、删除、密码变更、持久化及在线备份；`npm run test:browser` 验证页面与管理流程。
