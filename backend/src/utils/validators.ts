import { ValidationError } from './errors.js';

export function validateEmail(email: string): void {
  if (typeof email !== 'string') {
    throw new ValidationError('Email is required', { field: 'email' });
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    throw new ValidationError('Invalid email format', { field: 'email' });
  }
}

export function validatePassword(password: string): void {
  if (typeof password !== 'string') {
    throw new ValidationError('Password is required', { field: 'password' });
  }
  if (password.length < 8) {
    throw new ValidationError('Password must be at least 8 characters', {
      field: 'password',
      minLength: 8,
    });
  }
  if (!/[A-Z]/.test(password)) {
    throw new ValidationError('Password must contain at least one uppercase letter', {
      field: 'password',
    });
  }
  if (!/[0-9]/.test(password)) {
    throw new ValidationError('Password must contain at least one number', {
      field: 'password',
    });
  }
}

export function validateFullName(fullName: string): void {
  if (typeof fullName !== 'string' || fullName.trim().length < 2) {
    throw new ValidationError('Full name must be at least 2 characters', {
      field: 'fullName',
    });
  }
  if (fullName.trim().length > 100) {
    throw new ValidationError('Full name must be less than 100 characters', {
      field: 'fullName',
    });
  }
}

export function validatePhoneNumber(phone: string): void {
  // Pakistani format or international
  const phoneRegex = /^(\+92|92|0)?[3456789]\d{9}$/;
  if (!phoneRegex.test(phone.replace(/\D/g, ''))) {
    throw new ValidationError('Invalid phone number', { field: 'phone' });
  }
}

export function validateBusinessName(name: string): void {
  if (!name || name.trim().length === 0) {
    throw new ValidationError('Business name is required', { field: 'name' });
  }
  if (name.length > 100) {
    throw new ValidationError('Business name must be less than 100 characters', {
      field: 'name',
    });
  }
}

export function validateWhatsAppPhoneNumber(phone: string): void {
  // WhatsApp format: 1-based country code + phone number
  const whatsappRegex = /^\d{1,3}\d{9,15}$/;
  if (!whatsappRegex.test(phone.replace(/\D/g, ''))) {
    throw new ValidationError('Invalid WhatsApp phone number', { field: 'whatsappPhoneNumber' });
  }
}

export function sanitizeString(str: string): string {
  return str.trim().replace(/[<>]/g, '');
}
