import Link from 'next/link'

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#f4f1e9] px-4 py-10 sm:px-6">
      <Link href="/" className="mx-auto flex max-w-md items-center justify-center gap-2 font-semibold text-[#174b3a]">✦ WhatsApp Assistant</Link>
      <div className="surface-shadow mx-auto mt-10 w-full max-w-md rounded-[2rem] border border-white bg-white p-7 sm:p-9">{children}</div>
    </div>
  )
}
