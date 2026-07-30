import 'dotenv/config';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../db/client.js';
import { addItem, getItem } from '../db/items.js';
import { handleAddItem, handleFindItems, handleRemoveItem, handleUpdateItem } from './tools.js';

beforeEach(async () => {
  await pool.query('DELETE FROM items');
});

afterAll(async () => {
  await pool.end();
});

describe('handleAddItem', () => {
  it('inserts a new item when nothing matches', async () => {
    const result = await handleAddItem({ name: 'Maple Syrup', location: 'Pantry' });

    expect(result.item?.quantity).toBe(1);
    expect(result.message).toContain('Added');
  });

  it('increments quantity instead of duplicating when name+location already exist', async () => {
    await addItem({ name: 'Oil', location: 'Pantry', quantity: 2 });

    const result = await handleAddItem({ name: 'Oil', location: 'Pantry' });

    expect(result.item?.quantity).toBe(3);
    const rows = await pool.query('SELECT count(*) FROM items');
    expect(Number(rows.rows[0].count)).toBe(1);
  });
});

describe('handleUpdateItem', () => {
  it('applies the given set_* fields to a uniquely resolved item', async () => {
    await addItem({ name: 'Oil', location: 'Pantry', quantity: 2 });

    const result = await handleUpdateItem({ name: 'oil', set_quantity: 5 });

    expect(result.item?.quantity).toBe(5);
    expect(result.item?.location).toBe('Pantry');
  });

  it('returns a disambiguation message and no item when multiple items match', async () => {
    await addItem({ name: 'Oil', location: 'Pantry' });
    await addItem({ name: 'Oil', location: 'Garage' });

    const result = await handleUpdateItem({ name: 'oil', set_quantity: 1 });

    expect(result.item).toBeUndefined();
    expect(result.matches).toHaveLength(2);
  });

  it('returns a not-found message and no item when nothing matches', async () => {
    const result = await handleUpdateItem({ name: 'nonexistent', set_quantity: 1 });

    expect(result.item).toBeUndefined();
    expect(result.matches).toBeUndefined();
    expect(result.message).toContain('No item found');
  });

  it('rejects a call with no set_* fields instead of silently no-oping', async () => {
    await addItem({ name: 'Oil', location: 'Pantry', quantity: 2 });

    const result = await handleUpdateItem({ name: 'oil' });

    expect(result.item).toBeUndefined();
    expect(result.message).toContain('No changes given');
  });
});

describe('handleRemoveItem', () => {
  it('deletes a uniquely resolved item', async () => {
    const item = await addItem({ name: 'Printer Cartridge', location: 'Main Bedroom Closet' });

    const result = await handleRemoveItem({ name: 'printer cartridge' });

    expect(result.item?.id).toBe(item.id);
    expect(await getItem(item.id)).toBeNull();
  });

  it('leaves items untouched and reports not-found when nothing matches', async () => {
    const result = await handleRemoveItem({ name: 'nonexistent' });

    expect(result.message).toContain('No item found');
    const rows = await pool.query('SELECT count(*) FROM items');
    expect(Number(rows.rows[0].count)).toBe(0);
  });
});

describe('handleFindItems', () => {
  it('reports no matches without an item or matches list', async () => {
    const result = await handleFindItems({ name: 'nonexistent' });

    expect(result.matches).toBeUndefined();
    expect(result.message).toContain('No items found');
  });

  it('answers with both location and quantity for a single match', async () => {
    await addItem({ name: 'Printer Cartridge', location: 'Main Bedroom Closet', quantity: 2 });

    const result = await handleFindItems({ name: 'printer' });

    expect(result.matches).toHaveLength(1);
    expect(result.message).toContain('Main Bedroom Closet');
    expect(result.message).toContain('2');
  });

  it('lists every match when more than one item matches', async () => {
    await addItem({ name: 'Oil', location: 'Pantry' });
    await addItem({ name: 'Motor Oil', location: 'Garage' });

    const result = await handleFindItems({ name: 'oil' });

    expect(result.matches).toHaveLength(2);
  });

  it('narrows results using an optional location filter', async () => {
    await addItem({ name: 'Oil', location: 'Pantry' });
    await addItem({ name: 'Oil', location: 'Garage' });

    const result = await handleFindItems({ name: 'oil', location: 'garage' });

    expect(result.matches).toHaveLength(1);
    expect(result.matches?.[0].location).toBe('Garage');
  });
});
