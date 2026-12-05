import type { MetadataRoute } from 'next';

const appBaseUrl =
  process.env.APP_URL ||
  'https://ais-pre-yajavjypntxlkyoged3fhu-972943682516.asia-southeast1.run.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/assets/'],
        disallow: ['/api/', '/_next/'],
      },
      {
        userAgent: [
          'Googlebot',
          'Googlebot-Image',
          'Bingbot',
          'DuckDuckBot',
          'Applebot',
          'Twitterbot',
          'facebookexternalhit',
        ],
        allow: ['/', '/assets/'],
        disallow: ['/api/'],
      },
    ],
    sitemap: `${appBaseUrl}/sitemap.xml`,
    host: appBaseUrl,
  };
}
