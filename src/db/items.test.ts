import 'dotenv/config';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from './client.js';
import { addItem, findExactItem, findItems, getItem, removeItem, updateItem } from './items.js';

beforeEach(async () => {
  await pool.query('DELETE FROM items');
});

afterAll(async () => {
  await pool.end();
});

describe('items', () => {
  it('adds an item and finds it by partial name', async () => {
    const item = await addItem({ name: 'Maple Syrup', location: 'Pantry' });
    const results = await findItems('maple');
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe(item.id);
  });

  it('updates only the given fields and bumps updatedAt', async () => {
    const item = await addItem({ name: 'Oil', location: 'Pantry', quantity: 2 });
    await new Promise((resolve) => setTimeout(resolve, 10));

    const updated = await updateItem(item.id, { quantity: 5 });

    expect(updated?.quantity).toBe(5);
    expect(updated?.name).toBe('Oil');
    expect(new Date(updated!.updatedAt).getTime()).toBeGreaterThan(
      new Date(item.updatedAt).getTime()
    );
  });

  it('removes an item so it can no longer be found', async () => {
    const item = await addItem({ name: 'Printer Cartridge', location: 'Main Bedroom Closet' });

    const removed = await removeItem(item.id);

    expect(removed).toBe(true);
    expect(await getItem(item.id)).toBeNull();
  });

  it('finds items case-insensitively on a partial name', async () => {
    await addItem({ name: 'Maple Syrup', location: 'Pantry' });
    const results = await findItems('MAPLE');
    expect(results).toHaveLength(1);
  });

  it('persists a photo path unchanged, without touching the file itself', async () => {
    const item = await addItem({
      name: 'Router',
      location: 'Office Shelf',
      photoPath: 'photos/router.jpg',
    });

    const fetched = await getItem(item.id);

    expect(fetched?.photoPath).toBe('photos/router.jpg');
  });

  describe('findExactItem', () => {
    it('matches the same name and location, case-insensitively', async () => {
      const item = await addItem({ name: 'Oil', location: 'Pantry' });
      const found = await findExactItem('oil', 'PANTRY');
      expect(found?.id).toBe(item.id);
    });

    it('does not match a partial name', async () => {
      await addItem({ name: 'Olive Oil', location: 'Pantry' });
      const found = await findExactItem('oil', 'Pantry');
      expect(found).toBeNull();
    });

    it('does not match the same name in a different location', async () => {
      await addItem({ name: 'Oil', location: 'Pantry' });
      const found = await findExactItem('Oil', 'Garage');
      expect(found).toBeNull();
    });
  });
});
