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
      const isAuthAttempt = requestUrl.endsWith('/auth/login') || requestUrl.endsWith('/auth/signup')
      if (!isAuthAttempt && typeof window !== 'undefined' && window.location.pathname !== '/login') {
        // Axios interceptors run outside React, so the Next.js router is unavailable here.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/login')
      }
    }
    throw error.response?.data || error
  }
)

export default api
