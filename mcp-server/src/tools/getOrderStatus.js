import { z } from 'zod';
import { backend } from '../backendClient.js';

export default {
  name: 'get_order_status',
  config: {
    title: 'Get Order Status',
    description:
      'Retrieve the current details of a TechNova Store customer order by its order ID (format TN followed by 4 digits, e.g. TN1001). Returns customer name, product, order status, payment status, order date, expected delivery date, tracking number and whether the order can still be cancelled. Use this before answering any question about an order and before cancelling an order.',
    inputSchema: {
      order_id: z.string().min(1).describe('The TechNova order ID, for example "TN1001".'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async handler({ order_id }) {
    const o = await backend.getOrder(order_id);
    return {
      message: `Order ${o.order_id} for ${o.product_name} is ${o.order_status}.`,
      order_id: o.order_id,
      customer_name: o.customer_name,
      product_name: o.product_name,
      quantity: o.quantity,
      total_amount: o.total_amount,
      order_status: o.order_status,
      payment_status: o.payment_status,
      order_date: o.order_date,
      expected_delivery: o.expected_delivery,
      tracking_number: o.tracking_number,
      cancellable: o.cancellable,
    };
  },
};
