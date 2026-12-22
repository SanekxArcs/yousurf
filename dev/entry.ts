// Dev only: the game as one script to inject into an open YouTube Music tab (see dev/serve.js).
import { mountYouSurf } from '../src/ui/overlay';
import { serveRatings } from '../src/ui/ratebridge';

// The injected build lives in the page's own world, so it is both sides of the bridge.
if (!window.__yousurf) serveRatings();
mountYouSurf({ rootId: 'yousurf-dev' });
