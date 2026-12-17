import { api } from '../api.js';
import { esc, fmtDateTime } from '../ui.js';

export async function render(el) {
  el.innerHTML = `
    <div class="container">
      <div class="page-head">
        <span class="eyebrow">Integration</span>
        <h1>MCP server monitor</h1>
        <p class="muted">Live view of the TechNova MCP server that Salesforce Agentforce calls. Credentials and tokens are never displayed.</p>
      </div>
      <div class="stats" style="margin-top:20px" id="mcpStats">
        <div class="stat"><b id="mcpStatus">…</b><span>Connection status</span></div>
        <div class="stat"><b id="mcpToolCount">—</b><span>Tools exposed</span></div>
        <div class="stat"><b id="mcpCalls">—</b><span>Recent invocations</span></div>
        <div class="stat"><b id="mcpErrors">—</b><span>Errors (recent)</span></div>
      </div>
      <div class="two-col" style="margin-top:24px">
        <div class="card">
          <div class="toolbar"><b>Recent tool invocations</b><span class="live"><span class="dot" id="mcpDot"></span> Auto-refresh 4s</span></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Time</th><th>Tool</th><th>Result</th><th>Duration</th><th>Details</th></tr></thead>
              <tbody id="mcpLogs"></tbody>
            </table>
          </div>
        </div>
        <div class="card panel">
          <h3>Server</h3>
          <div class="kv" style="margin-bottom:20px">
            <div><span>Endpoint (Streamable HTTP)</span><b class="mono" id="mcpEndpoint" style="word-break:break-all">—</b></div>
            <div><span>Server</span><b id="mcpName">—</b></div>
            <div><span>Auth</span><b id="mcpAuth">—</b></div>
          </div>
          <h3>Available tools</h3>
          <div class="tool-list" id="mcpTools"></div>
        </div>
      </div>
    </div>`;

  const $ = (id) => el.querySelector(`#${id}`);

  const loadInfo = async () => {
    try {
      const info = await api.mcpInfo();
      const ok = info.health?.status === 'ok';
      $('mcpStatus').textContent = !info.configured ? 'Not configured' : ok ? 'Online' : 'Unreachable';
      $('mcpStatus').style.color = ok ? 'var(--green)' : 'var(--red)';
      $('mcpDot').classList.toggle('red', !ok);
      $('mcpEndpoint').textContent = info.health?.public_endpoint || info.endpoint || 'Set MCP_SERVER_URL on the backend';
      $('mcpName').textContent = info.health ? `${info.health.server || 'technova-mcp'} v${info.health.version || '?'}` : '—';
      $('mcpAuth').textContent = info.health?.auth_mode ? (info.health.auth_mode === 'api_key' ? 'API key (Bearer / X-API-Key)' : info.health.auth_mode) : '—';
      $('mcpToolCount').textContent = info.tools.length || '—';
      $('mcpTools').innerHTML = info.tools.map((t) => `
        <div class="tool">
          <h4>${esc(t.name)}</h4>
          <p>${esc(t.description)}</p>
          <div class="chips">${Object.entries(t.inputSchema?.properties || {}).map(([k]) => `<span class="chip ${(t.inputSchema.required || []).includes(k) ? 'req' : ''}">${esc(k)}${(t.inputSchema.required || []).includes(k) ? '*' : ''}</span>`).join('')}</div>
        </div>`).join('') || '<div class="muted">Tool list unavailable.</div>';
    } catch (e) {
      $('mcpStatus').textContent = 'Error';
    }
  };

  const loadLogs = async () => {
    const logs = await api.mcpLogs(40);
    $('mcpCalls').textContent = logs.length;
    $('mcpErrors').textContent = logs.filter((l) => !l.success).length;
    $('mcpLogs').innerHTML = logs.length ? logs.map((l) => `
      <tr>
        <td style="white-space:nowrap">${fmtDateTime(l.timestamp)}</td>
        <td class="mono"><b>${esc(l.tool)}</b></td>
        <td>${l.success ? '<span class="pill green">Success</span>' : `<span class="pill red">${esc(l.error?.code || 'Error')}</span>`}</td>
        <td>${l.duration_ms} ms</td>
        <td><details><summary>View</summary>
          <div class="muted" style="font-size:.78rem;margin:8px 0 4px">Input</div><pre class="code">${esc(JSON.stringify(l.arguments, null, 2))}</pre>
          <div class="muted" style="font-size:.78rem;margin:8px 0 4px">${l.success ? 'Result' : 'Error'}</div><pre class="code">${esc(JSON.stringify(l.success ? l.result_summary : l.error, null, 2))}</pre>
        </details></td>
      </tr>`).join('') : `<tr><td colspan="5"><div class="empty">No tool calls yet. Ask the Agentforce agent a question to see activity here.</div></td></tr>`;
  };

  await Promise.all([loadInfo(), loadLogs()]);
  const t1 = setInterval(() => loadLogs().catch(() => {}), 4000);
  const t2 = setInterval(() => loadInfo().catch(() => {}), 20000);
  return () => { clearInterval(t1); clearInterval(t2); };
}
