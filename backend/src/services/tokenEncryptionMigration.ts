import { prisma } from '../config/database.js';
import { decryptSecret, encryptTenantSecret, isTenantEncryptedSecret } from '../utils/secrets.js';
import { logger } from '../utils/logger.js';

export async function migrateLegacyWhatsAppTokens(): Promise<number> {
  const businesses = await prisma.business.findMany({
    where: { whatsappAccessToken: { not: null } },
    select: { id: true, whatsappAccessToken: true },
  });

  let migrated = 0;
  for (const business of businesses) {
    const encryptedToken = business.whatsappAccessToken;
    if (!encryptedToken || isTenantEncryptedSecret(encryptedToken)) continue;
    await prisma.business.update({
      where: { id: business.id },
      data: { whatsappAccessToken: encryptTenantSecret(business.id, decryptSecret(encryptedToken)) },
    });
    migrated += 1;
  }

  if (migrated > 0) logger.info(`Migrated ${migrated} WhatsApp access token(s) to tenant-bound enc:v3`);
  return migrated;
}
