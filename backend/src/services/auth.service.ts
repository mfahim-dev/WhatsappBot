import bcryptjs from 'bcryptjs';
import { prisma } from '../config/database.js';
import { validatePassword, validateEmail, validateFullName } from '../utils/validators.js';
import { AuthenticationError, ConflictError, NotFoundError } from '../utils/errors.js';
import { generateToken } from '../middleware/auth.js';

export class AuthService {
  async signup(email: string, password: string, fullName: string, phone?: string) {
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : email;
    const normalizedName = typeof fullName === 'string' ? fullName.trim() : fullName;

    validateEmail(normalizedEmail);
    validatePassword(password);
    validateFullName(normalizedName);

    const existingUser = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw new ConflictError('Email already registered');
    }

    const hashedPassword = await bcryptjs.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash: hashedPassword,
        fullName: normalizedName,
        phone: typeof phone === 'string' && phone.trim() ? phone.trim() : undefined,
      },
    });

    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
      token,
    };
  }

  async login(email: string, password: string) {
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : email;
    validateEmail(normalizedEmail);
    if (typeof password !== 'string' || !password) {
      throw new AuthenticationError('Invalid credentials');
    }

    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) {
      throw new AuthenticationError('Invalid credentials');
    }

    const passwordMatch = await bcryptjs.compare(password, user.passwordHash);
    if (!passwordMatch) {
      throw new AuthenticationError('Invalid credentials');
    }

    const token = generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
      token,
    };
  }

  async getUserById(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        createdAt: true,
        businesses: {
          select: {
            id: true,
            name: true,
            industry: true,
            isActive: true,
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundError('User');
    }

    return user;
  }
}

export const authService = new AuthService();
