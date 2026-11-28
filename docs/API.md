# API
Live, always-current route list: `GET /api/docs`. JSON over HTTPS. Auth is an HTTP-only `restora_session` cookie (`POST /api/auth/login`). Mutating requests must be same-origin (CSRF protection). Money is integer minor units (piastres). Input is validated with zod; errors are `{error, detail?}` with 400/401/403/404/409/429.

Groups: `/api/menu, /api/products/:id, /api/branches, /api/offers, /api/config` (public) · `/api/auth/*` · `/api/my/*` (customer) · `/api/quote, /api/orders, /api/orders/track/:token(/stream|/cancel|/transfer-reference)` · `/api/availability, /api/reservations*` · `/api/tables/by-token/:token` · `/api/payments/webhook` · `/api/staff/*` (role-checked: orders, kitchen, delivery, pos, refunds, reservations, inventory, recipes, analytics, audit, tables, users, settings, upload) · `/api/admin/:resource` (CRUD for categories, products, options, ingredients, suppliers, coupons, promotions, branches, tables, reviews) · `/api/ai/status`.

## Roles
owner (all branches, settings, users, audit) · manager (own branch: orders, inventory, analytics, menu) · cashier (orders, POS, payments, reservations, QR) · kitchen (kitchen display only) · delivery (delivery list, dispatch/complete) · customer.
Staff other than the owner are locked to their branch in every query.
