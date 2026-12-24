// The crumbs off broken concrete (439): grains along the cracks, no heaps through the slab; the owner's largest spill struck once
import { setup as base, size as S } from './lumpedge.mjs';
export const size = S, setup = base;
export const views = [
  { name: 'broken, from above', at: 'big', before: 'brk', yaw: 1.2, pitch: 1.0, dist: 1.6 },
  { name: 'the grains, close', at: 'big', before: process.env.VIEWS ? 'brk' : null, yaw: 1.2, pitch: 0.6, dist: 0.7 },
  { name: 'the cracks, from above, close', at: 'big', yaw: 1.2, pitch: 1.1, dist: 0.8 },
];
