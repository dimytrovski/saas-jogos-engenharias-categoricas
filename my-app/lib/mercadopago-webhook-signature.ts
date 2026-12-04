import { createHmac, timingSafeEqual } from "node:crypto";

export function isMercadoPagoSignatureValid(
  dataId: string,
  requestId: string | null,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!requestId || requestId.length > 128 || !signatureHeader) {
    return false;
  }

  const parts = new Map<string, string>();
  for (const part of signatureHeader.split(",")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    parts.set(part.slice(0, separator).trim(), part.slice(separator + 1).trim());
  }

  const timestamp = parts.get("ts");
  const providedHex = parts.get("v1");
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    !providedHex ||
    !/^[0-9a-f]{64}$/i.test(providedHex)
  ) {
    return false;
  }

  const manifest = `id:${dataId.toLowerCase()};request-id:${requestId};ts:${timestamp};`;
  const expected = createHmac("sha256", secret).update(manifest).digest();
  const provided = Buffer.from(providedHex, "hex");
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
