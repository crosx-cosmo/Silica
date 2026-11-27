import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Silica — Private Encrypted Messenger',
    short_name: 'Silica',
    description:
      'Silica is an end-to-end encrypted real-time workspace for 1:1 chats, group conversations, voice waveforms, online calls, and local encrypted archives. Powerd By CrosX Dev Studio.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait-primary',
    background_color: '#0C0C14',
    theme_color: '#6D5CE7',
    categories: ['communication', 'social', 'productivity'],
  };
}
