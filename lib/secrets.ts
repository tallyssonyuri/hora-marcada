import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Credenciais de pagamento ficam cifradas no banco; a chave só existe no servidor do site.
const key = () => createHash("sha256").update(process.env.CREDENTIALS_KEY!).digest();
export const secretsReady = () => (process.env.CREDENTIALS_KEY?.length ?? 0) >= 16;

export function seal(text: string) {
  if (!text) return "";
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

export function open(sealed: string) {
  if (!sealed) return "";
  const data = Buffer.from(sealed, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString("utf8");
}
