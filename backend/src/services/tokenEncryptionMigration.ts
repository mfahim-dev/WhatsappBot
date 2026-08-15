import { prisma } from '../config/database.js';
import { decryptSecret, encryptSecret, isLegacyEncryptedSecret } from '../utils/secrets.js';
import { logger } from '../utils/logger.js';

export async function migrateLegacyWhatsAppTokens(): Promise<number> {
  const businesses = await prisma.business.findMany({
    where: { whatsappAccessToken: { startsWith: 'enc:v1:' } },
    select: { id: true, whatsappAccessToken: true },
  });

  let migrated = 0;
  for (const business of businesses) {
    const encryptedToken = business.whatsappAccessToken;
    if (!encryptedToken || !isLegacyEncryptedSecret(encryptedToken)) continue;
    await prisma.business.update({
      where: { id: business.id },
      data: { whatsappAccessToken: encryptSecret(decryptSecret(encryptedToken)) },
    });
    migrated += 1;
  }

  if (migrated > 0) logger.info(`Migrated ${migrated} WhatsApp access token(s) to enc:v2`);
  return migrated;
}
