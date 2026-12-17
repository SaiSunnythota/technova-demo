import { z } from 'zod';
import { backend } from '../backendClient.js';

// Accept real booleans, and tolerate "true"/"false" strings some clients send.
const toBool = (v) => (typeof v === 'string' ? (['true', 'yes', '1'].includes(v.trim().toLowerCase()) ? true : ['false', 'no', '0'].includes(v.trim().toLowerCase()) ? false : v) : v);

export default {
  name: 'cancel_order',
  config: {
    title: 'Cancel Order',
    description:
      'Cancel an existing TechNova Store order. Only orders in status "Processing" or "Pending Payment" can be cancelled; orders that are Shipped, Delivered or already Cancelled cannot. IMPORTANT: set customer_confirmation to true ONLY after the customer has explicitly confirmed (for example by replying "yes") that they want to cancel this specific order. If customer_confirmation is false, nothing is changed and the tool returns CONFIRMATION_REQUIRED. On success the order status becomes Cancelled, the refund is initiated and stock is returned to inventory.',
    inputSchema: {
      order_id: z.string().min(1).describe('The TechNova order ID to cancel, for example "TN1001".'),
      customer_confirmation: z.preprocess(toBool, z.boolean()).describe('true only if the customer explicitly confirmed the cancellation in the conversation; otherwise false.'),
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
  },
  async handler({ order_id, customer_confirmation }) {
    const r = await backend.cancelOrder(order_id, { customer_confirmation: customer_confirmation === true });
    return {
      message: `Order ${r.order_id} has been cancelled. Payment status: ${r.payment_status}.`,
      success: true,
      order_id: r.order_id,
      previous_status: r.previous_status,
      order_status: r.order_status,
      payment_status: r.payment_status,
      cancelled_at: r.cancelled_at,
    };
  },
};
