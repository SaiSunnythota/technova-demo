// Tiny hash router for the TechNova Store single-page site.
import { initCart, esc } from './ui.js';
import * as home from './pages/home.js';
import * as products from './pages/products.js';
import * as orders from './pages/orders.js';
import * as track from './pages/track.js';
import * as support from './pages/support.js';
import * as monitor from './pages/monitor.js';

const routes = { '': home, products, orders, track, support, monitor };
const app = document.getElementById('app');
let cleanup = null;

async function router() {
  const [pathPart, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const name = pathPart.split('/')[0];
  const page = routes[name] || home;
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  document.querySelectorAll('.nav-links a').forEach((a) => a.classList.toggle('active', a.dataset.route === (name || 'home')));
  document.getElementById('navLinks').classList.remove('open');
  app.innerHTML = '';
  window.scrollTo(0, 0);
  try {
    cleanup = await page.render(app, new URLSearchParams(query));
  } catch (e) {
    app.innerHTML = `<div class="container section"><div class="alert error"><b>Something went wrong.</b>&nbsp;${esc(e.message)}</div></div>`;
  }
}

document.getElementById('navToggle').addEventListener('click', (e) => {
  const links = document.getElementById('navLinks');
  links.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', links.classList.contains('open'));
});

window.addEventListener('hashchange', router);
initCart();
router();
