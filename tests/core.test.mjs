import test from 'node:test';
import assert from 'node:assert/strict';
import {markdown,codeFiles,archivePath} from '../src/core/conversations.js';
import {readArchive,readCodex} from '../src/core/import.js';
import {listChats} from '../src/io/bridge.js';
import {fitAll} from '../src/core/filenames.js';
import {mdToPdfDoc} from '../src/core/render-pdf.js';
const node = (parent,role,text) => ({parent,message:{author:{role},content:{parts:[text]}}});
const chat = {id:'1',title:'Пример',mapping:{a:node(null,'user','Начало'),b:node('a','assistant','old'),c:node('a','tool','service'),d:node('c','assistant','~~~python\nprint(1)\n~~~')},current_node:'d'};
test('active branch, roles, fenced code and PDF Cyrillic',() => {
  const md = markdown(chat);
  assert.match(md,/Начало/); assert.doesNotMatch(md,/old|service/); assert.match(markdown(chat,{tools:true}),/service/);
  assert.deepEqual(codeFiles(md),[{path:'code-1.py',data:'print(1)\n'}]);
  assert.equal(mdToPdfDoc(md,'Пример').info.title,'Пример');
});
test('partitioned official archive and lazy binary attachments',async () => {
  const extra = {name:'file.png',text:() => assert.fail()};
  const data = await readArchive([{name:'data/conversations-001.json',text:async()=>JSON.stringify([chat])},extra]);
  assert.equal(data.chats[0].id,'1'); assert.equal(data.extras[0],extra);
});
test('Codex folder reads only known session paths',async () => {
  const row = {type:'response_item',payload:{type:'message',role:'user',content:[{text:'hello'}]}};
  const items = ['sessions/2026/01/01/rollout-x.jsonl','auth.json','settings.json','skills/foo/SKILL.md'].map(name=>({name:name.split('/').pop(),webkitRelativePath:'.codex/'+name,text:()=>name.startsWith('sessions/') ? JSON.stringify(row) : assert.fail()}));
  const result = await readCodex(items);
  assert.equal(result.chats.length,1); assert.match(markdown(result.chats[0]),/hello/);
  assert.deepEqual(result.extras.map(e=>e.name),['sessions/2026/01/01/rollout-x.jsonl','skills/foo/SKILL.md']);
});
test('pagination includes later pages and rejects loops',async()=>{
  const results = await listChats(async(_, {offset})=>({items:offset === 0 ? [{id:'a'}] : [{id:'b'}],total:2}),false);
  assert.equal(results.length,2);
  await assert.rejects(listChats(async()=>({items:[{id:'a'}]}),false),/страницу/);
});
test('safe paths remain unique after truncation',()=>{
  const paths = new Set();
  assert.equal(archivePath('../a/NUL.txt',paths),'a/_NUL.txt');
  const files = fitAll([{path:'a'.repeat(220)+'.md'},{path:'a'.repeat(220)+'.md'}],60,60);
  assert.notEqual(files[0].path,files[1].path); assert.ok(files.every(f=>f.path.length<=60));
});
