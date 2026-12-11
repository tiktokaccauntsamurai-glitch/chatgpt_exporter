import {safeName, uniqueFile} from './filenames.js';

export function attachments(chat) {
  const found = new Map();
  for (const {message} of Object.values(chat.mapping || {})) {
    if (!message) continue;
    for (const file of message.metadata?.attachments || []) {
      if (file.id) found.set(file.id,{id:file.id,name:file.name || file.id});
    }
    for (const part of message.content?.parts || []) {
      const match = part?.asset_pointer?.match(/^(?:file-service|sediment):\/\/(file[-_][\w-]+)$/);
      if (match && !found.has(match[1])) found.set(match[1],{id:match[1],name:match[1]});
    }
  }
  return [...found.values()];
}

export function canvasFiles(chat) {
  const files = [], used = new Set();
  for (const {message} of Object.values(chat.mapping || {})) {
    if (!/^canmore\.(create_textdoc|update_textdoc)$/.test(message?.recipient || '')) continue;
    const body = message.content?.text || message.content?.parts?.filter(p=>typeof p === 'string').join('\n');
    if (!body) continue;
    let doc;
    try {doc = JSON.parse(body);} catch {doc = null;}
    const source = typeof doc?.content === 'string';
    const language = doc?.type?.split('/')[1];
    const ext = {python:'py',javascript:'js',typescript:'ts',html:'html',css:'css',react:'jsx'}[language] || (language ? 'txt' : 'md');
    const filename = safeName(doc?.name || message.recipient.split('.')[1],60,80) + (source ? '.'+ext : '.json');
    files.push({path:'canvas/'+uniqueFile(used,filename),data:source ? doc.content : (doc ? JSON.stringify(doc,null,2) : body)});
  }
  return files;
}
