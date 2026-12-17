import { api } from '../api.js';
import { esc, money, pill, fmtDate, loading, toast } from '../ui.js';

export async function render(el) {
  el.innerHTML = `
    <div class="container">
      <div class="page-head">
        <span class="eyebrow">Account</span>
        <h1>My orders</h1>
        <p class="muted">Order records from the TechNova order system. This page refreshes automatically, so changes made by the Agentforce support agent (for example, a cancellation) appear within seconds.</p>
      </div>
      <div class="card" style="margin-top:20px">
        <div class="toolbar">
          <input id="orderSearch" placeholder="Search order ID, customer or product…" style="min-width:260px" aria-label="Search orders" />
          <select id="orderStatus" aria-label="Filter by status">
            <option value="">All statuses</option>
            <option>Processing</option><option>Pending Payment</option><option>Shipped</option><option>Delivered</option><option>Cancelled</option>
          </select>
          <span class="live"><span class="dot"></span> Live · updated <span id="ordersUpdated">just now</span></span>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr>
              <th>Order ID</th><th>Customer</th><th>Product</th><th>Total</th><th>Order date</th>
              <th>Order status</th><th>Payment</th><th>Tracking #</th><th>Expected delivery</th>
            </tr></thead>
            <tbody id="ordersBody"><tr><td colspan="9">${loading()}</td></tr></tbody>
          </table>
        </div>
      </div>
    </div>`;

  const body = el.querySelector('#ordersBody');
  const search = el.querySelector('#orderSearch');
  const status = el.querySelector('#orderStatus');
  let orders = [];
  let previous = new Map();

  const draw = (changed = new Set()) => {
    const q = search.value.trim().toLowerCase();
    const list = orders.filter((o) =>
      (!status.value || o.order_status === status.value) &&
      (!q || `${o.order_id} ${o.customer_name} ${o.product_name}`.toLowerCase().includes(q)));
    body.innerHTML = list.length
      ? list.map((o) => `
        <tr class="${changed.has(o.order_id) ? 'flash' : ''}">
          <td class="mono"><b>${esc(o.order_id)}</b></td>
          <td>${esc(o.customer_name)}<div class="muted" style="font-size:.82rem">${esc(o.customer_email)}</div></td>
          <td>${esc(o.product_name)}${o.quantity > 1 ? ` <span class="muted">×${o.quantity}</span>` : ''}</td>
          <td>${money(o.total_amount)}</td>
          <td>${fmtDate(o.order_date)}</td>
          <td>${pill(o.order_status)}${o.cancelled_via ? `<div class="muted" style="font-size:.75rem;margin-top:4px">via ${esc(o.cancelled_via)}</div>` : ''}</td>
          <td>${pill(o.payment_status)}</td>
          <td>${o.tracking_number ? `<a class="mono" href="#/track?tn=${esc(o.tracking_number)}">${esc(o.tracking_number)}</a>` : '<span class="muted">—</span>'}</td>
          <td>${fmtDate(o.expected_delivery)}</td>
        </tr>`).join('')
      : `<tr><td colspan="9"><div class="empty">No orders match your filters.</div></td></tr>`;
  };

  const load = async (initial = false) => {
    try {
      orders = await api.orders();
      const changed = new Set();
      if (!initial) {
        for (const o of orders) {
          const prev = previous.get(o.order_id);
          if (!prev) changed.add(o.order_id);
          else if (prev !== o.order_status) {
            changed.add(o.order_id);
            toast(`Order ${o.order_id} is now ${o.order_status}`, o.order_status === 'Cancelled' ? 'error' : 'success', 6000);
          }
        }
      }
      previous = new Map(orders.map((o) => [o.order_id, o.order_status]));
      draw(changed);
      el.querySelector('#ordersUpdated').textContent = new Date().toLocaleTimeString();
    } catch (e) {
      if (initial) body.innerHTML = `<tr><td colspan="9"><div class="alert error">${esc(e.message)}</div></td></tr>`;
    }
  };

  search.addEventListener('input', () => draw());
  status.addEventListener('change', () => draw());
  await load(true);
  const timer = setInterval(load, 5000);
  return () => clearInterval(timer);
}
