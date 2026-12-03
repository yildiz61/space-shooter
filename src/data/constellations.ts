import type { ConstellationDef } from './types';

/** Boss constellations (DESIGN.md §5, §8). Nodes live in a 100×100 box. */
export const CONSTELLATIONS: Record<ConstellationDef['id'], ConstellationDef> = {
  crescent: {
    id: 'crescent',
    name: { de: 'Die Sichel', en: 'The Crescent' },
    nodes: [[34, 10], [18, 30], [14, 54], [24, 78], [46, 92], [72, 88]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  reel: {
    id: 'reel',
    name: { de: 'Die Spule', en: 'The Reel' },
    nodes: [[20, 40], [40, 20], [60, 40], [40, 60], [80, 70], [62, 88]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5]],
  },
  clock: {
    id: 'clock',
    name: { de: 'Die Uhr', en: 'The Clock' },
    nodes: [[50, 12], [84, 48], [50, 86], [16, 48], [50, 48], [70, 28]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 0], [4, 5]],
  },
  sleeper: {
    id: 'sleeper',
    name: { de: 'Der Schläfer', en: 'The Sleeper' },
    nodes: [[14, 58], [30, 40], [50, 34], [70, 40], [86, 58], [50, 70]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 3]],
  },
};
