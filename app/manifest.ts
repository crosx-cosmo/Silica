import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Silica — Official Personal High Security Web Messenger',
    short_name: 'Silica',
    description:
      'High Security Protected real-time web messenger for 1:1 chats, group workspaces, High Quality video & vocal-boosted calls, 60fps screen sharing, and 24h stories by CrosX Dev Studio.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0B0B13',
    theme_color: '#FF6B35',
    categories: ['communication', 'social', 'productivity'],
    icons: [
      {
        src: '/assets/silica-logo.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/assets/silica-logo.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
