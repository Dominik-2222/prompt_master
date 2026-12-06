import { useState } from 'react'
import { AppLink } from '../app-links'
import { ProfileCard } from '../BrowsePages'
import { kinds, searchText } from '../catalog'
import type { Kind, Profile } from '../catalog'
import type { Community } from '../community'

export function MobileCatalogue({ profiles, community, loading, filters }: { profiles: Profile[]; community: Community; loading: boolean; filters: URLSearchParams }) {
  const [query, setQuery] = useState(filters.get('q') || '')
  const [city, setCity] = useState(filters.get('city') || '')
  const [kind, setKind] = useState<Kind | ''>(() => {
    const value = filters.get('kind') || ''
    return Object.hasOwn(kinds, value) ? value as Kind : ''
  })
  const origin = new URLSearchParams({ z: 'katalog' })
  if (query) origin.set('q', query)
  if (city) origin.set('city', city)
  if (kind) origin.set('kind', kind)
  const cities = [...new Set(profiles.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const terms = searchText(query).trim().split(/\s+/).filter(Boolean)
  const visible = profiles.filter(profile => {
    const text = searchText([profile.name, profile.title, profile.description, ...profile.tags].join(' '))
    return (!kind || profile.kind === kind) && (!city || profile.city === city) && terms.every(term => text.includes(term))
  })
  return <main className="wrap subpage mobile-catalogue">
    <div className="page-heading"><h1>Katalog ofert</h1><p>Przejrzyj aktywne oferty lub wyszukaj po nazwie, kategorii i miejscowości.</p></div>
    <div className="panel content-card fields" data-nav-key="1" data-nav-container="true">
      <label className="wide">Szukaj w katalogu<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Np. elektryk lub wiertarka" /></label>
      <label>Kategoria<select value={kind} onChange={event => setKind(event.target.value as Kind | '')}>
        <option value="">Wszystkie</option>{Object.entries(kinds).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select></label>
      <label>Miejscowość<select value={city} onChange={event => setCity(event.target.value)}>
        <option value="">Wszystkie</option>{cities.map(name => <option key={name}>{name}</option>)}
      </select></label>
    </div>
    <div className="section-head">
      <p role="status">{loading ? 'Wczytuję oferty…' : `Oferty: ${visible.length}`}</p>
      <AppLink href="/szukaj" className="text-link">Szukaj z AI</AppLink>
    </div>
    {!loading && !visible.length && <p className="empty panel">Brak ofert dla tych filtrów.</p>}
    <div className="offer-grid" data-nav-key="2" data-nav-container="true">
      {visible.map(profile => <ProfileCard key={profile.id} profile={profile} community={community} detailHref={'/fachowiec/' + profile.id + '?' + origin} />)}
    </div>
  </main>
}
