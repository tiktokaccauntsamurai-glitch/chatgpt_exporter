import {safeName, uniqueFile} from './filenames.js';

function activeNodes(chat) {
  const nodes = chat.mapping || {};
  let id = chat.current_node;
  if (!nodes[id]) id = Object.keys(nodes).filter(k => !(nodes[k]?.children || []).length).at(-1);
  const seen = new Set();
  const branch = [];
  while (id != null && nodes[id] && !seen.has(id)) {
    seen.add(id);
    branch.push(nodes[id]);
    id = nodes[id].parent;
  }
  return branch.reverse();
}

export function textOf(content = {}) {
  if (typeof content.text === 'string') return content.text;
  return (content.parts || []).map(p => {
    if (typeof p === 'string') return p;
    return p?.text || p?.asset_pointer || '';
  }).filter(Boolean).join('\n\n');
}

export function markdown(chat, {tools = false, metadata = true} = {}) {
  const nodes = activeNodes(chat);
  const lines = metadata ? ['---', 'id: ' + JSON.stringify(chat.id || chat.conversation_id || ''), 'created: ' + JSON.stringify(chat.create_time ?? null), '---', ''] : [];
  lines.push('# ' + (chat.title || 'ChatGPT'), '');
  for (const node of nodes) {
    const msg = node.message;
    const role = msg?.author?.role;
    if (!role || msg.metadata?.is_visually_hidden_from_conversation) continue;
    if (!tools && (!['assistant','user'].includes(role) || (msg.recipient && msg.recipient !== 'all'))) continue;
    const body = textOf(msg.content || {});
    const attachments = (msg.metadata?.attachments || []).map(a => a.name || a.id).filter(Boolean);
    if (body || attachments.length) lines.push('## ' + role, '', body, '', ...attachments.map(a => '📎 ' + a), '');
  }
  return lines.join('\n');
}

export function codeFiles(markdown) {
  const files = [];
  const extensions = {javascript:'js',typescript:'ts',python:'py',bash:'sh',shell:'sh',powershell:'ps1',csharp:'cs',html:'html',css:'css',json:'json',sql:'sql',yaml:'yaml',rust:'rs'};
  for (const match of markdown.matchAll(/^(`{3,}|~{3,})([\w+#.-]*)[^\n]*\n([\s\S]*?)^\1[ \t]*\r?$/gm)) {
    const lang = match[2].toLowerCase();
    const ext = extensions[lang] || (/^[a-z0-9]{1,8}$/.test(lang) ? lang : 'txt');
    files.push({path:'code-' + (files.length + 1) + '.' + ext, data:match[3]});
  }
  return files;
}

export function codexSession(text, name) {
  const messages = [];
  const events = [];
  let meta = {};
  for (const line of text.split(/\r?\n/).filter(s => s.trim())) {
    const row = JSON.parse(line);
    const p = row.payload || {};
    if (row.type === 'session_meta') meta = p;
    if (row.type === 'response_item' && p.type === 'message') messages.push({role:p.role, text:(p.content || []).map(x => x.text || '').join('\n')});
    if (row.type === 'response_item' && ['function_call','custom_tool_call','function_call_output','custom_tool_call_output'].includes(p.type)) {
      const body = p.arguments ?? p.input ?? p.output;
      messages.push({role:'tool',text:[p.name || p.type,typeof body === 'string' ? body : JSON.stringify(body)].join('\n\n')});
    }
    if (row.type === 'event_msg' && ['user_message','agent_message'].includes(p.type)) events.push({role:p.type === 'user_message' ? 'user' : 'assistant',text:p.message});
  }
  const mapping = {};
  let parent = null;
  const rows = messages.length ? messages : events;
  if (!rows.length) throw new Error(name + ' — нет сообщений Codex');
  rows.forEach((m, i) => {mapping[i] = {parent,message:{author:{role:m.role},content:{parts:[m.text]}}}; parent = String(i);});
  return {id:meta.id || name,title:rows.find(m => m.role === 'user')?.text?.slice(0,80) || name,create_time:meta.timestamp,current_node:parent,mapping};
}
export function archivePath(name, used) {
  const segments = name.split(/[\\/]/).filter(s => s && s !== '.' && s !== '..').map(s => safeName(s,80,100));
  const path = segments.join('/') || 'file';
  return uniqueFile(used, path);
}
