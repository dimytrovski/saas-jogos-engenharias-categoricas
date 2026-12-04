import { createHmac } from "node:crypto";

export interface PurchaseItem {
  item_id: string;
  item_name: string;
  price: number;
  quantity: number;
}

export interface PurchaseData {
  transactionId: string;
  value: number;
  currency: string;
  customerId: string;
  items: PurchaseItem[];
}

function getPseudonymousCustomerId(customerId: string, hmacSecret: string): string {
  return createHmac("sha256", hmacSecret).update(customerId).digest("hex");
}

export async function trackPurchase(data: PurchaseData): Promise<void> {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  const apiSecret = process.env.GA4_API_SECRET;
  const hmacSecret = process.env.GA4_USER_ID_HMAC_SECRET;
  if (!measurementId || !/^G-[A-Z0-9]{4,}$/.test(measurementId)) {
    throw new Error("NEXT_PUBLIC_GA_MEASUREMENT_ID não está configurado.");
  }
  if (!apiSecret) {
    throw new Error("GA4_API_SECRET não está configurado.");
  }
  if (!hmacSecret) {
    throw new Error("GA4_USER_ID_HMAC_SECRET não está configurado.");
  }
  if (
    !data.transactionId.trim() ||
    !data.customerId.trim() ||
    !Number.isFinite(data.value) ||
    data.value <= 0 ||
    !/^[A-Z]{3}$/.test(data.currency) ||
    data.items.length === 0 ||
    data.items.some(
      (item) =>
        !item.item_id.trim() ||
        !item.item_name.trim() ||
        !Number.isFinite(item.price) ||
        item.price < 0 ||
        !Number.isInteger(item.quantity) ||
        item.quantity <= 0
    )
  ) {
    throw new Error("Dados inválidos para o evento purchase do GA4.");
  }

  const pseudonymousCustomerId = getPseudonymousCustomerId(
    data.customerId,
    hmacSecret
  );
  const endpoint = new URL("https://www.google-analytics.com/mp/collect");
  endpoint.searchParams.set("measurement_id", measurementId);
  endpoint.searchParams.set("api_secret", apiSecret);

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: pseudonymousCustomerId,
      user_id: pseudonymousCustomerId,
      events: [
        {
          name: "purchase",
          params: {
            transaction_id: data.transactionId,
            value: data.value,
            currency: data.currency,
            items: data.items,
          },
        },
      ],
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!response.ok) {
    throw new Error(`GA4 Measurement Protocol respondeu HTTP ${response.status}.`);
  }
}
