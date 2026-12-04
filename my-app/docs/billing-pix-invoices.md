# Pix invoice billing

## Scope

This flow collects one-time Pix payments for invoices already provisioned in
Firestore. It is not a recurring subscription checkout. The billing page does
not create invoices or set product prices; those decisions must be implemented
in a trusted back-office or product checkout before self-service sales are
enabled.

## Required production configuration

- `MERCADO_PAGO_ACCESS_TOKEN`: Mercado Pago access token, stored in the platform
  secret manager.
- `MERCADOPAGO_WEBHOOK_SECRET`: webhook signing secret from the same Mercado
  Pago application.
- `MERCADO_PAGO_INVOICE_WEBHOOK_URL`: public HTTPS URL ending in
  `/api/payments/webhook`.
- Google Application Default Credentials with `roles/datastore.user` on the
  Firestore project.

Do not use the scale checkout webhook URL for invoices; it processes a
different payment reference format.

## Invoice contract

Create each document as `billing_invoices/{invoiceId}` with:

- `userId`: integer matching the active user's `usuarios.id`.
- `amountBRL`: positive BRL amount with at most two decimal places.
- `payerEmail`: valid payer email.
- `status`: `pending`.
- `itemId` and `itemName`: recommended product identifiers for GA4 purchase
  reporting; when absent, the invoice ID is used.

The document ID becomes the Mercado Pago `external_reference`. Only trusted
server-side code or an authorized operator should provision invoice documents;
never accept the amount or owner from the payer's browser.

## Payment lifecycle

1. The authenticated user requests Pix using only the invoice ID.
2. The API loads the invoice and checks ownership, status, amount and email.
3. Mercado Pago creates or returns the same payment using a stable idempotency
   key for that invoice. A terminal payment requires a new invoice to avoid a
   second charge against the original one.
4. The webhook validates Mercado Pago's `x-signature` and `x-request-id`, then
   fetches the payment directly from Mercado Pago.
5. The invoice is marked paid only when the provider payment ID, external
   reference, BRL currency and exact invoice amount all match and the provider
   status is `approved`.
6. After persisting an approved payment, the server sends the GA4 `purchase`
   event when `NEXT_PUBLIC_GA_MEASUREMENT_ID`, `GA4_API_SECRET` and
   `GA4_USER_ID_HMAC_SECRET` are set. The event uses the payment ID as its
   transaction ID and never includes the payer's email.

Repeated notifications are safe to process. Invalid signatures are rejected;
provider/network or Firestore failures return a retryable error.

## Before enabling live payments

- Configure the production merchant credentials and HTTPS webhook URL.
- Test successful, rejected, mismatched-value, mismatched-currency and repeated
  webhook deliveries with Mercado Pago test credentials.
- Verify Firestore access and inspect the resulting invoice/payment documents.
- Confirm product, price, tax/invoice issuance and refund handling with the
  business owner; this payment endpoint does not provide those policies.
