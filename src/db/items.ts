import { pool } from './client.js';
import type { Item, NewItem, ItemUpdate } from './types.js';

interface ItemRow {
  id: string;
  name: string;
  location: string;
  quantity: number;
  photo_path: string | null;
  created_at: string;
  updated_at: string;
}

function toItem(row: ItemRow): Item {
  return {
    id: row.id,
    name: row.name,
    location: row.location,
    quantity: row.quantity,
    photoPath: row.photo_path,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function addItem(input: NewItem): Promise<Item> {
  const { rows } = await pool.query<ItemRow>(
    `INSERT INTO items (name, location, quantity, photo_path)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [input.name, input.location, input.quantity ?? 1, input.photoPath ?? null]
  );
  return toItem(rows[0]);
}

export async function getItem(id: string): Promise<Item | null> {
  const { rows } = await pool.query<ItemRow>('SELECT * FROM items WHERE id = $1', [id]);
  return rows[0] ? toItem(rows[0]) : null;
}

// Exact (not fuzzy) match, used only to decide whether `add_item` should increment
// an existing row instead of inserting a new one. A loose match here risks silently
// bumping the wrong item's quantity.
export async function findExactItem(name: string, location: string): Promise<Item | null> {
  const { rows } = await pool.query<ItemRow>(
    'SELECT * FROM items WHERE lower(name) = lower($1) AND lower(location) = lower($2)',
    [name, location]
  );
  return rows[0] ? toItem(rows[0]) : null;
}

// Photo files themselves are never written here — only the relative path is
// persisted. How a photo lands in data/photos/ is a later milestone's concern.
export async function updateItem(id: string, updates: ItemUpdate): Promise<Item | null> {
  const fields: string[] = [];
  const values: unknown[] = [];
  let i = 1;

  if (updates.name !== undefined) {
    fields.push(`name = $${i++}`);
    values.push(updates.name);
  }
  if (updates.location !== undefined) {
    fields.push(`location = $${i++}`);
    values.push(updates.location);
  }
  if (updates.quantity !== undefined) {
    fields.push(`quantity = $${i++}`);
    values.push(updates.quantity);
  }
  if (updates.photoPath !== undefined) {
    fields.push(`photo_path = $${i++}`);
    values.push(updates.photoPath);
  }

  if (fields.length === 0) {
    return getItem(id);
  }

  fields.push('updated_at = now()');
  values.push(id);

  const { rows } = await pool.query<ItemRow>(
    `UPDATE items SET ${fields.join(', ')} WHERE id = $${i} RETURNING *`,
    values
  );
  return rows[0] ? toItem(rows[0]) : null;
}

export async function removeItem(id: string): Promise<boolean> {
  const { rowCount } = await pool.query('DELETE FROM items WHERE id = $1', [id]);
  return (rowCount ?? 0) > 0;
}

export async function findItems(query: string, location?: string): Promise<Item[]> {
  if (location) {
    const { rows } = await pool.query<ItemRow>(
      `SELECT * FROM items
       WHERE name ILIKE '%' || $1 || '%' AND location ILIKE '%' || $2 || '%'
       ORDER BY name`,
      [query, location]
    );
    return rows.map(toItem);
  }
  const { rows } = await pool.query<ItemRow>(
    `SELECT * FROM items WHERE name ILIKE '%' || $1 || '%' ORDER BY name`,
    [query]
  );
  return rows.map(toItem);
}
