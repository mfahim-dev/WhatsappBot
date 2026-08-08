// Shared TypeScript types for frontend

export interface User {
  id: string
  email: string
  fullName: string
  phone?: string
}

export interface Business {
  id: string
  name: string
  industry: string
  description?: string
  whatsappPhoneNumber: string
  whatsappBusinessId: string
  systemPrompt: string
  language: string
  subscriptionStatus: string
  subscriptionPlanId?: string
  monthlyMessageLimit: number
  messagesUsedThisMonth: number
  isActive: boolean
}

export interface Message {
  id: string
  conversationId: string
  role: 'user' | 'assistant'
  content: string
  mediaUrl?: string
  mediaType?: string
  tokens: number
  createdAt: string
}

export interface Conversation {
  id: string
  businessId: string
  customerPhoneNumber: string
  customerName?: string
  messageHistory: Message[]
  lastMessageAt: string
  isActive: boolean
}

export interface ApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: {
    code: string
    message: string
    details?: Record<string, unknown>
  }
  timestamp: string
}
