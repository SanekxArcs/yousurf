/** Seconds of a song that may be missing, so that opening the game just after the song started still counts. */
const MISS = 10;
/** This close to the end is the end. */
const END = 2;

/** Watches how much of the current song was really played through, to tell finished songs from partial ones. */
export class Listen {
  /** The song reached its end and nearly all of it was played. */
  done = false;
  /** After the end the player went back to the beginning: the same song plays again, or the next one loads. */
  again = false;
  private played = 0;
  private last = NaN;
  private lastAt = 0;

  reset() {
    this.done = this.again = false;
    this.played = 0;
    this.last = NaN;
  }

  /** Something else is on (an ad, the pause menu): what the clock does meanwhile is not the song. */
  hold() {
    this.last = NaN;
  }

  /** `t`, `duration`, `rate`: the player's; `now`: real time, all in seconds. */
  step(t: number, duration: number, rate: number, now: number) {
    if (!Number.isFinite(duration) || !duration) return;
    const d = t - this.last;
    if (this.done) {
      if (duration - t > END * 4) this.again = true;
    } else {
      // Going back means that part will be played again; jumping ahead leaves a hole.
      if (d < 0) this.played = Math.max(0, this.played + d);
      else if (d <= (now - this.lastAt) * rate + 0.5) this.played += d;
      this.done = duration - t <= END && duration - this.played <= MISS + END;
    }
    this.last = t;
    this.lastAt = now;
  }
}
