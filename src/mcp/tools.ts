import { addItem, findExactItem, findItems, removeItem, updateItem } from '../db/items.js';
import type { Item } from '../db/types.js';
import { resolveOneItem, type ResolveResult } from './resolveItem.js';

export interface ToolResult {
  message: string;
  item?: Item;
  matches?: Item[];
}

function formatItem(item: Item): string {
  return `${item.name} (${item.quantity}) in ${item.location}`;
}

function unresolvedResult(
  name: string,
  location: string | undefined,
  resolved: Exclude<ResolveResult, { status: 'found' }>
): ToolResult {
  if (resolved.status === 'not_found') {
    return {
      message: `No item found matching "${name}"${location ? ` in ${location}` : ''}.`,
    };
  }
  const list = resolved.matches.map(formatItem).join('; ');
  return {
    message: `Found ${resolved.matches.length} items matching "${name}": ${list}. Please specify a location to narrow it down.`,
    matches: resolved.matches,
  };
}

export interface AddItemInput {
  name: string;
  location: string;
  quantity?: number;
}

export async function handleAddItem(input: AddItemInput): Promise<ToolResult> {
  const delta = input.quantity ?? 1;
  const existing = await findExactItem(input.name, input.location);

  if (existing) {
    const updated = await updateItem(existing.id, { quantity: existing.quantity + delta });
    return {
      message: `${updated!.name} already existed in ${updated!.location} — quantity is now ${updated!.quantity}.`,
      item: updated!,
    };
  }

  const created = await addItem(input);
  return {
    message: `Added ${created.quantity} ${created.name} to ${created.location}.`,
    item: created,
  };
}

export interface UpdateItemInput {
  name: string;
  location?: string;
  set_name?: string;
  set_location?: string;
  set_quantity?: number;
}

export async function handleUpdateItem(input: UpdateItemInput): Promise<ToolResult> {
  if (input.set_name === undefined && input.set_location === undefined && input.set_quantity === undefined) {
    return { message: 'No changes given — provide at least one of set_name, set_location, or set_quantity.' };
  }

  const resolved = await resolveOneItem(input.name, input.location);
  if (resolved.status !== 'found') {
    return unresolvedResult(input.name, input.location, resolved);
  }

  const updated = await updateItem(resolved.item.id, {
    name: input.set_name,
    location: input.set_location,
    quantity: input.set_quantity,
  });

  return {
    message: `Updated ${updated!.name} — now ${updated!.quantity} in ${updated!.location}.`,
    item: updated!,
  };
}

export interface RemoveItemInput {
  name: string;
  location?: string;
}

export async function handleRemoveItem(input: RemoveItemInput): Promise<ToolResult> {
  const resolved = await resolveOneItem(input.name, input.location);
  if (resolved.status !== 'found') {
    return unresolvedResult(input.name, input.location, resolved);
  }

  await removeItem(resolved.item.id);
  return {
    message: `Removed ${resolved.item.name} from ${resolved.item.location}.`,
    item: resolved.item,
  };
}

export interface FindItemsInput {
  name: string;
  location?: string;
}

export async function handleFindItems(input: FindItemsInput): Promise<ToolResult> {
  const matches = await findItems(input.name, input.location);

  if (matches.length === 0) {
    return {
      message: `No items found matching "${input.name}"${input.location ? ` in ${input.location}` : ''}.`,
    };
  }
  if (matches.length === 1) {
    const [item] = matches;
    return {
      message: `You have ${item.quantity} ${item.name} in ${item.location}.`,
      matches,
    };
  }

  const list = matches.map(formatItem).join('; ');
  return {
    message: `Found ${matches.length} items matching "${input.name}": ${list}.`,
    matches,
  };
}
