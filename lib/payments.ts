// Provider-independent payment layer.
// Methods: cod (cash on delivery), cash (pay at counter/table), bank_transfer (manual verification), online (gateway adapter).
// An online payment is NEVER marked paid except by a signed gateway webhook (or manual owner verification in the dashboard).
import { signHmac, safeEq } from "./auth";

export const METHODS = ["cod", "cash", "bank_transfer", "online"] as const;
export type Method = (typeof METHODS)[number];

export function gatewayConfig() {
  const name = process.env.PAYMENT_GATEWAY || "";
  const secret = process.env.PAYMENT_WEBHOOK_SECRET || "";
  const checkoutUrl = process.env.PAYMENT_CHECKOUT_URL || "";
  return { enabled: !!(name && secret && checkoutUrl), name, secret, checkoutUrl };
}
export function checkoutRedirect(orderNumber: number, amountCents: number, token: string) {
  const g = gatewayConfig();
  if (!g.enabled) return null;
  const u = new URL(g.checkoutUrl);
  u.searchParams.set("order_ref", String(orderNumber));
  u.searchParams.set("amount_cents", String(amountCents));
  u.searchParams.set("return_url", `${process.env.APP_URL || ""}/order/${token}`);
  return u.toString();
}
/** Webhook body: {order_ref:number, status:"succeeded"|"failed", provider_ref:string, amount_cents:number}; header x-signature = HMAC-SHA256(secret, rawBody) hex. */
export function verifyWebhook(raw: string, signature: string | null) {
  const g = gatewayConfig();
  if (!g.enabled || !signature) return false;
  return safeEq(signHmac(g.secret, raw), signature.trim());
}
