import type { Metadata } from 'next'
import { DM_Sans } from 'next/font/google'
import './globals.css'

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-sans',
  display: 'swap',
  weight: ['400', '500', '600', '700'],
})

export const metadata: Metadata = {
  title: 'EMEA Book of Business',
  description: 'EMEA Accounts & Sales — AE book of business (BigQuery)',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={dmSans.variable}>
      <body className={`min-h-screen bg-[#0b0b12] font-sans antialiased ${dmSans.className}`}>
        {children}
      </body>
    </html>
  )
}
