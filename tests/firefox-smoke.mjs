// Run with Node 20+ and a local Firefox binary. Uses a fresh, disposable profile.
import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const folder = await fs.mkdtemp(path.join(os.tmpdir(),'chat-export-smoke-'));
const profile = path.join(folder,'profile');
await fs.mkdir(profile);
const server = net.createServer();
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const port = server.address().port;
await new Promise(r=>server.close(r));
const uuid = '3b54705a-321f-46a5-98cd-5271bb70a275';
const prefs = {'marionette.port':port,'extensions.webextensions.uuids':JSON.stringify({'chatgpt-exporter@tiktokaccauntsamurai-glitch.github.io':uuid}),'browser.download.folderList':2,'browser.download.dir':folder,'browser.download.useDownloadDir':true,'browser.shell.checkDefaultBrowser':false};
await fs.writeFile(path.join(profile,'user.js'),Object.entries(prefs).map(([k,v])=>'user_pref('+JSON.stringify(k)+','+JSON.stringify(v)+');').join('\n'));
const exe = process.env.FIREFOX || (process.platform === 'win32' ? 'C:/Program Files/Mozilla Firefox/firefox.exe' : 'firefox');
const ff = spawn(exe,['-headless','-no-remote','-profile',profile,'--marionette','about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
ff.stderr.on('data',data=>process.stderr.write(data));
let sock;
try {
  for (let i=0;i<80;i++) {
    if (ff.exitCode != null) throw new Error('Firefox exited '+ff.exitCode);
    try {
      sock = await new Promise((ok,fail)=>{const s=net.connect(port,'127.0.0.1');s.once('connect',()=>ok(s));s.once('error',fail);});
      break;
    } catch { await delay(250); }
  }
  if (!sock) throw new Error('Firefox automation port unavailable');
  let buf = Buffer.alloc(0), seq = 0;
  const pending = new Map();
  sock.on('data',chunk=>{
    buf = Buffer.concat([buf,chunk]);
    for (;;) {
      const sep = buf.indexOf(58);
      if (sep<0) break;
      const len = Number(buf.subarray(0,sep).toString());
      if (buf.length<sep+1+len) break;
      const msg=JSON.parse(buf.subarray(sep+1,sep+1+len).toString());
      buf=buf.subarray(sep+1+len);
      if (!Array.isArray(msg)) continue;
      const [,id,error,result]=msg;
      pending.get(id)?.(error,result); pending.delete(id);
    }
  });
  const call = (name,args={})=>new Promise((resolve,reject)=>{
    const id=++seq, json=JSON.stringify([0,id,name,args]);
    const timeout=setTimeout(()=>reject(new Error(name+' timed out')),20000);
    pending.set(id,(e,r)=>{clearTimeout(timeout);e ? reject(new Error(name+' '+e.message)) : resolve(r);});
    sock.write(Buffer.byteLength(json)+':'+json);
  });
  await call('WebDriver:NewSession',{capabilities:{alwaysMatch:{}}});
  await call('Addon:Install',{path:path.resolve('manifest.json','..'),temporary:true});
  const tab = await call('WebDriver:NewWindow',{type:'tab'});
  await call('WebDriver:SwitchToWindow',{handle:tab.handle ?? tab.value?.handle});
  await call('WebDriver:Navigate',{url:'moz-extension://'+uuid+'/export/export.html'});
  const js=async script=>(await call('WebDriver:ExecuteScript',{script,args:[],newSandbox:true,sandbox:null})).value;
  assert.equal(await js('return document.title'),'ChatGPT Exporter');
  const input = (await call('WebDriver:FindElement',{using:'css selector',value:'#official'})).value;
  const sample = path.join(folder,'conversations.json');
  await fs.writeFile(sample,JSON.stringify([{id:'fixture',title:'Пример',mapping:{a:{message:{author:{role:'user'},content:{parts:['Привет']}}}},current_node:'a'}]));
  await call('WebDriver:ElementSendKeys',{id:Object.values(input)[0],text:sample});
  for (let i=0;i<50 && !(await js("return document.querySelectorAll('#rows label').length"));i++) await delay(100);
  assert.equal(await js("return document.querySelectorAll('#rows label').length"),1);
  await js("document.querySelector('#pdf').click(); document.querySelector('#save').click()");
  let bytes;
  for (let i=0;i<100 && !bytes;i++) {
    const dir=path.join(folder,'ChatGPTExport');
    const zip=(await fs.readdir(dir).catch(()=>[])).find(s=>s.endsWith('.zip'));
    if (zip) { const data=await fs.readFile(path.join(dir,zip)); if (data.includes(Buffer.from([80,75,5,6]))) bytes=data; }
    if (!bytes) await delay(200);
  }
  assert.ok(bytes,await js("return document.querySelector('#status').textContent"));
  const cjs=createRequire(import.meta.url);
  const scope={module:{exports:{}},exports:{},require:cjs,Buffer,setImmediate,setTimeout,Uint8Array,ArrayBuffer};
  vm.runInNewContext(await fs.readFile('vendor/jszip.min.js','utf8'),scope);
  const zip=await scope.module.exports.loadAsync(bytes);
  const names=Object.keys(zip.files);
  assert.match(await zip.file(names.find(n=>n.endsWith('chat.md'))).async('string'),/Привет/);
  const pdf=await zip.file(names.find(n=>n.endsWith('.pdf'))).async('nodebuffer');
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  console.log('Firefox passed: temporary installation, JSON import, Markdown and PDF in downloaded ZIP.');
  await call('Marionette:Quit',{flags:['eForceQuit']}).catch(()=>{});
} finally {
  sock?.destroy();
  ff.kill();
  if (ff.exitCode === null && ff.signalCode === null) await Promise.race([new Promise(r=>ff.once('exit',r)),delay(2000)]);
  await fs.rm(folder,{recursive:true,force:true,maxRetries:4,retryDelay:200}).catch(()=>{});
}
