const DEFAULT_SITE_URL =
  'https://ais-pre-yajavjypntxlkyoged3fhu-972943682516.asia-southeast1.run.app';

export function getSiteUrl(): string {
  const raw = (process.env.APP_URL || DEFAULT_SITE_URL).trim();
  try {
    const parsed = new URL(raw);
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export const SITE_URL = getSiteUrl();
export const APP_TITLE = 'Silica — Official Personal High Security Web Messenger';
export const APP_SHORT_NAME = 'Silica';
export const AGENCY_NAME = 'CrosX Dev Studio';
export const OFFICIAL_LOGO_PATH = '/assets/silica-logo.png';
export const OG_IMAGE_URL = `${SITE_URL}/og`;
export const TWITTER_IMAGE_URL = `${SITE_URL}/og`;
export const APP_DESCRIPTION =
  'Connect privately on Silica Messenger. End-to-end protected 1:1 & group chats, 1080p60 video calls, screen share, 24h stories, and passkey vault lock.';
