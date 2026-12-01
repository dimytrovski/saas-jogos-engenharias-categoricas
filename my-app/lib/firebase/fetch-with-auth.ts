"use client";

import { getFirebaseClientAuth, isFirebaseClientConfigured } from "@/lib/firebase/client";

export async function fetchWithAuth(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);

  if (isFirebaseClientConfigured()) {
    const auth = await getFirebaseClientAuth();
    const user = auth.currentUser;
    if (user) {
      headers.set("Authorization", `Bearer ${await user.getIdToken()}`);
    }
  }

  return fetch(input, { ...init, headers });
}
