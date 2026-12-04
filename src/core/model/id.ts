import type { BlockId } from './types';

let counter = 0;

export function createBlockId(): BlockId {
  counter += 1;
  return `b${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
