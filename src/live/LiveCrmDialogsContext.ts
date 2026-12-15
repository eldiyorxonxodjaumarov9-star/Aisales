import { createContext, useContext } from 'react'
import type * as crm from './crmApi'

export type LiveDialogsApi = {
  addLead: (onSaved?: (id: string) => void) => void
  editLead: (lead: crm.LiveLeadDetail | crm.LiveLeadListItem, onSaved?: (id: string) => void) => void
  assign: (leadIds: string[], onSaved?: () => void) => void
  followup: (opts: { leadId: string; followupId?: string; onSaved?: () => void }) => void
  sale: (lead: crm.LiveLeadDetail | crm.LiveLeadListItem, onSaved?: () => void) => void
  exportData: (opts?: import('./LiveExportDialog').LiveExportOpts) => void
}

export const LiveDialogsContext = createContext<LiveDialogsApi | null>(null)

export function useLiveDialogs() {
  const c = useContext(LiveDialogsContext)
  if (!c) throw new Error('useLiveDialogs outside provider')
  return c
}
