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

const appBaseUrl =
  process.env.APP_URL ||
  'https://ais-pre-yajavjypntxlkyoged3fhu-972943682516.asia-southeast1.run.app';

const APP_TITLE = 'Silica — Official Personal High Security Web Messenger';
const APP_SHORT_NAME = 'Silica';
const AGENCY_NAME = 'CrosX Dev Studio';
const OFFICIAL_BIRD_LOGO = '/assets/silica-logo.png';
const APP_DESCRIPTION =
  'Connect with your circle in real time on Silica Messenger. High Security Protected 1:1 and group chats, High Quality 1080p60 video & vocal-clear audio calls, 60fps screen sharing, 24h stories, and Biometric Passkey Vault security by CrosX Dev Studio.';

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
    'high security protected web messenger',
    'private 1:1 and group chat',
    'High Quality video and audio calling',
    'screen sharing messenger',
    'Biometric Passkey Vault messenger',
    'voice note waveform messenger',
    'ephemeral 24h stories',
    'protected JSON PDF chat export',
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
    canonical: '/',
    languages: {
      'en-US': '/',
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
    url: '/',
    siteName: `${APP_SHORT_NAME} by ${AGENCY_NAME}`,
    locale: 'en_US',
    type: 'website',
    images: [
      {
        url: OFFICIAL_BIRD_LOGO,
        width: 512,
        height: 512,
        alt: 'Silica Official Bird Emblem — Personal High Security Web Messenger',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    creator: '@CrosXDevStudio',
    images: [OFFICIAL_BIRD_LOGO],
  },
  other: {
    'apple-mobile-web-app-title': APP_SHORT_NAME,
    'application-name': APP_SHORT_NAME,
    designer: AGENCY_NAME,
    owner: AGENCY_NAME,
    robots: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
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
      image: `${appBaseUrl}${OFFICIAL_BIRD_LOGO}`,
      description: APP_DESCRIPTION,
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires modern browser with High Security Protection, High Quality Video Call, and HTML5 Audio support',
      creator: { '@id': `${appBaseUrl}/#organization` },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: '4.9',
        bestRating: '5',
        ratingCount: '2490',
      },
      featureList: [
        'High Security Protected 1:1 and group messaging',
        'Verified read receipts and real-time typing indicators',
        'High Quality 1080p60 video calling, 60fps screen sharing, and vocal-boosted audio calls',
        'Creator-owned call recording and acoustic 36-bar voice notes',
        'Biometric & Passkey Vault Lock protection',
        'Ephemeral 24-hour stories and bi-directional contact blocking shield',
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
        <link rel="icon" href={OFFICIAL_BIRD_LOGO} type="image/png" sizes="any" />
        <link rel="shortcut icon" href={OFFICIAL_BIRD_LOGO} type="image/png" />
        <link rel="apple-touch-icon" href={OFFICIAL_BIRD_LOGO} />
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
