// Client for the TechNova backend internal API (single source of truth for data).
const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');
const TOKEN = process.env.INTERNAL_API_TOKEN || '';

export class BackendError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function call(method, path, body) {
  let res;
  try {
    res = await fetch(`${BACKEND_URL}/api/internal${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-Internal-Token': TOKEN },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new BackendError(503, 'BACKEND_UNAVAILABLE', `The TechNova store system is temporarily unavailable (${e.name === 'TimeoutError' ? 'timeout' : e.message}). Please try again shortly.`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data.error || {};
    throw new BackendError(res.status, err.code || 'BACKEND_ERROR', err.message || `Backend error ${res.status}`, err.details);
  }
  return data;
}

export const backend = {
  getOrder: (id) => call('GET', `/orders/${encodeURIComponent(id)}`),
  cancelOrder: (id, body) => call('POST', `/orders/${encodeURIComponent(id)}/cancel`, body),
  getShipment: (tn) => call('GET', `/shipments/${encodeURIComponent(tn)}`),
  findProducts: (q) => call('GET', `/products/search?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`),
  createTicket: (body) => call('POST', '/tickets', body),
  log: (entry) => call('POST', '/mcp-logs', entry).catch(() => {}), // best effort, never blocks
  health: async () => {
    try {
      const r = await fetch(`${BACKEND_URL}/api/health`, { signal: AbortSignal.timeout(4000) });
      return r.ok ? 'ok' : `error ${r.status}`;
    } catch {
      return 'unreachable';
    }
  },
};
