import {connect, listChats} from '../src/io/bridge.js';
import {ensurePdf, ensureZip} from '../src/io/libs.js';
import {saveFiles, stamp} from '../src/io/save.js';
import {safeName, uniqueName, uniqueFile, fixExt} from '../src/core/filenames.js';
import {attachments, canvasFiles} from '../src/core/artifacts.js';
import {projectEntries} from '../src/core/projects.js';
import {attachmentBlob} from '../src/io/attachments.js';
import {saveBlob} from '../src/io/download.js';
import {markdown, codeFiles, archivePath} from '../src/core/conversations.js';
import {mdToPdfDoc, pdfBlob} from '../src/core/render-pdf.js';
import {readArchive, readCodex} from '../src/core/import.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const tabId = Number(params.get('tab'));
let chats = [], extras = [], chosen = new Set(), request, busy = false, online = false;
const en = () => $('lang').value === 'EN';
const tr = (ru,eng) => en() ? eng : ru;
const say = text => { $('status').textContent = text; };
const key = c => c.id || c.conversation_id;
function date(c) {
  const d = new Date(typeof c.create_time === 'number' ? c.create_time*1000 : c.create_time);
  return Number.isFinite(d.getTime()) ? [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-') : '';
}
function visible() {
  const q = $('search').value.toLowerCase(), from = $('from').value, to = $('to').value;
  return chats.filter(c => (c.title || key(c)).toLowerCase().includes(q) && (!from || date(c) >= from) && (!to || (date(c) && date(c) <= to)));
}
function selection() {
  const matches = visible();
  const selected = matches.filter(c => chosen.has(key(c))).length;
  $('count').textContent = tr('Выбрано','Selected') + ': ' + selected + ' / ' + matches.length + ' · ' + tr('Доп. файлов','Additional files') + ': ' + extras.length;
  $('all').checked = matches.length > 0 && selected === matches.length;
  $('all').indeterminate = selected > 0 && selected < matches.length;
}
function render() {
  const fragment = document.createDocumentFragment();
  for (const chat of visible()) {
    const label = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox'; box.checked = chosen.has(key(chat));
    box.onchange = () => { if (box.checked) chosen.add(key(chat)); else chosen.delete(key(chat)); selection(); };
    label.append(box, ' ', chat.title || key(chat), '  ', date(chat));
    fragment.append(label);
  }
  $('rows').replaceChildren(fragment); selection();
}
function load(data) {
  online = Boolean(data.online);
  chats = [...new Map(data.chats.filter(c => key(c)).map(c => [key(c), c])).values()];
  extras = data.extras || [];
  chosen = new Set(chats.map(key)); $('extra').checked = false;
  $('search').value = $('from').value = $('to').value = '';
  render(); say((data.warnings || []).join('\n') || tr('Источник загружен.','Source loaded.'));
}
async function run(fn) {
  if (busy) return;
  busy = true;
  const inputs = [...document.querySelectorAll('button,select,input')];
  inputs.forEach(el => {el.disabled = true;});
  say(tr('Загрузка…','Working…'));
  try { await fn(); } catch(error) { say(error.message); }
  finally { inputs.forEach(el => {el.disabled = false;}); busy = false; }
}
async function session() { const connection = await connect(tabId); request = connection.request; return connection; }
$('live').onclick = () => run(async () => {
  await session();
  const progress = n => say(tr('Получено','Loaded') + ': ' + n);
  const items = await listChats(request,false,progress);
  if ($('archived').checked) items.push(...await listChats(request,true,progress));
  load({chats:items,online:true});
});
const jsonEntry = (name, value) => ({name, blob:async () => JSON.stringify(value,null,2)});
$('memory').onclick = () => run(async () => {
  await session();
  load({chats:[],extras:[jsonEntry('memories.json',await request('memories'))]});
  $('extra').checked = true;
});
$('project').onclick = () => run(async () => {
  await session();
  const warnings = [], files = [], items = [], seen = new Set();
  const projectRequest = request;
  try { files.push(...projectEntries(await request('projectInfo'),id=>attachmentBlob(projectRequest,id))); }
  catch(e) { warnings.push(e.message); }
  let cursor;
  try {
    do {
      const page = await request('projectChats',{cursor});
      if (!Array.isArray(page.items)) throw new Error(tr('Неизвестный формат проекта','Unknown project format'));
      items.push(...page.items); cursor = page.cursor || page.next_cursor;
      if (!cursor || page.has_more === false) break;
      if (seen.has(cursor)) throw new Error(tr('Повтор страницы проекта','Repeated project page'));
      seen.add(cursor);
    } while (true);
  } catch(e) {warnings.push(e.message);}
  if (!items.length && !files.length && warnings.length) throw new Error(warnings.join('\n'));
  load({chats:items,extras:files,warnings,online:true}); $('extra').checked = true;
});
$('official').onchange = () => run(async () => {
  const file = $('official').files[0]; if (!file) return;
  $('official').value = '';
  if (/\.zip$/i.test(file.name)) {
    await ensureZip(); const zip = await JSZip.loadAsync(file);
    const entries = Object.values(zip.files).filter(f => !f.dir).map(f => ({name:f.name,text:() => f.async('string'),blob:() => f.async('blob')}));
    load(await readArchive(entries));
  } else {
    const raw = JSON.parse(await file.text());
    const rows = Array.isArray(raw) ? raw : raw.mapping ? [raw] : raw.conversations;
    if (!Array.isArray(rows) || rows.some(c => !c?.mapping || !key(c))) throw new Error(tr('Ожидается JSON с диалогами ChatGPT','Expected ChatGPT conversation JSON'));
    load({chats:rows});
  }
});
$('codex').onchange = () => run(async () => {
  const files = [...$('codex').files]; $('codex').value='';
  load(await readCodex(files));
});
for (const id of ['from','to','search']) $(id).oninput = render;
$('all').onchange = () => {
  for (const chat of visible()) { if ($('all').checked) chosen.add(key(chat)); else chosen.delete(key(chat)); }
  render();
};
$('diagnose').onclick = () => run(async () => {
  await session(); const page = await request('list',{offset:0});
  if (!Array.isArray(page.items)) throw new Error('Unknown response');
  say(tr('Подключение работает. Диалогов на первой странице','Connected. Conversations on first page') + ': ' + page.items.length);
});
$('report').onclick = () => run(async () => {
  await session();
  const report = {version:browser.runtime.getManifest().version,time:new Date().toISOString(),checks:{}};
  for (const [name,args] of [['list',{offset:0}],['memories',{}]]) {
    try {
      const result = await request(name,args);
      report.checks[name] = {ok:true,type:Array.isArray(result) ? 'array' : typeof result};
      if (name === 'list') report.checks[name].itemsArray = Array.isArray(result?.items);
    } catch(e) {report.checks[name] = {ok:false,status:Number(e.message.match(/HTTP (\d{3})/)?.[1]) || null};}
  }
  await saveBlob(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'ChatGPTExport/diagnostics-'+stamp()+'.json');
  say(tr('Отчёт передан в загрузки.','Diagnostic report sent to downloads.'));
});
async function save() {
  const items = visible().filter(c => chosen.has(key(c)));
  const files = [], failures = [], used = new Set(), index = [];
  if (items.length && !['md','pdf','code','raw','canvas'].some(id => $(id).checked) && !(online && $('attachments').checked)) throw new Error(tr('Выберите формат диалогов.','Select a conversation format.'));
  if ($('pdf').checked && items.length) await ensurePdf();
  for (const [i,item] of items.entries()) {
    say((i+1) + ' / ' + items.length);
    try {
      const chat = item.mapping ? item : await request('chat',{id:key(item)});
      if (!chat?.mapping) throw new Error(tr('Неизвестная структура диалога','Unknown conversation structure'));
      const title = chat.title || item.title || key(item);
      const dir = 'chats/' + uniqueName(used,safeName((date(chat) || 'undated') + ' ' + title,70,100));
      const md = markdown(chat,{tools:$('tools').checked,metadata:$('meta').checked});
      if ($('md').checked) files.push({path:dir+'/chat.md',data:md});
      if ($('raw').checked) files.push({path:dir+'/chat.json',data:JSON.stringify(chat,null,2)});
      if ($('code').checked) for (const f of codeFiles(md)) files.push({path:dir+'/'+f.path,data:f.data});
      if ($('canvas').checked) for (const f of canvasFiles(chat)) files.push({path:dir+'/'+f.path,data:f.data});
      if (online && $('attachments').checked) {
        const names = new Set();
        for (const file of attachments(chat)) {
          try {
            const blob = await attachmentBlob(request,file.id);
            files.push({path:dir+'/files/'+uniqueFile(names,fixExt(safeName(file.name,65,90),blob.type)),data:blob});
          } catch(e) {failures.push(file.name + ': ' + e.message);}
        }
      }
      if ($('pdf').checked) files.push({path:dir+'/chat.pdf',data:await pdfBlob(mdToPdfDoc(md,title))});
      index.push('- ' + title.replace(/[\r\n]/g,' ') + ' — ' + dir);
    } catch (e) { failures.push(key(item) + ': ' + e.message); }
  }
  if ($('extra').checked) {
    const usedPaths = new Set();
    for (const e of extras) {
      try { files.push({path:'source/'+archivePath(e.name,usedPaths),data:await e.blob()}); }
      catch(error) {failures.push(e.name + ': ' + error.message);}
    }
  }
  if (!files.length) throw new Error(failures.join('\n') || tr('Нет файлов для сохранения. Проверьте выбор и форматы.','No files to save. Check selection and formats.'));
  files.push({path:'index.md',data:['# ChatGPT Export',...index,...failures].join('\n\n')});
  const path = await saveFiles(files,{pack:$('pack').value,folder:safeName($('folder').value || 'ChatGPTExport',50,60),askWhere:$('ask').checked,stamp:stamp()}, p => say('ZIP '+ Math.floor(p)+'%'));
  say(tr('Передано в загрузки','Download requested') + ': '+path + (failures.length ? '\n'+ failures.join('\n') : ''));
}
$('save').onclick = () => run(save);
const settings = ['md','pdf','raw','code','meta','tools','canvas','attachments','archived','ask','pack','folder','lang'];
const prefs = await browser.storage.local.get(settings);
for (const id of settings) {
  const el = $(id), prop = el.type === 'checkbox' ? 'checked' : 'value';
  if (id in prefs) el[prop] = prefs[id];
  el.addEventListener('change',() => browser.storage.local.set({[id]:el[prop]}));
}
function language() {
  document.documentElement.lang = en() ? 'en' : 'ru';
  for (const el of document.querySelectorAll('[data-en]')) {
    el.dataset.ru ??= el.textContent;
    el.textContent = en() ? el.dataset.en : el.dataset.ru;
  }
  selection();
}
$('lang').addEventListener('change',language); language();
if (params.has('chat')) await run(async () => {
  await session();
  const id = params.get('chat');
  try { load({chats:[await request('chat',{id})],online:true}); }
  catch(e) {
    const chat = await request('rendered',{id});
    load({chats:[chat],warnings:[tr('Доступен только текст сообщений, загруженных на странице.','Only the messages rendered on the page are available.') + ' (' + e.message + ')']});
  }
});
