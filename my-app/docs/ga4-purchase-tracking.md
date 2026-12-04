# GA4 purchase tracking

The server sends the GA4 `purchase` event only after Mercado Pago confirms an
approved payment and the invoice state is persisted. Both the signed payment
webhook and the Pix endpoint's immediate-approved response use the same event
function. Repeated webhook deliveries may attempt the event more than once;
the same payment `transaction_id` is sent so GA4 can deduplicate purchases.

## Configuration

Configure these values in the production secret manager:

- `NEXT_PUBLIC_GA_MEASUREMENT_ID`: GA4 measurement ID (`G-...`).
- `GA4_API_SECRET`: Measurement Protocol API secret for that measurement
  stream. Keep this value server-side; never expose it with a `NEXT_PUBLIC_`
  variable.
- `GA4_USER_ID_HMAC_SECRET`: stable server-side secret used to pseudonymize
  internal account IDs. Keep it separate from `GA4_API_SECRET` so rotating the
  Google API secret does not change pseudonymous user IDs.

If any value is missing or invalid, payment confirmation still succeeds,
but the server records the analytics error and does not send the event.

## Event fields and privacy

- `transaction_id`: Mercado Pago payment ID.
- `value`: invoice amount verified against the provider, in BRL.
- `currency`: `BRL`.
- `items`: invoice item identifiers/name, falling back to the invoice ID.
- `user_id`: HMAC-SHA256 pseudonym derived from the invoice's internal user ID.

The customer's email, name, and phone are not sent to Google. Confirm that
analytics collection is disclosed and permitted under the deployment's
applicable privacy and consent requirements before enabling the credentials.
