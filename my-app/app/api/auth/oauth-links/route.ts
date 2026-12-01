import { NextResponse } from "next/server";
import {
  handleLinkOAuthAccount,
  handleListOAuthProviders,
  mapAuthError,
} from "@/modules/auth/api/oauth-link.handler";
import type { LinkExternalAccountInput } from "@/modules/auth/domain/oauth-account-link.domain";

export async function GET(request: Request) {
  try {
    const data = handleListOAuthProviders(request.headers);
    return NextResponse.json({ ok: true, data }, { status: 200 });
  } catch (error) {
    const mapped = mapAuthError(error);
    return NextResponse.json({ ok: false, error: mapped.message }, { status: mapped.status });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as LinkExternalAccountInput;
    const created = handleLinkOAuthAccount(request.headers, body);
    return NextResponse.json({ ok: true, data: created }, { status: 201 });
  } catch (error) {
    const mapped = mapAuthError(error);
    return NextResponse.json({ ok: false, error: mapped.message }, { status: mapped.status });
  }
}
