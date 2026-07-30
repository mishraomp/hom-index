import { createServer as createNodeHttpServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { createMcpExpressApp } from '@modelcontextprotocol/express';
import { NodeStreamableHTTPServerTransport } from '@modelcontextprotocol/node';
import { createServer as createMcpServer } from './server.js';
import { pool } from '../db/client.js';
import { log } from './log.js';

// cloudflared forwards the public tunnel hostname in the Host header; createMcpExpressApp's
// DNS-rebinding guard defaults to localhost-only, so it must be allow-listed explicitly
// (see README's "Remote access via Streamable HTTP + Cloudflare Tunnel" section).
const TUNNEL_HOSTNAME = 'mcp-home-index.ishaaniconsulting.ca';

function jsonRpcError(res: ServerResponse, status: number, code: number, message: string) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(
    JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null })
  );
}

async function handleMcpRequest(req: IncomingMessage, res: ServerResponse, body: unknown): Promise<void> {
  const mcpServer = createMcpServer();
  const transport = new NodeStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    transport.close();
    mcpServer.close();
  });

  try {
    await mcpServer.connect(transport);
    // createMcpExpressApp() already parsed the body via express.json(), which drains the
    // request stream — pass it through rather than letting the transport try to read again.
    await transport.handleRequest(req, res, body);
  } catch (error) {
    console.error('Error handling MCP request:', error);
    if (!res.headersSent) jsonRpcError(res, 500, -32603, 'Internal server error');
  }
}

export function createHttpServer(): Server {
  const app = createMcpExpressApp({
    allowedHosts: [TUNNEL_HOSTNAME, 'localhost', '127.0.0.1'],
    allowedOrigins: [TUNNEL_HOSTNAME],
  });

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      log('http_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
        clientIp: req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress,
        cfRay: req.headers['cf-ray'],
        accessUser: req.headers['cf-access-authenticated-user-email'],
        userAgent: req.headers['user-agent'],
      });
    });
    next();
  });

  app.get('/health', (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok');
  });

  // app.all (not app.post) so non-POST requests fall through to our own 405 rather than
  // Express's default 404 for an unmatched method on this path.
  app.all('/mcp', (req, res) => {
    if (req.method !== 'POST') {
      jsonRpcError(res, 405, -32000, 'Method not allowed.');
      return;
    }
    void handleMcpRequest(req, res, req.body);
  });

  app.use((_req, res) => {
    res.writeHead(404).end();
  });

  return createNodeHttpServer(app);
}

async function main() {
  const port = Number(process.env.PORT) || 3000;
  const server = createHttpServer();
  await new Promise<void>((resolve) => server.listen(port, resolve));
  console.log(`home-inventory MCP HTTP server listening on port ${port}`);

  const shutdown = async () => {
    console.log('Shutting down HTTP server...');
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await pool.end();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error('Fatal error starting home-inventory MCP HTTP server:', error);
    process.exit(1);
  });
}
