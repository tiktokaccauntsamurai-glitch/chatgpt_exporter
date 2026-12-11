import {connect, listChats} from '../src/io/bridge.js';
const $ = id => document.getElementById(id);
const [active] = await browser.tabs.query({active:true,currentWindow:true});
const en = (await browser.storage.local.get('lang')).lang === 'EN';
if (en) { $('current').textContent='Export this chat'; $('full').textContent='Full export'; }
function openPage(id) {
  const url = new URL(browser.runtime.getURL('export/export.html'));
  if (active) url.searchParams.set('tab', active.id);
  if (id) url.searchParams.set('chat', id);
  return browser.tabs.create({url:url.href});
}
const current = active?.url?.match(/^https:\/\/chatgpt\.com\/(?:[^?#]*\/)?c\/([\w-]+)/)?.[1];
$('current').disabled = !current;
$('current').onclick = () => openPage(current);
$('full').onclick = () => openPage();
try {
  const {request} = await connect(active?.id);
  const recent = await listChats(request,false,null,5);
  $('message').textContent = en ? 'Recent chats' : 'Последние чаты';
  for (const chat of recent) {
    const b = document.createElement('button');
    b.textContent = chat.title || chat.id;
    b.onclick = () => openPage(chat.id);
    $('recent').append(b);
  }
} catch (error) { $('message').textContent = error.message; }
