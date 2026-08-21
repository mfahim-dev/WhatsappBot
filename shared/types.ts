// API-facing contracts shared by the frontend and backend. DateTime fields are
// serialized as ISO strings over HTTP. Nullable Prisma fields remain nullable.

export type ISODateString = string
export type MessageRole = 'user' | 'assistant'
export type LeadStatus = 'new' | 'contacted' | 'qualified' | 'won' | 'lost'
export type AssistantLanguage = 'english' | 'urdu' | 'roman_urdu'
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue }
export type MessageDeliveryStatus = 'pending' | 'sent' | 'delivered' | 'read' | 'failed' | 'received'

export interface KnowledgeService {
  name: string
  price: string
  description: string
}

export interface KnowledgeFaq {
  question: string
  answer: string
}

export interface StructuredKnowledge {
  services: KnowledgeService[]
  faqs: KnowledgeFaq[]
}

export type UserRole = 'OWNER' | 'ADMIN'

export interface User {
  id: string
  email: string
  fullName: string
  phone: string | null
  role: UserRole
  createdAt: ISODateString
  updatedAt: ISODateString
}

/** Complete persistence shape. Do not return whatsappAccessToken to clients. */
export interface Business {
  id: string
  userId: string
  name: string
  description: string | null
  industry: string
  address: string | null
  openingHours: string | null
  bookingInstructions: string | null
  emergencyContact: string | null
  whatsappPhoneNumber: string | null
  whatsappPhoneNumberId: string | null
  whatsappBusinessId: string | null
  whatsappAccessToken: string | null
  systemPrompt: string
  knowledgeBase: string
  structuredKnowledge: StructuredKnowledge | null
  assistantName: string
  welcomeMessage: string
  language: AssistantLanguage | string
  isBotPaused: boolean
  stripeCustomerId: string | null
  subscriptionStatus: string
  subscriptionPlanId: string | null
  monthlyMessageLimit: number
  messagesUsedThisMonth: number
  billingCycleStart: ISODateString
  isActive: boolean
  createdAt: ISODateString
  updatedAt: ISODateString
}

export type PublicBusiness = Omit<Business, 'whatsappAccessToken' | 'stripeCustomerId'> & {
  setupCompletion: number
  _count?: { conversations: number; leads: number }
}

export type BusinessDashboardSummary = Pick<PublicBusiness,
  'id' | 'name' | 'industry' | 'assistantName' | 'whatsappPhoneNumber' | 'isBotPaused' |
  'messagesUsedThisMonth' | 'monthlyMessageLimit' | 'setupCompletion'
> & { _count: { conversations: number; leads: number } }

export type BusinessConfigurationInput = {
  name: string
  industry: string
  description: string
  address: string
  openingHours: string
  bookingInstructions: string
  emergencyContact: string
  knowledgeBase: string
  structuredKnowledge: StructuredKnowledge
  systemPrompt: string
  assistantName: string
  welcomeMessage: string
  language: AssistantLanguage | string
  whatsappPhoneNumber: string
  whatsappPhoneNumberId: string
  whatsappBusinessId: string
  whatsappAccessToken: string
  isBotPaused: boolean
}

export interface Message {
  id: string
  conversationId: string
  role: MessageRole
  content: string
  tokens: number
  mediaUrl: string | null
  mediaType: string | null
  whatsappMessageId: string | null
  deliveryStatus: MessageDeliveryStatus | string
  statusUpdatedAt: ISODateString | null
  failureReason: string | null
  createdAt: ISODateString
}

export interface Conversation {
  id: string
  businessId: string
  userId: string
  customerPhoneNumber: string
  customerName: string | null
  messageHistory: Message[]
  lastMessageAt: ISODateString
  isActive: boolean
  isHumanTakeover: boolean
  appointmentRequested: boolean
  leadStatus: string
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface Lead {
  id: string
  businessId: string
  conversationId: string | null
  customerName: string | null
  customerPhone: string
  requestedService: string | null
  preferredTime: string | null
  status: LeadStatus
  notes: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export type LeadStats = Record<LeadStatus | 'total' | 'open', number>

export interface LeadAnalytics {
  periodDays: 7 | 30 | 90
  totalLeads: number
  previousPeriodLeads: number
  growthRate: number | null
  leadToWinRate: number
  closedWinRate: number
  qualificationRate: number
  needsFollowUp: number
  statusCounts: LeadStats
  leadsPerDay: Array<{ date: string; count: number }>
  topServices: Array<{ service: string; count: number; percentage: number }>
}

export interface WebhookEvent {
  id: string
  businessId: string
  eventType: string
  payload: JsonValue
  processed: boolean
  error: string | null
  createdAt: ISODateString
}

export interface Payment {
  id: string
  businessId: string
  referenceId: string
  planId: 'pilot' | 'growth' | string
  paymentMethod: 'raast' | 'bank_transfer' | string
  transactionRef: string | null
  payerName: string | null
  paidAt: ISODateString | null
  paidAmount: number | null
  proofFileName: string | null
  proofMimeType: string | null
  hasPaymentProof: boolean
  customerNotes: string | null
  amount: number
  currency: string
  status: string
  verifiedBy: string | null
  verifiedAt: ISODateString | null
  rejectionReason: string | null
  createdAt: ISODateString
  updatedAt: ISODateString
}

export interface BillingInfo {
  subscription: { status: string; planId: string | null }
  usage: {
    messagesUsedThisMonth: number
    monthlyMessageLimit: number
    percentageUsed: number
  }
  billingCycleStart: ISODateString
  manualPaymentDetails: {
    accountTitle: string
    bank: string
    accountNumber: string
    iban: string
    raastId: string
    isDemo: boolean
    demoMethods?: Array<'raast' | 'bank_transfer'>
  } | null
}

export interface AiProviderStatus {
  mode: 'ai' | 'preview'
  provider: string
  model: string | null
  inputUsdPerMillionTokens: number | null
  outputUsdPerMillionTokens: number | null
  currentApiCostUsd: number | null
}

export interface PaginatedResponse<T> {
  data: T[]
  pagination: { total: number; page: number; limit: number; pages: number }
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

// ============= ADMIN PORTAL TYPES =============
export interface AdminPaymentItem extends Payment {
  business?: {
    id: string
    name: string
    industry: string
    whatsappPhoneNumber?: string | null
    subscriptionPlanId?: string | null
    subscriptionStatus?: string
    user?: {
      id: string
      email: string
      fullName: string
      phone?: string | null
    }
  }
}

export interface AdminUsageOverview {
  totalBusinesses: number
  activeBusinesses: number
  pendingPaymentsCount: number
  totalAiRepliesThisMonth: number
  estimatedMrrPkr: number
  activePlanBreakdown: {
    free: number
    pilot: number
    growth: number
  }
}

export interface AdminTenantItem {
  id: string
  name: string
  industry: string
  isActive: boolean
  subscriptionStatus: string
  subscriptionPlanId: string | null
  monthlyMessageLimit: number
  messagesUsedThisMonth: number
  billingCycleStart: ISODateString
  createdAt: ISODateString
  whatsappPhoneNumber: string | null
  user: {
    id: string
    fullName: string
    email: string
    phone: string | null
  }
}

export interface AdminAuditLogItem {
  id: string
  adminId: string
  adminEmail: string
  action: string
  targetType: string
  targetId: string
  details?: Record<string, JsonValue>
  createdAt: ISODateString
}
