import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'WhatsApp Assistant | AI customer conversations for any business',
  description: 'A customizable WhatsApp assistant that answers questions, captures leads, orders and bookings, and hands conversations to staff.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
