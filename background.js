// Protocol used by Add-on Icon Manager to open this extension's toolbar popup.
browser.runtime.onMessageExternal.addListener((message, sender) => {
  if (sender.id !== 'addon-icon-manager@local' ||
      message?.type !== 'addon-icon-manager.open-popup' || message.version !== 1) return;

  return openFromManager(message);
});

async function openFromManager({ tabId, windowId }) {
  if (!Number.isInteger(tabId) || tabId < 0 || !Number.isInteger(windowId) || windowId < 0) {
    return { ok: false, error: 'Invalid tab or window ID' };
  }

  try {
    const tab = await browser.tabs.get(tabId);
    if (!tab.active || tab.windowId !== windowId || URL.parse(tab.url)?.origin !== 'https://chatgpt.com') {
      return { ok: false, error: 'Open chatgpt.com in the active tab' };
    }

    await browser.action.openPopup({ windowId });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}
