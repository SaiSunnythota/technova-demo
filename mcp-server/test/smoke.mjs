// End-to-end smoke test for the TechNova MCP server using the official MCP client.
// Usage:
//   MCP_URL=http://localhost:3001/mcp MCP_API_KEY=... BACKEND_URL=http://localhost:4000 node test/smoke.mjs
// Set SKIP_MUTATIONS=true to run read-only checks only (e.g. against a live demo).
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const MCP_URL = process.env.MCP_URL || 'http://localhost:3001/mcp';
const API_KEY = process.env.MCP_API_KEY || '';
const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:4000').replace(/\/$/, '');
const SKIP_MUTATIONS = process.env.SKIP_MUTATIONS === 'true';

let passed = 0;
let failed = 0;
const check = (name, cond, extra = '') => {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name} ${extra}`); }
};
const parse = (r) => r.structuredContent ?? JSON.parse(r.content?.[0]?.text || '{}');

async function connect(key) {
  const client = new Client({ name: 'technova-smoke-test', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    requestInit: { headers: key ? { Authorization: `Bearer ${key}` } : {} },
  });
  await client.connect(transport);
  return client;
}

console.log(`\nTechNova MCP smoke test → ${MCP_URL}\n`);

// 1. Auth is enforced
const bad = await fetch(MCP_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer wrong-key' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
});
check('wrong API key is rejected with 401', bad.status === 401 || !API_KEY, `(got ${bad.status})`);

const client = await connect(API_KEY);

// 2. Discovery
const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check('5 tools discoverable', names.length === 5, JSON.stringify(names));
for (const n of ['get_order_status', 'track_shipment', 'check_product_stock', 'cancel_order', 'create_support_ticket']) {
  const t = tools.find((x) => x.name === n);
  check(`tool ${n} has description + input schema`, t && t.description && t.inputSchema?.type === 'object');
}

// 3. get_order_status
let r = await client.callTool({ name: 'get_order_status', arguments: { order_id: 'TN1002' } });
check('get_order_status TN1002 returns order', !r.isError && parse(r).order_id === 'TN1002' && parse(r).tracking_number);
r = await client.callTool({ name: 'get_order_status', arguments: { order_id: 'TN9999' } });
check('get_order_status unknown order → ORDER_NOT_FOUND', r.isError && parse(r).error_code === 'ORDER_NOT_FOUND');
r = await client.callTool({ name: 'get_order_status', arguments: { order_id: 'hello' } });
check('get_order_status malformed id → INVALID_ORDER_ID', r.isError && parse(r).error_code === 'INVALID_ORDER_ID');
try {
  r = await client.callTool({ name: 'get_order_status', arguments: {} });
  check('get_order_status missing param → error', r.isError === true);
} catch (e) {
  check('get_order_status missing param → error', true);
}

// 4. track_shipment
r = await client.callTool({ name: 'track_shipment', arguments: { tracking_number: 'TRK23456' } });
check('track_shipment TRK23456 returns history', !r.isError && parse(r).shipment_history?.length > 0 && parse(r).current_location);
r = await client.callTool({ name: 'track_shipment', arguments: { tracking_number: 'TRK00000' } });
check('track_shipment unknown → TRACKING_NOT_FOUND', r.isError && parse(r).error_code === 'TRACKING_NOT_FOUND');

// 5. check_product_stock
r = await client.callTool({ name: 'check_product_stock', arguments: { product_name: 'MacBook Pro' } });
check('check_product_stock by name', !r.isError && parse(r).products[0].product_id === 'PRD001');
r = await client.callTool({ name: 'check_product_stock', arguments: { product_id: 'PRD005' } });
check('check_product_stock by id (out of stock)', !r.isError && parse(r).products[0].availability_status === 'Out of Stock');
r = await client.callTool({ name: 'check_product_stock', arguments: {} });
check('check_product_stock no params → MISSING_PARAMETER', r.isError && parse(r).error_code === 'MISSING_PARAMETER');
r = await client.callTool({ name: 'check_product_stock', arguments: { product_name: 'Flux Capacitor' } });
check('check_product_stock unknown → PRODUCT_NOT_FOUND', r.isError && parse(r).error_code === 'PRODUCT_NOT_FOUND');

if (!SKIP_MUTATIONS) {
  // 6. cancel_order
  r = await client.callTool({ name: 'cancel_order', arguments: { order_id: 'TN1001', customer_confirmation: false } });
  check('cancel_order without confirmation → CONFIRMATION_REQUIRED', r.isError && parse(r).error_code === 'CONFIRMATION_REQUIRED');
  let o = await (await fetch(`${BACKEND_URL}/api/orders/TN1001`)).json();
  check('order unchanged after unconfirmed cancel', o.order_status !== 'Cancelled');
  r = await client.callTool({ name: 'cancel_order', arguments: { order_id: 'TN1002', customer_confirmation: true } });
  check('cancel_order shipped order → NOT_ELIGIBLE', r.isError && parse(r).error_code === 'NOT_ELIGIBLE');
  const stockBefore = (await (await fetch(`${BACKEND_URL}/api/products`)).json()).find((p) => p.product_id === 'PRD001').stock;
  r = await client.callTool({ name: 'cancel_order', arguments: { order_id: 'TN1001', customer_confirmation: true } });
  check('cancel_order TN1001 confirmed → Cancelled', !r.isError && parse(r).order_status === 'Cancelled', JSON.stringify(parse(r)));
  o = await (await fetch(`${BACKEND_URL}/api/orders/TN1001`)).json();
  check('website API reflects cancellation', o.order_status === 'Cancelled');
  const stockAfter = (await (await fetch(`${BACKEND_URL}/api/products`)).json()).find((p) => p.product_id === 'PRD001').stock;
  check('stock restored after cancellation', stockAfter === stockBefore + 1, `${stockBefore} → ${stockAfter}`);
  r = await client.callTool({ name: 'cancel_order', arguments: { order_id: 'TN1001', customer_confirmation: true } });
  check('cancel_order again → ALREADY_CANCELLED', r.isError && parse(r).error_code === 'ALREADY_CANCELLED');

  // 7. create_support_ticket
  const ticketArgs = { customer_name: 'Liam Chen', customer_email: 'liam.chen@example.com', issue_category: 'Damaged Product', issue_description: 'Headphones arrived with a cracked headband.', order_id: 'TN1003' };
  const t1 = parse(await client.callTool({ name: 'create_support_ticket', arguments: ticketArgs }));
  const t2 = parse(await client.callTool({ name: 'create_support_ticket', arguments: { ...ticketArgs, order_id: '' } }));
  check('create_support_ticket returns ticket id', /^TKT-\d{8}-[0-9A-F]{4}$/.test(t1.ticket_id || ''), JSON.stringify(t1));
  check('ticket ids are unique', t1.ticket_id && t2.ticket_id && t1.ticket_id !== t2.ticket_id);
  const tickets = await (await fetch(`${BACKEND_URL}/api/tickets`)).json();
  check('ticket visible in website records', tickets.some((t) => t.ticket_id === t1.ticket_id));
  r = await client.callTool({ name: 'create_support_ticket', arguments: { ...ticketArgs, customer_email: 'not-an-email' } });
  check('create_support_ticket bad email → INVALID_EMAIL', r.isError && parse(r).error_code === 'INVALID_EMAIL');
  r = await client.callTool({ name: 'create_support_ticket', arguments: { ...ticketArgs, issue_category: 'Aliens' } });
  check('create_support_ticket bad category → INVALID_CATEGORY', r.isError && parse(r).error_code === 'INVALID_CATEGORY');
}

// 8. Monitor logs captured
const logs = await (await fetch(`${BACKEND_URL}/api/mcp-logs?limit=5`)).json();
check('tool invocations logged for monitor page', Array.isArray(logs) && logs.length > 0);

await client.close();
console.log(`\n${passed} passed, ${failed} failed\n`);
process.exit(failed ? 1 : 0);
