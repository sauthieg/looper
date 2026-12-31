import { describe, expect, it } from 'vitest';
import { generateLevel, type GeneratorParams } from './generator';
import { noRules } from './testing';
import type { ContainerSpec, Level } from './types';

const params: GeneratorParams = {
  colors: 5,
  capacity: 4,
  emptyContainers: 3,
  coloredRatio: 0.3,
  beltSize: 12,
  variedSizes: false,
  sequences: 0,
  keyLocks: 0,
  hiddenRatio: 0,
};

const seeds = Array.from({ length: 40 }, (_, i) => i + 1);
const make = (seed: number, over: Partial<GeneratorParams> = {}): Level =>
  generateLevel(seed, { ...params, ...over }, noRules);

const count = (colors: number[], color: number): number => colors.filter((c) => c === color).length;
const allBlocks = (level: Level): number[] => level.containers.flatMap((c) => c.blocks);
const isReserved = (c: ContainerSpec): boolean => c.goal !== null && c.goal.every((color) => color === c.goal?.[0]);
const isSequence = (c: ContainerSpec): boolean => c.goal !== null && !isReserved(c);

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
      for (let color = 0; color < params.colors; color++) {
        expect(count(allBlocks(level), color)).toBe(params.capacity);
      }
      for (const container of level.containers) expect(container.hidden).toHaveLength(container.blocks.length);
    }
  });

  it('reserves at most one container per color, for a color that fills it exactly', () => {
    for (const seed of seeds) {
      const level = make(seed, { coloredRatio: 1, variedSizes: true });
      const reserved = level.containers.filter(isReserved);
      const colors = reserved.map((c) => c.goal?.[0]);
      expect(new Set(colors).size).toBe(colors.length);
      for (const container of reserved) {
        expect(container.goal).toHaveLength(container.capacity);
        expect(count(allBlocks(level), container.goal?.[0] ?? -1)).toBe(container.capacity);
      }
    }
  });

  it('lists the reserved containers, each once, as the fill order', () => {
    for (const seed of seeds) {
      const level = make(seed, { coloredRatio: 0.6, sequences: 2 });
      const reserved = level.containers.flatMap((c, i) => (isReserved(c) ? [i] : []));
      expect([...level.order].sort((a, b) => a - b)).toEqual(reserved);
    }
  });

  it('with varied sizes, gives every color a container it fills exactly', () => {
    for (const seed of seeds) {
      const level = make(seed, { variedSizes: true });
      const capacities = level.containers.map((c) => c.capacity);
      for (let color = 0; color < params.colors; color++) {
        expect(capacities).toContain(count(allBlocks(level), color));
      }
      for (const container of level.containers) expect([0, container.capacity]).toContain(container.blocks.length);
    }
  });

  it('adds each lock as an extra container hiding a few blocks, with one key per lock', () => {
    for (const seed of seeds) {
      const level = make(seed, { keyLocks: 3 });
      const locked = level.containers.filter((c) => c.lock !== null);
      expect(locked).toHaveLength(3);
      for (const container of locked) {
        expect(container.blocks.length).toBeGreaterThanOrEqual(1);
        expect(container.blocks.length).toBeLessThanOrEqual(container.capacity);
      }

      // Every lock has exactly one key, lying under an open container that still holds blocks.
      const holders = level.containers.filter((c) => c.key !== null);
      expect(locked.map((c) => c.lock).sort()).toEqual([0, 1, 2]);
      expect(holders.map((c) => c.key).sort()).toEqual([0, 1, 2]);
      expect(holders.every((c) => c.lock === null && c.blocks.length > 0)).toBe(true);

      // Hiding blocks behind locks does not change how many there are of each color.
      for (let color = 0; color < params.colors; color++) {
        expect(count(allBlocks(level), color)).toBe(params.capacity);
      }
      const open = level.containers.filter((c) => c.lock === null && c.blocks.length === 0);
      expect(open).toHaveLength(params.emptyContainers);
    }
  });

  it('with sequences, makes goals out of whole colors: each color is entirely in the goals or not at all', () => {
    let sequences = 0;
    for (const seed of seeds) {
      const level = make(seed, { sequences: 2, variedSizes: true, coloredRatio: 1, keyLocks: 1 });
      const holders = level.containers.filter((c) => c.goal !== null);
      const goals = holders.flatMap((c) => c.goal ?? []);
      for (const holder of holders) expect(holder.goal).toHaveLength(holder.capacity);
      for (let color = 0; color < params.colors; color++) {
        expect([0, count(allBlocks(level), color)]).toContain(count(goals, color));
      }
      // With every other color reserved, each color has exactly one container with a goal.
      expect(holders).toHaveLength(params.colors);
      sequences += level.containers.filter(isSequence).length;
    }
    // Two per level, except when shuffling happens to give a sequence a single color.
    expect(sequences).toBeGreaterThan(seeds.length);
  });

  it('hides the wanted share of the blocks that are neither on top nor behind a lock', () => {
    for (const seed of seeds) {
      const level = make(seed, { hiddenRatio: 0.3 });
      const buried = level.containers.reduce((sum, c) => sum + Math.max(c.blocks.length - 1, 0), 0);
      const hidden = level.containers.reduce((sum, c) => sum + c.hidden.filter(Boolean).length, 0);
      expect(hidden).toBe(Math.round(0.3 * buried));
      for (const container of level.containers) expect(container.hidden.at(-1) ?? false).toBe(false);
    }
    expect(make(1).containers.every((c) => c.hidden.every((h) => !h))).toBe(true);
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

  it('builds a bridge across the middle of the belt only when the machine is to lower it', () => {
    const bridged = generateLevel(1, params, { ...noRules, bridgeEvery: 50 });
    expect(make(1).bridge).toBeNull();
    expect(bridged.bridge).toEqual([5, 11]);
    // The rest of the level is the same with or without it.
    expect({ ...bridged, bridge: null, rules: noRules }).toEqual(make(1));
  });

  it('records its seed, which also times the machine', () => {
    expect(make(7).seed).toBe(7);
  });
});
