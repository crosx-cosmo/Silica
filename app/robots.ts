import type { MetadataRoute } from 'next';

const appBaseUrl =
  process.env.APP_URL ||
  'https://ais-pre-yajavjypntxlkyoged3fhu-972943682516.asia-southeast1.run.app';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/_next/'],
      },
      {
        userAgent: ['Googlebot', 'Bingbot', 'DuckDuckBot', 'Applebot'],
        allow: '/',
        disallow: ['/api/'],
      },
    ],
    sitemap: `${appBaseUrl}/sitemap.xml`,
    host: appBaseUrl,
  };
}
