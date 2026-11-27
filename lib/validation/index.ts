/**
 * Validation utilities for authentication fields and profile inputs.
 * Strictly aligned with database constraints and security requirements.
 */

export function isValidEmail(email: string): boolean {
  if (!email || typeof email !== 'string') return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim());
}

/**
 * Username must be:
 * - 3 to 30 characters
 * - Lowercase alphanumeric, underscores, or dots
 * - Matches PostgreSQL constraint: ^[a-z0-9_.]{3,30}$
 */
export function isValidUsername(username: string): boolean {
  if (!username || typeof username !== 'string') return false;
  const usernameRegex = /^[a-z0-9_.]{3,30}$/;
  return usernameRegex.test(username.trim().toLowerCase());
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

export function sanitizeMessageContent(content: string): string {
  return content ? content.trim() : '';
}
