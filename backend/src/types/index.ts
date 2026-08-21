// Shared TypeScript types for the entire application

export interface AuthPayload {
  userId: string;
  email: string;
  role?: 'OWNER' | 'ADMIN' | string;
  businessId?: string;
}

export interface WhatsAppMessage {
  from: string;
  customerName?: string;
  text?: string;
  mediaUrl?: string;
  mediaType?: string;
  timestamp: number;
  messageId: string;
}

export interface WhatsAppResponse {
  messaging_product: string;
  messages: Array<{
    id: string;
  }>;
}

export interface AIRequest {
  conversationHistory: Array<{
    role: 'user' | 'assistant';
    content: string;
  }>;
  businessSystemPrompt: string;
  userMessage: string;
  language?: string;
}

export interface AIResponse {
  content: string;
  tokensUsed: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number | null;
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  };
  timestamp: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export interface ErrorResponse {
  code: string;
  message: string;
  statusCode: number;
  details?: Record<string, unknown>;
}
