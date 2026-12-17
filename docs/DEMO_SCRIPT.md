# TechNova Store: Customer Demo Script

**Setup on screen:** left half shows **Agentforce Builder → TechNova Customer Support Agent → Conversation Preview**; right half shows the **TechNova Store website**, open on **MCP Monitor** or **My Orders**.

## Before the demo (5 minutes)

1. Wake the services: open `https://technova-mcp.onrender.com/health` and `https://technova-store.onrender.com/api/health`.
2. Reset data so TN1001 is cancellable again:
   `curl -X POST https://technova-store.onrender.com/api/internal/reset -H "X-Internal-Token: <INTERNAL_API_TOKEN>"`
3. In the website, open **My Orders** and confirm that TN1001 is *Processing*.
4. In Agentforce Builder, open the agent and start a **new** preview conversation.

**Talk track (opening):** "TechNova runs its order, shipping and inventory systems outside Salesforce. Instead of building point-to-point integrations, TechNova exposes those operations once, as an MCP server. Agentforce discovers the tools automatically and uses them in real time."

---

## Scenario 1: Check order status

| Turn | Speaker | Message / what happens |
|---|---|---|
| 1 | Customer | Hi, I placed an order for a MacBook Pro. Can you check my order status? |
| 2 | Agent | Asks for the order ID (topic **Order Management**; no tool is called without the ID) |
| 3 | Customer | It's TN1001. |
| 4 | Agent → MCP | `get_order_status {"order_id":"TN1001"}` |
| 5 | Agent | "Your order TN1001 for the MacBook Pro 14" is **Processing** and expected to arrive **December 20, 2026**. Payment has been received and the tracking number is TRK12345. Would you like me to track the shipment?" |

**Show:** MCP Monitor, where a new `get_order_status` row appears with input and result.

## Scenario 2: Track shipment

| Turn | Speaker | Message / what happens |
|---|---|---|
| 1 | Customer | Can you track my shipment? |
| 2 | Agent | Asks for the tracking number (or the order ID) |
| 3 | Customer | TRK23456 |
| 4 | Agent → MCP | `track_shipment {"tracking_number":"TRK23456"}` |
| 5 | Agent | "Your package is **In Transit**, currently at the **Distribution Hub in Columbus, OH**, and expected **December 16, 2026**. Latest updates: arrived at Columbus hub (Dec 12) and departed Denver regional hub (Dec 10)." |

**Show:** Website, then Track Shipment, then `TRK23456`. The timeline matches the agent's answer.

## Scenario 3: Check product availability

| Turn | Speaker | Message / what happens |
|---|---|---|
| 1 | Customer | Is the MacBook Pro available? |
| 2 | Agent → MCP | `check_product_stock {"product_name":"MacBook Pro"}` |
| 3 | Agent | "Yes! The **MacBook Pro 14"** is **In Stock** with **12 units** available at **$1,999.00**." |

**Optional follow-ups:** "And the Apple Watch?" (Out of Stock) · "How about the Galaxy S25?" (Low Stock, 4 left).

## Scenario 4: Cancel an order

| Turn | Speaker | Message / what happens |
|---|---|---|
| 1 | Customer | I want to cancel my order TN1001. |
| 2 | Agent → MCP | `get_order_status {"order_id":"TN1001"}`: eligibility check |
| 3 | Agent | "Order TN1001 for the MacBook Pro 14" ($1,999.00) is currently **Processing**, so it can still be cancelled. Would you like me to cancel it? Please reply **yes** to confirm." |
| 4 | Customer | Yes, please cancel it. |
| 5 | Agent → MCP | `cancel_order {"order_id":"TN1001","customer_confirmation":true}` |
| 6 | Agent | "Done. Order TN1001 has been **cancelled** and a refund to your original payment method has been initiated." |

**Show (the wow moment):** Website, then **My Orders**. Within 5 seconds TN1001 flashes and changes to **Cancelled** with "via Agentforce (MCP)", payment shows **Refund Initiated**, and on **Products** the MacBook Pro stock goes from 12 to **13**.

**Guardrail demo (optional):** "Cancel order TN1002." The agent checks, sees **Shipped**, explains it cannot be cancelled and does not call `cancel_order`.

## Scenario 5: Create a support ticket

| Turn | Speaker | Message / what happens |
|---|---|---|
| 1 | Customer | I received a damaged product. I need help. |
| 2 | Agent | Empathizes and asks for name, email, order ID and what is damaged (one message) |
| 3 | Customer | I'm Liam Chen, liam.chen@example.com, order TN1003. The headband of my headphones is cracked. |
| 4 | Agent → MCP | `create_support_ticket {"customer_name":"Liam Chen","customer_email":"liam.chen@example.com","issue_category":"Damaged Product","issue_description":"The headband of my headphones is cracked.","order_id":"TN1003"}` |
| 5 | Agent | "I'm sorry about that, Liam. I've created ticket **TKT-2026MMDD-XXXX** (Damaged Product, status **Open**, high priority). Our team will email liam.chen@example.com within 24 hours." |

**Show:** Website, then **Support**. The new ticket appears at the top with source **Agentforce (MCP)**.

---

## Closing talk track

"Everything you saw was live: Agentforce discovered five tools from an external MCP server, decided which one to use, asked for missing information, required explicit confirmation before a destructive action, and wrote back to the external system, all secured with a Named Credential and without custom Apex."

## Recovery tips during a live demo

- Agent is slow on the first call: Render is waking up. Say "first call warms the service" and retry.
- Cancellation says NOT_ELIGIBLE: TN1001 was cancelled in an earlier run. Use **TN1006** (Pending Payment), or reset the data.
- Agent invents details: start a new preview session; check that the topic has its MCP action attached.
