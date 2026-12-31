# 焚书指南 · 个人网站

面向 GitHub Pages 的网站：英文 CV 首页、安全项目、ChatGPT 对话档案与浏览器端整理工具。旧 Hexo 页面、图片、搜索索引和统计脚本已移除；Git 历史保留。

## 本地预览

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

打开 http://127.0.0.1:4173 。CV 和项目页无需后端；对话服务运行在服务器上。网站不依赖 ChatGPT 服务或外部 CDN。Markdown 渲染库和过滤库已放在 `assets/`，许可证一并保留。

## GitHub Pages 发布

将本次修改提交并推送到仓库 `master` 分支。GitHub 仓库 Settings → Pages 应配置为 **Deploy from a branch / master / (root)**。根目录含 `.nojekyll`，无需构建步骤。网站入口为 https://codefiring.github.io/ 。如果 Pages 当前采用 Actions 发布，需要改为上述分支发布方式。

使用 `#conversation/<id>` 链接，刷新和分享均不需要服务器路由重写。只有发布到 Pages 后，公司电脑才能访问新版；本地修改不会自动上线。

## 更新个人介绍和项目

编辑 `data/content.json`：

- `profile`：`name`、`intro`、`about`、`github`。
- `projects`：每项包含 `name`、`description`、`tags`（字符串数组）、`url`，可选 `demo`。
- `conversations`：旧版本迁移用，当前对话由服务器数据库提供，日常无需修改此字段。

当前项目介绍仅基于公开资料：

- [物联网协议安全分析](https://github.com/Codefiring/IoT_Protocol_Security_Analysis)
- [驱动状态图评估](https://github.com/Codefiring/graph_evaluation)

没有预置真实对话，也没有虚构项目、履历或研究成果。

## 整理和保存对话

架构：**GitHub Pages 提供页面，服务器 SQLite 存储对话**。CV 与项目资料仍在 `data/content.json`；公开对话通过 `https://www.cyberic.top/publisher` 读取。无需 GitHub OAuth、写入 token、手动上传 data 文件或 Git 同步。

1. 打开「整理对话」，使用管理员账号登录。
2. 粘贴 Markdown／纯文本，或导入 `.md`、`.markdown`、`.txt`、ChatGPT 的 `conversations.json`。
3. 检查预览，点击「保存并公开」，立即生效。
4. 下拉框选择已有对话，可修改或删除。删除前有确认。
5. 「账号与备份」提供修改密码和全部对话 JSON 导出。

初始管理员密码在服务器 root 专用文件中，获取方式、数据库备份和恢复步骤见 [服务说明](server/README.md)。所有已保存对话公开可读，未保存草稿只在当前标签页内存；刷新前请保存或下载 Markdown。

不同设备同时编辑同一篇对话会得到冲突提示，当前草稿不会丢失。导入 ChatGPT JSON 只读取当前分支可见文本，不包含系统消息、工具消息或内部推理。附件显示提示，不自动下载。文件上限 50 MB，单篇保存正文上限 250,000 字符。

服务器故障时对话页会提示重试；CV 和项目页仍可独立打开。

## 在公司复制到 Confluence

- 阅读页点击「复制到 Confluence」，在 Confluence 编辑页面粘贴，剪贴板含 HTML 与纯文本两种格式，包含标题、列表、代码块和表格。
- 浏览器禁止带格式剪贴板时，点击「选择正文」后用 Ctrl+C / ⌘C 手动复制。
- 也可「复制 Markdown」「下载 Markdown」，或单独复制代码。
- 整理页也可以直接复制，不必先公开发布。

不同 Confluence 版本的粘贴转换不同：浏览器中的 HTML 剪贴板已测试，但未连接或验证你的公司 Confluence。代码宏、复杂表格、附件及数学公式不保证完全保留。公式与 Mermaid 当前按普通文本／代码显示。

本站公开发布；导入工具不会自动访问任何外部链接。正文中的图片转换为点击查看链接，避免打开页面时请求第三方资源。只发布可以公开的内容，不要把完整导出文件、公司资料或凭据加入仓库。

## 开发和验证

```sh
npm ci
npm test
npx playwright install chromium
npm run test:browser
```

可用环境变量 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定本机 Chromium。浏览器测试覆盖桌面／手机布局、导航、对话搜索、深链接刷新、XSS 过滤、富文本与代码复制、下载、Markdown / JSON 导入和数据库即时保存和删除。测试资料只在测试中注入，不发布到内容列表。

更新依赖后运行 `npm run vendor`，将新版运行库及许可证同步到 `assets/`。发布前提交这些静态文件；Pages 不会执行 npm install。

## 英文 CV 首页

首页为独立英文 CV，不显示项目卡片、对话预览或宣传区块；项目和对话仍可通过顶部导航访问。

CV 顶部提供 `Download editable DOC`，下载当前 CV 的可编辑 Word `.doc` 文件；`Print / Save PDF` 仍用于生成 PDF。DOC 文件由浏览器即时生成，每次修改 `data/content.json` 后下载都会带上最新内容。

编辑 `data/content.json` 中的 `profile.cv`：

- `name`、`headline`、`summary`：展示名、专业方向、个人概述。CV 暂时使用 Codefiring，不展示真实姓名。
- `work`：精选研究与项目，条目包含 `title`、`description`，可选 `context`、`period`、`url`。`focus` 保留为研究方向数据，首页不再重复显示。
- `experience`、`education`：工作和教育经历，条目包含 `title`、`context`、`period`、`description`。工作经历已填写三星职位；可使用 `highlights` 字符串数组显示职责要点。教育经历已结合用户提供的简历填写。
- `skills`：技术实践，条目包含 `title`、`description`。

点击 Print / Save PDF 可调用浏览器打印功能并另存 PDF，打印时隐藏导航和操作按钮。首页为英文，其余工具页面仍使用中文。

英文 CV 已结合用户提供的中文简历与最新工作说明，增加教育、访学、研究、技能、荣誉与课程证书。`visiting`、`awards`、`certifications` 使用与经历相同的条目结构；`email` 为公开联系邮箱。DMA 项目的结束时间和实现成果由用户补充确认为 2022 年 6 月完成仿真。原始简历 PDF 不随网站发布。
