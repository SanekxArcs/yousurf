// The game as one script for the Android and desktop apps, which run it in the page of YouTube Music.
import { mountYouSurf } from '../ui/overlay';
import { serveRatings } from '../ui/ratebridge';

// It lives in the page's own world, so it is both sides of the bridge.
if (!window.__yousurf) serveRatings();
mountYouSurf();
