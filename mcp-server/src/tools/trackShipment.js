import { z } from 'zod';
import { backend } from '../backendClient.js';

export default {
  name: 'track_shipment',
  config: {
    title: 'Track Shipment',
    description:
      'Retrieve live shipment and delivery information for a TechNova Store package by its tracking number (format TRK followed by 5 digits, e.g. TRK12345). Returns the related order ID, carrier, shipment status, current location, expected delivery date and the shipment history (most recent first).',
    inputSchema: {
      tracking_number: z.string().min(1).describe('The shipment tracking number, for example "TRK12345".'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async handler({ tracking_number }) {
    const s = await backend.getShipment(tracking_number);
    return {
      message: `Shipment ${s.tracking_number} is ${s.shipment_status}, currently at ${s.current_location}. Expected delivery: ${s.expected_delivery}.`,
      tracking_number: s.tracking_number,
      order_id: s.order_id,
      carrier: s.carrier,
      shipment_status: s.shipment_status,
      current_location: s.current_location,
      expected_delivery: s.expected_delivery,
      shipment_history: s.history,
    };
  },
};
