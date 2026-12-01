import { cookies, headers } from "next/headers";
import { verifyFirebaseIdToken } from "@/lib/firebase/admin";
import {
  AUTH_SESSION_COOKIE,
  verifySessionToken,
} from "@/lib/auth/session";
import { findActiveUserById } from "@/lib/auth/users";

export async function getCurrentAuthenticatedUser() {
  const authorization = (await headers()).get("authorization");
  if (authorization) {
    const match = /^Bearer\s+(\S+)$/i.exec(authorization);
    if (!match) return null;

    const userId = await verifyFirebaseIdToken(match[1]);
    if (!userId || !/^\d+$/.test(userId)) return null;
    // The token was verified with Firebase Admin (signature, expiry, revocation,
    // audience and issuer); the numeric UID is then mapped to an active local user.
    return findActiveUserById(userId);
  }

  const token = (await cookies()).get(AUTH_SESSION_COOKIE)?.value;
  if (!token) {
    return null;
  }

  const userId = await verifySessionToken(token);
  if (!userId) {
    return null;
  }

  return findActiveUserById(userId);
}
