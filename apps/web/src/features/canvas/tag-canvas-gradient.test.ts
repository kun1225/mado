import { describe, expect, it } from 'vitest';

import {
  TAG_CANVAS_NEUTRAL_GRADIENT,
  toLabelGradient,
} from './tag-canvas-gradient';

describe('toLabelGradient', () => {
  it('falls back to a neutral gradient with no colors', () => {
    expect(toLabelGradient([])).toBe(TAG_CANVAS_NEUTRAL_GRADIENT);
    expect(toLabelGradient([[], []])).toBe(TAG_CANVAS_NEUTRAL_GRADIENT);
  });

  it('uses the main colors of one palette', () => {
    expect(toLabelGradient([['#111111', '#222222', '#333333']])).toBe(
      'linear-gradient(135deg, #111111, #222222, #333333)',
    );
  });

  it('repeats a lone color, because a gradient needs two stops', () => {
    expect(toLabelGradient([['#111111']])).toBe(
      'linear-gradient(135deg, #111111, #111111)',
    );
  });

  it('takes the main color of each source first, with no repeats, at most 4', () => {
    expect(
      toLabelGradient([
        ['#aa0000', '#aa1111'],
        ['#00aa00', '#aa0000'],
        ['#aa0000', '#0000aa'],
        [],
        ['#dddddd'],
      ]),
    ).toBe('linear-gradient(135deg, #aa0000, #00aa00, #dddddd, #aa1111)');
  });
});
