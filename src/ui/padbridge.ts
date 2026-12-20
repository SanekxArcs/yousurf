/**
 * Gamepad bridge between the two JS worlds of a content script page.
 * The game lives in the extension's isolated world. If no gamepad shows up there, it asks a tiny
 * script in the page's own world (entrypoints/gamepad-bridge.content.ts), which answers at once.
 */
export const PAD_ASK = 'yousurf-pads-ask';
export const PAD_REPLY = 'yousurf-pads';
export const PAD_RUMBLE = 'yousurf-pads-rumble';

/** A gamepad snapshot that can cross between the worlds as JSON. */
export interface PadData {
  index: number;
  id: string;
  standard: boolean;
  axes: number[];
  /** Button values 0..1; pressed is value > 0.5 or the pad's own flag. */
  buttons: number[];
  pressed: boolean[];
}

export interface RumbleFx {
  duration: number;
  weakMagnitude: number;
  strongMagnitude: number;
}

type Rumbler = Gamepad & { vibrationActuator?: { playEffect?: (t: string, p: object) => Promise<unknown> } };

/** The gamepads this world can see. Empty when the page forbids the Gamepad API. */
export function livePads(): Gamepad[] {
  try {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    return [...list].filter((g): g is Gamepad => !!g && g.connected);
  } catch {
    return [];
  }
}

export function snapshot(g: Gamepad): PadData {
  return {
    index: g.index,
    id: g.id,
    standard: g.mapping === 'standard',
    axes: [...g.axes],
    buttons: g.buttons.map((b) => b.value),
    pressed: g.buttons.map((b) => b.pressed),
  };
}

export function playRumble(index: number, fx: RumbleFx) {
  const gp = livePads().find((g) => g.index === index) as Rumbler | undefined;
  gp?.vibrationActuator?.playEffect?.('dual-rumble', { startDelay: 0, ...fx })?.catch(() => {});
}
