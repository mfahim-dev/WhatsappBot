import crypto from 'crypto';
import { env } from '../config/env.js';

const prefix = 'enc:v1:';
const key = crypto.createHash('sha256').update(env.JWT_SECRET).digest();

export function encryptSecret(value: string): string {
  if (!value || value.startsWith(prefix)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${prefix}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(value: string): string {
  if (!value.startsWith(prefix)) return value;
  const [ivValue, tagValue, encryptedValue] = value.slice(prefix.length).split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivValue, 'base64'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
}
