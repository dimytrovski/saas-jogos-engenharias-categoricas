import { ethers } from "ethers";
import sharp from "sharp";
import { pool, ensureAssetTable } from "@/database/db";

export interface VerifyAssetInput {
  imageBase64?: string;
  assetHash?: string;
  licenseeAddress?: string;
}

export async function verifyAsset({
  imageBase64,
  assetHash,
  licenseeAddress,
}: VerifyAssetInput) {
  await ensureAssetTable();

  let computedHash = assetHash?.trim();

  if (!computedHash && imageBase64) {
    const rawBuffer = Buffer.from(imageBase64, "base64");
    const normalizedBuffer = await sharp(rawBuffer)
      .png({ compressionLevel: 9 })
      .toBuffer();
    computedHash = ethers.keccak256(normalizedBuffer);
  }

  if (!computedHash) {
    throw new Error("Envie 'assetHash' ou 'imageBase64' para verificar o ativo.");
  }

  const { rows } = await pool.query(
    `
      SELECT
        id,
        asset_hash,
        creator_address,
        prompt,
        origin_ip,
        size_bytes,
        tx_hash,
        chain_id,
        registered_at
      FROM protected_assets
      WHERE asset_hash = $1
      LIMIT 1
    `,
    [computedHash]
  );

  if (rows.length === 0) {
    return {
      verified: false,
      computedHash,
      record: null,
      licenses: [],
      hasActiveLicense: false,
    };
  }

  const record = rows[0];
  const normalizedLicensee = licenseeAddress?.trim();

  const licenseQuery = normalizedLicensee
    ? {
        text: `
          SELECT id, asset_hash, licensee_address, license_type, revenue_share_bps, status, granted_at
          FROM asset_licenses
          WHERE asset_hash = $1 AND licensee_address = $2
          ORDER BY granted_at DESC
        `,
        values: [computedHash, normalizedLicensee],
      }
    : {
        text: `
          SELECT id, asset_hash, licensee_address, license_type, revenue_share_bps, status, granted_at
          FROM asset_licenses
          WHERE asset_hash = $1
          ORDER BY granted_at DESC
        `,
        values: [computedHash],
      };

  const { rows: licenses } = await pool.query(licenseQuery.text, licenseQuery.values);
  const hasActiveLicense = licenses.some((l) => l.status === "active");

  return {
    verified: true,
    computedHash,
    record,
    licenses,
    hasActiveLicense,
  };
}
