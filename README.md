# TechNova Store: Agentforce + MCP Demo

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/SaiSunnythota/technova-demo)

A complete, working demo environment that shows how a **Salesforce Agentforce Service Agent** connects to an external business system through a **Model Context Protocol (MCP) server**.

**TechNova Store** is a fictional e-commerce company. The demo has three independent components:

| Component | Folder | What it is |
|---|---|---|
| **Website** | `frontend/` | Customer-facing store: Home, Products, My Orders, Track Shipment, Support, MCP Monitor |
| **Backend API** | `backend/` | Node.js/Express REST API. **Owns the data** (JSON files) and serves the website |
| **MCP server** | `mcp-server/` | Standalone MCP server (official SDK, **Streamable HTTP**) exposing 5 tools to Agentforce |
| Salesforce metadata | `salesforce/` | Agent, topics, credentials and MCP registration for the demo org |

---

## Architecture

```
                         ┌───────────────────────────────────────────┐
                         │        Salesforce (demo org)              │
                         │  TechNova Customer Support Agent          │
                         │  (Agentforce Service Agent, 5 topics)     │
                         │        │ MCP tool actions                 │
                         │  Named Credential TechNova_MCP            │
                         │  + External Credential (API key, Bearer)  │
                         └────────┼──────────────────────────────────┘
                                  │ HTTPS · JSON-RPC · Streamable HTTP
                                  ▼
┌──────────────────┐     ┌───────────────────────────────┐
│ Customer browser │     │ MCP server  (technova-mcp)    │
│  TechNova Store  │     │  POST /mcp     5 tools        │
└───────┬──────────┘     │  GET  /health  /tools         │
        │ HTTPS          └──────────────┬────────────────┘
        ▼                               │ HTTPS + X-Internal-Token
┌─────────────────────────────────┐     │ (service-to-service)
│ Backend + website (technova-store)│◄──┘
│  /api/*  public REST (website)  │
│  /api/internal/*  (MCP only)    │──► data/*.json  (single source of truth)
│  static website                 │     products · orders · shipments ·
└─────────────────────────────────┘     customers · tickets · mcp_logs
```

**Why this design:** the website and MCP server are separate services, but **both go through the backend**, which is the only component that reads or writes data. Business rules (cancellation eligibility, ticket ID generation, stock updates) live in one place (`backend/src/services.js`), so a cancellation made by Agentforce appears on the website within seconds, and stock and support tickets stay consistent.

---

## Technology stack

- **Frontend:** HTML, CSS, vanilla JavaScript (ES modules, hash router; no build step)
- **Backend:** Node.js 20+, Express 5, Helmet, CORS
- **MCP server:** Node.js 20+, `@modelcontextprotocol/sdk` (official), `StreamableHTTPServerTransport` (stateless), Zod schemas
- **Data:** JSON files with atomic writes and a serialized write queue
- **Hosting:** Render Blueprint (`render.yaml`), with HTTPS provided by Render
- **Salesforce:** Agentforce Service Agent (Bot / GenAiPlannerBundle / GenAiPlugin), Named Credential + External Credential, External Service (MCP)

---

## Prerequisites

- Node.js **20 or newer** and npm
- Git and a GitHub (or GitLab/Bitbucket) account, for Render deployment
- A Render account (free tier works)
- A Salesforce org with **Agentforce** enabled (for the agent part)

---

## Installation (local)

```bash
cd technova-demo
cp .env.example .env            # optional reference; each service reads env vars

# 1) Backend + website
cd backend && npm install && cd ..

# 2) MCP server
cd mcp-server && npm install && cd ..
```

## Environment variables

| Service | Variable | Required | Description |
|---|---|---|---|
| backend | `PORT` | no (4000) | HTTP port |
| backend | `INTERNAL_API_TOKEN` | **yes** | Shared secret for `/api/internal/*` (the MCP server sends it) |
| backend | `DATA_DIR` | no | Folder for live JSON data (seed copied on first start) |
| backend | `MCP_SERVER_URL` | no | Base URL of the MCP server, used by the MCP Monitor page |
| backend | `RESET_DATA_ON_START` | no | `true` restores seed data at every start |
| mcp-server | `PORT` | no (3001) | HTTP port |
| mcp-server | `BACKEND_URL` | **yes** | Base URL of the backend |
| mcp-server | `INTERNAL_API_TOKEN` | **yes** | Same value as the backend |
| mcp-server | `MCP_AUTH_MODE` | no (`api_key`) | `api_key`, `oauth`, `both`, or `none` (local only) |
| mcp-server | `MCP_API_KEY` | yes for `api_key`/`both` | Key that clients send as `Authorization: Bearer <key>` or `X-API-Key` |
| mcp-server | `OAUTH_CLIENT_ID` / `OAUTH_CLIENT_SECRET` | yes for `oauth`/`both` | OAuth 2.0 client-credentials (token URL `POST /oauth/token`) |
| mcp-server | `PUBLIC_MCP_URL` | no | Public base URL shown in `/health` |
| mcp-server | `MCP_JSON_RESPONSE` | no (`true`) | `true` = plain JSON responses; `false` = SSE streams |

