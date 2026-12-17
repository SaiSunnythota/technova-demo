// TechNova Store MCP server: official MCP SDK, Streamable HTTP transport (stateless).
import express from 'express';
import cors from 'cors';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { z } from 'zod';
import { requireAuth, tokenEndpoint, validateConfig, AUTH_MODE } from './auth.js';
import { backend, BackendError } from './backendClient.js';
import { ToolInputError } from './tools/errors.js';
import getOrderStatus from './tools/getOrderStatus.js';
import trackShipment from './tools/trackShipment.js';
import checkProductStock from './tools/checkProductStock.js';
import cancelOrder from './tools/cancelOrder.js';
import createSupportTicket from './tools/createSupportTicket.js';

const SERVER_NAME = 'technova-store-mcp';
const VERSION = '1.0.0';
const PORT = Number(process.env.PORT) || 3001;
const MCP_PATH = '/mcp';
const JSON_RESPONSE = process.env.MCP_JSON_RESPONSE !== 'false'; // plain JSON responses by default (widest client compatibility)
const TOOLS = [getOrderStatus, trackShipment, checkProductStock, cancelOrder, createSupportTicket];

const log = (level, msg, extra = {}) => console.log(JSON.stringify({ ts: new Date().toISOString(), level, msg, ...extra }));

const problems = validateConfig();
if (problems.length) {
  problems.forEach((p) => log('error', p));
  process.exit(1);
}
if (AUTH_MODE === 'none') log('warn', 'MCP_AUTH_MODE=none: the MCP endpoint is UNAUTHENTICATED. Use only for local testing.');

function summarize(result) {
  // keep monitor logs small; never contains secrets
  const s = JSON.stringify(result);
  return s.length > 1500 ? { ...result, shipment_history: result.shipment_history ? `[${result.shipment_history.length} events]` : undefined } : result;
}

