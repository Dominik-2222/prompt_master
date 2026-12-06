import { useEffect, useState } from 'react'
import type { Match } from './catalog'
import { api, searchText } from './catalog'
import type { Item } from './community'

export const categories: Record<string, string> = {
  narzedzia: 'Narzędzia', agd: 'AGD', meble: 'Meble', elektronika: 'Elektronika', sport: 'Rowery', oswietlenie: 'Oświetlenie',
}
export const conditions: Record<string, string> = { 'jak-nowy': 'Jak nowy', 'bardzo-dobry': 'Bardzo dobry', dobry: 'Dobry' }
const formatter = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })
export const priceLabel = (cents: number) => formatter.format(cents / 100)

export function matchesPolishQuery(haystack: string, query: string) {
  const tokenize = (value: string) => searchText(value).match(/[a-z0-9]+/g) || []
  const terms = tokenize(query)
  const words = tokenize(haystack)
  return terms.every(term => words.some(word => {
    if (word === term) return true
    if (/\d/.test(term) || /\d/.test(word)) return false
    const minimum = Math.min(word.length, term.length)
    const prefix = Math.max(4, minimum - 2)
    return minimum >= 4 && word.length + term.length >= 9 && word.slice(0, prefix) === term.slice(0, prefix)
  }))
}

export function matchesItem(item: Item, query: string) {
  const data = [item.title, categories[item.category], item.description, ...item.specs, item.city, item.seller].join(' ')
  const segments = query.split(/[,;\n]+/).map(segment => segment.trim()).filter(Boolean)
  return !segments.length || segments.some(segment => matchesPolishQuery(data, segment))
}

export function marketLink(query = '', category = '', ids: string[] = []) {
  const params = new URLSearchParams()
  if (query) params.set('q', query)
  if (category) params.set('cat', category)
  if (ids.length) params.set('oferty', ids.join(','))
  return '/uzywane' + (params.size ? '?' + params : '')
}

export function useMarket() {
  const [items, setItems] = useState<Item[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let current = true
    let busy = false
    const load = async () => {
      if (busy) return
      busy = true
      try {
        const data = await api<Item[]>('market')
        if (current) { setItems(data); setError('') }
      } catch (issue) { if (current) setError((issue as Error).message) }
      finally { busy = false; if (current) setLoading(false) }
    }
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 10000)
    return () => { current = false; window.clearInterval(timer) }
  }, [version])

  return { items, loading, error, reload: () => setVersion(value => value + 1) }
}

export function useCart() {
  const [ids, setIds] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('pag-market-cart') || '[]')
      return Array.isArray(saved) ? saved.filter(item => typeof item === 'string') : []
    } catch { return [] }
  })
  useEffect(() => { sessionStorage.setItem('pag-market-cart', JSON.stringify(ids)) }, [ids])
  return {
    ids,
    add: (id: string) => setIds(current => current.includes(id) ? current : [...current, id]),
    remove: (id: string) => setIds(current => current.filter(item => item !== id)),
    clear: () => setIds([]),
  }
}

export type Cart = ReturnType<typeof useCart>
export type NoterPosition = { mention: string; name: string; keyword: string; category: string; ids: string[]; alternatives?: Match[] }
export type NoterUpdate = { source: 'profile' | 'market'; source_id: string; title: string }
export type NoterResult = { id?: number; new_matches?: NoterUpdate[]; query: string; items: NoterPosition[]; interpretation?: 'local' | 'assisted' | 'fallback'; budget?: { limit: number; total: number; selected: { item: string; id: string; price: number }[] } }
