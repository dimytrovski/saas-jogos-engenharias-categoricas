import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const CURRENT_COST = { N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const LEGACY_COST = { N: 1 << 14, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function getPepper(): string {
  const pepper = process.env.AUTH_PASSWORD_PEPPER;
  if (!pepper || Buffer.byteLength(pepper, "utf8") < 32) {
    throw new Error("AUTH_PASSWORD_PEPPER must contain at least 32 bytes.");
  }
  return pepper;
}

function deriveKey(
  password: Buffer,
  salt: Buffer,
  options: typeof CURRENT_COST | typeof LEGACY_COST,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, KEY_LENGTH, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(derivedKey);
    });
  });
}

function passwordMaterial(password: string, pepper: string): Buffer {
  return Buffer.from(`${password}\0${pepper}`, "utf8");
}

export async function hashPassword(password: string): Promise<string> {
  if (Buffer.byteLength(password, "utf8") > 1024) {
    throw new Error("Password exceeds the supported length.");
  }

  const salt = randomBytes(16);
  const derivedKey = await deriveKey(
    passwordMaterial(password, getPepper()),
    salt,
    CURRENT_COST,
  );

  return [
    "scrypt",
    CURRENT_COST.N,
    CURRENT_COST.r,
    CURRENT_COST.p,
    salt.toString("hex"),
    derivedKey.toString("hex"),
  ].join("$");
}

export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<{ valid: boolean; needsRehash: boolean }> {
  if (Buffer.byteLength(password, "utf8") > 1024) {
    return { valid: false, needsRehash: false };
  }

  const currentParts = storedHash.split("$");
  if (currentParts.length === 6 && currentParts[0] === "scrypt") {
    const [, cost, blockSize, parallelization, saltHex, hashHex] = currentParts;
    if (
      Number(cost) !== CURRENT_COST.N ||
      Number(blockSize) !== CURRENT_COST.r ||
      Number(parallelization) !== CURRENT_COST.p ||
      !/^[a-f\d]{32}$/i.test(saltHex) ||
      !/^[a-f\d]{128}$/i.test(hashHex)
    ) {
      return { valid: false, needsRehash: false };
    }

    const derivedKey = await deriveKey(
      passwordMaterial(password, getPepper()),
      Buffer.from(saltHex, "hex"),
      CURRENT_COST,
    );
    const expectedKey = Buffer.from(hashHex, "hex");
    return {
      valid: timingSafeEqual(derivedKey, expectedKey),
      needsRehash: false,
    };
  }

  const legacyParts = storedHash.split(":");
  if (
    legacyParts.length !== 2 ||
    !/^[a-f\d]{32}$/i.test(legacyParts[0]) ||
    !/^[a-f\d]{128}$/i.test(legacyParts[1])
  ) {
    return { valid: false, needsRehash: false };
  }

  const derivedKey = await deriveKey(
    Buffer.from(password, "utf8"),
    Buffer.from(legacyParts[0], "utf8"),
    LEGACY_COST,
  );
  const expectedKey = Buffer.from(legacyParts[1], "hex");
  const valid = timingSafeEqual(derivedKey, expectedKey);
  return {
    valid,
    needsRehash: valid,
  };
}
