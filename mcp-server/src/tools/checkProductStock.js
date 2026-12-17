import { z } from 'zod';
import { backend } from '../backendClient.js';
import { ToolInputError } from './errors.js';

const blankToUndefined = (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export default {
  name: 'check_product_stock',
  config: {
    title: 'Check Product Stock',
    description:
      'Check real-time availability and price of a TechNova Store product. Provide either product_name (full or partial, e.g. "MacBook Pro", "headphones") or product_id (e.g. "PRD001"); at least one is required. Returns product ID, name, price, available stock and availability status (In Stock, Low Stock, Out of Stock) for every matching product.',
    inputSchema: {
      product_name: z.preprocess(blankToUndefined, z.string().optional()).describe('Product name or partial name, for example "MacBook Pro".'),
      product_id: z.preprocess(blankToUndefined, z.string().optional()).describe('Product ID, for example "PRD001".'),
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  async handler({ product_name, product_id }) {
    if (!product_name && !product_id) {
      throw new ToolInputError('MISSING_PARAMETER', 'Provide product_name or product_id so the product can be looked up.');
    }
    const matches = await backend.findProducts({ product_name, product_id });
    const products = matches.map((p) => ({
      product_id: p.product_id,
      product_name: p.name,
      price: p.price,
      currency: p.currency,
      available_stock: p.stock,
      availability_status: p.availability_status,
    }));
    const first = products[0];
    return {
      message:
        products.length === 1
          ? `${first.product_name} is ${first.availability_status} (${first.available_stock} units) at $${first.price.toFixed(2)}.`
          : `${products.length} products match. Ask the customer which one they mean if unclear.`,
      match_count: products.length,
      products,
    };
  },
};
