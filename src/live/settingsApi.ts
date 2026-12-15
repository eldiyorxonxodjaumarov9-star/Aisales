import { api } from './api'

export type CompanyProfile = {
  id: string
  name: string
  slug: string
  phone: string
  email: string
  address: string
  website: string
  timezone: string
  role?: 'admin' | 'seller'
  integrations: {
    meta: 'not_configured' | 'connected' | 'error'
    sip: 'not_configured' | 'connected' | 'error'
    ai: 'not_configured' | 'connected' | 'error'
    billing: 'not_configured' | 'connected' | 'error'
  }
}

export type CompanyMember = {
  membershipId: string
  id: string
  email: string
  name: string
  role: 'admin' | 'seller'
  status: 'active' | 'blocked' | 'invited'
  mustChangePassword: boolean
  createdAt: string
}

export type NotificationItem = {
  id: string
  kind: string
  title: string
  detail: string
  linkPath: string | null
  leadId: string | null
  read: boolean
  createdAt: string
}

export function getCompany() {
  return api<CompanyProfile>('/company')
}

export function patchCompany(body: Partial<Omit<CompanyProfile, 'id' | 'slug' | 'integrations' | 'role'>>) {
  return api<CompanyProfile>('/company', { method: 'PATCH', body })
}

export function listUsers() {
  return api<{ items: CompanyMember[] }>('/users')
}

export function createUser(body: { name: string; email: string; role: 'admin' | 'seller' }) {
  return api<{ user: CompanyMember; temporaryPassword: string; mustChangePassword: boolean }>('/users', {
    method: 'POST',
    body,
  })
}

export function patchUser(membershipId: string, body: { role?: 'admin' | 'seller'; status?: 'active' | 'blocked' }) {
  return api<CompanyMember>(`/users/${membershipId}`, { method: 'PATCH', body })
}

export function listNotifications(params?: { page?: number; perPage?: number; unread?: boolean }) {
  const q = new URLSearchParams()
  if (params?.page) q.set('page', String(params.page))
  if (params?.perPage) q.set('perPage', String(params.perPage))
  if (params?.unread) q.set('unread', 'true')
  const qs = q.toString()
  return api<{ items: NotificationItem[]; page: number; perPage: number; total: number; unreadCount: number }>(
    `/notifications${qs ? `?${qs}` : ''}`,
  )
}

export function unreadCount() {
  return api<{ unreadCount: number }>('/notifications/unread-count')
}

export function markNotificationRead(id: string) {
  return api<{ ok: boolean }>(`/notifications/${id}/read`, { method: 'POST', body: {} })
}

export function markAllNotificationsRead() {
  return api<{ ok: boolean; updated: number }>('/notifications/read-all', { method: 'POST', body: {} })
}

export function patchProfile(body: { name: string }) {
  return api<{
    user: { id: string; email: string; name: string; mustChangePassword: boolean }
    mustChangePassword: boolean
  }>('/auth/me', { method: 'PATCH', body })
}

export function changePassword(body: { currentPassword: string; newPassword: string }) {
  return api<{
    ok: boolean
    mustChangePassword: boolean
    csrfToken?: string
    user: { id: string; email: string; name: string; mustChangePassword: boolean }
  }>('/auth/change-password', { method: 'POST', body })
}
