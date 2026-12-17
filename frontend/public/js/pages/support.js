import { api } from '../api.js';
import { esc, pill, fmtDateTime, toast } from '../ui.js';

export async function render(el) {
  el.innerHTML = `
    <div class="container">
      <div class="page-head">
        <span class="eyebrow">Help center</span>
        <h1>Customer support</h1>
        <p class="muted">Tell us what went wrong and our team will get back to you within 24 hours. You can also chat with our AI support agent; tickets it creates appear below too.</p>
      </div>
      <div class="two-col" style="margin-top:20px">
        <div class="card panel">
          <h3>Submit a support request</h3>
          <div id="supportMsg"></div>
          <form class="form" id="supportForm" novalidate>
            <div class="form-row">
              <label>Your name<input name="customer_name" autocomplete="name" required /></label>
              <label>Email address<input name="customer_email" type="email" autocomplete="email" required /></label>
            </div>
            <div class="form-row">
              <label>Issue category<select name="issue_category" required><option value="">Select a category…</option></select></label>
              <label>Order ID <span class="muted" style="font-weight:400">(optional)</span><input name="order_id" placeholder="e.g. TN1001" /></label>
            </div>
            <label>Describe your issue<textarea name="issue_description" required placeholder="Please include as much detail as possible…"></textarea></label>
            <div><button class="btn btn-primary" type="submit">Submit request</button></div>
          </form>
        </div>
        <div class="card">
          <div class="toolbar"><b>Recent support tickets</b><span class="live"><span class="dot"></span> Live</span></div>
          <div id="ticketList" style="max-height:560px;overflow:auto"></div>
        </div>
      </div>
    </div>`;

  const form = el.querySelector('#supportForm');
  const msg = el.querySelector('#supportMsg');
  const list = el.querySelector('#ticketList');
  const categories = await api.categories();
  form.issue_category.insertAdjacentHTML('beforeend', categories.map((c) => `<option>${esc(c)}</option>`).join(''));

  const drawTickets = async () => {
    const tickets = await api.tickets();
    list.innerHTML = tickets.map((t) => `
      <div style="padding:14px 16px;border-bottom:1px solid var(--line)">
        <div class="product-meta"><b class="mono" style="color:var(--ink)">${esc(t.ticket_id)}</b>${pill(t.status)}</div>
        <div style="margin:4px 0"><b>${esc(t.issue_category)}</b> · ${esc(t.customer_name)}${t.order_id ? ` · <span class="mono">${esc(t.order_id)}</span>` : ''}</div>
        <div class="muted" style="font-size:.9rem">${esc(t.issue_description)}</div>
        <div class="product-meta" style="margin-top:6px"><span>${fmtDateTime(t.created_at)}</span><span>via ${esc(t.source)} · ${pill(t.priority)}</span></div>
      </div>`).join('') || '<div class="empty">No tickets yet.</div>';
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const missing = ['customer_name', 'customer_email', 'issue_category', 'issue_description'].filter((k) => !String(data[k] || '').trim());
    if (missing.length) {
      msg.innerHTML = `<div class="alert error" style="margin-bottom:16px">Please complete all required fields.</div>`;
      return;
    }
    if (!data.order_id) delete data.order_id;
    try {
      const t = await api.createTicket(data);
      msg.innerHTML = `<div class="alert success fade-in" style="margin-bottom:16px"><div><b>Thanks, ${esc(t.customer_name)}! Your request has been submitted.</b><br/>Ticket <span class="mono">${esc(t.ticket_id)}</span> · ${esc(t.issue_category)} · Status: ${esc(t.status)}. We'll email ${esc(t.customer_email)} shortly.</div></div>`;
      form.reset();
      toast(`Ticket ${t.ticket_id} created`, 'success');
      drawTickets();
    } catch (err) {
      msg.innerHTML = `<div class="alert error" style="margin-bottom:16px">${esc(err.message)}</div>`;
    }
  });

  await drawTickets();
  const timer = setInterval(() => drawTickets().catch(() => {}), 6000);
  return () => clearInterval(timer);
}
