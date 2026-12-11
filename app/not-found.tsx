import type { Metadata } from 'next';
import { AnimeNotFoundScene } from '@/components/error/anime-not-found-scene';

export const metadata: Metadata = {
  title: '404 — Page Not Found',
  description:
    'One-sided love 404 error scene on Silica Messenger — return safely to your conversations.',
};

export default function NotFound() {
  return <AnimeNotFoundScene />;
}
