// Dev only: the game as one script to inject into an open YouTube Music tab (see dev/serve.js).
import { mountYouSurf } from '../src/ui/overlay';

mountYouSurf({ rootId: 'yousurf-dev' });
