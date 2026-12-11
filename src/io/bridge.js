export async function connect(tabId) {
  const tabs = await browser.tabs.query({url: 'https://chatgpt.com/*'});
  const tab = tabs.find(t => t.id === tabId) ?? tabs.find(t => t.active) ?? tabs[0];
  if (!tab) throw new Error('Откройте chatgpt.com в этом браузере.');
  await browser.scripting.executeScript({target: {tabId: tab.id}, files: ['content/api-client.js']});
  return {tab, request: (op, args = {}) => browser.tabs.sendMessage(tab.id, {app: 'chatgpt-export', op, ...args})};
}
export async function listChats(request, archived, progress, limit = Infinity) {
  const conversations = new Map();
  let offset = 0;
  while (conversations.size < limit) {
    const page = await request('list', {offset, archived});
    if (!Array.isArray(page.items)) throw new Error('ChatGPT вернул неизвестный формат списка.');
    if (!page.items.length) break;
    const before = conversations.size;
    for (const chat of page.items) if (chat.id) conversations.set(chat.id, chat);
    if (before === conversations.size) throw new Error('ChatGPT повторил страницу списка.');
    offset += page.items.length;
    progress?.(conversations.size);
    if (Number.isFinite(page.total) && offset >= page.total) break;
  }
  return [...conversations.values()].slice(0, limit);
}
