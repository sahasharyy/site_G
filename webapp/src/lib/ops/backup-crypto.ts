/**
 * Encrypting database dumps for storage off the server (owner's decision).
 *
 * Hybrid public-key encryption with nothing but node:crypto: each dump gets a
 * fresh AES-256-GCM key; that key is sealed with the owner's RSA public key
 * (OAEP, SHA-256). The server holds only the public key, so a compromised
 * server can make new backups but cannot read old ones — the private key lives
 * with the owner, off the server, and is needed only to restore.
 *
 * Format ("GBK1"): magic(4) | sealedKeyLength(2, BE) | sealedKey | iv(12) |
 * ciphertext | tag(16). GCM authenticates the whole ciphertext, so a
 * truncated or tampered file fails to decrypt instead of restoring garbage.
 */

import {
  constants,
  createCipheriv,
  createDecipheriv,
  generateKeyPairSync,
  privateDecrypt,
  publicEncrypt,
  randomBytes,
} from "node:crypto";

const MAGIC = Buffer.from("GBK1");

export class BackupCryptoError extends Error {
  name = "BackupCryptoError";
}

/** A new key pair for the owner: keep the private one off the server. */
export function generateBackupKeys(): { publicKey: string; privateKey: string } {
  return generateKeyPairSync("rsa", {
    modulusLength: 4096,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

export function encryptBackup(plain: Buffer, publicKeyPem: string): Buffer {
  const key = randomBytes(32);
  const iv = randomBytes(12);
  const sealed = publicEncrypt({ key: publicKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, key);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(sealed.length);
  return Buffer.concat([MAGIC, length, sealed, iv, body, cipher.getAuthTag()]);
}

export function decryptBackup(file: Buffer, privateKeyPem: string): Buffer {
  if (file.length < 4 + 2 + 12 + 16 || !file.subarray(0, 4).equals(MAGIC)) {
    throw new BackupCryptoError("Not an encrypted backup (the file does not start with GBK1).");
  }
  const sealedLength = file.readUInt16BE(4);
  const sealedEnd = 6 + sealedLength;
  if (file.length < sealedEnd + 12 + 16) throw new BackupCryptoError("The encrypted backup is truncated.");
  let key: Buffer;
  try {
    key = privateDecrypt(
      { key: privateKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
      file.subarray(6, sealedEnd)
    );
  } catch {
    throw new BackupCryptoError("This private key does not open this backup.");
  }
  const iv = file.subarray(sealedEnd, sealedEnd + 12);
  const tag = file.subarray(file.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(file.subarray(sealedEnd + 12, file.length - 16)), decipher.final()]);
  } catch {
    throw new BackupCryptoError("The encrypted backup is damaged or truncated — it failed authentication.");
  }
}
