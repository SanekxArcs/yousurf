/**
 * The app around the page, when the game runs in the Android or the desktop app and not as an extension.
 * Android puts this object on the page itself, so it holds nothing a page could misuse.
 */
export interface Host {
  version(): string;
  /** The game opened or closed: the app hides the system bars and keeps the screen on. */
  game(open: boolean): void;
  /** Android: what plays, as JSON of `Media`, for the notification and the lock screen. Its WebView has no Media Session. */
  media?(json: string): void;
}

export interface Media {
  title: string;
  artist: string;
  art: string;
  playing: boolean;
  /** Seconds. */
  position: number;
  duration: number;
}

declare global {
  interface Window {
    YouSurfHost?: Host;
    /** For the app: the system's Back. True when the game used it. */
    __ysBack?: () => boolean;
    /** For the app: it goes to the background. */
    __ysHide?: () => void;
    /** For the app: it is on the screen again. */
    __ysShow?: () => void;
    /** For the app: a button of the system's player; `at` is the time for 'seek', in seconds. */
    __ysMedia?: (what: 'play' | 'pause' | 'next' | 'prev' | 'seek', at: number) => void;
  }
}

export const host: Host | undefined = window.YouSurfHost;
