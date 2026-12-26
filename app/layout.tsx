import type { Metadata } from 'next'
import './globals.css'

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
    <html lang="en" className="dark">
      <body className="bg-[#0B0F17] text-slate-100 antialiased selection:bg-[#00F2FE]/25 selection:text-[#00F2FE]">
        {children}
      </body>
    </html>
  )
}
