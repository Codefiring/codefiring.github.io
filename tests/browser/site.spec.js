import {test,expect} from '@playwright/test';
const fixture={profile:{name:'焚书指南'},projects:[],conversations:[{id:'test/a',title:'测试对话',summary:'测试摘要',date:'2026-01-01',tags:['安全'],markdown:'## 测试标题\n\n| 字段 | 内容 |\n| --- | --- |\n| 测试 | 内容 |\n\n```js\nconst value = 1;\n```\n\n<script>window.injected=true</script>\n<img src="https://tracking.invalid/x" onerror="window.injected=true">\n[bad](javascript:alert(1))'}]};
test.beforeEach(async({page})=>{
 await page.route('**/publisher/api/conversations',r=>r.fulfill({headers:{'access-control-allow-origin':'http://127.0.0.1:4173'},json:{conversations:[]}}));
});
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
  const docDownload = page.waitForEvent('download');
  await page.getByRole('button', {name:'Download editable DOC'}).click();
  expect((await docDownload).suggestedFilename()).toBe('Codefiring-CV.doc');
  await page.evaluate(() => {window.print = () => {window.printCalled = true;};});
  await page.getByRole('button', {name:'Print / Save PDF'}).click();
  expect(await page.evaluate(() => window.printCalled)).toBe(true);
  await page.emulateMedia({media:'print'});
  await expect(page.locator('.site-header')).toBeHidden();
  await expect(page.locator('.cv-print')).toBeHidden();
  await page.pdf({path:'/tmp/codefiring-cv.pdf',preferCSSPageSize:true});
  expect(errors).toEqual([]);
});
test('search, deep link reload, sanitized reader, rich clipboard and download',async({page,context})=>{await context.grantPermissions(['clipboard-read','clipboard-write']);let remote=0;page.on('request',r=>{if(r.url().includes('tracking.invalid'))remote++;});await page.route('**/publisher/api/conversations',r=>r.fulfill({headers:{'access-control-allow-origin':'http://127.0.0.1:4173'},json:{conversations:fixture.conversations}}));await page.goto('/#conversations');await page.getByRole('searchbox').fill('找不到');await expect(page.getByText('没有找到匹配的对话')).toBeVisible();await page.getByRole('searchbox').fill('value');await page.locator('.conversation-row').click();await page.reload();await expect(page.locator('#article table')).toBeVisible();expect(await page.evaluate(()=>window.injected)).toBeUndefined();expect(remote).toBe(0);await expect(page.locator('#article [href^="javascript:"]')).toHaveCount(0);await page.getByRole('button',{name:'复制到 Confluence',exact:true}).click();await expect(page.locator('#toast')).toContainText('已带格式复制');const html=await page.evaluate(async()=>{const items=await navigator.clipboard.read();return await (await items[0].getType('text/html')).text();});expect(html).toContain('<table>');expect(html).toContain('<pre>');await page.getByRole('button',{name:'复制代码',exact:true}).click();expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('const value = 1');const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载 Markdown',exact:true}).click();expect((await download).suggestedFilename()).toBe('测试对话.md');});
test('editor imports text, previews and downloads Markdown without login',async({page})=>{
  await page.goto('/#studio');await page.locator('#import').setInputFiles({name:'notes.md',mimeType:'text/markdown',buffer:Buffer.from('## 新内容\n\n**正文**')});
  await expect(page.locator('#preview strong')).toHaveText('正文');await page.locator('#title').fill('新对话');
  await expect(page.getByRole('button',{name:'保存并公开',exact:true})).toBeDisabled();
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'下载 Markdown',exact:true}).click();expect((await download).suggestedFilename()).toBe('新对话.md');
});
test('ChatGPT import selection and bad JSON feedback',async({page})=>{await page.goto('/#studio');await page.locator('#import').setInputFiles({name:'broken.json',mimeType:'application/json',buffer:Buffer.from('{broken')});await expect(page.locator('#import-error')).toContainText('JSON 格式有误');const payload=[{title:'导出对话',create_time:1700000000,current_node:'a',mapping:{a:{parent:null,message:{author:{role:'user'},content:{parts:['导入的文本']}}}}}];await page.locator('#import').setInputFiles({name:'conversations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(payload))});await page.locator('#import-select').selectOption('0');await expect(page.locator('#title')).toHaveValue('导出对话');await expect(page.locator('#preview')).toContainText('导入的文本');await page.setViewportSize({width:375,height:900});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);});

test('password login, immediate save, reload, conflict recovery and deletion',async({page})=>{
 const headers={'access-control-allow-origin':'http://127.0.0.1:4173','access-control-allow-headers':'Authorization, Content-Type','access-control-allow-methods':'GET, POST, OPTIONS'};
 let conversations=[],version=0,conflict=false;
 await page.route('https://www.cyberic.top/publisher/api/**',async route=>{
  const r=route.request(),path=new URL(r.url()).pathname;
  if(r.method()==='OPTIONS')return route.fulfill({headers,status:204});
  if(path.endsWith('/login'))return route.fulfill({headers,json:{token:'session',login:'admin'}});
  if(path.endsWith('/conversations')&&r.method()==='GET')return route.fulfill({headers,json:{conversations}});
  if(path.endsWith('/conversations')&&r.method()==='POST'){
   if(conflict)return route.fulfill({headers,status:409,json:{error:'对话已被修改，草稿已保留。'}});
   const c={...r.postDataJSON().conversation,version:++version};conversations=[c];return route.fulfill({headers,json:{conversation:c}});
  }
  if(path.endsWith('/delete')){conversations=[];return route.fulfill({headers,json:{deleted:r.postDataJSON().id}});}
 });
 const login=async()=>{await page.locator('#admin-password').fill('test-password-123');await page.getByRole('button',{name:'登录',exact:true}).click();await expect(page.getByText('管理员：admin')).toBeVisible();};
 await page.goto('/#studio');await login();await page.locator('#title').fill('服务器对话');await page.locator('#markdown').fill('即时显示');
 await page.getByRole('button',{name:'保存并公开',exact:true}).click();await expect(page.locator('#publish-controls')).toContainText('已保存，公开页面已更新');
 await page.getByRole('link',{name:'打开对话',exact:true}).click();await expect(page.locator('#article')).toContainText('即时显示');await page.reload();await expect(page.locator('#article')).toContainText('即时显示');
 await page.goto('/#studio');await login();await page.locator('#existing').selectOption(conversations[0].id);
 conflict=true;await page.locator('#markdown').fill('本地修改');await page.getByRole('button',{name:'保存并公开',exact:true}).click();await expect(page.locator('#publish-controls [role=alert]')).toContainText('草稿已保留');await expect(page.locator('#markdown')).toHaveValue('本地修改');
 await page.getByRole('button',{name:'删除此对话',exact:true}).click();await page.getByRole('button',{name:'确认删除',exact:true}).click();await expect(page.locator('#title')).toHaveValue('');
 await page.getByRole('link',{name:'对话',exact:true}).click();await expect(page.getByText('还没有公开的对话')).toBeVisible();
});
test('server unavailable shows retry without breaking the CV',async({page})=>{
 await page.route('**/publisher/api/conversations',r=>r.abort());await page.goto('/#conversations');await expect(page.getByRole('button',{name:'重试',exact:true})).toBeVisible();
 await page.goto('/#home');await expect(page.getByRole('heading',{level:1})).toHaveText('Codefiring');
});
