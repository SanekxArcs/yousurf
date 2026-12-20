// Toolbar button / Alt+Shift+G: toggle the game on YouTube Music, or open YouTube Music.
export default defineBackground(() => {
  browser.action.onClicked.addListener(async (tab) => {
    if (tab.id === undefined) return;
    try {
      await browser.tabs.sendMessage(tab.id, { type: 'ys-toggle' });
    } catch {
      // No content script in this tab: it's not YouTube Music (or it was opened before install).
      await browser.tabs.create({ url: 'https://music.youtube.com/' });
    }
  });
});
