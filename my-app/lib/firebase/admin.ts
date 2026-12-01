import "server-only";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";

const APP_NAME = "synstrom-auth";

interface VerifiedFirebaseToken {
  uid: string;
  aud: string;
  iss: string;
  emailVerified: boolean;
  exp: number;
  iat: number;
}

let projectIdCache: string | null = null;

function getAdminApp() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is required for Firebase authentication.");
  }

  let serviceAccount: unknown;
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.");
  }

  if (!serviceAccount || typeof serviceAccount !== "object" || Array.isArray(serviceAccount)) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain a service-account object.");
  }

  const values = serviceAccount as Record<string, unknown>;
  const projectId = values.project_id;
  const clientEmail = values.client_email;
  const privateKey = values.private_key;
  if (
    typeof projectId !== "string" ||
    typeof clientEmail !== "string" ||
    typeof privateKey !== "string"
  ) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing required service-account fields.");
  }

  const publicProjectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (publicProjectId && publicProjectId !== projectId) {
    throw new Error("Firebase client and Admin project IDs do not match.");
  }

  projectIdCache = projectId;

  const existingApp = getApps().find((app) => app.name === APP_NAME);
  if (existingApp) return existingApp;

  return initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n"),
      }),
      projectId,
    },
    APP_NAME,
  );
}

/**
 * Strictly verifies a Firebase ID token server-side with Firebase Admin:
 * - checks the real signature, expiry and revocation (checkRevoked = true);
 * - rejects tokens whose audience/issuer do not match this Firebase project;
 * - rejects unverified-email accounts;
 * - enforces a maximum token age.
 */
export async function verifyFirebaseIdToken(token: string): Promise<string | null> {
  const app = getAdminApp();
  const projectId = projectIdCache;
  if (!projectId) {
    throw new Error("Firebase project ID is not available for token verification.");
  }

  try {
    // checkRevoked=true rejects tokens invalidated via the Admin SDK (logout everywhere).
    const decoded = await getAuth(app).verifyIdToken(token, true);

    const now = Math.floor(Date.now() / 1000);
    if (typeof decoded.exp !== "number" || decoded.exp <= now) return null;
    if (typeof decoded.iat !== "number" || decoded.iat > now) return null;
    if (now - decoded.iat > 60 * 60) return null; // max 1h token age

    if (decoded.aud !== projectId) return null;
    const expectedIss = `https://securetoken.google.com/${projectId}`;
    if (decoded.iss !== expectedIss) return null;

    if (typeof decoded.email === "string" && decoded.email_verified !== true) return null;

    if (!decoded.uid || typeof decoded.uid !== "string") return null;

    return decoded.uid;
  } catch (error) {
    // Any Admin verification failure (malformed, expired, revoked, wrong audience,
    // wrong signature, user-disabled, etc.) means the token is NOT valid.
    if (error instanceof Error) {
      return null;
    }
    return null;
  }
}

export async function createFirebaseCustomToken(uid: string): Promise<string> {
  return getAuth(getAdminApp()).createCustomToken(uid);
}

export type { VerifiedFirebaseToken };
