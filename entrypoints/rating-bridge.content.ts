import { serveRatings } from '../src/ui/ratebridge';

// Runs in the page's own JS world and sends the likes and dislikes given at a portal (see src/ui/ratebridge.ts).
export default defineContentScript({
  matches: ['https://music.youtube.com/*'],
  world: 'MAIN',
  runAt: 'document_idle',
  main() {
    serveRatings();
  },
});
