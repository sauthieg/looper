// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readPosition } from './share';

describe('readPosition', () => {
  it('reads the picks of a position and the step it stopped at', () => {
    const position = readPosition(new URLSearchParams('at=40&replay=3.0.1_12.2.2'));
    expect(position).toEqual({
      ticks: 40,
      moves: [
        { tick: 3, container: 0, count: 1 },
        { tick: 12, container: 2, count: 2 },
      ],
    });
  });

  it('skips the lever and bridge entries of links made when the player worked them', () => {
    const position = readPosition(new URLSearchParams('at=40&replay=3.0.1_5.r_8.b_12.2.2'));
    expect(position?.moves).toEqual([
      { tick: 3, container: 0, count: 1 },
      { tick: 12, container: 2, count: 2 },
    ]);
  });
});
