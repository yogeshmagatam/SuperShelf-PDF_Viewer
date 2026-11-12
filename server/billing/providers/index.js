import { config } from '../../config.js';
import { stripe } from './stripe.js';
import { razorpay } from './razorpay.js';

const providers = { stripe, razorpay };

/** The configured payment provider, or null when billing is off. */
export function activeProvider() {
  return providers[config.billing.provider] || null;
}

export function providerByName(name) {
  return providers[name] || null;
}
