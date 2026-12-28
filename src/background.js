const api = globalThis.browser ?? chrome;
const START = 'https://www.youtube.com/feed/history#yt-toolbox';

api.action.onClicked.addListener(async tab => {
  if (tab.url?.startsWith('https://www.youtube.com/')) {
    try {
      await api.tabs.sendMessage(tab.id, { type: 'toggle' });
    } catch {
      // Tab was open before the extension was installed: load it fresh.
      await api.tabs.create({ url: START, index: tab.index + 1 });
    }
  } else {
    await api.tabs.create({ url: START });
  }
});
