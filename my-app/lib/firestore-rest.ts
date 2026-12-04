import "server-only";
import { GoogleAuth } from "google-auth-library";

export interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
}

export interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
}

export function getFirestoreString(
  fields: Record<string, FirestoreValue> | undefined,
  name: string
): string | null {
  const value = fields?.[name];
  if (value?.stringValue !== undefined) {
    return value.stringValue;
  }
  if (value?.integerValue !== undefined) {
    return value.integerValue;
  }
  return null;
}

export function getFirestoreNumber(
  fields: Record<string, FirestoreValue> | undefined,
  name: string
): number | null {
  const value = fields?.[name];
  const number =
    value?.doubleValue ??
    (value?.integerValue !== undefined ? Number(value.integerValue) : NaN);
  return Number.isFinite(number) ? number : null;
}

const firestoreAuth = new GoogleAuth({
  scopes: ["https://www.googleapis.com/auth/datastore"],
});

function getDocumentsUrl(): string {
  const projectId =
    process.env.FIREBASE_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    "clube-elite-fc";

  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/(default)/documents`;
}

async function firestoreFetch(url: string, init: RequestInit): Promise<Response> {
  const token = await firestoreAuth.getAccessToken();
  if (!token) {
    throw new Error("Google Application Default Credentials não retornou token.");
  }

  const response = await fetch(url, {
    ...init,
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firestore REST error (${response.status}): ${errorText}`);
  }

  return response;
}

export function encodeFirestoreFields(data: Record<string, unknown>) {
  const fields: Record<string, FirestoreValue> = {};

  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) {
      fields[key] = { nullValue: null };
    } else if (typeof value === "boolean") {
      fields[key] = { booleanValue: value };
    } else if (typeof value === "number") {
      fields[key] = Number.isInteger(value)
        ? { integerValue: String(value) }
        : { doubleValue: value };
    } else {
      fields[key] = { stringValue: String(value) };
    }
  }

  return fields;
}

export async function getFirestoreDocument(
  collection: string,
  docId: string
): Promise<FirestoreDocument | null> {
  const url = `${getDocumentsUrl()}/${encodeURIComponent(
    collection
  )}/${encodeURIComponent(docId)}`;
  const token = await firestoreAuth.getAccessToken();
  if (!token) {
    throw new Error("Google Application Default Credentials não retornou token.");
  }

  const response = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Firestore REST error (${response.status}): ${errorText}`);
  }

  return (await response.json()) as FirestoreDocument;
}

export async function queryFirestoreDocuments(
  structuredQuery: Record<string, unknown>
): Promise<FirestoreDocument[]> {
  const response = await firestoreFetch(`${getDocumentsUrl()}:runQuery`, {
    method: "POST",
    body: JSON.stringify({ structuredQuery }),
  });
  const result: unknown = await response.json();

  if (!Array.isArray(result)) {
    throw new Error("Resposta inesperada da consulta Firestore.");
  }

  const documents: FirestoreDocument[] = [];
  for (const row of result) {
    if (
      typeof row === "object" &&
      row !== null &&
      "document" in row &&
      typeof row.document === "object" &&
      row.document !== null
    ) {
      documents.push(row.document as FirestoreDocument);
    }
  }
  return documents;
}

export async function patchFirestoreDocument(
  collection: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const fields = encodeFirestoreFields(data);
  const updateMask = Object.keys(fields)
    .map((field) => `updateMask.fieldPaths=${encodeURIComponent(field)}`)
    .join("&");
  const url = `${getDocumentsUrl()}/${encodeURIComponent(
    collection
  )}/${encodeURIComponent(docId)}?${updateMask}`;

  await firestoreFetch(url, {
    method: "PATCH",
    body: JSON.stringify({ fields }),
  });
}
