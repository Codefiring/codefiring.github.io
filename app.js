import { PublisherClient } from './publisher-client.js';
import { marked } from './assets/marked.js';
import { validateContent, importChatGPT } from './content.js';
const $ = s => document.querySelector(s);
const main = $('#main');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const url = s => { try { const u = new URL(s); return ['https:', 'http:'].includes(u.protocol) ? esc(u.href) : ''; } catch { return ''; } };
const external = (href, label) => url(href) ? `<a href="${url(href)}" target="_blank" rel="noopener noreferrer">${esc(label)} ↗</a>` : '';
const tags = list => `<div class="tags">${(list || []).map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>`;
let data, draft = null, activeTag = '全部', search = '', draftDirty = false;
let timer;
let draftBase = null;
const publisher = new PublisherClient();
publisher.onChange = () => renderPublishControls();
function toast(text) { $('#toast').textContent = text; $('#toast').classList.add('show'); clearTimeout(timer); timer = setTimeout(() => $('#toast').classList.remove('show'), 4500); }
function renderMarkdown(text) {
  // Remote images are deliberately links: previewing imports must not send data to third parties.
  const safe = DOMPurify.sanitize(marked.parse(text, {gfm:true}), {USE_PROFILES:{html:true}, FORBID_TAGS:['style','input','form','button','iframe','video','audio','source'], FORBID_ATTR:['style','id','name','srcset']});
  const template = document.createElement('template'); template.innerHTML = safe;
  template.content.querySelectorAll('img').forEach(img => {
    const a = document.createElement('a'); const src = img.getAttribute('src');
    if (url(src)) { a.href = src; a.target = '_blank'; a.rel = 'noopener noreferrer'; }
    a.textContent = `[图片：${img.alt || '查看原图'}]`; img.replaceWith(a);
  });
  template.content.querySelectorAll('a').forEach(a => { const href = a.getAttribute('href'); if (!url(href)) a.removeAttribute('href'); else {a.target = '_blank'; a.rel = 'noopener noreferrer';} });
  return template.innerHTML;
}
const art = () => `<div class="art" aria-hidden="true"><span class="art-corner">↗</span><span class="art-type">c.</span><span class="art-caption">CODEFIRING / PERSONAL SPACE</span></div>`;
const empty = (title, desc, link = '#studio', label = '整理第一篇对话 ↗') => `<div class="empty"><div><h3>${esc(title)}</h3><p>${esc(desc)}</p></div><a href="${link}">${esc(label)}</a></div>`;
function projectCards(projects) { return `<div class="grid">${projects.map((p,i) => `<article class="project"><span class="project-number">${String(i+1).padStart(2,'0')}</span>${tags(p.tags)}<h3>${esc(p.name)}</h3><p>${esc(p.description)}</p><div class="project-links">${external(p.url,'项目仓库')}${external(p.demo,'在线体验')}</div></article>`).join('')}</div>`; }
function conversationRows(list) { return `<div class="conversation-list">${list.map(c => `<a class="conversation-row" href="#conversation/${encodeURIComponent(c.id)}"><time datetime="${esc(c.date)}">${esc(c.date)}</time><div><h3>${esc(c.title)}</h3><p>${esc(c.summary)}</p>${tags(c.tags)}</div><span class="arrow" aria-hidden="true">↗</span></a>`).join('')}</div>`; }
function heading(title, desc, eyebrow='') {return `<div class="page-head">${eyebrow ? `<p class="eyebrow blue">${esc(eyebrow)}</p>` : ''}<h1>${esc(title)}</h1><p>${esc(desc)}</p></div>`;}
function home() {
  const cv = data.profile.cv || {};
  const section = (title, body) => `<section class="cv-section"><h2>${esc(title)}</h2><div class="cv-section-body">${body}</div></section>`;
  const entries = list => list.map(entry => `<article class="cv-entry"><div class="cv-entry-heading"><h3>${esc(entry.title)}</h3>${entry.period ? `<span class="cv-period">${esc(entry.period)}</span>` : ''}</div>${entry.context ? `<p class="cv-context">${esc(entry.context)}</p>` : ''}${entry.description ? `<p>${esc(entry.description)}</p>` : ''}${entry.highlights?.length ? `<ul class="cv-highlights">${entry.highlights.map(item => `<li>${esc(item)}</li>`).join('')}</ul>` : ''}${entry.url ? `<div class="cv-source">${external(entry.url, 'View repository')}</div>` : ''}</article>`).join('');
  document.title = `${cv.name || 'Codefiring'} — Curriculum Vitae`;
  main.innerHTML = `
    <article class="cv" lang="en" aria-label="Curriculum vitae">
      <header class="cv-header">
        <div><p class="cv-label">Curriculum Vitae</p><h1>${esc(cv.name || 'Codefiring')}</h1><p class="cv-headline">${esc(cv.headline || 'Security Research & Software Development')}</p></div>
        <div class="cv-actions"><button class="cv-print" id="download-cv-doc" type="button">Download editable DOC</button><button class="cv-print" id="print-cv" type="button">Print / Save PDF</button></div>
      </header>
      ${cv.summary ? section('Profile', `<p class="cv-summary">${esc(cv.summary)}</p>`) : ''}
      ${cv.experience?.length ? section('Experience', entries(cv.experience)) : ''}
      ${cv.education?.length ? section('Education', entries(cv.education)) : ''}
      ${cv.visiting?.length ? section('Visiting Study', entries(cv.visiting)) : ''}
      ${cv.work?.length ? section('Selected Research & Projects', entries(cv.work)) : ''}
      ${cv.skills?.length ? section('Technical Skills', `<dl class="cv-skills">${cv.skills.map(skill => `<div><dt>${esc(skill.title)}</dt><dd>${esc(skill.description)}</dd></div>`).join('')}</dl>`) : ''}
      ${cv.awards?.length ? section('Selected Honors', entries(cv.awards)) : ''}
      ${cv.certifications?.length ? section('Certifications', entries(cv.certifications)) : ''}
      ${cv.languages?.length ? section('Language Qualifications', entries(cv.languages)) : ''}
      ${cv.email || url(data.profile.github) ? section('Contact', `${cv.email ? `<div class="cv-contact"><span>Email</span><a href="mailto:${esc(encodeURIComponent(cv.email))}">${esc(cv.email)}</a></div>` : ''}${url(data.profile.github) ? `<div class="cv-contact"><span>GitHub</span>${external(data.profile.github, new URL(data.profile.github).hostname + new URL(data.profile.github).pathname)}</div>` : ''}`) : ''}
    </article>`;
  $('#print-cv').onclick = () => window.print();
  $('#download-cv-doc').onclick = () => downloadCVDoc(cv);
}
function downloadCVDoc(cv) {
  const escDoc = value => esc(value).replace(/\n/g, '<br>');
  const block = (title, items) => items?.length ? `<h2>${escDoc(title)}</h2>${items.map(item => `<div class="entry"><h3>${escDoc(item.title)}${item.period ? `<span>${escDoc(item.period)}</span>` : ''}</h3>${item.context ? `<i>${escDoc(item.context)}</i>` : ''}${item.description ? `<p>${escDoc(item.description)}</p>` : ''}${item.highlights?.length ? `<ul>${item.highlights.map(x => `<li>${escDoc(x)}</li>`).join('')}</ul>` : ''}${item.url ? `<p>${escDoc(item.url)}</p>` : ''}</div>`).join('')}` : '';
  const skills = cv.skills?.length ? `<h2>Technical Skills</h2><ul>${cv.skills.map(x => `<li><b>${escDoc(x.title)}:</b> ${escDoc(x.description)}</li>`).join('')}</ul>` : '';
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;color:#17191e;max-width:760px;margin:42px auto;line-height:1.5}h1{font-size:30pt;margin:0 0 4px}h2{font-size:12pt;color:#002fa7;border-bottom:1px solid #ccd1dc;padding-bottom:5px;margin:24px 0 10px}h3{font-size:11pt;margin:0}h3 span{float:right;font-weight:normal;font-size:9pt;color:#6b707b}.subtitle{color:#596273;font-size:12pt;margin-bottom:24px}.summary{font-size:11pt}.entry{margin:0 0 16px}.entry i{font-size:9pt;color:#596273}.entry p{margin:5px 0;font-size:10pt}.entry ul{margin:6px 0;padding-left:22px;font-size:10pt}a{color:#002fa7}</style></head><body><h1>${escDoc(cv.name || 'Codefiring')}</h1><div class="subtitle">${escDoc(cv.headline || '')}</div><h2>Profile</h2><p class="summary">${escDoc(cv.summary || '')}</p>${block('Experience',cv.experience)}${block('Education',cv.education)}${block('Visiting Study',cv.visiting)}${block('Selected Research & Projects',cv.work)}${skills}${block('Selected Honors',cv.awards)}${block('Certifications',cv.certifications)}${block('Language Qualifications',cv.languages)}<h2>Contact</h2><p>Email: ${escDoc(cv.email || '')}<br>GitHub: ${escDoc(data.profile.github || '')}</p></body></html>`;
  download(`${cv.name || 'Codefiring'}-CV.doc`, html, 'application/msword;charset=utf-8');
}
function setPageLanguage(isCV) {
  document.documentElement.lang = isCV ? 'en' : 'zh-CN';
  document.body.classList.toggle('cv-page', isCV);
  document.querySelectorAll('[data-name]').forEach(node => node.textContent = isCV ? (data.profile.cv?.name || 'Codefiring') : data.profile.name);
  const labels = isCV ? ['CV', 'Projects', 'Conversations', 'About'] : ['首页', '项目', '对话', '关于'];
  document.querySelectorAll('[data-nav]').forEach((link, index) => link.textContent = labels[index]);
  $('.site-header nav').setAttribute('aria-label', isCV ? 'Main navigation' : '主导航');
  $('.site-header .brand').setAttribute('aria-label', isCV ? 'CV home' : '首页');
  $('.header-action').innerHTML = isCV ? 'Edit conversations' : '整理对话 <span aria-hidden="true">↗</span>';
  $('.skip').textContent = isCV ? 'Skip to content' : '跳转到正文';
  $('footer p').textContent = isCV ? 'Security Research & Software Development' : '保持好奇，把想法变成作品。';
}
function sortedConversations(){ return [...data.conversations].sort((a,b)=>b.date.localeCompare(a.date)); }
function conversations() {
 main.innerHTML = `${heading('与 AI 的对话','问题值得认真问，答案值得好好留存。这里收录我整理并分享的 ChatGPT 对话。','对话档案')}<div class="toolbar"><input class="search" type="search" id="search" aria-label="搜索对话" placeholder="搜索标题、内容或标签…" value="${esc(search)}"><a class="button secondary" href="#studio">整理对话 ↗</a></div><div class="filters" aria-label="按标签筛选">${['全部',...new Set(data.conversations.flatMap(c=>c.tags))].map(t=>`<button class="chip ${activeTag===t?'active':''}" data-tag="${esc(t)}" aria-pressed="${activeTag===t}">${esc(t)}</button>`).join('')}</div><p class="count" id="result-count" role="status"></p><div id="results"></div>`;
 function results() { const list=sortedConversations().filter(c=>(activeTag==='全部'||c.tags.includes(activeTag))&&`${c.title} ${c.summary} ${c.markdown} ${c.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())); $('#result-count').textContent=`${list.length} 篇对话`; $('#results').innerHTML=list.length?conversationRows(list):empty(data.conversations.length?'没有找到匹配的对话':'还没有公开的对话',data.conversations.length?'试试其他关键词或标签。':'导入后可以先预览，选择想分享的内容再发布。'); }
 $('#search').addEventListener('input',e=>{ search=e.target.value; results(); });
 document.querySelectorAll('[data-tag]').forEach(b=>b.onclick=()=>{activeTag=b.dataset.tag;conversations();}); results();
}
async function copyText(text) {
 try { await navigator.clipboard.writeText(text); toast('已复制'); return; } catch {}
 const input=document.createElement('textarea'); input.value=text; input.style.cssText='position:fixed;top:0;left:0;width:1px;height:1px;opacity:0'; document.body.append(input); input.select(); const ok=document.execCommand('copy'); input.remove(); if(ok) toast('已复制纯文本'); else toast('浏览器限制了剪贴板，请选择正文手动复制或下载 Markdown。');
}
async function copyRich(title, markdown) {
 const html=`<h1>${esc(title)}</h1>${renderMarkdown(markdown)}`;
 const node=document.createElement('div'); node.innerHTML=html;
 try { await navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([html],{type:'text/html'}),'text/plain':new Blob([node.textContent],{type:'text/plain'})})]); toast('已带格式复制，可粘贴到 Confluence 编辑器'); }
 catch { toast('浏览器不允许带格式复制，请使用“选择正文”后手动复制。'); }
}
function download(name,text,type='text/markdown;charset=utf-8') { const link=document.createElement('a'); const object=URL.createObjectURL(new Blob([text],{type}));link.href=object;link.download=name.replace(/[\\/:*?"<>|]/g,'-');link.click();setTimeout(()=>URL.revokeObjectURL(object),1000); }
function addCodeCopy(root) { root.querySelectorAll('pre').forEach(pre=>{ const text=pre.textContent; const button=document.createElement('button');button.className='code-copy';button.textContent='复制代码';button.onclick=()=>copyText(text);pre.prepend(button); }); }
function selectBody(root) { const range=document.createRange();range.selectNodeContents(root);const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);toast('正文已选中，请按 Ctrl+C 或 ⌘C 复制'); }
function reader(id) {
 const c=data.conversations.find(x=>x.id===id);
 if(!c) { main.innerHTML=heading('没有找到这篇对话','它可能尚未发布，或链接已变更。')+'<a class="button" href="#conversations">返回对话列表</a>';return; }
 document.title=`${c.title} — ${data.profile.name}`;
 main.innerHTML=`<div class="reader"><a class="back" href="#conversations">← 返回对话列表</a>${heading(c.title,c.summary,c.date)}${tags(c.tags)}<div class="reader-tools"><button class="button" id="copy-rich">复制到 Confluence</button><button class="button secondary" id="copy-md">复制 Markdown</button><button class="button secondary" id="download-md">下载 Markdown</button><button class="button secondary" id="select-body">选择正文</button><button class="button secondary" id="copy-link">复制链接</button></div><p class="help">“复制到 Confluence”提供带格式的内容；粘贴效果取决于编辑器版本。也可选择正文手动复制。</p><article id="article" class="prose"><h1>${esc(c.title)}</h1>${renderMarkdown(c.markdown)}</article></div>`;
 $('#copy-rich').onclick=()=>copyRich(c.title,c.markdown);$('#copy-md').onclick=()=>copyText(`# ${c.title}\n\n${c.markdown}`);$('#download-md').onclick=()=>download(`${c.title}.md`,`# ${c.title}\n\n${c.markdown}`);$('#select-body').onclick=()=>selectBody($('#article'));$('#copy-link').onclick=()=>copyText(location.href);addCodeCopy($('#article'));
}
function renderPublishControls() {
  const controls = $('#publish-controls'); if (!controls) return;
  controls.innerHTML = `<section class="publisher-auth"><div><strong>${publisher.authenticated ? `管理员：${esc(publisher.loginName)}` : '管理员登录'}</strong><p class="help">对话直接保存在服务器，保存后立即公开显示。</p></div>${publisher.authenticated ? `<button type="button" class="button secondary" id="logout" ${publisher.busy?'disabled':''}>退出登录</button>` : `<form id="login-form" class="login-form"><label>用户名<input id="admin-username" autocomplete="username" value="admin" required></label><label>密码<input id="admin-password" type="password" autocomplete="current-password" required maxlength="256"></label><button class="button" type="submit" ${publisher.busy?'disabled':''}>${publisher.busy?'处理中…':'登录'}</button></form>`}</section>${publisher.error ? `<p class="error" role="alert">${esc(publisher.error)}</p>` : ''}${publisher.saved ? `<div class="publish-result" role="status"><strong>已保存，公开页面已更新</strong><div class="actions"><a href="#conversation/${encodeURIComponent(publisher.saved.id)}">打开对话</a></div></div>` : ''}${publisher.authenticated ? `<details class="account-settings"><summary>账号与备份</summary><form id="password-form"><label class="field">当前密码<input id="current-password" type="password" autocomplete="current-password" required maxlength="256"></label><label class="field">新密码（至少 12 个字符）<input id="new-password" type="password" autocomplete="new-password" required minlength="12" maxlength="256"></label><button class="button secondary" type="submit" ${publisher.busy?'disabled':''}>修改密码</button></form><button id="export-conversations" class="button secondary" type="button">下载全部对话备份</button></details>` : ''}`;
  if ($('#login-form')) $('#login-form').onsubmit = async e => {
    e.preventDefault(); const username=$('#admin-username').value; const password=$('#admin-password').value;
    try { await publisher.login(username,password); data.conversations=await publisher.list();renderExistingConversations();toast('已登录'); }
    catch(error){toast(error.message);}
  };
  if ($('#logout')) $('#logout').onclick=async()=>{try{await publisher.logout();toast('已退出登录');}catch(error){toast(error.message);}};
  if ($('#password-form')) $('#password-form').onsubmit=async e=>{
    e.preventDefault();const current=$('#current-password').value,next=$('#new-password').value;
    try{await publisher.changePassword(current,next);toast('密码已修改，请使用新密码登录');}catch(error){toast(error.message);}
  };
  if ($('#export-conversations')) $('#export-conversations').onclick=async()=>{try{download('conversations-backup.json',JSON.stringify(await publisher.export(),null,2),'application/json');}catch(error){toast(error.message);}};
  const submit=$('#publish-submit');if(submit){submit.disabled=!publisher.authenticated||publisher.busy;submit.textContent=publisher.busy?'正在保存…':'保存并公开';}
  const remove=$('#delete-conversation');if(remove)remove.disabled=!publisher.authenticated||publisher.busy||!draftBase;
}
function renderExistingConversations() {
  if(!$('#existing'))return;
  $('#existing').innerHTML=`<option value="">新建对话</option>${data.conversations.map(c=>`<option value="${esc(c.id)}" ${c.id===draft?.id?'selected':''}>${esc(c.title)}</option>`).join('')}`;
}
function studio() {
 if(!draft) draft={id:crypto.randomUUID(),title:'',summary:'',date:new Date().toISOString().slice(0,10),tags:[],markdown:''};
 main.innerHTML=`${heading('把对话，整理成知识。','粘贴 Markdown、纯文本，或导入 ChatGPT 导出文件。编辑、预览，再选择你想分享的部分。','对话整理')}<div class="studio-note">导入后先在本地预览，点击“保存并公开”才上传。发布的对话可公开访问。未发布的草稿仅保留在当前标签页，刷新前请下载保存。</div><div id="publish-controls"></div><div class="studio-grid"><section class="panel"><h2>01 / 编辑对话</h2><label class="field">导入文件<input type="file" id="import" accept=".md,.markdown,.txt,.json"></label><p class="help">支持 .md / .txt 和 conversations.json（最大 50 MB）。JSON 导入当前分支的可见文本，不包含附件。</p><div id="import-choice"></div><p id="import-error" class="error" role="alert"></p><form id="editor"><label class="field">标题<input id="title" maxlength="160" required value="${esc(draft.title)}" placeholder="为这次对话起一个名字"></label><label class="field">一句话摘要<input id="summary" maxlength="300" value="${esc(draft.summary)}" placeholder="这次对话解决了什么问题？"></label><label class="field">日期<input id="date" type="date" required value="${esc(draft.date)}"></label><label class="field">标签<input id="tags" value="${esc(draft.tags.join(', '))}" placeholder="安全研究, 开发实践"></label><label class="field">正文 · Markdown<textarea id="markdown" required placeholder="在这里粘贴对话内容…">${esc(draft.markdown)}</textarea></label><div class="actions"><button class="button" type="submit" id="publish-submit">保存并公开</button><button class="button secondary" type="button" id="save-draft">下载 Markdown</button></div></form><div class="studio-bottom"><label class="field">继续编辑已有对话<select id="existing"><option value="">新建对话</option>${data.conversations.map(c=>`<option value="${esc(c.id)}" ${c.id===draft.id?'selected':''}>${esc(c.title)}</option>`).join('')}</select></label><div class="actions"><button class="button secondary" id="new-draft">新建空白对话</button><button class="button secondary" id="delete-conversation" type="button">删除此对话</button></div><div id="delete-confirmation"></div></div></section><section class="panel"><div class="section-heading"><h2>02 / 阅读预览</h2><span class="count">实时更新</span></div><div class="actions"><button class="button secondary" id="preview-copy">复制到 Confluence</button><button class="button secondary" id="preview-select">选择正文</button></div><p class="help">也可以直接从这里复制，无需先公开发布。</p><article class="prose preview" id="preview"></article></section></div>`;
 function sync() {draft={...draft,title:$('#title').value,summary:$('#summary').value,date:$('#date').value,tags:$('#tags').value.split(/[,，]/).map(x=>x.trim()).filter(Boolean),markdown:$('#markdown').value};draftDirty=true;preview();}
 function preview() {$('#preview').innerHTML=draft.title||draft.markdown?`<h1>${esc(draft.title)}</h1>${renderMarkdown(draft.markdown)}`:'';}
 $('#editor').addEventListener('input',sync);preview();
 $('#preview-copy').onclick=()=>draft.markdown?copyRich(draft.title,draft.markdown):toast('请先输入正文');$('#preview-select').onclick=()=>selectBody($('#preview'));
 $('#save-draft').onclick=()=>{if(!draft.markdown.trim())return toast('请先输入正文');download(`${draft.title||'对话'}.md`,`# ${draft.title}\n\n${draft.markdown}`);draftDirty=false;};
 $('#editor').onsubmit = async e => {
   e.preventDefault(); sync(); if (!draft.title.trim() || !draft.markdown.trim()) return toast('请填写标题和正文');
   const submitted = structuredClone({...draft, title:draft.title.trim()});
   try {
     const result = await publisher.publish(submitted, draftBase);
     if (draft?.id === submitted.id) { draftBase = structuredClone(result.conversation); if (JSON.stringify({...draft,title:draft.title.trim()}) === JSON.stringify(submitted)) draftDirty = false; }
     data.conversations=[result.conversation,...data.conversations.filter(c=>c.id!==result.conversation.id)];
     toast('已保存，公开页面已更新');
     if ($('#existing')) renderExistingConversations();
   } catch(error) { toast(error.message); }
 };
 $('#delete-conversation').onclick=()=>{
   if(!draftBase)return;
   $('#delete-confirmation').innerHTML='<p class="error">确认删除这篇公开对话？当前未保存的修改也将丢弃。</p><div class="actions"><button id="confirm-delete" class="button" type="button">确认删除</button><button id="cancel-delete" class="button secondary" type="button">取消</button></div>';
   $('#cancel-delete').onclick=()=>$('#delete-confirmation').replaceChildren();
   $('#confirm-delete').onclick=async()=>{
     const target=structuredClone(draftBase);$('#confirm-delete').disabled=true;
     try{await publisher.remove(target);data.conversations=data.conversations.filter(c=>c.id!==target.id);if(draft?.id===target.id){draft=null;draftBase=null;draftDirty=false;publisher.saved=null;studio();}else{renderExistingConversations();renderPublishControls();}toast('已删除对话');}
     catch(error){toast(error.message);if($('#confirm-delete'))$('#confirm-delete').disabled=false;}
   };
 };
 renderExistingConversations(); renderPublishControls();
 const canReplace=()=>!draftDirty||window.confirm('替换当前草稿？未下载的修改将丢失。');
 $('#new-draft').onclick=()=>{if(canReplace()){draft=null;draftBase=null;draftDirty=false;publisher.saved=null;studio();}};
 $('#existing').onchange=e=>{if(!canReplace()) {e.target.value=data.conversations.some(c=>c.id===draft.id)?draft.id:'';return;}const c=data.conversations.find(c=>c.id===e.target.value);draft=c?structuredClone(c):null;draftBase=c?structuredClone(c):null;draftDirty=false;publisher.saved=null;studio();};
 $('#import').onchange=async e=>{
 const file=e.target.files[0];if(!file)return;if(!canReplace()){e.target.value='';return;}$('#import-error').textContent='';$('#import-choice').innerHTML='';
 try {if(file.size>50*1024*1024)throw new Error('文件超过 50 MB，请先拆分文件。');const text=await file.text();if(file.name.toLowerCase().endsWith('.json')) {
 const imported=importChatGPT(JSON.parse(text));$('#import-choice').innerHTML=`<label class="field">选择要整理的对话<select id="import-select"><option value="">请选择（共 ${imported.length} 篇）</option>${imported.map((c,i)=>`<option value="${i}">${esc(c.title)}</option>`).join('')}</select></label>`;
 $('#import-select').onchange=e=>{if(e.target.value==='')return;draftBase=null;draft={id:crypto.randomUUID(),summary:'',tags:[],...imported[Number(e.target.value)]};draftDirty=true;studio();};
 }else if(/\.(md|markdown|txt)$/i.test(file.name)){draftBase=null;draft={id:crypto.randomUUID(),title:file.name.replace(/\.[^.]+$/,''),summary:'',date:new Date().toISOString().slice(0,10),tags:[],markdown:text};draftDirty=true;studio();}else throw new Error('请使用 Markdown、TXT 或 ChatGPT JSON 文件。');
 }catch(error){$('#import-error').textContent=error instanceof SyntaxError?'JSON 格式有误，请重新选择 ChatGPT 导出文件。':error.message;}finally{const input=$('#import');if(input)input.value='';}
 };
}
let routeSequence=0;
async function route() {
 const hash=location.hash.slice(1)||'home';const [page,...rest]=hash.split('/');
 setPageLanguage(page === 'home');
 document.title=`${data.profile.name} — 安全研究与开发实践`;
 const sequence=++routeSequence;
 if (['conversations','conversation','studio'].includes(page)) {
   main.innerHTML='<p class="loading">正在读取对话…</p>';
   try { const conversations=await publisher.list();if(sequence!==routeSequence)return;data.conversations=conversations; }
   catch(error){
     if(sequence!==routeSequence)return;
     if(page==='studio'){data.conversations=[];publisher.error=error.message;}
     else{main.innerHTML=heading('暂时无法读取对话',error.message)+'<button class="button" id="retry-conversations">重试</button>';$('#retry-conversations').onclick=route;return;}
   }
 }

 document.querySelectorAll('[data-nav]').forEach(a=>{const active=a.dataset.nav===(page==='conversation'?'conversations':page);a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
 if(page==='home')home();else if(page==='projects'){main.innerHTML=heading('项目与实践','从问题出发，用代码验证想法。这里展示我的安全相关研究与开发项目。','项目目录')+(data.projects.length?projectCards(data.projects):empty('项目正在整理中','稍后回来看看。','#about','了解我 ↗'));}
 else if(page==='conversations')conversations();else if(page==='conversation'){try{reader(decodeURIComponent(rest.join('/')));}catch{main.innerHTML=heading('链接格式有误','请返回对话列表重新打开。');}}
 else if(page==='about')main.innerHTML=`${heading('你好，我是'+data.profile.name+'。','安全研究与开发实践','关于我')}<div class="about-layout"><div><p class="about-copy">${esc(data.profile.about)}</p><p class="about-copy">这个空间用来展示项目，也保存与 ChatGPT 的讨论。从一个问题开始，把思考整理成下一次工作中能用到的知识。</p><div class="project-links">${external(data.profile.github,'在 GitHub 找到我')}</div></div>${art()}</div>`;
 else if(page==='studio')studio();else main.innerHTML=heading('这个页面不存在','从首页开始，继续探索。')+'<a class="button" href="#home">返回首页</a>';
 window.scrollTo(0,0);
}
window.addEventListener('beforeunload',e=>{if(draftDirty){e.preventDefault();e.returnValue='';}});
try {const response=await fetch('./data/content.json');if(!response.ok)throw new Error('HTTP '+response.status);data=validateContent(await response.json());document.querySelectorAll('[data-name]').forEach(n=>n.textContent=data.profile.name);if(url(data.profile.github))$('#footer-github').href=data.profile.github;route();window.addEventListener('hashchange',route);} catch(error){main.innerHTML=`${heading('内容暂时无法加载','请刷新重试；如果持续出现，请检查 data/content.json。')}<p class="error">${esc(error.message)}</p>`;}
