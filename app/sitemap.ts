import type { MetadataRoute } from 'next';

const appBaseUrl =
  process.env.APP_URL ||
  'https://ais-pre-yajavjypntxlkyoged3fhu-972943682516.asia-southeast1.run.app';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: appBaseUrl,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
    },
    {
      url: `${appBaseUrl}/manifest.webmanifest`,
      lastModified: new Date(),
      changeFrequency: 'weekly',
      priority: 0.6,
    },
  ];
}
