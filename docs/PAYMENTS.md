# PAYMENTS.md - payment modes and owner revenue

| Mode | Fee | How it works | When an order becomes paid |
|---|---|---|---|
| Cash on delivery (`cod`) | none | delivery orders only | when the delivery person marks it delivered and cash collected |
| Pay at counter/table (`cash`) | none | pickup and QR table orders | when staff complete the order |
| Bank transfer (`bank_transfer`) | your bank's | customer sees **your** bank details (Settings), enters a transfer reference | when a cashier/manager/owner clicks "Payment received". Stock is deducted then |
| Online (`online`) | gateway fee per transaction (not a subscription) | redirects to your gateway checkout | **only** after a validly signed webhook for the exact amount |

## Owner revenue
No payment ever goes to the software, the host or the developer. Cash and bank transfers go to you. For online payments the money goes to the gateway account **you** create and configure. Each `payments` row records `owner_account` (the label set in Settings) next to the method, amount, status and who verified it. Revenue reports count only confirmed payments, net of approved refunds. Card numbers/CVV are never collected or stored.

## Gateway adapter (provider-independent)
Set in `.env`:
```
PAYMENT_GATEWAY=my-gateway        # label only
PAYMENT_CHECKOUT_URL=https://pay.your-gateway.example/checkout
PAYMENT_WEBHOOK_SECRET=<long random secret shared with the gateway/relay>
```
At checkout RESTORA redirects to `PAYMENT_CHECKOUT_URL?order_ref=<number>&amount_cents=<n>&return_url=<tracking page>`.
Your gateway (or a small relay you control) must call `POST /api/payments/webhook` with JSON `{"order_ref":1001,"status":"succeeded","provider_ref":"abc","amount_cents":12345}` and header `x-signature: hex(HMAC_SHA256(secret, rawBody))`. A bad signature gets 401; an amount mismatch is refused; replays are ignored. Mapping a specific provider (Stripe, Paymob...) to this format needs that provider's account and is not included, because none of them can be used without signing up. If the variables are empty the online option is hidden and the API refuses it.

## Refunds
Customers can cancel until the kitchen starts preparing. Cancelling a paid order opens a **refund request**. A manager/owner approves it; RESTORA records the refund and restores stock but **does not move money**. You return the money through the original channel (cash, bank transfer, or your gateway dashboard).
