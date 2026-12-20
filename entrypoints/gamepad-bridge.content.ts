import { PAD_ASK, PAD_REPLY, PAD_RUMBLE, livePads, playRumble, snapshot } from '../src/ui/padbridge';

// Runs in the page's own JS world and answers the game's questions about gamepads (see src/ui/padbridge.ts).
export default defineContentScript({
  matches: ['https://music.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    document.addEventListener(PAD_ASK, () => {
      document.dispatchEvent(new CustomEvent(PAD_REPLY, { detail: JSON.stringify(livePads().map(snapshot)) }));
    });
    document.addEventListener(PAD_RUMBLE, (e) => {
      try {
        const { index, fx } = JSON.parse(String((e as CustomEvent).detail));
        playRumble(index, fx);
      } catch {
        // Not ours.
      }
    });
  },
});
