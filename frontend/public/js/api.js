// Thin client for the TechNova backend REST API (same origin).
const BASE = '/api';

async function request(path, options = {}) {
  const res = await fetch(BASE + path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error?.message || `Request failed (${res.status})`);
    err.code = data?.error?.code;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export const api = {
  products: () => request('/products'),
  orders: () => request('/orders'),
  order: (id) => request(`/orders/${encodeURIComponent(id)}`),
  shipment: (tn) => request(`/shipments/${encodeURIComponent(tn)}`),
  tickets: () => request('/tickets'),
  createTicket: (body) => request('/tickets', { method: 'POST', body }),
  categories: () => request('/categories'),
  checkout: (body) => request('/cart/checkout', { method: 'POST', body }),
  mcpLogs: (limit = 50) => request(`/mcp-logs?limit=${limit}`),
  mcpInfo: () => request('/mcp-info'),
};
