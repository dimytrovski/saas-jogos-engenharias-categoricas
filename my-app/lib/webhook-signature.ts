import { createHmac } from "node:crypto";

export function computeExpectedSignature(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}
