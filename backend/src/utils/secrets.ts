import crypto from 'crypto';
import { env } from '../config/env.js';

const tenantPrefix = 'enc:v3:';
const currentPrefix = 'enc:v2:';
const legacyPrefix = 'enc:v1:';
const key = crypto.createHash('sha256').update(env.ENCRYPTION_SECRET).digest();
const legacyKey = crypto.createHash('sha256').update(env.JWT_SECRET).digest();

export function isLegacyEncryptedSecret(value: string): boolean {
  return value.startsWith(legacyPrefix) || value.startsWith(currentPrefix);
}

export function isTenantEncryptedSecret(value: string): boolean {
  return value.startsWith(tenantPrefix);
}

export function encryptSecret(value: string): string {
  if (!value || value.startsWith(currentPrefix)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${currentPrefix}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(value: string): string {
  if (!value.startsWith(currentPrefix) && !value.startsWith(legacyPrefix)) return value;
  const isLegacy = value.startsWith(legacyPrefix);
  const prefix = isLegacy ? legacyPrefix : currentPrefix;
  const decryptionKey = isLegacy ? legacyKey : key;
  const [ivValue, tagValue, encryptedValue] = value.slice(prefix.length).split(':');
  if (!ivValue || !tagValue || !encryptedValue) throw new Error('Invalid encrypted secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', decryptionKey, Buffer.from(ivValue, 'base64'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
}

function tenantKey(businessId: string): Buffer {
  if (!businessId) throw new Error('businessId is required to protect a tenant secret');
  return Buffer.from(crypto.hkdfSync(
    'sha256',
    key,
    Buffer.from(businessId, 'utf8'),
    Buffer.from('whatsapp-access-token:v3', 'utf8'),
    32
  ));
}

export function encryptTenantSecret(businessId: string, value: string): string {
  if (!value || value.startsWith(tenantPrefix)) return value;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', tenantKey(businessId), iv);
  cipher.setAAD(Buffer.from(businessId, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${tenantPrefix}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptTenantSecret(businessId: string, value: string): string {
  if (!value.startsWith(tenantPrefix)) {
    throw new Error('WhatsApp access token is not tenant-encrypted');
  }
  const [ivValue, tagValue, encryptedValue] = value.slice(tenantPrefix.length).split(':');
  if (!ivValue || !tagValue || !encryptedValue) throw new Error('Invalid encrypted tenant secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', tenantKey(businessId), Buffer.from(ivValue, 'base64'));
  decipher.setAAD(Buffer.from(businessId, 'utf8'));
  decipher.setAuthTag(Buffer.from(tagValue, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(encryptedValue, 'base64')), decipher.final()]).toString('utf8');
}
