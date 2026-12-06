export const kinds = { thing: 'Rzeczy', skill: 'Umiejętności', time: 'Czas' } as const
export const modes = { give: 'Oddam', lend: 'Pożyczę', help: 'Pomogę', swap: 'Wymienię', sell: 'Sprzedam' } as const

export const specialties = { elektryk: 'Elektryka', hydraulik: 'Hydraulika', 'zlota-raczka': 'Montaż i naprawy',
  malarz: 'Malowanie i wykończenia', agd: 'Serwis AGD', slusarz: 'Ślusarstwo' } as const
export type Specialty = keyof typeof specialties

export type Kind = keyof typeof kinds
export type Mode = keyof typeof modes

export type Service = { name: string; price: number }

export type Draft = {
  name: string
  title: string
  kind: Kind
  mode: Mode
  specialty: Specialty | ''
  city: string
  availability: string
  description: string
  contact: string
  remote: boolean
  active: boolean
  tags: string[]
  signals: string[]
  experience_years: number | null
  direction?: 'offer' | 'request'
  price_unit?: 'total' | 'item' | 'hour' | 'day'
  listing_price?: number | null
  quantity_available?: number
  services: Service[]
}

export type Profile = Draft & { id: string; updated_at: string; demo: boolean; demo_price: number | null; demo_meta: { distance: number; time: string; today: boolean; credential: string } | null; owned: boolean; bookable: boolean; messageable: boolean }
export const transactions: Record<string, string> = { sell: 'Sprzedaż', give: 'Oddanie', lend: 'Wypożyczenie', help: 'Pomoc lub usługa', swap: 'Wymiana' }
export const priceUnits: Record<string, string> = { total: 'za całość', item: 'za sztukę', hour: 'za godzinę', day: 'za dzień' }
export type SearchFilters = { max_price: number | null; max_km: number | null; mode: string; direction?: string }
export type Requirements = SearchFilters & { city: string; date: string; time?: string; remote?: boolean; weekend: boolean; technical: string[]; path: string; issue: string }
export type Match = {
  id: string; reason: string; source?: 'profile' | 'market'; title?: string; city?: string;
  price?: number | null; price_unit?: string; direction?: string; availability?: string; transaction?: string; distance_km?: number | null; score?: number
}
export type ChatResult = { matches: Match[]; model: string | null; retrieval: string; requirements?: Requirements }
export type Suggestions = { tags: string[]; signals: string[]; model: string }

export async function api<T>(path: string, method = 'GET', data?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    signal,
    headers: data ? { 'Content-Type': 'application/json' } : undefined,
    body: data ? JSON.stringify(data) : undefined,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    throw new Error(result?.error || 'Brak połączenia z lokalną usługą. Spróbuj ponownie.')
  }
  return result
}

export function searchText(value: string) {
  return value.toLocaleLowerCase('pl').replaceAll('ł', 'l').normalize('NFD').replace(/\p{Diacritic}/gu, '')
}

export function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0].toLocaleUpperCase('pl')).join('')
}
