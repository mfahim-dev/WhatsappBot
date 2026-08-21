import bcryptjs from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { validateEmail, validatePassword } from '../utils/validators.js';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim() || '';
  const password = process.env.ADMIN_PASSWORD || '';
  const name = process.env.ADMIN_NAME?.trim() || 'Website Owner';

  if (!email || !password) {
    console.log(`
===========================================================
  👑 WhatsApp AI SaaS — Create / Promote Super Admin User
===========================================================

Set ADMIN_EMAIL and ADMIN_PASSWORD in backend/.env.local, then run:
  npm run create-admin

The password is intentionally not accepted as a command argument so it is not saved in shell history.
===========================================================
    `);
    process.exit(1);
  }

  const normalizedEmail = email.trim().toLowerCase();
  validateEmail(normalizedEmail);
  validatePassword(password);
  const hashedPassword = await bcryptjs.hash(password, 10);

  const existingUser = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existingUser) {
    const updated = await prisma.user.update({
      where: { id: existingUser.id },
      data: {
        role: 'ADMIN',
        fullName: name || existingUser.fullName,
        passwordHash: hashedPassword,
      },
    });

    console.log(`\n✅ Successfully promoted existing user "${updated.email}" to SUPER ADMIN!`);
    console.log(`   User ID: ${updated.id}`);
    console.log(`   Role: ${updated.role}`);
    console.log(`   You can now log in at: http://localhost:3000/admin/login\n`);
  } else {
    const created = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash: hashedPassword,
        fullName: name,
        role: 'ADMIN',
      },
    });

    console.log(`\n🎉 Created new SUPER ADMIN account for "${created.email}"!`);
    console.log(`   User ID: ${created.id}`);
    console.log(`   Role: ${created.role}`);
    console.log(`   You can now log in at: http://localhost:3000/admin/login\n`);
  }
}

main()
  .catch((e) => {
    console.error('❌ Error creating admin user:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
