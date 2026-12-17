import { api } from '../api.js';
import { esc, setProductsCache } from '../ui.js';
import { productCard, bindAddToCart } from './products.js';

export async function render(el) {
  el.innerHTML = `
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="eyebrow">Holiday tech event · Free 2-day shipping</span>
          <h1>Premium tech, delivered with care.</h1>
          <p>Welcome to TechNova Store. Shop the latest laptops, smartphones, audio and wearables, and get instant help from our AI support agent around the clock.</p>
          <div class="hero-actions">
            <a class="btn btn-light" href="#/products">Shop products</a>
            <a class="btn btn-ghost" href="#/track">Track a shipment</a>
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <img src="img/macbook-pro.svg" alt="" /><img src="img/iphone-16-pro.svg" alt="" />
          <img src="img/sony-headphones.svg" alt="" /><img src="img/apple-watch.svg" alt="" />
        </div>
      </div>
    </section>
    <div class="container lift">
      <div class="stats" id="homeStats">
        <div class="stat"><b>—</b><span>Products in catalog</span></div>
        <div class="stat"><b>—</b><span>Orders this month</span></div>
        <div class="stat"><b>—</b><span>Shipments in transit</span></div>
        <div class="stat"><b>24/7</b><span>AI-powered support</span></div>
      </div>
    </div>
    <section class="section">
      <div class="container">
        <div class="section-head">
          <div><span class="eyebrow">Featured</span><h2>Trending this week</h2></div>
          <a href="#/products" class="btn btn-outline btn-sm">View all products →</a>
        </div>
        <div class="grid" id="featured"></div>
      </div>
    </section>
    <section class="section" style="padding-top:0">
      <div class="container features">
        ${[
          ['M3 7h13l5 5v5h-3', 'Fast, tracked delivery', 'Every order ships with live tracking from our Reno fulfillment center.'],
          ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'Secure checkout', 'Payments are protected and orders can be cancelled until they ship.'],
          ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'Instant support', 'Our Agentforce support agent checks orders, shipments and stock in real time.'],
        ].map(([d, t, p]) => `
          <div class="card feature">
            <div class="ic"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg></div>
            <h3>${t}</h3><p class="muted">${p}</p>
          </div>`).join('')}
      </div>
    </section>
    <section class="section" style="padding-top:0">
      <div class="container">
        <div class="agent-band">
          <div>
            <span class="eyebrow" style="color:#67e8f9">Powered by Salesforce Agentforce</span>
            <h2>Ask our support agent anything</h2>
            <p>Order status, shipment tracking, product availability, cancellations and support tickets, all handled by the TechNova Customer Support Agent connected to this store through the Model Context Protocol (MCP).</p>
            <a class="btn btn-light" href="#/monitor">See live MCP activity</a>
          </div>
          <div class="chat" aria-hidden="true">
            <div class="bubble user">Is the MacBook Pro available?</div>
            <div class="bubble bot">Yes! The MacBook Pro 14" is in stock (12 units) at $1,999.00.</div>
            <div class="bubble user">Great, and where is my order TN1002?</div>
            <div class="bubble bot">It's in transit at our Columbus, OH hub, arriving Dec 16.</div>
          </div>
        </div>
      </div>
    </section>`;

  const [products, orders] = await Promise.all([api.products(), api.orders()]);
  setProductsCache(products);
  const inTransit = orders.filter((o) => o.order_status === 'Shipped').length;
  const stats = el.querySelectorAll('#homeStats .stat b');
  stats[0].textContent = products.length;
  stats[1].textContent = orders.length;
  stats[2].textContent = inTransit;
  const featured = el.querySelector('#featured');
  featured.innerHTML = products.filter((p) => p.featured).slice(0, 4).map(productCard).join('') || `<div class="empty">${esc('No featured products')}</div>`;
  bindAddToCart(el, products);
}
