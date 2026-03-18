import './globals.css'
import type { Metadata } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import Navigation from '@/components/layout/Navigation'
import AuthProvider from '@/components/providers/AuthProvider'
import { Toaster } from 'react-hot-toast'

// ============================================================================
// CONFIGURACIÓN DE FUENTES
// ============================================================================

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
})

// ============================================================================
// METADATOS DE LA APLICACIÓN
// ============================================================================

export const metadata: Metadata = {
  title: {
    template: '%s | Braiins-Lean V1',
    default: 'Braiins-Lean V1 | Premium Mining Management',
  },
  description: 'Advanced Orchestrator for Braiins Spot Mining and BTCPay Greenfield settlements. Real-time exposure management and automated revenue tracking.',
  keywords: ['bitcoin mining', 'braiins', 'spot mining', 'btcpay', 'cryptocurrency', 'mining management'],
  authors: [{ name: 'Aureo-Braiins Integration Lab' }],
  creator: 'Aureo',
  publisher: 'Aureo',
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  metadataBase: new URL('https://braiins-lean.aureo.io'),
  alternates: {
    canonical: '/',
  },
  openGraph: {
    title: 'Braiins-Lean V1 - Advanced Spot Mining Orchestrator',
    description: 'Enterprise-grade automation for Braiins spot mining operations with real-time settlement tracking.',
    url: 'https://braiins-lean.aureo.io',
    siteName: 'Braiins-Lean V1',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Braiins-Lean V1 Dashboard Preview',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Braiins-Lean V1 - Advanced Spot Mining Orchestrator',
    description: 'Enterprise-grade automation for Braiins spot mining operations',
    images: ['/twitter-image.png'],
    creator: '@aureo',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  icons: {
    icon: '/favicon.ico',
    shortcut: '/favicon-16x16.png',
    apple: '/apple-touch-icon.png',
    other: {
      rel: 'apple-touch-icon-precomposed',
      url: '/apple-touch-icon-precomposed.png',
    },
  },
  manifest: '/site.webmanifest',
  themeColor: '#09090b',
  viewport: {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 1,
    userScalable: true,
  },
}

// ============================================================================
// PROPS DEL LAYOUT
// ============================================================================

interface RootLayoutProps {
  children: React.ReactNode
}

// ============================================================================
// COMPONENTE PRINCIPAL DEL LAYOUT
// ============================================================================

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        {/* Preconexiones para mejorar performance */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />

        {/* Meta tags de seguridad */}
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="referrer" content="strict-origin-when-cross-origin" />

        {/* Theme color para navegadores móviles */}
        <meta name="theme-color" content="#09090b" media="(prefers-color-scheme: dark)" />
        <meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />

        {/* Meta tags para iOS */}
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Braiins-Lean V1" />
      </head>
      <body className="min-h-screen bg-[#09090b] font-sans antialiased">
        {/* Proveedor de autenticación */}
        <AuthProvider>
          {/* Navegación principal */}
          <Navigation />

          {/* Contenido principal */}
          <main className="min-h-screen pt-16 lg:pt-20">
            {children}
          </main>

          {/* Footer */}
          <footer className="border-t border-zinc-800/50 bg-zinc-950/50 backdrop-blur-sm">
            <div className="container mx-auto px-6 py-4">
              <div className="flex flex-col md:flex-row justify-between items-center gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-sm text-zinc-500">
                    © {new Date().getFullYear()} Aureo-Braiins Integration Lab
                  </span>
                  <span className="text-zinc-700">•</span>
                  <span className="text-xs text-zinc-600">Version 1.0.0 (MVP)</span>
                </div>
                <div className="flex items-center gap-6">
                  <a href="/status" className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
                    System Status
                  </a>
                  <a href="/docs" className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
                    Documentation
                  </a>
                  <a href="/support" className="text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
                    Support
                  </a>
                </div>
              </div>
            </div>
          </footer>
        </AuthProvider>

        {/* Sistema de notificaciones toast */}
        <Toaster
          position="bottom-right"
          toastOptions={{
            duration: 4000,
            style: {
              background: '#18181b',
              color: '#fafafa',
              border: '1px solid #27272a',
              borderRadius: '0.75rem',
              padding: '1rem',
            },
            success: {
              iconTheme: {
                primary: '#10b981',
                secondary: '#fafafa',
              },
            },
            error: {
              iconTheme: {
                primary: '#ef4444',
                secondary: '#fafafa',
              },
            },
          }}
        />
      </body>
    </html>
  )
}