import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {importChatGPT,validateContent,mergeConversation} from '../content.js';
const msg=(role,text,extra={})=>({author:{role},content:{parts:[text]},...extra});
test('imports only selected branch, user-visible messages, no system or reasoning',()=>{
 const imported=importChatGPT([{title:'分支',create_time:1700000000,current_node:'c',mapping:{root:{parent:null,message:msg('system','system')},a:{parent:'root',message:msg('user','问题')},old:{parent:'a',message:msg('assistant','旧回答')},b:{parent:'a',message:msg('assistant','private',{channel:'analysis'})},c:{parent:'b',message:msg('assistant','答案',{channel:'final'})}}}]);
 assert.match(imported[0].markdown,/问题/);assert.match(imported[0].markdown,/答案/);assert.doesNotMatch(imported[0].markdown,/system|private|旧回答/);
});
test('malformed imports fail clearly; cycles terminate',()=>{assert.throws(()=>importChatGPT({}),/conversations/);assert.throws(()=>importChatGPT([]),/没有找到/);assert.equal(importChatGPT({current_node:'x',mapping:{x:{parent:'x',message:msg('user','hi')}}}).length,1);});
test('current content valid; merge preserves projects and updates by id',()=>{const base=validateContent(JSON.parse(readFileSync('data/content.json')));const c={id:'a',title:'A',summary:'',tags:[],date:'2026-01-01',markdown:'first'};const updated=mergeConversation(mergeConversation(base,c),{...c,markdown:'second'});assert.equal(updated.conversations.length,1);assert.equal(updated.conversations[0].markdown,'second');assert.deepEqual(updated.projects,base.projects);assert.equal(base.conversations.length,0);assert.throws(()=>validateContent({...base,conversations:[c,c]}),/重复/);});