No secrets are hardcoded. Generate keys with:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Start each component

```bash
# Terminal 1: backend + website  → http://localhost:4000
cd backend
INTERNAL_API_TOKEN=devtoken MCP_SERVER_URL=http://localhost:3001 npm start

# Terminal 2: MCP server  → http://localhost:3001/mcp
cd mcp-server
INTERNAL_API_TOKEN=devtoken MCP_API_KEY=devkey BACKEND_URL=http://localhost:4000 npm start
```

Reset demo data at any time:
```bash
cd backend && npm run reset-data          # local
curl -X POST https://<store>/api/internal/reset -H "X-Internal-Token: <INTERNAL_API_TOKEN>"   # deployed
```

---

## Test the website

Open http://localhost:4000 and check:

1. **Home**: hero, featured products, live stats.
2. **Products**: 6 products with ID, description, price, stock badge and image. Add to cart, then **Place order** (stock decreases and a new order appears in My Orders).
3. **My Orders**: 7 orders (Processing, Pending Payment, Shipped, Delivered, Cancelled). Auto-refreshes every 5 seconds and highlights changed rows.
4. **Track Shipment**: try `TRK23456` (in transit), `TRK45678` (out for delivery), `TRK34567` (delivered), `TRK67890` (exception), and `TRK99999` (not found error).
5. **Support**: submit the form to see a confirmation with the ticket ID. Tickets created by Agentforce also appear in the list (source "Agentforce (MCP)").
6. **MCP Monitor**: server status, endpoint, auth mode (never the key), tools, and recent invocations with inputs, results and errors.

## Test the MCP tools

**Automated (official MCP client, 30 checks):**
```bash
cd mcp-server
MCP_URL=http://localhost:3001/mcp MCP_API_KEY=devkey BACKEND_URL=http://localhost:4000 npm test
# against a deployed server, read-only:
MCP_URL=https://technova-mcp.onrender.com/mcp MCP_API_KEY=<key> BACKEND_URL=https://technova-store.onrender.com SKIP_MUTATIONS=true npm test
```

**MCP Inspector (UI):**
```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP · URL: http://localhost:3001/mcp
# Authentication: header "Authorization" = "Bearer devkey"
```

**curl:**
```bash
# list tools
curl -s localhost:3001/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -H 'Authorization: Bearer devkey' -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
# call a tool
curl -s localhost:3001/mcp -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' \
  -H 'Authorization: Bearer devkey' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_order_status","arguments":{"order_id":"TN1001"}}}'
```

### MCP tools and input schemas

| Tool | Inputs | Behavior |
|---|---|---|
| `get_order_status` | `order_id` (string, required) | Order ID, customer, product, status, payment status, dates, tracking number, `cancellable` |
| `track_shipment` | `tracking_number` (string, required) | Order ID, carrier, status, current location, expected delivery, `shipment_history` |
| `check_product_stock` | `product_name` (string) **or** `product_id` (string) | ID, name, price, available stock, availability status (In Stock / Low Stock ≤5 / Out of Stock) |
| `cancel_order` | `order_id` (string, required), `customer_confirmation` (boolean, required) | Requires `true`; only **Processing / Pending Payment** orders; sets Cancelled, refund initiated, restocks, cancels the shipment |
| `create_support_ticket` | `customer_name`, `customer_email`, `issue_category`, `issue_description` (required), `order_id` (optional) | Unique `TKT-YYYYMMDD-XXXX` ID, status Open, priority by category |

`issue_category` is one of: `Damaged Product`, `Wrong Item`, `Delivery Issue`, `Refund/Return`, `Payment`, `Other`.

**Error codes** (returned as `isError: true` with `{success:false, error_code, message}`): `MISSING_PARAMETER`, `INVALID_ORDER_ID`, `ORDER_NOT_FOUND`, `INVALID_TRACKING_NUMBER`, `TRACKING_NOT_FOUND`, `PRODUCT_NOT_FOUND`, `CONFIRMATION_REQUIRED`, `NOT_ELIGIBLE`, `ALREADY_CANCELLED`, `INVALID_EMAIL`, `INVALID_CATEGORY`, `BACKEND_UNAVAILABLE`, `INTERNAL_ERROR`. Authentication failures return HTTP 401.

### Sample data

