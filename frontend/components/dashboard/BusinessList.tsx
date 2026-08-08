'use client'

interface BusinessListProps {
  businesses: Array<{
    id: string
    name: string
    industry: string
    whatsappPhoneNumber: string
  }>
}

export default function BusinessList({ businesses }: BusinessListProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
      {businesses.map((business) => (
        <div
          key={business.id}
          className="bg-white rounded-lg shadow-sm p-6 hover:shadow-md transition"
        >
          <h3 className="text-xl font-semibold text-gray-900">{business.name}</h3>
          <p className="text-gray-600 text-sm mt-1">
            {business.industry} • {business.whatsappPhoneNumber}
          </p>
          <div className="mt-4 flex gap-2">
            <a
              href={`/dashboard/bot-config?id=${business.id}`}
              className="flex-1 bg-primary text-white text-center px-3 py-2 rounded text-sm hover:bg-primary/90"
            >
              Configure
            </a>
            <a
              href={`/dashboard/conversations?id=${business.id}`}
              className="flex-1 bg-gray-200 text-gray-900 text-center px-3 py-2 rounded text-sm hover:bg-gray-300"
            >
              View Chats
            </a>
          </div>
        </div>
      ))}
    </div>
  )
}
