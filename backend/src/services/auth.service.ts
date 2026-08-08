import bcryptjs from 'bcryptjs';
import { prisma } from '../config/database.js';
import { validatePassword, validateEmail } from '../utils/validators.js';
import { AuthenticationError, ConflictError, NotFoundError } from '../utils/errors.js';
import { generateToken, AuthPayload } from '../middleware/auth.js';

export class AuthService {
  async signup(email: string, password: string, fullName: string, phone?: string) {
    validateEmail(email);
    validatePassword(password);

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      throw new ConflictError('Email already registered');
    }

    const hashedPassword = await bcryptjs.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: hashedPassword,
        fullName,
        phone,
      },
    });

    const token = generateToken({
      userId: user.id,
      email: user.email,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      },
      token,
    };
  }

  async login(email: string, password: string) {
    validateEmail(email);

    const user = await prisma.user.findUnique({ where: { email } });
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
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
      },
      token,
    };
  }

  async getUserById(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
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
