import { describe, expect, it } from 'vitest';
import { generateLevel, type GeneratorParams } from './generator';
import { noRules } from './testing';

const params: GeneratorParams = {
  colors: 5,
  capacity: 4,
  emptyContainers: 3,
  coloredRatio: 0.3,
  beltSize: 12,
  variedSizes: false,
  sequences: 0,
  neighborLocks: 0,
  keyLocks: 0,
};

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const make = (seed: number, over: Partial<GeneratorParams> = {}) =>
  generateLevel(seed, { ...params, ...over }, noRules);

describe('generateLevel', () => {
  it('is deterministic for a given seed', () => {
    expect(make(12)).toEqual(make(12));
    expect(make(12)).not.toEqual(make(13));
  });

  it('starts with one full container of blocks per color, plus empty ones', () => {
    for (const seed of seeds) {
      const level = make(seed);
      expect(level.containers).toHaveLength(params.colors + params.emptyContainers);
      expect(level.containers.filter((c) => c.blocks.length === 0)).toHaveLength(params.emptyContainers);
      const blocks = level.containers.flatMap((c) => c.blocks);
      for (let color = 0; color < params.colors; color++) {
        expect(blocks.filter((b) => b === color)).toHaveLength(params.capacity);
      }
      // The fill order lists the reserved colors, each once.
      const reserved = level.containers.flatMap((c) => (c.color === null ? [] : [c.color]));
      expect([...level.order].sort()).toEqual(reserved.sort());
    }
  });

  it('reserves at most one container per color', () => {
    for (const seed of seeds) {
      const reserved = make(seed, { coloredRatio: 1 }).containers.map((c) => c.color).filter((c) => c !== null);
      expect(new Set(reserved).size).toBe(reserved.length);
      expect(reserved).toHaveLength(params.colors);
    }
  });

  it('with varied sizes, gives every color a container it fills exactly', () => {
    for (const seed of seeds) {
      const level = make(seed, { variedSizes: true, coloredRatio: 0.6 });
      const blocks = level.containers.flatMap((c) => c.blocks);
      const count = (color: number): number => blocks.filter((b) => b === color).length;
      const capacities = level.containers.map((c) => c.capacity).sort();
      for (let color = 0; color < params.colors; color++) expect(capacities).toContain(count(color));
      for (const container of level.containers) {
        if (container.color !== null) expect(container.capacity).toBe(count(container.color));
        expect([0, container.capacity]).toContain(container.blocks.length);
      }
    }
  });

  it('adds each lock as an extra container hiding a few blocks, with one distinct key per key lock', () => {
    for (const seed of seeds) {
      const { containers } = make(seed, { neighborLocks: 1, keyLocks: 3 });
      const locked = containers.filter((c) => c.lock !== null);
      expect(containers.filter((c) => c.lock === 'neighbor')).toHaveLength(1);
      for (const container of locked) {
        expect(container.blocks.length).toBeGreaterThanOrEqual(1);
        expect(container.blocks.length).toBeLessThanOrEqual(container.capacity);
      }

      // Every lock has exactly one key, lying under an open container that still holds blocks.
      const opened = containers.map((c) => c.opensWith).filter((key) => key !== null);
      const holders = containers.filter((c) => c.hidesKey !== null);
      expect([...opened].sort()).toEqual([0, 1, 2]);
      expect(holders.map((c) => c.hidesKey).sort()).toEqual([0, 1, 2]);
      expect(holders.every((c) => c.lock === null && c.blocks.length > 0)).toBe(true);

      // Hiding blocks behind locks does not change how many there are of each color.
      const blocks = containers.flatMap((c) => c.blocks);
      for (let color = 0; color < params.colors; color++) {
        expect(blocks.filter((b) => b === color)).toHaveLength(params.capacity);
      }
      const open = containers.filter((c) => c.lock === null && c.blocks.length === 0);
      expect(open).toHaveLength(params.emptyContainers);
    }
  });

  it('with sequences, sets colors aside for them and keeps the other containers as they were', () => {
    for (const seed of seeds) {
      const level = make(seed, { sequences: 2, variedSizes: true, coloredRatio: 1, keyLocks: 1 });
      const holders = level.containers.filter((c) => c.pattern !== null);
      expect(holders).toHaveLength(2);
      for (const holder of holders) {
        expect(holder.pattern).toHaveLength(holder.capacity);
        expect(holder.color).toBeNull();
      }

      // The sequences use every block of exactly two colors, and nothing else.
      const count = (colors: number[], color: number): number => colors.filter((c) => c === color).length;
      const goal = holders.flatMap((c) => c.pattern ?? []);
      const blocks = level.containers.flatMap((c) => c.blocks);
      const sequenced = [...new Set(goal)];
      expect(sequenced).toHaveLength(2);
      for (const color of sequenced) expect(count(goal, color)).toBe(count(blocks, color));

      // Every other color is reserved a container (the ratio is 1) and takes part in the fill order.
      const reserved = level.containers.map((c) => c.color).filter((color) => color !== null);
      expect([...reserved].sort()).toEqual([0, 1, 2, 3, 4].filter((color) => !sequenced.includes(color)));
      expect([...level.order].sort()).toEqual([...reserved].sort());
    }
  });

  it('places containers on distinct belt cells', () => {
    for (const seed of seeds) {
      const cells = make(seed).containers.map((c) => c.cell);
      expect(new Set(cells).size).toBe(cells.length);
      for (const cell of cells) {
        expect(cell).toBeGreaterThanOrEqual(0);
        expect(cell).toBeLessThan(params.beltSize);
      }
    }
  });

  it('rejects a belt too small for its containers', () => {
    expect(() => make(1, { beltSize: 6 })).toThrow();
  });
});
