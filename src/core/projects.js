import {safeName} from './filenames.js';

export function projectEntries(info, readFile) {
  const pretty = JSON.stringify(info,null,2);
  const files = [{name:'project.json',blob:async()=>pretty}];
  const gizmo = info?.gizmo || info;
  const instructions = gizmo?.instructions || gizmo?.workspace?.instructions;
  const description = gizmo?.display?.description || gizmo?.description;
  for (const [name,text] of [['INSTRUCTIONS.md',instructions],['DESCRIPTION.md',description]]) {
    if (typeof text === 'string' && text.trim()) files.push({name,blob:async()=>text});
  }
  const ids = new Set();
  for (const list of [info?.files,gizmo?.files,gizmo?.knowledge_files,info?.knowledge_files]) {
    if (!Array.isArray(list)) continue;
    for (const record of list) {
      const file = record?.file || record;
      const id = file?.file_id || file?.id;
      if (typeof id !== 'string' || !/^file[-_][\w-]+$/.test(id) || ids.has(id)) continue;
      ids.add(id);
      files.push({name:'knowledge/'+safeName(file.name || file.filename || id,65,90),blob:()=>readFile(id)});
    }
  }
  return files;
}
