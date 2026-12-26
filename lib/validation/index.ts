/**
 * Validation utilities for authentication fields and profile inputs.
 * Strictly aligned with Firestore security rule constraints.
 */

export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Username must be 3-30 chars: lowercase alphanumeric, underscores, or dots (^[a-z0-9_.]{3,30}$).
 */
export function isValidUsername(username: string): boolean {
  if (!username || typeof username !== 'string') return false;
  return /^[a-z0-9_.]{3,30}$/.test(username.trim().toLowerCase());
}

export function sanitizeUsername(username: string): string {
  if (!username) return '';
  return username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '')
    .slice(0, 30);
}

export function isValidPassword(password: string): {
  isValid: boolean;
  message?: string;
} {
  if (!password || typeof password !== 'string') {
    return { isValid: false, message: 'Password is required.' };
  }
  if (password.length < 8) {
    return { isValid: false, message: 'Password must be at least 8 characters long.' };
  }
  return { isValid: true };
}
