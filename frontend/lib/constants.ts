export const API_ENDPOINTS = {
  AUTH: {
    SIGNUP: '/auth/signup',
    LOGIN: '/auth/login',
    ME: '/auth/me',
  },
  BUSINESSES: {
    LIST: '/businesses',
    CREATE: '/businesses',
    GET: (id: string) => `/businesses/${id}`,
    UPDATE: (id: string) => `/businesses/${id}`,
  },
  CONVERSATIONS: {
    LIST: (businessId: string) => `/conversations/business/${businessId}`,
    GET: (id: string) => `/conversations/${id}`,
  },
  BILLING: {
    INFO: (businessId: string) => `/billing/${businessId}/info`,
    PAYMENTS: (businessId: string) => `/billing/${businessId}/payments`,
  },
}

export const APP_CONFIG = {
  supportedLanguages: ['urdu', 'roman_urdu', 'english'],
  supportedIndustries: ['aesthetic_clinic', 'medical_clinic', 'restaurant', 'salon', 'ecommerce', 'shop', 'real_estate', 'automotive', 'tutor', 'professional_services', 'other'],
}
