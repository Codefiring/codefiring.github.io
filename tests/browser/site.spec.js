import {test,expect} from '@playwright/test';
const fixture={profile:{name:'焚书指南'},projects:[],conversations:[{id:'test/a',title:'测试对话',summary:'测试摘要',date:'2026-01-01',tags:['安全'],markdown:'## 测试标题\n\n| 字段 | 内容 |\n| --- | --- |\n| 测试 | 内容 |\n\n```js\nconst value = 1;\n```\n\n<script>window.injected=true</script>\n<img src="https://tracking.invalid/x" onerror="window.injected=true">\n[bad](javascript:alert(1))'}]};
test('English CV, separate projects, print layout and mobile navigation', async ({page}) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', {level:1})).toHaveText('Codefiring');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.hero, .project, .conversation-list, .workflow')).toHaveCount(0);
  await expect(page.getByRole('heading', {name:'Experience', exact:true})).toBeVisible();
  await expect(page.locator('.cv-highlights li')).toHaveCount(5);
  await expect(page.getByRole('heading', {name:'Education', exact:true})).toBeVisible();
  await expect(page.getByRole('heading', {name:'DMA Emulation for IoT Firmware', exact:true})).toBeVisible();
  await expect(page.locator('.cv')).toContainText('Jul 2021 – Jun 2022');
  await expect(page.getByRole('link', {name:'codefiring1024@163.com', exact:true})).toHaveAttribute('href', 'mailto:codefiring1024%40163.com');
  expect(await page.locator('body').innerText()).not.toMatch(/[\u4e00-\u9fff]/);
  await page.getByRole('link', {name:'Projects', exact:true}).click();
  await expect(page.locator('.project')).toHaveCount(2);
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
  await page.locator('[data-nav="home"]').click();
  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({width, height:900});
    await expect(page.locator('.cv')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 375) await page.screenshot({path:'/tmp/codefiring-cv-mobile.png',fullPage:true});
  }
  await page.screenshot({path:'/tmp/codefiring-cv.png',fullPage:true});
  await page.evaluate(() => {window.print = () => {window.printCalled = true;};});
  await page.getByRole('button', {name:'Print / Save PDF'}).click();
  expect(await page.evaluate(() => window.printCalled)).toBe(true);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.cv-print')).toBeHidden();
  await page.pdf({path:'/tmp/codefiring-cv.pdf',preferCSSPageSize:true});
  expect(errors).toEqual([]);
});
test('search, deep link reload, sanitized reader, rich clipboard and download',async({page,context})=>{await context.grantPermissions(['clipboard-read','clipboard-write']);let remote=0;page.on('request',r=>{if(r.url().includes('tracking.invalid'))remote++;});await page.route('**/data/content.json',r=>r.fulfill({json:fixture}));await page.goto('/#conversations');await page.getByRole('searchbox').fill('找不到');await expect(page.getByText('没有找到匹配的对话')).toBeVisible();await page.getByRole('searchbox').fill('value');await page.locator('.conversation-row').click();await page.reload();await expect(page.locator('#article table')).toBeVisible();expect(await page.evaluate(()=>window.injected)).toBeUndefined();expect(remote).toBe(0);await expect(page.locator('#article [href^="javascript:"]')).toHaveCount(0);await page.getByRole('button',{name:'复制到 Confluence',exact:true}).click();await expect(page.locator('#toast')).toContainText('已带格式复制');const html=await page.evaluate(async()=>{const items=await navigator.clipboard.read();return await (await items[0].getType('text/html')).text();});expect(html).toContain('<table>');expect(html).toContain('<pre>');await page.getByRole('button',{name:'复制代码',exact:true}).click();expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('const value = 1');const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载 Markdown',exact:true}).click();expect((await download).suggestedFilename()).toBe('测试对话.md');});
test('editor imports text, previews safely, exports content preserving existing data',async({page})=>{await page.goto('/#studio');await page.locator('#import').setInputFiles({name:'notes.md',mimeType:'text/markdown',buffer:Buffer.from('## 新内容\n\n**正文**')});await expect(page.locator('#preview strong')).toHaveText('正文');await page.locator('#title').fill('新对话');const download=page.waitForEvent('download');await page.getByText('备用：手动发布与备份', {exact:true}).click();await page.getByRole('button',{name:'下载内容文件',exact:true}).click();const path=await(await download).path();const {readFile}=await import('node:fs/promises');const output=JSON.parse(await readFile(path,'utf8'));expect(output.projects).toHaveLength(2);expect(output.conversations[0].title).toBe('新对话');await page.getByRole('link',{name:'对话',exact:true}).click();await expect(page.getByText('还没有公开的对话')).toBeVisible();});
test('ChatGPT import selection and bad JSON feedback',async({page})=>{await page.goto('/#studio');await page.locator('#import').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{broken')});await expect(page.locator('#import-error')).toContainText('JSON 格式有误');const payload=[{title:'导出对话',create_time:1700000000,current_node:'a',mapping:{a:{parent:null,message:{author:{role:'user'},content:{parts:['导入的文本']}}}}}];await page.locator('#import').setInputFiles({name:'conversations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});await page.locator('#import-select').selectOption('0');await expect(page.locator('#title')).toHaveValue('导出对话');await expect(page.locator('#preview')).toContainText('导入的文本');await page.setViewportSize({width:375,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);});

test('publisher login, automatic commit, deployment status and conflict recovery', async ({page,context}) => {
  await page.route('**/publisher-config.js', route => route.fulfill({contentType:'application/javascript',body:"export const publisherConfig = {apiBase:'https://publisher.test'};"}));
  let publicContent={...fixture,conversations:[]};
  await page.route('**/data/content.json*',route=>route.fulfill({json:publicContent}));
  const headers={'access-control-allow-origin':'http://127.0.0.1:4173','access-control-allow-headers':'Authorization, Content-Type','access-control-allow-methods':'GET, POST, OPTIONS'};
  let submitted;
  await context.route('https://publisher.test/**', async route => {
    const request=route.request(), u=new URL(request.url());
    if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(u.pathname==='/health')return route.fulfill({headers,json:{ok:true}});
    if(u.pathname==='/auth/start')return route.fulfill({contentType:'text/html',body:`<script>window.opener.postMessage({type:'publisher-auth',nonce:'${u.searchParams.get('nonce')}',token:'test-session',login:'Codefiring'},'http://127.0.0.1:4173');</script>`});
    if(u.pathname==='/api/content')return route.fulfill({headers,json:{content:publicContent}});
    if(u.pathname==='/api/publish'){
      submitted=request.postDataJSON();
      return route.fulfill({headers,json:{conversation:submitted.conversation,commit:'test',commitUrl:'https://github.com/Codefiring/codefiring.github.io/commit/test'}});
    }
  });
  await page.goto('/#studio');
  await page.getByRole('button',{name:'使用 GitHub 登录'}).click();
  await expect(page.getByText('已登录 Codefiring')).toBeVisible();
  await page.locator('#title').fill('自动发布测试');await page.locator('#markdown').fill('公开内容');
  await page.getByRole('button',{name:'发布到网站',exact:true}).click();
  await expect(page.locator('#publish-controls').getByText('已保存到 GitHub，等待网站更新',{exact:true})).toBeVisible();
  expect(submitted.base).toBeNull();expect(submitted.profile).toBeUndefined();
  await page.getByRole('button',{name:'检查上线状态'}).click();await expect(page.locator('#publish-controls').getByText('已保存到 GitHub，等待网站更新',{exact:true})).toBeVisible();
  publicContent={...publicContent,conversations:[submitted.conversation]};
  await page.getByRole('button',{name:'检查上线状态'}).click();await expect(page.getByText('网站已更新',{exact:true}).first()).toBeVisible();
  await page.route('https://publisher.test/api/publish',route=>route.fulfill({headers,status:409,json:{error:'对话已被修改，草稿已保留。'}}));
  await page.locator('#markdown').fill('未提交的修改');await page.getByRole('button',{name:'发布到网站',exact:true}).click();
  await expect(page.locator('#publish-controls').getByRole('alert')).toContainText('草稿已保留');await expect(page.locator('#markdown')).toHaveValue('未提交的修改');
});
