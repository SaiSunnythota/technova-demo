// Authentication for the MCP endpoint.
// MCP_AUTH_MODE:
//   api_key -> require MCP_API_KEY via "Authorization: Bearer <key>" or "X-API-Key: <key>"   (default)
//   oauth   -> require a bearer access token issued by POST /oauth/token (OAuth 2.0 client credentials)
//   both    -> accept either an API key or an OAuth access token
//   none    -> no auth (local testing ONLY)
import crypto from 'node:crypto';

export const AUTH_MODE = (process.env.MCP_AUTH_MODE || 'api_key').toLowerCase();
const API_KEY = process.env.MCP_API_KEY || '';
const CLIENT_ID = process.env.OAUTH_CLIENT_ID || '';
const CLIENT_SECRET = process.env.OAUTH_CLIENT_SECRET || '';
const SIGNING_SECRET = process.env.OAUTH_SIGNING_SECRET || CLIENT_SECRET || API_KEY || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL = Number(process.env.OAUTH_TOKEN_TTL_SECONDS) || 3600;

const b64url = (buf) => Buffer.from(buf).toString('base64url');

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length > 0 && ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

function signToken(sub) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = b64url(JSON.stringify({ sub, iss: 'technova-mcp', aud: 'technova-mcp', iat: now, exp: now + TOKEN_TTL, scope: 'mcp:tools' }));
  const sig = b64url(crypto.createHmac('sha256', SIGNING_SECRET).update(`${header}.${payload}`).digest());
  return `${header}.${payload}.${sig}`;
}

function verifyToken(token) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return false;
  const [h, p, s] = parts;
  const expected = b64url(crypto.createHmac('sha256', SIGNING_SECRET).update(`${h}.${p}`).digest());
  if (!safeEqual(s, expected)) return false;
  try {
    const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
    return payload.exp > Math.floor(Date.now() / 1000) && payload.aud === 'technova-mcp';
  } catch {
    return false;
  }
}

export function validateConfig() {
  const problems = [];
  if (['api_key', 'both'].includes(AUTH_MODE) && !API_KEY) problems.push('MCP_API_KEY is required when MCP_AUTH_MODE is api_key/both');
  if (['oauth', 'both'].includes(AUTH_MODE) && (!CLIENT_ID || !CLIENT_SECRET)) problems.push('OAUTH_CLIENT_ID and OAUTH_CLIENT_SECRET are required when MCP_AUTH_MODE is oauth/both');
  if (!['api_key', 'oauth', 'both', 'none'].includes(AUTH_MODE)) problems.push(`Unknown MCP_AUTH_MODE "${AUTH_MODE}"`);
  return problems;
}

function unauthorized(res, message) {
  const req = res.req;
  const base = (process.env.PUBLIC_MCP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
  res.set('WWW-Authenticate', `Bearer realm="technova-mcp", resource_metadata="${base}/.well-known/oauth-protected-resource"`);
  return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message }, id: null });
}

export function requireAuth(req, res, next) {
  if (AUTH_MODE === 'none') return next();
  const header = req.get('authorization') || '';
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  const apiKey = req.get('x-api-key') || '';

  if (['api_key', 'both'].includes(AUTH_MODE) && (safeEqual(bearer, API_KEY) || safeEqual(apiKey, API_KEY))) {
    req.authClient = 'api_key';
    return next();
  }
  if (['oauth', 'both'].includes(AUTH_MODE) && bearer && verifyToken(bearer)) {
    req.authClient = 'oauth';
    return next();
  }
  if (!bearer && !apiKey) return unauthorized(res, 'Missing credentials');
  // Non-sensitive hints to help diagnose client configuration (never reveals the key).
  const got = bearer || apiKey;
  const hints = [];
  if (/\{!\$?Credential/i.test(got) || got.includes('{!')) hints.push('received an unresolved Salesforce merge field; check the External Credential parameter name');
  if (/\s/.test(got)) hints.push('key contains whitespace');
  if (API_KEY && got.length !== API_KEY.length) hints.push('key length differs from the configured MCP_API_KEY');
  else if (API_KEY) hints.push('key length matches but value differs');
  return unauthorized(res, `Invalid credentials${hints.length ? ` (hint: ${hints.join('; ')})` : ''}`);
}

// OAuth 2.0 client-credentials token endpoint (RFC 6749 §4.4).
export function tokenEndpoint(req, res) {
  if (!['oauth', 'both'].includes(AUTH_MODE)) {
    return res.status(400).json({ error: 'unsupported_grant_type', error_description: 'OAuth is not enabled on this server.' });
  }
  let { grant_type, client_id, client_secret } = req.body || {};
  const basic = req.get('authorization') || '';
  if (basic.toLowerCase().startsWith('basic ')) {
    const [id, secret] = Buffer.from(basic.slice(6), 'base64').toString().split(':');
    client_id = decodeURIComponent(id || '');
    client_secret = decodeURIComponent(secret || '');
  }
  if (grant_type !== 'client_credentials') {
    return res.status(400).json({ error: 'unsupported_grant_type', error_description: 'Only client_credentials is supported.' });
  }
  if (!safeEqual(client_id, CLIENT_ID) || !safeEqual(client_secret, CLIENT_SECRET)) {
    return res.status(401).json({ error: 'invalid_client', error_description: 'Invalid client credentials.' });
  }
  res.set('Cache-Control', 'no-store');
  return res.json({ access_token: signToken(client_id), token_type: 'Bearer', expires_in: TOKEN_TTL, scope: 'mcp:tools' });
}
