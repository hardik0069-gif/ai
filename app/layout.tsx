import type { Metadata } from 'next'
import { Inter, JetBrains_Mono } from 'next/font/google'
import './globals.css'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'CheatShield AI — Zero-Cost Proctoring & Interview Integrity',
  description:
    'Enterprise-grade client-side Edge AI proctoring platform powered by Next.js 15, MediaPipe WASM, and Supabase.',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className={`dark ${inter.variable} ${jetbrainsMono.variable}`}>
      <body className="bg-[#0B0F17] text-slate-100 antialiased selection:bg-[#00F2FE]/25 selection:text-[#00F2FE]">
        {children}
      </body>
    </html>
  )
}
