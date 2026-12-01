"use client";

import { getApps, initializeApp } from "firebase/app";
import {
  browserSessionPersistence,
  getAuth,
  setPersistence,
  signInWithCustomToken,
  signOut,
  type Auth,
} from "firebase/auth";

const APP_NAME = "synstrom-auth-client";

function getClientConfig() {
  const config = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    return null;
  }
  return config;
}

export function isFirebaseClientConfigured(): boolean {
  return getClientConfig() !== null;
}

export async function getFirebaseClientAuth(): Promise<Auth> {
  const config = getClientConfig();
  if (!config) {
    throw new Error("Firebase client environment variables are not configured.");
  }

  const existingApp = getApps().find((app) => app.name === APP_NAME);
  const app = existingApp ?? initializeApp(config, APP_NAME);
  const auth = getAuth(app);
  await setPersistence(auth, browserSessionPersistence);
  return auth;
}

export async function signInWithFirebaseCustomToken(customToken: string): Promise<void> {
  const auth = await getFirebaseClientAuth();
  const credential = await signInWithCustomToken(auth, customToken);
  await credential.user.getIdToken(true);
}

export async function signOutFirebaseClient(): Promise<void> {
  if (!isFirebaseClientConfigured()) return;
  const auth = await getFirebaseClientAuth();
  await signOut(auth);
}
