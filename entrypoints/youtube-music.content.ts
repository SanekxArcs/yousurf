import { mountYouSurf } from '../src/ui/overlay';

export default defineContentScript({
  matches: ['https://music.youtube.com/*'],
  runAt: 'document_idle',
  main() {
    mountYouSurf();
  },
});
