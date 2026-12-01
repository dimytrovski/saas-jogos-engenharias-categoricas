import { GoogleGenAI } from "@google/genai";
import { ethers } from "ethers";
import sharp from "sharp";
import ipify from "ipify";
import { pool, ensureAssetTable } from "@/database/db";

export interface RegisterAssetInput {
  prompt: string;
  creatorAddress: string;
}

async function embedWatermarkMetadata(imageBuffer: Buffer, payload: Record<string, string>) {
  return sharp(imageBuffer)
    .png({ compressionLevel: 9 })
    .withMetadata({
      exif: {
        IFD0: {
          Copyright: payload.creatorAddress,
          ImageDescription: JSON.stringify(payload),
        },
      },
    })
    .toBuffer();
}

async function anchorAssetOnChain(assetHash: string) {
  const rpcUrl = process.env.RPC_URL;
  const privateKey = process.env.PRIVATE_KEY;

  if (!rpcUrl || !privateKey) {
    return { txHash: null, chainId: null };
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  const network = await provider.getNetwork();

  const tx = await wallet.sendTransaction({
    to: wallet.address,
    value: BigInt(0),
    data: assetHash,
  });

  const receipt = await tx.wait(1);

  return {
    txHash: receipt?.hash ?? tx.hash,
    chainId: Number(network.chainId),
  };
}

export async function registerAsset({ prompt, creatorAddress }: RegisterAssetInput) {
  const ai = new GoogleGenAI({});
  const ip = await ipify();

  const imageResponse = await ai.models.generateImages({
    model: "imagen-3.0-generate-002",
    prompt,
    config: {
      numberOfImages: 1,
      outputMimeType: "image/png",
    },
  });

  const base64Image = imageResponse.generatedImages?.[0]?.image?.imageBytes;
  if (!base64Image) {
    throw new Error("Falha ao gerar a imagem com a API.");
  }

  const rawBuffer = Buffer.from(base64Image, "base64");
  const registeredAt = new Date().toISOString();
  const preliminaryHash = ethers.keccak256(rawBuffer);

  const watermarkedBuffer = await embedWatermarkMetadata(rawBuffer, {
    creatorAddress,
    preliminaryHash,
    registeredAt,
  });

  const assetHash = ethers.keccak256(watermarkedBuffer);
  const { txHash, chainId } = await anchorAssetOnChain(assetHash);

  await ensureAssetTable();
  await pool.query(
    `
      INSERT INTO protected_assets (
        asset_hash,
        creator_address,
        prompt,
        origin_ip,
        size_bytes,
        tx_hash,
        chain_id,
        registered_at
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (asset_hash) DO UPDATE
      SET
        tx_hash = COALESCE(EXCLUDED.tx_hash, protected_assets.tx_hash),
        chain_id = COALESCE(EXCLUDED.chain_id, protected_assets.chain_id)
    `,
    [
      assetHash,
      creatorAddress,
      prompt,
      ip,
      watermarkedBuffer.length,
      txHash,
      chainId,
      registeredAt,
    ]
  );

  return {
    assetHash,
    preliminaryHash,
    creatorAddress,
    originIp: ip,
    sizeBytes: watermarkedBuffer.length,
    txHash,
    chainId,
    registeredAt,
  };
}
