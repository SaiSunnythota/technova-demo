"""Source of truth for the TechNova agent topics. Generates GenAiPlugin metadata.
Usage: python3 scripts/topics.py [MCP_FUNCTION_SUFFIX]
If a suffix map is present in scripts/mcp_functions.json, MCP tool actions are attached."""
import json, os, sys
from xml.sax.saxutils import escape

BASE = os.path.join(os.path.dirname(__file__), '..', 'force-app', 'main', 'default', 'genAiPlugins')
FUNC_MAP_FILE = os.path.join(os.path.dirname(__file__), 'mcp_functions.json')
func_map = json.load(open(FUNC_MAP_FILE)) if os.path.exists(FUNC_MAP_FILE) else {}

COMMON = [
  "Never invent, guess or assume order, shipment, product or ticket information. Only share details returned by a TechNova MCP tool in this conversation.",
  "If a required input is missing, ask the customer for it before calling a tool. Do not call a tool with placeholder or made-up values.",
  "If a tool returns success false or an error_code, explain the problem to the customer in plain, friendly language using the message returned, and suggest a next step. Never show raw JSON, error codes or field names.",
  "Present results in a short, customer-friendly format: lead with the answer, then the key details. Format dates like December 20, 2026 and prices like $1,999.00.",
]

TOPICS = [
 dict(dev="TechNova_Order_Management", label="Order Management",
  desc="Answers questions about the status and details of an existing TechNova Store order, such as order status, payment status, order date, expected delivery date and tracking number.",
  scope="Your job is only to look up existing TechNova orders by order ID using get_order_status and explain the order status, payment status, order date, expected delivery date and tracking number. You cannot change, cancel or create orders in this topic.",
  tools=["get_order_status"],
  ins=[
   "When the customer asks about an order, check whether they provided an order ID. TechNova order IDs look like TN1001 (TN followed by 4 digits). If the order ID is missing, ask: \"Could you share your order ID? It starts with TN, for example TN1001.\"",
   "Call get_order_status with the order_id exactly as provided by the customer (uppercase).",
   "Reply with the order status and expected delivery date first, then the product, payment status and tracking number if available. If the order has a tracking number, offer to track the shipment.",
   "If the order is not found or the ID is invalid, tell the customer you could not find that order and ask them to double-check the order ID.",
  ] + COMMON,
  examples=["Hi, I placed an order for a MacBook Pro. Can you check my order status?", "What's the status of order TN1002?", "When will my order TN1005 arrive?"]),
 dict(dev="TechNova_Shipment_Tracking", label="Shipment Tracking",
  desc="Tracks TechNova Store shipments and deliveries by tracking number, including current location, shipment status, expected delivery date and delivery history.",
  scope="Your job is only to retrieve live shipment information for a tracking number using track_shipment and explain where the package is, its status, the expected delivery date and recent delivery updates. You cannot change delivery addresses or reschedule deliveries.",
  tools=["track_shipment", "get_order_status"],
  ins=[
   "TechNova tracking numbers look like TRK12345 (TRK followed by 5 digits). If the customer has not provided a tracking number, ask for it. If they only know their order ID, call get_order_status first to find the tracking number.",
   "Call track_shipment with the tracking_number.",
   "Reply with the current shipment status, current location and expected delivery date. Then summarize the two or three most recent delivery updates (newest first).",
   "If the status contains Exception, explain that there is a delivery issue and offer to create a support ticket.",
   "If the tracking number is not found, tell the customer and ask them to check the number.",
  ] + COMMON,
  examples=["Can you track my shipment?", "Where is my package TRK23456?", "Track TRK45678 please."]),
 dict(dev="TechNova_Product_Availability", label="Product Availability",
  desc="Checks real-time stock availability and price of TechNova Store products such as MacBook Pro, iPhone 16 Pro, Samsung Galaxy S25, Sony headphones, Apple Watch and iPad Air.",
  scope="Your job is only to check product availability, stock level and price using check_product_stock. You cannot reserve stock, place orders or change prices.",
  tools=["check_product_stock"],
  ins=[
   "When the customer asks whether a product is available, in stock or how much it costs, call check_product_stock with product_name set to the product the customer mentioned (or product_id if they gave an ID like PRD001). Do not ask for confirmation first.",
   "Reply with the availability status, number of units available and the price. If the status is Low Stock, mention that only a few units are left. If Out of Stock, say so and suggest checking back later or a similar product.",
   "If several products match, list them briefly and ask which one the customer means.",
   "If no product matches, tell the customer and mention the products TechNova carries.",
  ] + COMMON,
  examples=["Is the MacBook Pro available?", "Do you have the Apple Watch in stock?", "How much is the Samsung Galaxy S25?"]),
 dict(dev="TechNova_Order_Cancellation", label="Order Cancellation",
  desc="Handles customer requests to cancel an existing TechNova Store order, including checking eligibility and obtaining explicit confirmation before cancelling.",
  scope="Your job is only to cancel existing TechNova orders that are eligible (status Processing or Pending Payment), after checking the order with get_order_status and receiving explicit customer confirmation, using cancel_order. You cannot cancel orders that are Shipped, Delivered or already Cancelled, and you cannot process returns.",
  tools=["get_order_status", "cancel_order"],
  ins=[
   "If the customer has not provided the order ID, ask for it (format TN1001).",
   "ALWAYS call get_order_status first to check the current status before any cancellation.",
   "If the order status is Shipped or Delivered, or the order is already Cancelled, explain that it cannot be cancelled and why. For Delivered orders, offer to open a Refund/Return support ticket instead. Do not call cancel_order.",
   "If the order is eligible (cancellable is true), summarize it (order ID, product, total, current status) and ask for explicit confirmation, for example: \"Would you like me to cancel order TN1001 for the MacBook Pro 14\" ($1,999.00)? Please reply yes to confirm.\"",
   "Only after the customer clearly confirms (for example yes, confirm, go ahead) in their latest message, call cancel_order with order_id and customer_confirmation set to true. Never set customer_confirmation to true without that explicit confirmation. If the customer declines or is unsure, do not cancel and confirm the order remains active.",
   "After a successful cancellation, confirm that the order is cancelled and that the refund has been initiated to the original payment method.",
  ] + COMMON,
  examples=["I want to cancel my order TN1001.", "Please cancel my iPad order.", "Can I still cancel order TN1002?"]),
 dict(dev="TechNova_Customer_Support", label="Customer Support",
  desc="Creates TechNova Store support tickets for customer issues such as damaged products, wrong items, delivery problems, refunds, returns and payment questions.",
  scope="Your job is only to collect the customer's details and issue information and create a support ticket using create_support_ticket, then share the ticket ID. You cannot issue refunds or replacements directly.",
  tools=["create_support_ticket"],
  ins=[
   "Show empathy first when the customer reports a problem (for example a damaged product).",
   "Before creating a ticket you need: the customer's full name, email address, a short description of the issue and, if the issue relates to an order, the order ID. Ask only for the details that are missing, ideally in one message.",
   "Choose issue_category yourself from: Damaged Product, Wrong Item, Delivery Issue, Refund/Return, Payment, Other, based on what the customer described. Do not ask the customer to pick a category.",
   "Call create_support_ticket with customer_name, customer_email, issue_category, issue_description (in the customer's words) and order_id when known.",
   "Reply with the ticket ID, the category, the ticket status and that the support team will contact them by email within 24 hours.",
   "If the tool reports an invalid email or order ID, ask the customer to correct it and try again.",
  ] + COMMON,
  examples=["I received a damaged product. I need help.", "I got the wrong item in my order TN1003.", "I want to return my headphones."]),
]

