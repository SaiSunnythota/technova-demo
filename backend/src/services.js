// Business rules for TechNova Store. Used by BOTH the website routes and the
// internal API consumed by the MCP server, so behavior is identical everywhere.
import crypto from 'node:crypto';
import * as store from './store.js';

export class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const CANCELLABLE_STATUSES = ['Pending Payment', 'Processing'];
export const TICKET_CATEGORIES = ['Damaged Product', 'Wrong Item', 'Delivery Issue', 'Refund/Return', 'Payment', 'Other'];
const LOW_STOCK_THRESHOLD = 5;

const norm = (s) => String(s ?? '').trim();

export function availability(stock) {
  if (stock <= 0) return 'Out of Stock';
  if (stock <= LOW_STOCK_THRESHOLD) return 'Low Stock';
  return 'In Stock';
}

export function decorateProduct(p) {
  return { ...p, availability_status: availability(p.stock) };
}

// ---------- Products ----------
export async function listProducts() {
  return (await store.read('products')).map(decorateProduct);
}

export async function findProducts({ product_id, product_name }) {
  const id = norm(product_id).toUpperCase();
  const name = norm(product_name).toLowerCase();
  if (!id && !name) throw new AppError(400, 'MISSING_PARAMETER', 'Provide product_id or product_name.');
  const products = await store.read('products');
  let matches = [];
  if (id) matches = products.filter((p) => p.product_id.toUpperCase() === id);
  if (!matches.length && name) {
    const exact = products.filter((p) => p.name.toLowerCase() === name || p.short_name.toLowerCase() === name);
    matches = exact.length
      ? exact
      : products.filter((p) => {
          const hay = `${p.name} ${p.short_name} ${p.category}`.toLowerCase();
          return hay.includes(name) || name.split(/\s+/).every((w) => hay.includes(w));
        });
  }
  if (!matches.length) {
    throw new AppError(404, 'PRODUCT_NOT_FOUND', `No product found matching "${product_id || product_name}".`, {
      available_products: products.map((p) => p.short_name),
    });
  }
  return matches.map(decorateProduct);
}

// ---------- Orders ----------
export function validateOrderId(orderId) {
  const id = norm(orderId).toUpperCase();
  if (!id) throw new AppError(400, 'MISSING_PARAMETER', 'order_id is required.');
  if (!/^TN\d{4}$/.test(id)) throw new AppError(400, 'INVALID_ORDER_ID', `"${orderId}" is not a valid order ID. Order IDs look like TN1001.`);
  return id;
}

export async function listOrders() {
  const orders = await store.read('orders');
  return orders.sort((a, b) => (a.order_id < b.order_id ? 1 : -1));
}

export async function getOrder(orderId) {
  const id = validateOrderId(orderId);
  const order = (await store.read('orders')).find((o) => o.order_id === id);
  if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${id} was not found.`);
  return {
    ...order,
    cancellable: CANCELLABLE_STATUSES.includes(order.order_status),
  };
}

export async function cancelOrder(orderId, { confirmed, reason, source = 'Website' } = {}) {
  const id = validateOrderId(orderId);
  if (confirmed !== true) {
    const order = await getOrder(id);
    throw new AppError(409, 'CONFIRMATION_REQUIRED', `Explicit customer confirmation is required before cancelling order ${id}. Current status: ${order.order_status}.`, {
      order_id: id,
      order_status: order.order_status,
      cancellable: order.cancellable,
    });
  }
  return store.transaction(['orders', 'products', 'shipments'], (state) => {
    const order = state.orders.find((o) => o.order_id === id);
    if (!order) throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${id} was not found.`);
    if (order.order_status === 'Cancelled') {
      throw new AppError(409, 'ALREADY_CANCELLED', `Order ${id} is already cancelled.`, { order_id: id, order_status: order.order_status });
    }
    if (!CANCELLABLE_STATUSES.includes(order.order_status)) {
      throw new AppError(409, 'NOT_ELIGIBLE', `Order ${id} cannot be cancelled because it is already ${order.order_status}. Orders can only be cancelled while ${CANCELLABLE_STATUSES.join(' or ')}.`, {
        order_id: id,
        order_status: order.order_status,
        suggestion: order.order_status === 'Delivered' ? 'The customer can request a return instead (support ticket, category Refund/Return).' : 'The customer can refuse the delivery or request a return once delivered.',
      });
    }
    const previous = order.order_status;
    const now = new Date().toISOString();
    order.order_status = 'Cancelled';
    order.payment_status = order.payment_status === 'Paid' ? 'Refund Initiated' : 'Voided';
    order.cancelled_at = now;
    order.cancelled_via = source;
    if (reason) order.cancellation_reason = reason;

    const product = state.products.find((p) => p.product_id === order.product_id);
    if (product) product.stock += order.quantity || 1;

    const shipment = order.tracking_number && state.shipments.find((s) => s.tracking_number === order.tracking_number);
    if (shipment) {
      shipment.shipment_status = 'Cancelled';
      shipment.history.push({ timestamp: now, status: 'Cancelled', location: shipment.current_location, description: 'Shipment cancelled at customer request before dispatch.' });
    }
    return {
      result: {
        order_id: id,
        previous_status: previous,
        order_status: order.order_status,
        payment_status: order.payment_status,
        cancelled_at: now,
        restocked_product: product ? { product_id: product.product_id, new_stock: product.stock } : null,
      },
    };
  });
}

