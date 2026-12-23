import type { MetadataRoute } from 'next';
import {
  APP_TITLE,
  APP_SHORT_NAME,
  APP_DESCRIPTION,
  OFFICIAL_LOGO_PATH,
} from '@/lib/seo/site-config';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_TITLE,
    short_name: APP_SHORT_NAME,
    description: APP_DESCRIPTION,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0B0B13',
    theme_color: '#FF6B35',
    categories: ['communication', 'social', 'productivity'],
    icons: [
      {
        src: OFFICIAL_LOGO_PATH,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: OFFICIAL_LOGO_PATH,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
