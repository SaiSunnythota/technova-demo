// Shared UI helpers: escaping, formatting, status pills, toasts and the cart.
import { api } from './api.js';

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const money = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n ?? 0);

export const fmtDate = (d) => {
  if (!d) return '—';
  const date = new Date(d.length === 10 ? `${d}T12:00:00` : d);
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};
export const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—';

const STATUS_COLORS = {
  processing: 'blue', 'pending payment': 'amber', pending: 'amber', shipped: 'violet', 'in transit': 'violet',
  'out for delivery': 'violet', 'picked up': 'violet', 'label created': 'blue', delivered: 'green', paid: 'green',
  resolved: 'green', 'in stock': 'green', cancelled: 'red', voided: 'gray', refunded: 'gray', 'refund initiated': 'amber',
  'out of stock': 'red', 'low stock': 'amber', open: 'blue', 'in progress': 'amber', high: 'red', medium: 'amber', low: 'gray',
};
export function pill(status) {
  const key = String(status || '').toLowerCase();
  const color = STATUS_COLORS[key] || (key.startsWith('exception') ? 'red' : 'gray');
  return `<span class="pill ${color}">${esc(status || '—')}</span>`;
}

export function toast(message, type = 'info', ms = 3800) {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export const loading = (text = 'Loading…') => `<div class="empty">${esc(text)}</div>`;

// ---------------- Cart (localStorage) ----------------
const CART_KEY = 'technova_cart';
let productsCache = [];
export const setProductsCache = (p) => (productsCache = p);

export const cart = {
  items() {
    try { return JSON.parse(localStorage.getItem(CART_KEY)) || []; } catch { return []; }
  },
  save(items) {
    localStorage.setItem(CART_KEY, JSON.stringify(items));
    renderCartCount();
    renderCart();
  },
  add(product) {
    const items = cart.items();
    const found = items.find((i) => i.product_id === product.product_id);
    const qtyInCart = found ? found.quantity : 0;
    if (qtyInCart + 1 > product.stock) return toast(`Only ${product.stock} unit(s) of ${product.name} in stock.`, 'error');
    if (found) found.quantity += 1;
    else items.push({ product_id: product.product_id, name: product.name, price: product.price, image: product.image, quantity: 1 });
    cart.save(items);
    toast(`${product.name} added to cart`, 'success');
  },
  change(id, delta) {
    const items = cart.items().map((i) => (i.product_id === id ? { ...i, quantity: i.quantity + delta } : i)).filter((i) => i.quantity > 0);
    cart.save(items);
  },
  clear() { cart.save([]); },
};

export function renderCartCount() {
  const n = cart.items().reduce((s, i) => s + i.quantity, 0);
  document.getElementById('cartCount').textContent = n;
}

export function renderCart() {
  const body = document.getElementById('cartBody');
  const items = cart.items();
  if (!items.length) {
    body.innerHTML = `<div class="empty">Your cart is empty.<br/><br/><a class="btn btn-primary" href="#/products" data-close-cart>Browse products</a></div>`;
    return;
  }
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
  body.innerHTML = `
    ${items.map((i) => `
      <div class="cart-item">
        <img src="${esc(i.image)}" alt="" width="64" height="48" />
        <div><b>${esc(i.name)}</b><div class="muted">${money(i.price)}</div></div>
        <div class="qty">
          <button data-qty="${esc(i.product_id)}" data-delta="-1" aria-label="Decrease">−</button>
          <span>${i.quantity}</span>
          <button data-qty="${esc(i.product_id)}" data-delta="1" aria-label="Increase">+</button>
        </div>
      </div>`).join('')}
    <hr style="border:0;border-top:1px solid var(--line);width:100%" />
    <div class="product-meta"><span>Total</span><span class="price">${money(total)}</span></div>
    <form class="form" id="checkoutForm">
      <label>Full name<input name="customer_name" required value="John Smith" /></label>
      <label>Email<input name="customer_email" type="email" required value="john@example.com" /></label>
      <button class="btn btn-primary" type="submit">Place order</button>
    </form>`;
}

export function initCart() {
  const drawer = document.getElementById('cartDrawer');
  const open = () => { renderCart(); drawer.classList.add('open'); drawer.setAttribute('aria-hidden', 'false'); };
  const close = () => { drawer.classList.remove('open'); drawer.setAttribute('aria-hidden', 'true'); };
  document.getElementById('cartBtn').addEventListener('click', open);
  document.getElementById('cartClose').addEventListener('click', close);
  drawer.addEventListener('click', (e) => {
    if (e.target === drawer || e.target.closest('[data-close-cart]')) close();
    const q = e.target.closest('[data-qty]');
    if (q) {
      const id = q.dataset.qty;
      const delta = Number(q.dataset.delta);
      const product = productsCache.find((p) => p.product_id === id);
      const item = cart.items().find((i) => i.product_id === id);
      if (delta > 0 && product && item && item.quantity + 1 > product.stock) return toast(`Only ${product.stock} in stock.`, 'error');
      cart.change(id, delta);
    }
  });
  drawer.addEventListener('submit', async (e) => {
    if (e.target.id !== 'checkoutForm') return;
    e.preventDefault();
    const fd = new FormData(e.target);
    try {
      const orders = await api.checkout({
        customer_name: fd.get('customer_name'),
        customer_email: fd.get('customer_email'),
        items: cart.items().map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      });
      cart.clear();
      close();
      toast(`Order placed: ${orders.map((o) => o.order_id).join(', ')}`, 'success', 6000);
      location.hash = '#/orders';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  renderCartCount();
}
