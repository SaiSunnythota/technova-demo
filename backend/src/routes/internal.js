// Internal API used ONLY by the TechNova MCP server (service-to-service).
// Protected by a shared secret in the X-Internal-Token header.
import { Router } from 'express';
import crypto from 'node:crypto';
import * as svc from '../services.js';
import * as store from '../store.js';

const r = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

r.use((req, res, next) => {
  const expected = process.env.INTERNAL_API_TOKEN;
  if (!expected) {
    return res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'INTERNAL_API_TOKEN is not configured on the backend.' } });
  }
  if (!safeEqual(req.get('x-internal-token') || '', expected)) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Invalid internal token.' } });
  }
  next();
});

r.get('/orders/:id', wrap(async (req, res) => res.json(await svc.getOrder(req.params.id))));
r.post('/orders/:id/cancel', wrap(async (req, res) => {
  const { customer_confirmation, reason } = req.body || {};
  res.json(await svc.cancelOrder(req.params.id, { confirmed: customer_confirmation === true, reason, source: 'Agentforce (MCP)' }));
}));
r.get('/shipments/:tracking', wrap(async (req, res) => res.json(await svc.getShipment(req.params.tracking))));
r.get('/products/search', wrap(async (req, res) => res.json(await svc.findProducts(req.query))));
r.post('/tickets', wrap(async (req, res) => res.status(201).json(await svc.createTicket(req.body || {}, 'Agentforce (MCP)'))));
r.post('/mcp-logs', wrap(async (req, res) => res.status(201).json(await svc.addMcpLog(req.body || {}))));

// Restore the seed data before a demo run.
r.post('/reset', wrap(async (_req, res) => {
  await store.init({ reset: true });
  res.json({ status: 'reset', data_dir: 'seed data restored' });
}));

export default r;
