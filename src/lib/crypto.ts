import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Blob layout: version (1) | iv (12) | auth tag (16) | ciphertext.
const VERSION = 1;
const IV_LEN = 12;
const TAG_LEN = 16;

export function encryptBytes(key: Buffer, data: Buffer): Buffer {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), body]);
}

/** Null when the key is wrong, the blob was altered or it is not one of ours. */
export function decryptBytes(key: Buffer, blob: Buffer): Buffer | null {
  if (blob.length < 1 + IV_LEN + TAG_LEN || blob[0] !== VERSION) return null;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, blob.subarray(1, 1 + IV_LEN));
    decipher.setAuthTag(blob.subarray(1 + IV_LEN, 1 + IV_LEN + TAG_LEN));
    return Buffer.concat([decipher.update(blob.subarray(1 + IV_LEN + TAG_LEN)), decipher.final()]);
  } catch {
    return null;
  }
}

export const encryptText = (key: Buffer, text: string): Buffer => encryptBytes(key, Buffer.from(text, 'utf8'));

export function decryptText(key: Buffer, blob: Buffer): string | null {
  return decryptBytes(key, blob)?.toString('utf8') ?? null;
}
