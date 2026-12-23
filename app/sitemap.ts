import type { MetadataRoute } from 'next';
import {
  SITE_URL,
  OG_IMAGE_URL,
  OFFICIAL_LOGO_PATH,
} from '@/lib/seo/site-config';

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: SITE_URL,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 1.0,
      images: [OG_IMAGE_URL, `${SITE_URL}${OFFICIAL_LOGO_PATH}`],
    },
  ];
}
