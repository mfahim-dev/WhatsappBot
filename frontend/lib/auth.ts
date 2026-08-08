import Cookies from 'js-cookie'

export interface User {
  id: string
  email: string
  fullName: string
}

export function getToken(): string | undefined {
  return Cookies.get('token')
}

export function setToken(token: string): void {
  Cookies.set('token', token, { expires: 7 })
}

export function removeToken(): void {
  Cookies.remove('token')
}

export function isAuthenticated(): boolean {
  return !!getToken()
}
