(() => {
  if (globalThis.chatExportInstalled) return;
  globalThis.chatExportInstalled = true;
  async function get(path, headers = {}) {
    const response = await fetch(path, {credentials: 'same-origin', headers, redirect: 'error', signal: AbortSignal.timeout(30000)});
    if (!response.ok) throw new Error('ChatGPT HTTP ' + response.status);
    return response.json();
  }
  async function api(path) {
    const session = await get('/api/auth/session');
    if (!session.accessToken) throw new Error('Откройте ChatGPT и войдите в аккаунт.');
    return get('/backend-api/' + path, {Authorization: 'Bearer ' + session.accessToken});
  }
  const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
  function rendered(id) {
    if (location.pathname.match(/\/c\/([\w-]+)/)?.[1] !== id) throw new Error('Откройте нужный диалог.');
    const mapping = {};
    let parent = null;
    for (const element of document.querySelectorAll('main [data-message-author-role]')) {
      const key = String(Object.keys(mapping).length);
      mapping[key] = {parent, message: {author: {role: element.dataset.messageAuthorRole}, content: {parts: [element.innerText]}}};
      parent = key;
    }
    if (parent === null) throw new Error('На странице нет сообщений.');
    return {id, title: document.title, mapping, current_node: parent};
  }
  browser.runtime.onMessage.addListener((msg, sender) => {
    if (sender.id !== browser.runtime.id || msg?.app !== 'chatgpt-export') return;
    return (async () => {
      switch (msg.op) {
        case 'list':
          if (!Number.isSafeInteger(msg.offset) || msg.offset < 0) throw new Error('Invalid offset');
          return api('conversations?order=updated&limit=50&offset=' + msg.offset + '&is_archived=' + Boolean(msg.archived));
        case 'chat':
          if (validId(msg.id)) return api('conversation/' + msg.id);
          break;
        case 'rendered':
          if (validId(msg.id)) return rendered(msg.id);
          break;
        case 'projectInfo':
        case 'projectChats': {
          const project = location.pathname.match(/^\/g\/(g-p-[a-zA-Z0-9]+)(?:-|\/|$)/)?.[1];
          if (!project) throw new Error('В исходной вкладке откройте страницу проекта ChatGPT.');
          if (msg.op === 'projectInfo') return api('gizmos/' + project);
          const cursor = typeof msg.cursor === 'string' ? '&cursor=' + encodeURIComponent(msg.cursor) : '';
          return api('gizmos/' + project + '/conversations?limit=50' + cursor);
        }
        case 'attachment': {
          if (!validId(msg.id)) throw new Error('Invalid attachment ID');
          const descriptor = await api('files/' + msg.id + '/download');
          const url = new URL(descriptor.download_url,location.origin);
          if (!descriptor.download_url || url.protocol !== 'https:' || url.username || url.password) throw new Error('Invalid download URL');
          if (url.origin === location.origin) {
            const response = await fetch(url,{credentials:'same-origin',redirect:'error',signal:AbortSignal.timeout(60000)});
            if (!response.ok) throw new Error('File HTTP ' + response.status);
            return {blob:await response.blob()};
          }
          if (!url.hostname.endsWith('.oaiusercontent.com')) throw new Error('Unsupported file host');
          return {url:url.href};
        }
        case 'memories': return api('memories');
      }
      throw new Error('Unknown request');
    })();
  });
})();
