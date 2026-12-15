import { api } from './api'

export type DashboardKpis = {
  newLeads: number
  salesCount: number
  salesAmountSom: string
  salesAmount: number | null
  conversionPct: number
  lostInPeriod: number
  followUpsOpen: number
  followUpsDueToday: number
  followUpsOverdue: number
}

export type AdminDashboard = {
  range: { from: string; to: string; fromAt: string; toExclusiveAt: string; timezone: string }
  previousRange: { from: string; to: string }
  kpis: DashboardKpis
  previousKpis: DashboardKpis
  statusSnapshot: Record<string, number>
  statusSnapshotTotal: number
  sourceBreakdown: Array<{ label: string; value: number }>
  series: { days: string[]; newLeads: number[]; sales: number[]; salesAmount: number[] }
  sellers: Array<{
    id: string
    name: string
    newLeads: number
    salesCount: number
    salesAmountSom: string
    salesAmount: number | null
    conversionPct: number
  }>
  todayFollowUps: Array<{
    id: string
    leadId: string
    due: string
    note: string
    overdue: boolean
    leadName: string
  }>
  telephony: { connected: boolean; message: string }
  ai: { connected: boolean; message: string }
}

export type SellerDashboard = {
  range: { from: string; to: string; fromAt: string; toExclusiveAt: string; timezone: string }
  previousRange: { from: string; to: string }
  kpis: DashboardKpis
  previousKpis: DashboardKpis
  statusSnapshot: Record<string, number>
  statusSnapshotTotal: number
  series: { days: string[]; newLeads: number[]; sales: number[]; salesAmount: number[] }
  telephony: { connected: boolean; message: string }
  aiSkills: { connected: boolean; message: string }
}

export function getAdminDashboard(from: string, to: string) {
  const q = new URLSearchParams({ from, to })
  return api<AdminDashboard>(`/dashboard/admin?${q}`)
}

export function getSellerDashboard(from: string, to: string) {
  const q = new URLSearchParams({ from, to })
  return api<SellerDashboard>(`/dashboard/seller?${q}`)
}
