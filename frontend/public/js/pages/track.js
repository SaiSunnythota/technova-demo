import { api } from '../api.js';
import { esc, pill, fmtDate, fmtDateTime } from '../ui.js';

const STEPS = ['Order Received', 'Label Created', 'In Transit', 'Out for Delivery', 'Delivered'];
function stepIndex(status) {
  const s = String(status).toLowerCase();
  if (s.includes('delivered') && !s.includes('out')) return 4;
  if (s.includes('out for delivery')) return 3;
  if (s.includes('transit') || s.includes('picked') || s.includes('exception')) return 2;
  if (s.includes('label')) return 1;
  return 0;
}

export async function render(el, params) {
  el.innerHTML = `
    <div class="container">
      <div class="page-head">
        <span class="eyebrow">Shipping</span>
        <h1>Track your shipment</h1>
        <p class="muted">Enter your tracking number to see the latest location and delivery updates. Try <a href="#/track?tn=TRK23456">TRK23456</a>, <a href="#/track?tn=TRK45678">TRK45678</a> or <a href="#/track?tn=TRK12345">TRK12345</a>.</p>
      </div>
      <form class="card panel search-bar" id="trackForm" style="margin:20px 0">
        <input name="tn" placeholder="e.g. TRK12345" aria-label="Tracking number" required value="${esc(params.get('tn') || '')}" />
        <button class="btn btn-primary" type="submit">Track shipment</button>
      </form>
      <div id="trackResult"></div>
    </div>`;

  const result = el.querySelector('#trackResult');
  const form = el.querySelector('#trackForm');

  const lookup = async (tn) => {
    result.innerHTML = `<div class="card empty">Looking up ${esc(tn)}…</div>`;
    try {
      const s = await api.shipment(tn);
      const idx = stepIndex(s.shipment_status);
      const cancelled = s.shipment_status === 'Cancelled';
      result.innerHTML = `
        <div class="two-col fade-in">
          <div class="card panel">
            <div class="section-head" style="margin-bottom:12px">
              <div><span class="eyebrow">Tracking number</span><h2 class="mono" style="margin:4px 0 0">${esc(s.tracking_number)}</h2></div>
              ${pill(s.shipment_status)}
            </div>
            ${cancelled ? '<div class="alert error">This shipment was cancelled before dispatch.</div>' : `
            <div class="progress">${STEPS.map((_, i) => `<div class="${i <= idx ? 'on' : ''}"></div>`).join('')}</div>
            <div class="progress-labels">${STEPS.map((x) => `<span>${x}</span>`).join('')}</div>`}
            <div class="kv" style="margin-top:24px">
              <div><span>Order ID</span><b class="mono">${esc(s.order_id)}</b></div>
              <div><span>Carrier</span><b>${esc(s.carrier)}</b></div>
              <div><span>Current location</span><b>${esc(s.current_location)}</b></div>
              <div><span>Expected delivery</span><b>${fmtDate(s.expected_delivery)}</b></div>
            </div>
          </div>
          <div class="card panel">
            <h3>Delivery updates</h3>
            <ul class="timeline">
              ${s.history.map((h) => `<li><b>${esc(h.status)}</b> · ${esc(h.location)}<small>${fmtDateTime(h.timestamp)}</small><div>${esc(h.description)}</div></li>`).join('')}
            </ul>
          </div>
        </div>`;
    } catch (e) {
      result.innerHTML = `<div class="alert error fade-in"><b>Not found.</b>&nbsp;${esc(e.message)}</div>`;
    }
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const tn = new FormData(form).get('tn').trim();
    history.replaceState(null, '', `#/track?tn=${encodeURIComponent(tn)}`);
    lookup(tn);
  });
  if (params.get('tn')) lookup(params.get('tn'));
}