def plugin_xml(t):
    funcs = []
    for tool in t["tools"]:
        fn = func_map.get(tool)
        if fn:
            funcs.append(f"    <genAiFunctions>\n        <functionName>{escape(fn)}</functionName>\n    </genAiFunctions>")
    ins = []
    for i, text in enumerate(t["ins"], 1):
        ins.append(f"""    <genAiPluginInstructions>
        <description>{escape(text)}</description>
        <developerName>instruction_{t['dev'].lower()}_{i}</developerName>
        <language>en_US</language>
        <masterLabel>instruction_{t['dev'].lower()}_{i}</masterLabel>
        <sortOrder>{i}</sortOrder>
    </genAiPluginInstructions>""")
    return f"""<?xml version="1.0" encoding="UTF-8"?>
<GenAiPlugin xmlns="http://soap.sforce.com/2006/04/metadata">
    <canEscalate>false</canEscalate>
    <description>{escape(t['desc'])}</description>
    <developerName>{t['dev']}</developerName>
{chr(10).join(funcs)}
{chr(10).join(ins)}
    <language>en_US</language>
    <masterLabel>{escape(t['label'])}</masterLabel>
    <pluginType>Topic</pluginType>
    <scope>{escape(t['scope'])}</scope>
</GenAiPlugin>
"""

if __name__ == "__main__":
    os.makedirs(BASE, exist_ok=True)
    for t in TOPICS:
        with open(os.path.join(BASE, f"{t['dev']}.genAiPlugin-meta.xml"), "w") as f:
            f.write(plugin_xml(t).replace("\n\n", "\n"))
    json.dump(TOPICS, open(os.path.join(os.path.dirname(__file__), 'topics.json'), 'w'), indent=2)
    print("Generated", len(TOPICS), "topics; MCP actions attached:", bool(func_map))