function buildServer(client) {
  const server = new McpServer(
    { name: SERVER_NAME, version: VERSION },
    { instructions: 'Tools for the TechNova Store e-commerce system: order status, shipment tracking, product stock, order cancellation (requires explicit customer confirmation) and support tickets. Never invent order or shipment data; always call a tool.' }
  );

  for (const tool of TOOLS) {
    server.registerTool(tool.name, tool.config, async (args) => {
      const started = Date.now();
      try {
        const result = await tool.handler(args);
        const duration_ms = Date.now() - started;
        log('info', 'tool_call', { tool: tool.name, success: true, duration_ms, client });
        backend.log({ tool: tool.name, arguments: args, success: true, duration_ms, result_summary: summarize(result), client });
        return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }], structuredContent: result };
      } catch (err) {
        const duration_ms = Date.now() - started;
        const known = err instanceof BackendError || err instanceof ToolInputError;
        const error = {
          success: false,
          error_code: known ? err.code : 'INTERNAL_ERROR',
          message: known ? err.message : 'An unexpected error occurred while processing the request.',
          ...(err.details ? { details: err.details } : {}),
        };
        log(known ? 'warn' : 'error', 'tool_call', { tool: tool.name, success: false, duration_ms, error_code: error.error_code, error: known ? err.message : String(err?.stack || err), client });
        backend.log({ tool: tool.name, arguments: args, success: false, duration_ms, error: { code: error.error_code, message: error.message }, client });
        return { isError: true, content: [{ type: 'text', text: JSON.stringify(error, null, 2) }], structuredContent: error };
      }
    });
  }
  return server;
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(cors({ exposedHeaders: ['Mcp-Session-Id'], allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key', 'Mcp-Session-Id', 'Mcp-Protocol-Version', 'Accept'] }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

// Health & public metadata (no secrets)
app.get('/health', async (req, res) => {
  const publicBase = process.env.PUBLIC_MCP_URL || `${req.protocol}://${req.get('host')}`;
  res.json({
    status: 'ok',
    server: SERVER_NAME,
    version: VERSION,
    transport: 'streamable-http',
    public_endpoint: new URL(MCP_PATH, publicBase).toString(),
    auth_mode: AUTH_MODE,
    backend: await backend.health(),
    tools: TOOLS.map((t) => t.name),
    time: new Date().toISOString(),
  });
});

app.get('/tools', (_req, res) => {
  res.json({
    tools: TOOLS.map((t) => ({
      name: t.name,
      title: t.config.title,
      description: t.config.description,
      inputSchema: zodToJsonSchema(z.object(t.config.inputSchema), { target: 'jsonSchema7', $refStrategy: 'none' }),
    })),
  });
});

app.get('/', (_req, res) => res.json({ name: SERVER_NAME, version: VERSION, mcp_endpoint: MCP_PATH, health: '/health' }));

// OAuth 2.0 client credentials (only active when MCP_AUTH_MODE is oauth/both)
app.post(['/oauth/token', '/token'], (req, res, next) => {
  const started = Date.now();
  res.on('finish', () => {
    const ok = res.statusCode === 200;
    const entry = { tool: 'oauth_token_request', arguments: { grant_type: req.body?.grant_type || null, scope: req.body?.scope || null, client_auth: (req.get('authorization') || '').toLowerCase().startsWith('basic ') ? 'basic' : (req.body?.client_id ? 'post' : 'none'), user_agent: (req.get('user-agent') || '').slice(0, 60) }, success: ok, duration_ms: Date.now() - started, result_summary: ok ? { token_issued: true } : null, error: ok ? null : { code: `HTTP_${res.statusCode}`, message: 'Token request rejected' } };
    log(ok ? 'info' : 'warn', 'oauth_token', { status: res.statusCode, ...entry.arguments });
    backend.log(entry);
  });
  tokenEndpoint(req, res, next);
});

// OAuth discovery metadata (RFC 8414 / RFC 9728) so MCP clients can locate the token endpoint.
const baseUrl = (req) => (process.env.PUBLIC_MCP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
const authServerMetadata = (req) => ({
  issuer: baseUrl(req),
  token_endpoint: `${baseUrl(req)}/oauth/token`,
  grant_types_supported: ['client_credentials'],
  token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post'],
  response_types_supported: ['token'],
  scopes_supported: ['mcp:tools'],
});
app.get(['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/.well-known/oauth-authorization-server/mcp'], (req, res) => res.json(authServerMetadata(req)));
app.get(['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'], (req, res) =>
  res.json({ resource: `${baseUrl(req)}${MCP_PATH}`, authorization_servers: [baseUrl(req)], scopes_supported: ['mcp:tools'], bearer_methods_supported: ['header'] })
);

// MCP Streamable HTTP endpoint. Stateless: a fresh server+transport per request.
app.post(MCP_PATH, requireAuth, async (req, res) => {
  const server = buildServer(req.get('user-agent')?.slice(0, 80) || req.authClient);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: JSON_RESPONSE });
  res.on('close', () => {
    transport.close().catch(() => {});
    server.close().catch(() => {});
  });
  try {
    const method = Array.isArray(req.body) ? req.body.map((m) => m.method).join(',') : req.body?.method;
    log('debug', 'mcp_request', { method });
    if (method && !String(method).includes('tools/call') && !String(method).startsWith('notifications')) backend.log({ tool: `mcp:${method}`, arguments: { auth: req.authClient, user_agent: (req.get('user-agent') || '').slice(0, 60) }, success: true, duration_ms: 0, result_summary: { method } });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    log('error', 'mcp_request_failed', { error: String(err?.stack || err) });
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
  }
});

// Stateless server: no standalone SSE stream or session termination.
const methodNotAllowed = (_req, res) =>
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed. Use POST for MCP requests (stateless Streamable HTTP).' }, id: null });
app.get(MCP_PATH, requireAuth, methodNotAllowed);
app.delete(MCP_PATH, requireAuth, methodNotAllowed);

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error: invalid JSON' }, id: null });
  log('error', 'unhandled', { error: String(err?.stack || err) });
  res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
});

app.listen(PORT, () => log('info', 'TechNova MCP server listening', { port: PORT, path: MCP_PATH, auth_mode: AUTH_MODE, json_response: JSON_RESPONSE, tools: TOOLS.map((t) => t.name) }));
