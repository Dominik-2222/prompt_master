import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './catalog'
import type { Specialty } from './catalog'

export type User = { id: string; name: string; email: string }
type Conversation = {
  profile_id: string; customer_id: string; provider_id: string; title: string
  provider_name: string; customer_name: string
}
export type Message = Conversation & { id: string; sender_id: string; body: string; created_at: string }
export type Booking = Conversation & {
  id: string; date: string; time: string; note: string; address: string; service_name: string; service_price: number | null; reviewed: number
  specialty: Specialty | ''; city: string; cancelled_by: string | null; cancellation_seen: number
  status: 'pending' | 'accepted' | 'declined' | 'completed' | 'cancelled'
}
export type Review = { rating: number; comment: string; author: string; created_at: string }
export type Item = {
  id: string; title: string; category: string; condition: string; condition_note: string
  price: number; export_id: string | null; city: string; seller: string; image: string; description: string; specs: string[]; available: number
}
export type Order = { id: string; items: Pick<Item, 'id' | 'title' | 'image' | 'price' | 'seller'>[]; subtotal: number; shipping: number; delivery: string; payment: string; created_at: string }
export type DemoHire = {
  id: string; profile_id: string; title: string; provider_name: string; city: string; specialty: Specialty
  demo_price: number | null; rating: number | null; former_name: string | null; date: string | null; time: string | null
  address: string; service_name: string; service_price: number | null; note: string; seen: number; simulate_at: string | null
  status: 'active' | 'replacement' | 'provider_cancelled' | 'client_cancelled' | 'completed'
}
type Workspace = { bookmarks: string[]; messages: Message[]; bookings: Booking[]; orders: Order[]; hires: DemoHire[]; noter_unread: number }
const empty: Workspace = { bookmarks: [], messages: [], bookings: [], orders: [], hires: [], noter_unread: 0 }

export function useCommunity() {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [workspace, setWorkspace] = useState<Workspace>(empty)
  const sent = useRef<Message[]>([])
  const sessionVersion = useRef(0)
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
    const request = new AbortController()
    let loading = false
    async function load() {
      if (document.hidden || loading) return
      loading = true
      try {
        const data = await api<Workspace>('workspace', 'GET', undefined, request.signal)
        if (!request.signal.aborted) {
          const loaded = new Set(data.messages.map(message => message.id))
          sent.current = sent.current.filter(message => !loaded.has(message.id))
          setWorkspace({ ...data, messages: [...data.messages, ...sent.current] })
          setError('')
        }
      } catch (issue) {
        if (!request.signal.aborted) setError((issue as Error).message)
      } finally { loading = false }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    const timer = window.setInterval(load, 2500)
    return () => {
      request.abort()
      document.removeEventListener('visibilitychange', load)
      window.clearInterval(timer)
    }
  }, [user, revision])

  async function authenticate(mode: 'login' | 'register' | 'logout' | 'delete', data: object = {}) {
    const result = await api<{ user: User | null }>('auth/' + mode, 'POST', data)
    sessionVersion.current += 1
    sent.current = []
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

  async function sendMessage(profileId: string, customerId: string, body: string) {
    const version = sessionVersion.current
    const message = await api<Message>('messages', 'POST', { profile_id: profileId, customer_id: customerId, body })
    if (version !== sessionVersion.current) return
    sent.current.push(message)
    setWorkspace(current => current.messages.some(entry => entry.id === message.id) ? current :
      { ...current, messages: [...current.messages, message] })
    refresh()
  }

  return { user, ready, workspace, error, authenticate, change, refresh, sendMessage }
}

export type Community = ReturnType<typeof useCommunity>
export const bookingLabels: Record<Booking['status'], string> = {
  pending: 'Czeka na potwierdzenie', accepted: 'Potwierdzona', declined: 'Odrzucona',
  completed: 'Zakończona', cancelled: 'Anulowana',
}
