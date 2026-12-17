import { z } from 'zod';
import { backend } from '../backendClient.js';

export const CATEGORIES = ['Damaged Product', 'Wrong Item', 'Delivery Issue', 'Refund/Return', 'Payment', 'Other'];
const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export default {
  name: 'create_support_ticket',
  config: {
    title: 'Create Support Ticket',
    description: `Create a customer support ticket in the TechNova Store support system and return a unique ticket ID. Collect the customer's name, email address, a category and a description of the issue first. issue_category must be one of: ${CATEGORIES.join(', ')}. order_id is optional but should be included when the issue relates to a specific order.`,
    inputSchema: {
      customer_name: z.string().min(1).describe("The customer's full name."),
      customer_email: z.string().min(3).describe("The customer's email address."),
      issue_category: z.string().min(1).describe(`One of: ${CATEGORIES.join(', ')}.`),
      issue_description: z.string().min(1).describe('A clear description of the issue in the customer’s words.'),
      order_id: z.preprocess(blankToUndefined, z.string().optional()).describe('Optional related order ID, for example "TN1003".'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  },
  async handler(args) {
    const t = await backend.createTicket(args);
    return {
      message: `Support ticket ${t.ticket_id} has been created for ${t.customer_name}. Our team will contact ${t.customer_email} within 24 hours.`,
      ticket_id: t.ticket_id,
      customer_name: t.customer_name,
      customer_email: t.customer_email,
      issue_category: t.issue_category,
      order_id: t.order_id,
      ticket_status: t.status,
      priority: t.priority,
      created_at: t.created_at,
    };
  },
};
