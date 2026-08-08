'use client'

import { useEffect, useState } from 'react'
import api from '@/lib/api'
import BusinessList from '@/components/dashboard/BusinessList'

export default function DashboardPage() {
  const [loading, setLoading] = useState(true)
  const [businesses, setBusinesses] = useState<Array<{
    id: string
    name: string
    industry: string
    whatsappPhoneNumber: string
  }>>([])

  useEffect(() => {
    const fetchBusinesses = async () => {
      try {
        const response = await api.get('/businesses')
        setBusinesses(response.data || [])
      } catch (err) {
        console.error('Failed to fetch businesses:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchBusinesses()
  }, [])

  if (loading) {
    return <div className="text-center py-10">Loading...</div>
  }

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>

      {businesses.length === 0 ? (
        <div className="bg-white rounded-lg shadow-sm p-8 text-center">
          <p className="text-gray-600 mb-4">No businesses yet</p>
          <a
            href="/dashboard/bot-config"
            className="inline-block bg-primary text-white px-6 py-2 rounded-lg hover:bg-primary/90"
          >
            Create Your First Bot
          </a>
        </div>
      ) : (
        <BusinessList businesses={businesses} />
      )}
    </div>
  )
}
