import { api } from '../api.js';
import { esc, money, pill, cart, loading, setProductsCache } from '../ui.js';

export function productCard(p) {
  const out = p.stock <= 0;
  return `
    <article class="card product-card fade-in">
      <div class="img"><img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy" /></div>
      <div class="body">
        <div class="product-meta"><span class="mono">${esc(p.product_id)}</span>${pill(p.availability_status)}</div>
        <h3>${esc(p.name)}</h3>
        <p>${esc(p.description)}</p>
        <div class="product-meta"><span>${esc(p.category)}</span><span>${out ? 'No units left' : `${p.stock} in stock`}</span></div>
        <div class="product-foot">
          <span class="price">${money(p.price)}</span>
          <button class="btn btn-primary btn-sm" data-add="${esc(p.product_id)}" ${out ? 'disabled' : ''}>${out ? 'Sold out' : 'Add to cart'}</button>
        </div>
      </div>
    </article>`;
}

export function bindAddToCart(el, products) {
  el.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    const product = products.find((p) => p.product_id === btn.dataset.add);
    if (product) cart.add(product);
  });
}

export async function render(el) {
  el.innerHTML = `
    <div class="container">
      <div class="page-head">
        <span class="eyebrow">Catalog</span>
        <h1>All products</h1>
        <p class="muted">Live stock levels from the TechNova inventory system. Stock updates when orders are placed or cancelled, including cancellations made by the AI agent.</p>
      </div>
      <div class="toolbar card" style="margin:20px 0">
        <input id="productSearch" placeholder="Search by name, ID or category…" style="flex:1;min-width:220px" aria-label="Search products" />
        <select id="productCategory" aria-label="Filter by category"><option value="">All categories</option></select>
      </div>
      <div class="grid" id="productGrid">${loading()}</div>
    </div>`;

  let products = await api.products();
  setProductsCache(products);
  const grid = el.querySelector('#productGrid');
  const search = el.querySelector('#productSearch');
  const cat = el.querySelector('#productCategory');
  [...new Set(products.map((p) => p.category))].forEach((c) => cat.insertAdjacentHTML('beforeend', `<option>${esc(c)}</option>`));

  const draw = () => {
    const q = search.value.trim().toLowerCase();
    const list = products.filter((p) =>
      (!cat.value || p.category === cat.value) &&
      (!q || `${p.name} ${p.product_id} ${p.category}`.toLowerCase().includes(q)));
    grid.innerHTML = list.length ? list.map(productCard).join('') : `<div class="empty">No products match your search.</div>`;
  };
  search.addEventListener('input', draw);
  cat.addEventListener('change', draw);
  draw();
  bindAddToCart(el, products);

  // keep stock fresh (reflects MCP-driven changes)
  const timer = setInterval(async () => {
    try {
      const fresh = await api.products();
      if (JSON.stringify(fresh.map((p) => p.stock)) !== JSON.stringify(products.map((p) => p.stock))) {
        products.splice(0, products.length, ...fresh);
        setProductsCache(products);
        draw();
      }
    } catch { /* ignore transient errors */ }
  }, 8000);
  return () => clearInterval(timer);
}
