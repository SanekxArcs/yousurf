/**
 * Rating bridge between the two JS worlds of a content script page, like padbridge.ts.
 * The player is already on the next song when the ship reaches a portal, so its like button is of no use:
 * the rating has to name the song. Only the page's own world can do that, through YouTube Music's own
 * network layer, which signs the request for whichever account is in use.
 */
const TRACK_ASK = 'yousurf-track-ask';
const TRACK_REPLY = 'yousurf-track';
const RATE_ASK = 'yousurf-rate-ask';
const RATE_REPLY = 'yousurf-rate';

export type Rating = 'like' | 'dislike';
export type RateResult = 'ok' | 'signin' | 'failed';

type Player = HTMLElement & { getVideoData?: () => { video_id?: string } };
type App = HTMLElement & { networkManager?: { fetch(path: string, body: object): Promise<unknown> } };

/** The page's side: answers from the page's own world. */
export function serveRatings() {
  document.addEventListener(TRACK_ASK, () => {
    let id = '';
    try {
      const player = document.querySelector<Player>('#movie_player');
      // During an ad the player shows the ad's name but still reports the id of the song behind it.
      if (player && !player.classList.contains('ad-showing')) id = player.getVideoData?.().video_id || '';
    } catch {
      // The player is not ready.
    }
    document.dispatchEvent(new CustomEvent(TRACK_REPLY, { detail: id }));
  });
  document.addEventListener(RATE_ASK, async (e) => {
    const { n, videoId, rating } = JSON.parse(String((e as CustomEvent).detail)) as { n: number; videoId: string; rating: Rating };
    let result: RateResult = 'failed';
    try {
      const net = document.querySelector<App>('ytmusic-app')?.networkManager;
      if (net) {
        await net.fetch(`/like/${rating}`, { target: { videoId } });
        result = 'ok';
      }
    } catch (err) {
      const code = (err as { error?: { code?: number } } | null)?.error?.code;
      if (code === 401) result = 'signin';
      console.warn('[YouSurf] rating failed', err);
    }
    document.dispatchEvent(new CustomEvent(RATE_REPLY, { detail: JSON.stringify({ n, result }) }));
  });
}

/** The game's side: the id of what the player is on now; '' when unknown or during an ad. */
export function currentVideoId(): string {
  let id = '';
  const on = (e: Event) => (id = String((e as CustomEvent).detail || ''));
  document.addEventListener(TRACK_REPLY, on);
  document.dispatchEvent(new CustomEvent(TRACK_ASK)); // answered before this returns
  document.removeEventListener(TRACK_REPLY, on);
  return id;
}

let count = 0;

export function rateVideo(videoId: string, rating: Rating): Promise<RateResult> {
  const n = ++count;
  return new Promise((resolve) => {
    const done = (r: RateResult) => {
      clearTimeout(timer);
      document.removeEventListener(RATE_REPLY, on);
      resolve(r);
    };
    const on = (e: Event) => {
      const d = JSON.parse(String((e as CustomEvent).detail)) as { n: number; result: RateResult };
      if (d.n === n) done(d.result);
    };
    const timer = window.setTimeout(() => done('failed'), 10000);
    document.addEventListener(RATE_REPLY, on);
    document.dispatchEvent(new CustomEvent(RATE_ASK, { detail: JSON.stringify({ n, videoId, rating }) }));
  });
}
