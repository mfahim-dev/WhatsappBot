import axios, { AxiosInstance } from 'axios'

const api: AxiosInstance = axios.create({
  baseURL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api',
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,
})

// Handle responses
api.interceptors.response.use(
  (response) => response.data,
  (error) => {
    if (error.response?.status === 401) {
      const requestUrl = String(error.config?.url || '')
      const isAdminRequest = requestUrl.includes('/admin') || requestUrl.includes('/auth/admin-')
      const isAuthAttempt = requestUrl.endsWith('/auth/login') || requestUrl.endsWith('/auth/signup') || requestUrl.endsWith('/auth/admin-login')
      const destination = isAdminRequest || (typeof window !== 'undefined' && window.location.pathname.startsWith('/admin'))
        ? '/admin/login'
        : '/login'
      if (!isAuthAttempt && typeof window !== 'undefined' && window.location.pathname !== destination) {
        // Axios interceptors run outside React, so the Next.js router is unavailable here.
        window.location.assign(destination)
      }
    }
    throw error.response?.data || error
  }
)

export default api
