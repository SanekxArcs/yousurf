// Toolbar button / Alt+Shift+G: toggle the game on YouTube Music, or open YouTube Music.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'ys-toggle' });
  } catch {
    // No content script in this tab: it's not YouTube Music (or it was opened before install).
    chrome.tabs.create({ url: 'https://music.youtube.com/' });
  }
});
