import {codexSession} from './conversations.js';

export async function readArchive(entries) {
  const chats = [];
  const extras = [];
  for (const entry of entries) {
    if (/(^|\/)conversations(?:[-_]\d+)?\.json$/i.test(entry.name)) {
      const json = JSON.parse(await entry.text());
      const rows = Array.isArray(json) ? json : json.conversations;
      if (!Array.isArray(rows) || rows.some(c => !c?.mapping)) throw new Error(entry.name + ' — неизвестный формат диалогов');
      chats.push(...rows);
    } else extras.push(entry);
  }
  return {chats, extras};
}

export async function readCodex(files) {
  const chats = [], extras = [], warnings = [];
  for (const file of files) {
    const path = (file.webkitRelativePath || file.name).replace(/\\/g,'/');
    const relative = path.includes('/') ? path.substring(path.indexOf('/')+1) : path;
    if (/^(?:(?:archived_)?sessions\/.*\/?)?rollout-[^/]+\.jsonl$/i.test(relative)) {
      try {
        chats.push(codexSession(await file.text(), file.name));
        extras.push({name:relative,blob:async () => file});
      }
      catch (error) { warnings.push(error.message); }
    } else if (/^(?:AGENTS(?:\.override)?\.md|skills\/(?:[^/]+\/)+SKILL\.md|memories\/.+\.md)$/i.test(relative)) {
      extras.push({name:relative, blob:async () => file});
    }
  }
  return {chats, extras, warnings};
}
