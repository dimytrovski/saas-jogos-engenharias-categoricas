import { NextResponse } from "next/server";
import { getCurrentAuthenticatedUser } from "@/lib/auth/current-user";
import { createFirebaseCustomToken } from "@/lib/firebase/admin";

export const runtime = "nodejs";

export async function POST() {
  const user = await getCurrentAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const customToken = await createFirebaseCustomToken(user.id);
    return NextResponse.json(
      { customToken },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[POST /api/auth/firebase-token] Firebase token mint failed.", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    return NextResponse.json(
      { error: "A autenticação Firebase não está configurada." },
      { status: 503 },
    );
  }
}
