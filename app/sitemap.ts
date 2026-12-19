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
      images: [
        `${appBaseUrl}/opengraph-image`,
        `${appBaseUrl}/assets/silica-logo.png`,
      ],
    },
  ];
}
