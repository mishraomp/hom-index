import 'dotenv/config';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool } from '../db/client.js';
import { createHttpServer } from './httpServer.js';

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  server = createHttpServer();
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://localhost:${port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
});

beforeEach(async () => {
  await pool.query('DELETE FROM items');
});

async function rpc(method: string, params?: unknown, id = 1) {
  const res = await fetch(`${baseUrl}/mcp`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
  });
  return { status: res.status, body: await res.json() };
}

describe('home-inventory MCP HTTP server', () => {
  it('GET /health returns 200', async () => {
    const res = await fetch(`${baseUrl}/health`);
    expect(res.status).toBe(200);
  });

  it('GET /mcp is rejected with 405 (stateless: no SSE resumption)', async () => {
    const res = await fetch(`${baseUrl}/mcp`);
    expect(res.status).toBe(405);
  });

  it('lists all four tools over real HTTP, no prior initialize needed', async () => {
    const { status, body } = await rpc('tools/list');
    expect(status).toBe(200);
    expect(body.result.tools.map((t: { name: string }) => t.name).sort()).toEqual([
      'add_item',
      'find_items',
      'remove_item',
      'update_item',
    ]);
  });

  it('round-trips add_item then find_items through real HTTP + real Postgres', async () => {
    const add = await rpc(
      'tools/call',
      { name: 'add_item', arguments: { name: 'Maple Syrup', location: 'Pantry' } },
      1
    );
    expect(add.body.result.content[0].text).toContain('Added');

    const find = await rpc('tools/call', { name: 'find_items', arguments: { name: 'maple' } }, 2);
    expect(find.body.result.content[0].text).toContain('Pantry');
  });
});
