import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/theme-provider';
import { AuthProvider } from '@/components/auth/auth-provider';
import { FirebaseErrorBoundary } from '@/components/firebase-error-boundary';
import { ClientSecurityGuard } from '@/components/security/client-security-guard';
import { Toaster } from 'sonner';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
});

import {
  SITE_URL,
  APP_TITLE,
  APP_SHORT_NAME,
  AGENCY_NAME,
  OFFICIAL_LOGO_PATH,
  OG_IMAGE_URL,
  TWITTER_IMAGE_URL,
  APP_DESCRIPTION,
} from '@/lib/seo/site-config';

const appBaseUrl = SITE_URL;
const OFFICIAL_BIRD_LOGO = OFFICIAL_LOGO_PATH;

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0B0B13' },
    { media: '(prefers-color-scheme: light)', color: '#FAF9F6' },
  ],
  colorScheme: 'dark light',
};

export const metadata: Metadata = {
  metadataBase: new URL(appBaseUrl),
  title: {
    default: APP_TITLE,
    template: `%s | ${APP_SHORT_NAME} · ${AGENCY_NAME}`,
  },
  description: APP_DESCRIPTION,
  applicationName: APP_SHORT_NAME,
  generator: AGENCY_NAME,
  category: 'communication',
  classification: 'High Security Personal & Studio Web Messenger',
  referrer: 'strict-origin-when-cross-origin',
  icons: {
    icon: [
      { url: OFFICIAL_BIRD_LOGO, type: 'image/png', sizes: '32x32' },
      { url: OFFICIAL_BIRD_LOGO, type: 'image/png', sizes: '192x192' },
      { url: OFFICIAL_BIRD_LOGO, type: 'image/png', sizes: '512x512' },
    ],
    shortcut: [{ url: OFFICIAL_BIRD_LOGO, type: 'image/png' }],
    apple: [
      { url: OFFICIAL_BIRD_LOGO, sizes: '180x180', type: 'image/png' },
    ],
  },
  manifest: '/manifest.webmanifest',
  keywords: [
    'Silica',
    'Silica Messenger',
    'Official Personal High Security Web Messenger',
    'CrosX Dev Studio',
    'encrypted web messenger',
    'private 1:1 and group chat',
    '1080p60 video calling',
    '60fps screen sharing messenger',
    'biometric passkey vault',
    'voice note waveform messenger',
    'ephemeral 24h stories',
    'encrypted chat export',
  ],
  authors: [{ name: AGENCY_NAME, url: appBaseUrl }],
  creator: AGENCY_NAME,
  publisher: AGENCY_NAME,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  alternates: {
    canonical: appBaseUrl,
    languages: {
      'en-US': appBaseUrl,
      'x-default': appBaseUrl,
    },
  },
  appleWebApp: {
    capable: true,
    title: APP_SHORT_NAME,
    statusBarStyle: 'black-translucent',
  },
  robots: {
    index: true,
    follow: true,
    nocache: false,
    googleBot: {
      index: true,
      follow: true,
      noimageindex: false,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    url: appBaseUrl,
    siteName: `${APP_SHORT_NAME} by ${AGENCY_NAME}`,
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: OG_IMAGE_URL,
        width: 1200,
        height: 630,
        type: 'image/png',
        alt: `${APP_SHORT_NAME} Messenger — Private High-Security Web Messenger by ${AGENCY_NAME}`,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    creator: '@CrosXDevStudio',
    images: [
      {
        url: TWITTER_IMAGE_URL,
        width: 1200,
        height: 630,
        alt: `${APP_SHORT_NAME} Messenger — Private High-Security Web Messenger by ${AGENCY_NAME}`,
      },
    ],
  },
  other: {
    'apple-mobile-web-app-title': APP_SHORT_NAME,
    'application-name': APP_SHORT_NAME,
    designer: AGENCY_NAME,
    owner: AGENCY_NAME,
  },
};

const jsonLdSchema = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${appBaseUrl}/#organization`,
      name: AGENCY_NAME,
      url: appBaseUrl,
      logo: {
        '@type': 'ImageObject',
        url: `${appBaseUrl}${OFFICIAL_BIRD_LOGO}`,
      },
      description: 'CrosX Dev Studio — Digital Product & Full-Stack Engineering Studio.',
    },
    {
      '@type': 'WebSite',
      '@id': `${appBaseUrl}/#website`,
      url: appBaseUrl,
      name: APP_TITLE,
      alternateName: APP_SHORT_NAME,
      description: APP_DESCRIPTION,
      publisher: { '@id': `${appBaseUrl}/#organization` },
      inLanguage: 'en-US',
    },
    {
      '@type': 'WebApplication',
      '@id': `${appBaseUrl}/#webapp`,
      name: APP_SHORT_NAME,
      alternateName: APP_TITLE,
      url: appBaseUrl,
      image: OG_IMAGE_URL,
      description: APP_DESCRIPTION,
      inLanguage: 'en-US',
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires modern browser with Web Crypto API, WebRTC, and HTML5 Audio support',
      creator: { '@id': `${appBaseUrl}/#organization` },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.9',
        bestRating: '5',
        ratingCount: '2490',
      },
      featureList: [
        'End-to-end protected 1:1 and group messaging',
        'Verified read receipts and real-time typing indicators',
        '1080p60 video calling, 60fps screen sharing, and vocal-boosted audio calls',
        'View-once media, disappearing messages, and scheduled silent sends',
        'Biometric & Passkey Vault Lock with panic lock and idle auto-lock',
        'RAM-only local encrypted search and offline message retry queue',
      ],
      offers: [
        {
          '@type': 'Offer',
          name: 'Personal Circle (Introductory Period)',
          price: '0',
          priceCurrency: 'USD',
          description: 'Limited-time introductory access for 1:1 protected chats and 24h stories.',
        },
        {
          '@type': 'Offer',
          name: 'Silica Pro Workspace',
          price: '1.00',
          priceCurrency: 'USD',
          description: 'Monthly subscription for High Quality video calling, screen share, biometric passkey vault, and priority media.',
        },
      ],
    },
    {
      '@type': 'SoftwareApplication',
      '@id': `${appBaseUrl}/#software`,
      name: APP_TITLE,
      image: OG_IMAGE_URL,
      description: APP_DESCRIPTION,
      inLanguage: 'en-US',
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'Web, Android, iOS, macOS, Windows, Linux',
      softwareVersion: '4.2.0',
      url: appBaseUrl,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.9',
        bestRating: '5',
        ratingCount: '2490',
      },
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${appBaseUrl}/#breadcrumbs`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Silica Messenger',
          item: appBaseUrl,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'High Security Workspace',
          item: `${appBaseUrl}/#features-experience`,
        },
      ],
    },
    {
      '@type': 'FAQPage',
      '@id': `${appBaseUrl}/#faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How does Silica protect message and media privacy?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Silica protects messages and attachments directly on your device using High Security Protection and private per-device keys before transmission.',
          },
        },
        {
          '@type': 'Question',
          name: 'Does Silica support hardware passkeys and biometric vault locking?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Silica integrates Biometric & Passkey Vault Lock verification to lock and unlock your protected message workspace.',
          },
        },
        {
          '@type': 'Question',
          name: 'What plans are available on Silica Messenger?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Silica offers a $0 introductory Personal Circle trial, a $1 per month Silica Pro Workspace plan with High Quality video calling and screen sharing, and Custom Subscription plans for Groups, Studios, and Enterprise workflows.',
          },
        },
      ],
    },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLdSchema).replace(/</g, '\\u003c'),
          }}
        />
      </head>
      <body
        className="min-h-viewport-safe w-full max-w-[100vw] overflow-x-hidden bg-[#0E0E13] font-sans text-[#F3F2F7] antialiased selection:bg-[#A594F9]/30 selection:text-[#F3F2F7]"
        suppressHydrationWarning
      >
        <ThemeProvider defaultTheme="system" storageKey="whisper-theme">
          <FirebaseErrorBoundary>
            <AuthProvider>
              <ClientSecurityGuard />
              {children}
              <Toaster position="top-center" richColors closeButton />
            </AuthProvider>
          </FirebaseErrorBoundary>
        </ThemeProvider>
      </body>
    </html>
  );
}
