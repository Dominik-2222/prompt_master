import { useCallback, useEffect, useState } from 'react'
import { api } from './catalog'
import type { Specialty } from './catalog'

export type User = { id: string; name: string; email: string }
type Conversation = {
  profile_id: string; customer_id: string; provider_id: string; title: string
  provider_name: string; customer_name: string
}
export type Message = Conversation & { id: string; sender_id: string; body: string; created_at: string }
export type Booking = Conversation & {
  id: string; date: string; time: string; note: string; reviewed: number
  specialty: Specialty | ''; city: string; cancelled_by: string | null; cancellation_seen: number
  status: 'pending' | 'accepted' | 'declined' | 'completed' | 'cancelled'
}
export type Review = { rating: number; comment: string; author: string; created_at: string }
export type Ticket = {
  id: string; category: string; subject: string; booking_id: string | null; status: 'open' | 'resolved'
  created_at: string; messages: { body: string; created_at: string }[]
}
export type Item = {
  id: string; title: string; category: string; condition: string; condition_note: string
  price: number; export_id: string | null; city: string; seller: string; image: string; description: string; specs: string[]; available: number
}
export type Order = { id: string; items: Pick<Item, 'id' | 'title' | 'image' | 'price' | 'seller'>[]; subtotal: number; shipping: number; delivery: string; payment: string; created_at: string }
export type DemoHire = {
  id: string; profile_id: string; title: string; provider_name: string; city: string; specialty: Specialty
  demo_price: number | null; rating: number | null; former_name: string | null; date: string | null; time: string | null
  seen: number; simulate_at: string | null
  status: 'active' | 'replacement' | 'provider_cancelled' | 'client_cancelled' | 'completed'
}
type Workspace = { bookmarks: string[]; messages: Message[]; bookings: Booking[]; tickets: Ticket[]; orders: Order[]; hires: DemoHire[] }
const empty: Workspace = { bookmarks: [], messages: [], bookings: [], tickets: [], orders: [], hires: [] }

export function useCommunity() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [workspace, setWorkspace] = useState<Workspace>(empty)
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    api<{ user: User | null }>('session').then(result => { if (current) setUser(result.user) })
      .catch(issue => { if (current) setError(issue.message) })
      .finally(() => { if (current) setReady(true) })
    return () => { current = false }
  }, [])

  useEffect(() => {
    if (!user) return
    let current = true
    const load = () => api<Workspace>('workspace').then(data => {
      if (current) { setWorkspace(data); setError('') }
    }).catch(issue => { if (current) setError(issue.message) })
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 10000)
    return () => { current = false; window.clearInterval(timer) }
  }, [user, revision])

  async function authenticate(mode: 'login' | 'register' | 'logout', data: object = {}) {
    const result = await api<{ user: User | null }>('auth/' + mode, 'POST', data)
    setWorkspace(empty)
    setError('')
    setUser(result.user)
  }

  const refresh = useCallback(() => setRevision(current => current + 1), [])
  const change = useCallback(async <T = { ok: boolean }>(path: string, method: 'POST' | 'PUT', data: object) => {
    const result = await api<T>(path, method, data)
    refresh()
    return result
  }, [refresh])

  return { user, ready, workspace, error, authenticate, change, refresh }
}

export type Community = ReturnType<typeof useCommunity>
export const bookingLabels: Record<Booking['status'], string> = {
  pending: 'Czeka na potwierdzenie', accepted: 'Potwierdzona', declined: 'Odrzucona',
  completed: 'Zakończona', cancelled: 'Anulowana',
}
