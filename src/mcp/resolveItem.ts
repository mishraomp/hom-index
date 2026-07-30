import { findItems } from '../db/items.js';
import type { Item } from '../db/types.js';

export type ResolveResult =
  | { status: 'found'; item: Item }
  | { status: 'not_found' }
  | { status: 'ambiguous'; matches: Item[] };

export async function resolveOneItem(name: string, location?: string): Promise<ResolveResult> {
  const matches = await findItems(name, location);

  if (matches.length === 0) {
    return { status: 'not_found' };
  }
  if (matches.length === 1) {
    return { status: 'found', item: matches[0] };
  }
  return { status: 'ambiguous', matches };
}