export async function checkout({ customer_name, customer_email, items }) {
  if (!norm(customer_name) || !norm(customer_email)) throw new AppError(400, 'MISSING_PARAMETER', 'customer_name and customer_email are required.');
  if (!Array.isArray(items) || !items.length) throw new AppError(400, 'MISSING_PARAMETER', 'Cart is empty.');
  return store.transaction(['orders', 'products'], (state) => {
    const created = [];
    let maxId = Math.max(...state.orders.map((o) => Number(o.order_id.slice(2))), 1000);
    for (const item of items) {
      const product = state.products.find((p) => p.product_id === item.product_id);
      const qty = Math.max(1, Number(item.quantity) || 1);
      if (!product) throw new AppError(404, 'PRODUCT_NOT_FOUND', `Product ${item.product_id} not found.`);
      if (product.stock < qty) throw new AppError(409, 'INSUFFICIENT_STOCK', `Only ${product.stock} unit(s) of ${product.name} available.`);
      product.stock -= qty;
      const today = new Date();
      const eta = new Date(today.getTime() + 6 * 864e5);
      const order = {
        order_id: `TN${++maxId}`,
        customer_id: null,
        customer_name: norm(customer_name),
        customer_email: norm(customer_email),
        product_id: product.product_id,
        product_name: product.name,
        quantity: qty,
        total_amount: Math.round(product.price * qty * 100) / 100,
        order_date: today.toISOString().slice(0, 10),
        order_status: 'Processing',
        payment_status: 'Paid',
        tracking_number: null,
        expected_delivery: eta.toISOString().slice(0, 10),
      };
      state.orders.push(order);
      created.push(order);
    }
    return { result: created };
  });
}

// ---------- Shipments ----------
export async function getShipment(trackingNumber) {
  const tn = norm(trackingNumber).toUpperCase();
  if (!tn) throw new AppError(400, 'MISSING_PARAMETER', 'tracking_number is required.');
  if (!/^TRK\d{5}$/.test(tn)) throw new AppError(400, 'INVALID_TRACKING_NUMBER', `"${trackingNumber}" is not a valid tracking number. Tracking numbers look like TRK12345.`);
  const shipment = (await store.read('shipments')).find((s) => s.tracking_number === tn);
  if (!shipment) throw new AppError(404, 'TRACKING_NOT_FOUND', `No shipment found for tracking number ${tn}.`);
  return { ...shipment, history: [...shipment.history].sort((a, b) => (a.timestamp < b.timestamp ? 1 : -1)) };
}

// ---------- Tickets ----------
export async function listTickets() {
  return (await store.read('tickets')).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export async function createTicket(input, source = 'Website') {
  const customer_name = norm(input.customer_name);
  const customer_email = norm(input.customer_email).toLowerCase();
  const issue_category = norm(input.issue_category);
  const issue_description = norm(input.issue_description);
  const order_id = norm(input.order_id).toUpperCase() || null;

  const missing = Object.entries({ customer_name, customer_email, issue_category, issue_description }).filter(([, v]) => !v).map(([k]) => k);
  if (missing.length) throw new AppError(400, 'MISSING_PARAMETER', `Missing required field(s): ${missing.join(', ')}.`, { missing });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer_email)) throw new AppError(400, 'INVALID_EMAIL', `"${input.customer_email}" is not a valid email address.`);
  const category = TICKET_CATEGORIES.find((c) => c.toLowerCase() === issue_category.toLowerCase());
  if (!category) throw new AppError(400, 'INVALID_CATEGORY', `issue_category must be one of: ${TICKET_CATEGORIES.join(', ')}.`, { allowed: TICKET_CATEGORIES });
  if (order_id) {
    validateOrderId(order_id);
    const exists = (await store.read('orders')).some((o) => o.order_id === order_id);
    if (!exists) throw new AppError(404, 'ORDER_NOT_FOUND', `Order ${order_id} was not found. Omit order_id or provide a valid one.`);
  }

  return store.update('tickets', (tickets) => {
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
    let ticket_id;
    do {
      ticket_id = `TKT-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    } while (tickets.some((t) => t.ticket_id === ticket_id));
    const ticket = {
      ticket_id,
      customer_name,
      customer_email,
      issue_category: category,
      issue_description,
      order_id,
      status: 'Open',
      priority: ['Damaged Product', 'Wrong Item', 'Payment'].includes(category) ? 'High' : 'Medium',
      source,
      created_at: now.toISOString(),
    };
    tickets.push(ticket);
    return { data: tickets, result: ticket };
  });
}

// ---------- MCP invocation logs (for the monitor page) ----------
export async function addMcpLog(entry) {
  return store.update('mcp_logs', (logs) => {
    const clean = {
      id: crypto.randomUUID(),
      timestamp: entry.timestamp || new Date().toISOString(),
      tool: norm(entry.tool) || 'unknown',
      arguments: entry.arguments ?? {},
      success: Boolean(entry.success),
      duration_ms: Number(entry.duration_ms) || 0,
      result_summary: entry.result_summary ?? null,
      error: entry.error ?? null,
      client: norm(entry.client) || null,
    };
    logs.unshift(clean);
    return { data: logs.slice(0, 200), result: clean };
  });
}

export async function listMcpLogs(limit = 50) {
  return (await store.read('mcp_logs')).slice(0, limit);
}
