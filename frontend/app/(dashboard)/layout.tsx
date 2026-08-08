export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-gray-50">
      <nav className="bg-white shadow-sm border-b">
        <div className="container mx-auto px-4 py-4 flex justify-between items-center">
          <h1 className="text-2xl font-bold text-primary">WhatsApp Bot</h1>
          <div className="flex gap-4">
            <a href="/dashboard" className="text-gray-600 hover:text-primary">
              Dashboard
            </a>
            <a href="/dashboard/bot-config" className="text-gray-600 hover:text-primary">
              Bot Config
            </a>
            <a href="/dashboard/conversations" className="text-gray-600 hover:text-primary">
              Conversations
            </a>
            <a href="/dashboard/billing" className="text-gray-600 hover:text-primary">
              Billing
            </a>
          </div>
        </div>
      </nav>
      <main className="container mx-auto px-4 py-8">{children}</main>
    </div>
  )
}
