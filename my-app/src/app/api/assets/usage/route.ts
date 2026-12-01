import { NextRequest, NextResponse } from "next/server";
import { pool, ensureAssetTable } from "@/database/db";

export async function GET(req: NextRequest) {
  try {
    await ensureAssetTable();
    const assetHash = req.nextUrl.searchParams.get("assetHash");

    const query = assetHash
      ? {
          text: `
            SELECT id, asset_hash, actor_address, context_tag, is_authorized, recorded_at
            FROM asset_usage_logs
            WHERE asset_hash = $1
            ORDER BY recorded_at DESC
            LIMIT 100
          `,
          values: [assetHash],
        }
      : {
          text: `
            SELECT id, asset_hash, actor_address, context_tag, is_authorized, recorded_at
            FROM asset_usage_logs
            ORDER BY recorded_at DESC
            LIMIT 100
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
    await ensureAssetTable();
    const body = await req.json();
    const { assetHash, actorAddress, contextTag = "gameplay" } = body;

    if (!assetHash || !actorAddress) {
      return NextResponse.json(
        { error: "Os campos 'assetHash' e 'actorAddress' são obrigatórios." },
        { status: 400 }
      );
    }

    const assetRes = await pool.query(
      `SELECT asset_hash, creator_address FROM protected_assets WHERE asset_hash = $1 LIMIT 1`,
      [assetHash]
    );
    if (assetRes.rows.length === 0) {
      return NextResponse.json(
        { error: "Ativo não encontrado para o 'assetHash' informado." },
        { status: 404 }
      );
    }

    const creatorAddress: string = assetRes.rows[0].creator_address;
    const isCreator = creatorAddress.toLowerCase() === String(actorAddress).toLowerCase();

    const licenseRes = await pool.query(
      `
        SELECT id
        FROM asset_licenses
        WHERE asset_hash = $1
          AND LOWER(licensee_address) = LOWER($2)
          AND status = 'active'
        LIMIT 1
      `,
      [assetHash, actorAddress]
    );

    const isAuthorized = isCreator || licenseRes.rows.length > 0;

    const { rows } = await pool.query(
      `
        INSERT INTO asset_usage_logs (
          asset_hash,
          actor_address,
          context_tag,
          is_authorized
        )
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [assetHash, actorAddress, contextTag, isAuthorized]
    );

    return NextResponse.json({ ok: true, data: rows[0] }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno no servidor.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
