import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import {createRequire} from 'node:module';
import {mdToPdfDoc} from '../src/core/render-pdf.js';
import {attachments,canvasFiles} from '../src/core/artifacts.js';
import {projectEntries} from '../src/core/projects.js';

async function bundle(name) {
  const script=await fs.readFile(new URL('../vendor/'+name,import.meta.url),'utf8');
  const mod={exports:{}};
  vm.runInThisContext('(function(module,exports,require){'+script+'\n})')(mod,mod.exports,createRequire(import.meta.url));
  return mod.exports;
}

test('bundled fonts, Markdown to PDF, compressed archive round-trip',async()=>{
  const pdfMake=await bundle('pdfmake.min.js');
  const fonts={pdfMake};
  vm.runInNewContext(await fs.readFile('vendor/vfs_fonts.js','utf8'),fonts);
  const md='# Проверка\n\n| A | B |\n|---|---|\n| один | два |';
  const pdf=await new Promise(r=>pdfMake.createPdf(mdToPdfDoc(md,'Пример')).getBuffer(r));
  const JSZip=await bundle('jszip.min.js');
  const zip=new JSZip();
  zip.file('чаты/chat.md',md); zip.file('чаты/chat.pdf',pdf);
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  const read=await JSZip.loadAsync(bytes,{checkCRC32:true});
  assert.equal(await read.file('чаты/chat.md').async('string'),md);
  assert.match((await read.file('чаты/chat.pdf').async('nodebuffer')).subarray(0,8).toString(),/^%PDF-/);
});

test('attachment deduplication and canvas creation and update records',()=>{
  const chat={mapping:{a:{message:{metadata:{attachments:[{id:'file-123',name:'image.png'}]},content:{parts:[{asset_pointer:'file-service://file-123'}]}}},b:{message:{recipient:'canmore.create_textdoc',content:{text:JSON.stringify({name:'Script',type:'code/python',content:'print(1)'})}}},c:{message:{recipient:'canmore.update_textdoc',content:{text:'{"updates":[]}'}}}}};
  assert.deepEqual(attachments(chat),[{id:'file-123',name:'image.png'}]);
  assert.deepEqual(canvasFiles(chat).map(f=>f.path),['canvas/Script.py','canvas/update_textdoc.json']);
});

test('content script routes same-origin reads and rejects unknown senders',async()=>{
  let listener; const paths=[];
  const scope={browser:{runtime:{id:'local',onMessage:{addListener:fn=>{listener=fn;}}}},AbortSignal,URL,location:{origin:'https://chatgpt.com'},fetch:async(url,opts)=>{
    paths.push(url);
    if(url.endsWith('/session')) return {ok:true,json:async()=>({accessToken:'fixture'})};
    assert.equal(opts.headers.Authorization,'Bearer fixture');
    return {ok:true,json:async()=>({items:[]})};
  }};
  vm.runInNewContext(await fs.readFile('content/api-client.js','utf8'),scope);
  const msg={app:'chatgpt-export',op:'list',offset:0};
  assert.equal(listener(msg,{id:'external'}),undefined);
  await listener(msg,{id:'local'});
  assert.deepEqual(paths,['/api/auth/session','/backend-api/conversations?order=updated&limit=50&offset=0&is_archived=false']);
  await assert.rejects(listener({...msg,op:'chat',id:'../test'},{id:'local'}));
});

test('project instructions and lazy knowledge downloads',async()=>{
  const calls = [];
  const file = {id:'file-123',name:'guide.pdf'};
  const entries = projectEntries({gizmo:{instructions:'work',files:[file]},files:[file]},id=>{calls.push(id);return 'bytes';});
  assert.deepEqual(entries.map(f=>f.name),['project.json','INSTRUCTIONS.md','knowledge/guide.pdf']);
  assert.equal(await entries[1].blob(),'work');
  assert.deepEqual(calls,[]);
  assert.equal(await entries[2].blob(),'bytes');
  assert.deepEqual(calls,['file-123']);
});