| Order | Customer | Product | Status | Tracking |
|---|---|---|---|---|
| TN1001 | John Smith | MacBook Pro 14" | **Processing** (cancellable) | TRK12345 (label created) |
| TN1002 | Emma Johnson | iPhone 16 Pro | Shipped | TRK23456 (in transit) |
| TN1003 | Liam Chen | Sony WH-1000XM5 | Delivered | TRK34567 |
| TN1004 | Sophia Martinez | Apple Watch S10 | Cancelled | none |
| TN1005 | Noah Williams | Galaxy S25 | Shipped | TRK45678 (out for delivery) |
| TN1006 | John Smith | iPad Air 11" | Pending Payment (cancellable) | none |
| TN1007 | Emma Johnson | Sony WH-1000XM5 ×2 | Delivered | TRK56789 |

Products: PRD001 MacBook Pro (12), PRD002 iPhone 16 Pro (25), PRD003 Galaxy S25 (4, low stock), PRD004 Sony headphones (40), PRD005 Apple Watch (0, out of stock), PRD006 iPad Air (18).

---

## Logs

- **Local:** both services log JSON lines to stdout (`tool_call` entries include the tool, success, duration and error code).
- **Render:** Dashboard, then the service, then **Logs** (live tail and search). Filter for `tool_call`.
- **Website:** the **MCP Monitor** page shows the last 40 invocations with inputs, results and errors (no secrets).

---

## Deploy (Render)

1. Push this folder to a Git repository:
   ```bash
   cd technova-demo
   git init && git add . && git commit -m "TechNova demo"
   git remote add origin https://github.com/<you>/technova-demo.git
   git push -u origin main
   ```
2. In Render, choose **New**, then **Blueprint**, then select the repo. Render reads `render.yaml` and creates **technova-store** and **technova-mcp**.
3. When prompted for `sync: false` values, enter:
   - technova-store `MCP_SERVER_URL` = `https://technova-mcp.onrender.com`
   - technova-mcp `BACKEND_URL` = `https://technova-store.onrender.com`
   - technova-mcp `PUBLIC_MCP_URL` = `https://technova-mcp.onrender.com`

   (Use the actual service URLs if Render adds a suffix. You can edit these later under **Environment**.)
4. `INTERNAL_API_TOKEN` and `MCP_API_KEY` are generated automatically. Copy **MCP_API_KEY** from technova-mcp, then **Environment**; you'll need it for Salesforce.
5. Verify:
   ```bash
   curl https://technova-mcp.onrender.com/health
   curl https://technova-store.onrender.com/api/health
   ```

### Public MCP endpoint

```
https://technova-mcp.onrender.com/mcp
Transport: Streamable HTTP (POST, stateless, JSON responses)
Auth: Authorization: Bearer <MCP_API_KEY>   (or X-API-Key)
```

> Free Render services sleep after about 15 minutes idle. **Before a demo**, open both `/health` URLs to wake them, then reset the data.
> Free instances have ephemeral disks: data returns to seed values on redeploy or restart. For persistence, use a paid plan with the disk block in `render.yaml`.

---

## Salesforce Agentforce integration

See **[docs/AGENTFORCE_SETUP.md](docs/AGENTFORCE_SETUP.md)** (step by step), **[docs/AGENT_CONFIG.md](docs/AGENT_CONFIG.md)** (agent, topics and instructions) and **[docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)** (five demo scenarios).

---

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| `401 Missing credentials / Invalid credentials` | Wrong or missing key. Check `MCP_API_KEY` on Render matches the External Credential principal value in Salesforce. Header must be `Authorization: Bearer <key>`. |
| MCP server exits at start with `MCP_API_KEY is required` | Set `MCP_API_KEY` (or use `MCP_AUTH_MODE=none` locally). |
| Tools return `BACKEND_UNAVAILABLE` | `BACKEND_URL` is wrong or the store service is asleep. Open `/api/health`. |
| Backend returns `NOT_CONFIGURED` / `UNAUTHORIZED` on internal calls | `INTERNAL_API_TOKEN` missing or different between services. |
| First request takes 30 to 50 seconds | Render free tier waking up. Warm up before the demo. |
| MCP Monitor shows "Not configured" / "Unreachable" | Set `MCP_SERVER_URL` on the store service. |
| Salesforce discovers 0 tools | Endpoint must be the full `/mcp` URL over HTTPS and publicly reachable, and the credential principal must have the API key. Re-run discovery after fixing. |
| Agent answers without calling a tool / "I can't help" | Agent not activated, topic missing the MCP action, or the running user lacks the **TechNova MCP Access** permission set. |
| `Callout failed` / `Unauthorized endpoint` in Builder | Named Credential URL mismatch, or your user lacks access to the External Credential principal (assign **TechNova MCP Access**). |
| Tool schema changed | Re-run tool discovery for the MCP server in Salesforce so the actions pick up the new schema. |
| Cancellation demo fails with NOT_ELIGIBLE | TN1001 was already cancelled. Reset data. |
| GET `/mcp` returns 405 | Expected. The server is stateless and accepts POST only. |
