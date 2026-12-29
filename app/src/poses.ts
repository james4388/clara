/** Ways to hold the hand: one that works, and the slips that teachers see most. */
import type { Pose, Side } from './hand3d.ts';
export interface Shown { pose: Pose; side: Side; title: string; text: string }
export const GOOD: Pose = { knuckles: 0.06, wrist: 0.05, back: 0.012, bend: 42, nail: 24, down: [3] };
export const POSES: Record<'good' | 'flat' | 'caved' | 'low' | 'high', Shown> = {
  good: { pose: GOOD, side: 'side', title: 'Like this', text: 'The fingers are curved, the knuckles are the highest point, and the wrist is level with the arm.' },
  flat: { pose: { knuckles: 0.03, wrist: 0.036, back: 0.022, bend: 8, nail: 3, down: [3], reach: { 1: 0.012 } }, side: 'side', title: 'Fingers too flat', text: 'The knuckles have sunk in, so the fingers push from the whole hand.' },
  caved: { pose: { knuckles: 0.055, wrist: 0.05, back: 0.03, bend: [66, 48, 48, 44], nail: [-40, 22, 22, 22], down: [2], mark: 2, reach: { 1: 0.004 } }, side: 'close', title: 'The last joint gives in', text: 'The joint by the nail bends backward when the finger presses.' },
  low: { pose: { knuckles: 0.044, wrist: 0.004, back: 0.028, bend: 42, nail: 24, down: [3] }, side: 'side', title: 'Wrist too low', text: 'The wrist hangs below the keys, and the fingers have to pull the weight up.' },
  high: { pose: { knuckles: 0.062, wrist: 0.1, back: 0.004, bend: 40, nail: 22, down: [3], reach: { 1: 0.012 } }, side: 'side', title: 'Wrist too high', text: 'The wrist is far above the knuckles, and the fingers poke down.' },
};
