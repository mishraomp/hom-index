import 'dotenv/config';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { pool } from '../db/client.js';
import { createServer } from './server.js';

async function connectedClient() {
  const server = createServer();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as Array<{ type: string; text?: string }>;
  return first?.type === 'text' ? (first.text ?? '') : '';
}

beforeEach(async () => {
  await pool.query('DELETE FROM items');
});

afterAll(async () => {
  await pool.end();
});

describe('home-inventory MCP server', () => {
  it('lists add_item, update_item, remove_item, and find_items', async () => {
    const client = await connectedClient();

    const { tools } = await client.listTools();

    expect(tools.map((t) => t.name).sort()).toEqual(['add_item', 'find_items', 'remove_item', 'update_item']);
  });

  it('calls add_item through the real protocol layer', async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: 'add_item',
      arguments: { name: 'Maple Syrup', location: 'Pantry' },
    });

    expect(textOf(result)).toContain('Added');
  });

  it('calls update_item and remove_item through the real protocol layer', async () => {
    const client = await connectedClient();
    await client.callTool({ name: 'add_item', arguments: { name: 'Oil', location: 'Pantry', quantity: 2 } });

    const updated = await client.callTool({
      name: 'update_item',
      arguments: { name: 'oil', set_quantity: 5 },
    });
    expect(textOf(updated)).toContain('now 5');

    const removed = await client.callTool({ name: 'remove_item', arguments: { name: 'oil' } });
    expect(textOf(removed)).toContain('Removed');
  });

  it('calls find_items through the real protocol layer', async () => {
    const client = await connectedClient();
    await client.callTool({ name: 'add_item', arguments: { name: 'Maple Syrup', location: 'Pantry', quantity: 3 } });

    const result = await client.callTool({ name: 'find_items', arguments: { name: 'maple' } });

    const text = textOf(result);
    expect(text).toContain('Pantry');
    expect(text).toContain('3');
  });

  it('flags an invalid add_item call as an error via schema validation', async () => {
    const client = await connectedClient();

    const result = await client.callTool({
      name: 'add_item',
      arguments: { name: '', location: 'Pantry' },
    });

    expect(result.isError).toBe(true);
  });
});
