import 'dotenv/config';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/server';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { handleAddItem, handleFindItems, handleRemoveItem, handleUpdateItem } from './tools.js';
import type { ToolResult } from './tools.js';
import { log } from './log.js';

function toContent(result: ToolResult) {
  return { content: [{ type: 'text' as const, text: result.message }] };
}

function withLogging<Args>(tool: string, handler: (args: Args) => Promise<ToolResult>) {
  return async (args: Args) => {
    const start = Date.now();
    try {
      const result = await handler(args);
      log('tool_call', { tool, arguments: args, message: result.message, durationMs: Date.now() - start });
      return toContent(result);
    } catch (error) {
      log('tool_call_error', {
        tool,
        arguments: args,
        error: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - start,
      });
      throw error;
    }
  };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: 'home-inventory', version: '0.1.0' });

  server.registerTool(
    'add_item',
    {
      description:
        'Add a household item to the inventory, or increase its quantity if an item with the same name already exists at the same location. Use when the user says they bought, acquired, or are adding something to their home inventory.',
      inputSchema: z.object({
        name: z.string().min(1).describe('The item name, e.g. "Maple Syrup"'),
        location: z.string().min(1).describe('Where the item is stored, e.g. "Pantry"'),
        quantity: z.number().int().positive().optional().describe('How many to add (default 1)'),
      }),
    },
    withLogging('add_item', handleAddItem)
  );

  server.registerTool(
    'update_item',
    {
      description:
        "Update an existing household item's name, location, or quantity. Identify the item by its current name (and current location, if multiple items share a name). Provide at least one of set_name, set_location, or set_quantity. If unsure which item is meant, ask the user before calling.",
      inputSchema: z.object({
        name: z.string().min(1).describe('The current name of the item to update'),
        location: z.string().optional().describe("The item's current location, to disambiguate if needed"),
        set_name: z.string().min(1).optional().describe('New name for the item'),
        set_location: z.string().min(1).optional().describe('New location for the item'),
        set_quantity: z.number().int().min(0).optional().describe('New total quantity for the item (absolute, not a delta)'),
      }),
    },
    withLogging('update_item', handleUpdateItem)
  );

  server.registerTool(
    'remove_item',
    {
      description:
        'Permanently remove a household item from the inventory. Identify it by name (and location, if the name alone is ambiguous). If unsure which item is meant, ask the user before calling.',
      inputSchema: z.object({
        name: z.string().min(1).describe('The name of the item to remove'),
        location: z.string().optional().describe("The item's location, to disambiguate if needed"),
      }),
    },
    withLogging('remove_item', handleRemoveItem)
  );

  server.registerTool(
    'find_items',
    {
      description:
        "Look up household items by name — answers both 'where is X' and 'how many X do I have'. Returns every matching item with its location and quantity.",
      inputSchema: z.object({
        name: z.string().min(1).describe('The item name to search for (partial match ok)'),
        location: z.string().optional().describe('Optionally narrow the search to a specific location'),
      }),
      annotations: { readOnlyHint: true },
    },
    withLogging('find_items', handleFindItems)
  );

  return server;
}

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error('Fatal error starting home-inventory MCP server:', error);
    process.exit(1);
  });
}
