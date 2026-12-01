import crypto from "node:crypto";

const secret = () => {
  const value = process.env.STREAM_TOKEN_SECRET;
  if (!value || Buffer.byteLength(value, "utf8") < 32) {
    throw new Error("STREAM_TOKEN_SECRET must be configured with at least 32 bytes.");
  }
  return value;
};
const sign = (payloadB64) => crypto.createHmac("sha256", secret()).update(payloadB64).digest("base64url");

export function issueStreamToken(licenseId, device = "web", ttlSec = 900) {
  const payload = {
    lid: licenseId,
    dev: device,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + Number(ttlSec)
  };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return { token: `${body}.${sign(body)}`, expiresAt: new Date(payload.exp * 1000).toISOString(), payload };
}

export function verifyStreamToken(token) {
  if (!token || !token.includes(".")) return { valid: false, reason: "malformed" };
  const [body, sig] = token.split(".");
  const expected = sign(body);
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { valid: false, reason: "bad_signature" };
  const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  if (Math.floor(Date.now() / 1000) >= data.exp) return { valid: false, reason: "expired", data };
  return { valid: true, data };
}
