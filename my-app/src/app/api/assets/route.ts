import { NextRequest, NextResponse } from "next/server";
import { registerAsset } from "@/services/ipRegistrationService";
import { pool, ensureAssetTable } from "@/database/db";

export async function GET(req: NextRequest) {
  try {
    await ensureAssetTable();
    const creator = req.nextUrl.searchParams.get("creatorAddress");

    const query = creator
      ? {
          text: `
            SELECT id, asset_hash, creator_address, prompt, origin_ip, size_bytes, registered_at
            FROM protected_assets
            WHERE creator_address = $1
            ORDER BY registered_at DESC
          `,
          values: [creator],
        }
      : {
          text: `
            SELECT id, asset_hash, creator_address, prompt, origin_ip, size_bytes, registered_at
            FROM protected_assets
            ORDER BY registered_at DESC
            LIMIT 50
          `,
          values: [],
        };

    const { rows } = await pool.query(query.text, query.values);
    return NextResponse.json({ ok: true, data: rows }, { status: 200 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno no servidor.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { prompt, creatorAddress } = body;

    if (!prompt || !creatorAddress) {
      return NextResponse.json(
        { error: "Os campos 'prompt' e 'creatorAddress' são obrigatórios." },
        { status: 400 }
      );
    }

    const result = await registerAsset({ prompt, creatorAddress });
    return NextResponse.json({ ok: true, data: result }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno no servidor.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
