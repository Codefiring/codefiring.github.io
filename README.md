# 焚书指南 · 个人网站

面向 GitHub Pages 的纯静态网站：英文 CV 首页、安全项目、ChatGPT 对话档案与浏览器端整理工具。旧 Hexo 页面、图片、搜索索引和统计脚本已移除；Git 历史保留。

## 本地预览

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

打开 http://127.0.0.1:4173 。运行网站不需要 Node、API Key、ChatGPT 服务或外部 CDN。Markdown 渲染库和过滤库已放在 `assets/`，许可证一并保留。

## GitHub Pages 发布

将本次修改提交并推送到仓库 `master` 分支。GitHub 仓库 Settings → Pages 应配置为 **Deploy from a branch / master / (root)**。根目录含 `.nojekyll`，无需构建步骤。网站入口为 https://codefiring.github.io/ 。如果 Pages 当前采用 Actions 发布，需要改为上述分支发布方式。

使用 `#conversation/<id>` 链接，刷新和分享均不需要服务器路由重写。只有发布到 Pages 后，公司电脑才能访问新版；本地修改不会自动上线。

## 更新个人介绍和项目

编辑 `data/content.json`：

- `profile`：`name`、`intro`、`about`、`github`。
- `projects`：每项包含 `name`、`description`、`tags`（字符串数组）、`url`，可选 `demo`。
- `conversations`：每项包含唯一 `id`、`title`、`summary`、`date`（YYYY-MM-DD）、`tags`、`markdown`。

当前项目介绍仅基于公开资料：

- [物联网协议安全分析](https://github.com/Codefiring/IoT_Protocol_Security_Analysis)
- [驱动状态图评估](https://github.com/Codefiring/graph_evaluation)

没有预置真实对话，也没有虚构项目、履历或研究成果。

## 整理和发布对话

推荐流程：**GitHub 登录 → 上传或粘贴 → 预览 → 发布到网站**。发布服务会读取仓库最新内容，合并这篇对话并自动创建提交，无需手动放入 data 目录或运行 Git。

服务位于 `https://www.cyberic.top/publisher`；一次性部署、OAuth 凭据和仓库权限的设置见 [发布服务说明](server/README.md)。凭据仅存服务端。前端只包含公开 API 地址，只有 Codefiring 的数字 GitHub ID 可以发布。

1. 打开右上角「整理对话」，使用 GitHub 登录。
2. 粘贴 Markdown／纯文本，或导入 `.md`、`.markdown`、`.txt`、ChatGPT 的 `conversations.json`。JSON 导入后选择一篇。
3. 补充标题、摘要、日期和标签，检查右侧预览。
4. 点击「发布到网站」。成功后显示 GitHub 提交链接及等待更新状态。
5. 点击「检查上线状态」。公开站点包含相同内容后，才显示「网站已更新」和对话链接。

已有对话可以从下拉框选择继续编辑。若出现冲突，当前草稿不会丢失：先下载 Markdown 备份，再重新登录获取仓库最新版本进行合并。导入本身不会上传内容；文件不写入浏览器永久存储。刷新前请发布或下载未保存草稿。

「备用：手动发布与备份」保留完整 content.json 导出功能，可在服务未配置时使用。手动上传位置仍是仓库的 data 目录。自动发布不需要这个步骤。

JSON 导入只取 `current_node` 分支中的可见文本；不导入系统消息、工具消息或内部推理通道。附件显示缺失提示，不自动下载。文件上限 50 MB；自动发布另有单篇和总内容大小限制，见服务说明。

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

可用环境变量 `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` 指定本机 Chromium。浏览器测试覆盖桌面／手机布局、导航、对话搜索、深链接刷新、XSS 过滤、富文本与代码复制、下载、Markdown / JSON 导入和发布文件合并。测试资料只在测试中注入，不发布到内容列表。

更新依赖后运行 `npm run vendor`，将新版运行库及许可证同步到 `assets/`。发布前提交这些静态文件；Pages 不会执行 npm install。

## 英文 CV 首页

首页为独立英文 CV，不显示项目卡片、对话预览或宣传区块；项目和对话仍可通过顶部导航访问。

编辑 `data/content.json` 中的 `profile.cv`：

- `name`、`headline`、`summary`：展示名、专业方向、个人概述。CV 暂时使用 Codefiring，不展示真实姓名。
- `work`：精选研究与项目，条目包含 `title`、`description`，可选 `context`、`period`、`url`。`focus` 保留为研究方向数据，首页不再重复显示。
- `experience`、`education`：工作和教育经历，条目包含 `title`、`context`、`period`、`description`。工作经历已填写三星职位；可使用 `highlights` 字符串数组显示职责要点。教育经历已结合用户提供的简历填写。
- `skills`：技术实践，条目包含 `title`、`description`。

点击 Print / Save PDF 可调用浏览器打印功能并另存 PDF，打印时隐藏导航和操作按钮。首页为英文，其余工具页面仍使用中文。

英文 CV 已结合用户提供的中文简历与最新工作说明，增加教育、访学、研究、技能、荣誉与课程证书。`visiting`、`awards`、`certifications` 使用与经历相同的条目结构；`email` 为公开联系邮箱。DMA 项目的结束时间和实现成果由用户补充确认为 2022 年 6 月完成仿真。原始简历 PDF 不随网站发布。
