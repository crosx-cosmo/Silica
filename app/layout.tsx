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

const APP_TITLE = 'Silica — Private Encrypted Messenger';
const APP_SHORT_NAME = 'Silica';
const AGENCY_NAME = 'CrosX Dev Studio';
const APP_DESCRIPTION =
  'Silica is a next-generation end-to-end encrypted real-time messenger for 1:1 chats, group workspaces, HD voice waveforms, online audio/video calls, and archival exports. Powerd By CrosX Dev Studio.';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#0C0C14' },
    { media: '(prefers-color-scheme: light)', color: '#ECEEFF' },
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
  classification: 'End-to-End Encrypted Messaging & Real-Time Collaboration',
  referrer: 'strict-origin-when-cross-origin',
  keywords: [
    'Silica',
    'Silica Messenger',
    'Silica Private Messenger',
    'CrosX Dev Studio',
    'end-to-end encrypted chat',
    'SubtleCrypto AES-256-GCM messenger',
    'real-time web messenger',
    'voice note waveform messenger',
    'encrypted chat export JSON PDF',
    'online audio video call web app',
    'ephemeral 24h stories',
    'private Cloudflare R2 media sharing',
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
  },
  twitter: {
    card: 'summary_large_image',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    creator: '@CrosXDevStudio',
  },
  other: {
    'apple-mobile-web-app-title': APP_SHORT_NAME,
    'application-name': APP_SHORT_NAME,
    'designer': AGENCY_NAME,
    'owner': AGENCY_NAME,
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
      description: 'CrosX Dev Studio — Digital Product & Full-Stack Engineering Agency.',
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
      description: APP_DESCRIPTION,
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'All',
      browserRequirements: 'Requires JavaScript, WebCrypto API, and HTML5 Audio support',
      creator: { '@id': `${appBaseUrl}/#organization` },
      featureList: [
        'SubtleCrypto AES-256-GCM end-to-end encrypted 1:1 and group messaging',
        'Real-time single and double checkmark read receipts and live typing indicators',
        'High-precision voice note recording with interactive acoustic waveforms',
        'Encrypted JSON and PDF local chat history archival export and verification',
        'Encrypted WebRTC online voice and video calling with real-time signaling',
        'Custom chat themes, device wallpaper upload, and Gmail DP auto-fallback',
      ],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${appBaseUrl}/#faq`,
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How does Silica protect message privacy?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Silica encrypts messages in the browser using the Web SubtleCrypto API with AES-256-GCM and PBKDF2-SHA256 key derivation before syncing to Firestore.',
          },
        },
        {
          '@type': 'Question',
          name: 'Can I export my Silica chat history offline?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. Silica lets you export any conversation as an AES-256-GCM encrypted JSON archive or a SHA-256 cryptographically sealed PDF transcript.',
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
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdSchema) }}
        />
      </head>
      <body
        className="min-h-dvh w-full max-w-[100vw] overflow-x-hidden bg-[#0E0E13] font-sans text-[#F3F2F7] antialiased selection:bg-[#A594F9]/30 selection:text-[#F3F2F7]"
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
