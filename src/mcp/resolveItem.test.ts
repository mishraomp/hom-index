import 'dotenv/config';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../db/client.js';
import { addItem } from '../db/items.js';
import { resolveOneItem } from './resolveItem.js';

beforeEach(async () => {
  await pool.query('DELETE FROM items');
});

afterAll(async () => {
  await pool.end();
});

describe('resolveOneItem', () => {
  it('returns found when exactly one item matches', async () => {
    const item = await addItem({ name: 'Maple Syrup', location: 'Pantry' });

    const result = await resolveOneItem('maple');

    expect(result.status).toBe('found');
    expect(result.status === 'found' && result.item.id).toBe(item.id);
  });

  it('returns not_found when nothing matches', async () => {
    const result = await resolveOneItem('nonexistent item');
    expect(result.status).toBe('not_found');
  });

  it('returns ambiguous with all matches when multiple items share a name', async () => {
    await addItem({ name: 'Oil', location: 'Pantry' });
    await addItem({ name: 'Motor Oil', location: 'Garage' });

    const result = await resolveOneItem('oil');

    expect(result.status).toBe('ambiguous');
    expect(result.status === 'ambiguous' && result.matches).toHaveLength(2);
  });

  it('narrows an ambiguous match down to found using location', async () => {
    await addItem({ name: 'Oil', location: 'Pantry' });
    await addItem({ name: 'Oil', location: 'Garage' });

    const result = await resolveOneItem('oil', 'garage');

    expect(result.status).toBe('found');
    expect(result.status === 'found' && result.item.location).toBe('Garage');
  });
});
