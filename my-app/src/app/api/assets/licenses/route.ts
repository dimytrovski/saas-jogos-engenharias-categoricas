import { NextRequest, NextResponse } from "next/server";
import { pool, ensureAssetTable } from "@/database/db";

export async function GET(req: NextRequest) {
  try {
    await ensureAssetTable();
    const assetHash = req.nextUrl.searchParams.get("assetHash");
    const licensee = req.nextUrl.searchParams.get("licenseeAddress");

    if (assetHash) {
      const { rows } = await pool.query(
        `
          SELECT *
          FROM asset_licenses
          WHERE asset_hash = $1
          ORDER BY granted_at DESC
        `,
        [assetHash]
      );
      return NextResponse.json({ ok: true, data: rows }, { status: 200 });
    }

    if (licensee) {
      const { rows } = await pool.query(
        `
          SELECT *
          FROM asset_licenses
          WHERE licensee_address = $1
          ORDER BY granted_at DESC
        `,
        [licensee]
      );
      return NextResponse.json({ ok: true, data: rows }, { status: 200 });
    }

    const { rows } = await pool.query(
      `
        SELECT *
        FROM asset_licenses
        ORDER BY granted_at DESC
        LIMIT 50
      `
    );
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
    const {
      assetHash,
      licenseeAddress,
      licenseType = "commercial",
      revenueShareBps = 0,
      status = "active",
    } = body;

    if (!assetHash || !licenseeAddress) {
      return NextResponse.json(
        { error: "Os campos 'assetHash' e 'licenseeAddress' são obrigatórios." },
        { status: 400 }
      );
    }

    const assetCheck = await pool.query(
      `SELECT asset_hash FROM protected_assets WHERE asset_hash = $1 LIMIT 1`,
      [assetHash]
    );
    if (assetCheck.rows.length === 0) {
      return NextResponse.json(
        { error: "Ativo não encontrado para o 'assetHash' informado." },
        { status: 404 }
      );
    }

    const { rows } = await pool.query(
      `
        INSERT INTO asset_licenses (
          asset_hash,
          licensee_address,
          license_type,
          revenue_share_bps,
          status
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (asset_hash, licensee_address, license_type) DO UPDATE
        SET
          revenue_share_bps = EXCLUDED.revenue_share_bps,
          status = EXCLUDED.status
        RETURNING *
      `,
      [assetHash, licenseeAddress, licenseType, Number(revenueShareBps), status]
    );

    return NextResponse.json({ ok: true, data: rows[0] }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erro interno no servidor.";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
