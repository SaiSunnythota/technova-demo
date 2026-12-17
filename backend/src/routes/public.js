// Public REST API used by the TechNova Store website.
import { Router } from 'express';
import * as svc from '../services.js';

const r = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

r.get('/products', wrap(async (_req, res) => res.json(await svc.listProducts())));
r.get('/products/search', wrap(async (req, res) => res.json(await svc.findProducts(req.query))));

r.get('/orders', wrap(async (_req, res) => res.json(await svc.listOrders())));
r.get('/orders/:id', wrap(async (req, res) => res.json(await svc.getOrder(req.params.id))));

r.get('/shipments/:tracking', wrap(async (req, res) => res.json(await svc.getShipment(req.params.tracking))));

r.get('/tickets', wrap(async (_req, res) => res.json(await svc.listTickets())));
r.post('/tickets', wrap(async (req, res) => res.status(201).json(await svc.createTicket(req.body || {}, 'Website'))));

r.post('/cart/checkout', wrap(async (req, res) => res.status(201).json(await svc.checkout(req.body || {}))));

r.get('/categories', (_req, res) => res.json(svc.TICKET_CATEGORIES));

// Read-only view of MCP activity for the monitoring page (no secrets stored).
r.get('/mcp-logs', wrap(async (req, res) => res.json(await svc.listMcpLogs(Number(req.query.limit) || 50))));

// Public, non-sensitive MCP server info for the monitor page.
r.get('/mcp-info', wrap(async (_req, res) => {
  const base = process.env.MCP_SERVER_URL || null;
  let health = null;
  let tools = [];
  if (base) {
    try {
      const ctrl = AbortSignal.timeout(4000);
      const [h, t] = await Promise.all([
        fetch(new URL('/health', base), { signal: ctrl }).then((x) => x.json()),
        fetch(new URL('/tools', base), { signal: ctrl }).then((x) => x.json()),
      ]);
      health = h;
      tools = t.tools || [];
    } catch (e) {
      health = { status: 'unreachable', error: e.message };
    }
  }
  res.json({ configured: Boolean(base), endpoint: base ? new URL('/mcp', base).toString() : null, health, tools });
}));

export default r;
