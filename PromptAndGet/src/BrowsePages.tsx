import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Boxes, Clock3, Droplets, KeyRound, MapPin, PaintRoller, Sparkles, Star, WashingMachine, Wrench, Zap } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useState } from 'react'
import { api, initials, kinds, modes, specialties } from './catalog'
import type { ChatResult, Kind, Profile, Specialty } from './catalog'
import type { Community, Review } from './community'
import { HireButton } from './HireButton'
import { priceLabel } from './market'

const categories = {
  thing: { icon: Boxes, description: 'Oddaj lub pożycz coś, czego już nie używasz.' },
  skill: { icon: Wrench, description: 'Naprawiaj, ucz i dziel się tym, co potrafisz.' },
  time: { icon: Clock3, description: 'Zaoferuj godzinę lub znajdź pomoc w codziennych sprawach.' },
}
const examples = [
  'Szukam wiertarki na weekend w Gdańsku',
  'Kto pomoże mi z hamulcami w rowerze?',
  'Chcę poćwiczyć angielski online',
]
export type Turn = { query: string; result?: ChatResult; error?: string }

export function PersonBadge({ profile }: { profile: Profile }) {
  return <span className={'avatar ' + profile.kind} aria-hidden="true">{initials(profile.name)}</span>
}

export function ProfileCard({ profile, reason, navKey, community }: { profile: Profile; reason?: string; navKey?: number; community?: Community }) {
  const Icon = categories[profile.kind].icon
  return (
    <article className={'offer panel ' + profile.kind} data-nav-key={navKey} data-nav-container={navKey ? 'true' : undefined}>
      <div className="person">
        <PersonBadge profile={profile} />
        <div><h3>{profile.name}</h3><span><MapPin size={14} /> {profile.city}{profile.remote && ' · online'}</span></div>
        <span className="pill">{modes[profile.mode]}</span>
      </div>
      <p className="offer-title">{profile.title}</p>
      <p className="offer-description">{reason || profile.description}</p>
      <p className="offer-meta"><Icon size={16} /> {specialties[profile.specialty as Specialty] || kinds[profile.kind]} <span aria-hidden="true">·</span> {profile.availability}
        {profile.services.length > 0 && ' · od ' + priceLabel(Math.min(...profile.services.map(service => service.price)))}</p>
      {profile.demo_meta?.today && <p className="hint">Przykładowy termin dziś {profile.demo_meta.time}</p>}
      <div className={'card-actions' + (community ? ' paired' : '')}>
        <a className="btn quiet" href={'/fachowiec/' + profile.id} aria-label={'Zobacz profil: ' + profile.title}>Zobacz profil <ArrowUpRight size={16} /></a>
        {community && <HireButton profile={profile} community={community} />}
      </div>
    </article>
  )
}

const tradeIcons = { elektryk: Zap, hydraulik: Droplets, 'zlota-raczka': Wrench, malarz: PaintRoller, agd: WashingMachine, slusarz: KeyRound }

export function HomePage({ error, reload, query, setQuery, askAI, recommendations, community }: {
  error: string; reload: () => void; query: string; setQuery: (value: string) => void; askAI: (value: string) => void
  recommendations: { profile: Profile; reason: string }[]; community: Community
}) {
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (query.trim()) askAI(query.trim())
  }
  return <main>
    <section className="hero">
      <div className="wrap hero-compact">
        <h1>Znajdź sprawdzonego fachowca w kilka sekund</h1>
        <p>Opisz usterkę lub planowane prace własnymi słowami. AI wskaże pasujących specjalistów z katalogu.</p>
        <form onSubmit={search} role="search" className="search-bar" data-nav-key="1" data-nav-container="true">
          <label className="search-field"><Sparkles size={22} />
            <input id="hero-search-input" required aria-label="Opisz czego potrzebujesz dla AI" value={query} onChange={event => setQuery(event.target.value)} maxLength={500}
              placeholder="Wpisz czego potrzebujesz, np. naprawa kranu lub remont domu…" />
          </label>
          <button className="btn amber" type="submit"><Sparkles size={17} /> Szukaj z AI</button>
        </form>
      </div>
    </section>
    <section className="wrap trades-section" aria-label="Kategorie usług">
      <div className="section-head"><h2>Kategorie</h2><a className="text-link" href="/szukaj">Wszystkie <ArrowRight size={17} /></a></div>
      <div className="trade-grid">{Object.entries(specialties).map(([id, name], index) => {
        const Icon = tradeIcons[id as Specialty]
        return <a href={'/szukaj?cat=' + id} className="panel text-link trade-card" key={id} data-nav-key={index + 2}><Icon size={20} /> {name}</a>
      })}</div>
    </section>
    {error && <p className="wrap error" role="alert">{error} <button type="button" className="btn quiet" onClick={reload}>Odśwież katalog</button></p>}
    {recommendations.length > 0 && <section className="wrap trades-section">
      <div className="section-head"><h2>Polecani fachowcy</h2></div>
      <div className="offer-grid">{recommendations.map(({ profile, reason }, index) =>
        <ProfileCard key={profile.id} profile={profile} reason={reason} community={community} navKey={8 + index} />)}</div>
    </section>}
  </main>
}

export function SearchPage({ profiles, query, setQuery, city, setCity, remote, setRemote, kind, setKind, specialty, setSpecialty, turn, pending, send, community }: {
  profiles: Profile[]; query: string; setQuery: (value: string) => void; city: string; setCity: (value: string) => void
  remote: boolean; setRemote: (value: boolean) => void; kind: Kind | ''; setKind: (value: Kind | '') => void; specialty: Specialty | ''; setSpecialty: (value: Specialty | '') => void; community: Community; turn: Turn | null; pending: boolean
  send: (value: string) => void
}) {
  const [sort, setSort] = useState('')
  const [filter, setFilter] = useState('')
  const [fastest, setFastest] = useState(false)
  const minPrice = (profile: Profile) => profile.services.length ? Math.min(...profile.services.map(service => service.price)) : null
  const cities = [...new Set(profiles.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const matches = turn?.result?.matches.flatMap(match => {
    const profile = profiles.find(item => item.id === match.id)
    return profile ? [{ profile, reason: match.reason }] : []
  }).filter(({ profile }) => (!fastest && filter !== 'today' || profile.demo_meta?.today) &&
    (filter !== 'credentials' || !!profile.demo_meta?.credential)).sort((a, b) => {
      if (fastest || sort === 'fastest') return (a.profile.demo_meta?.time || '99:99').localeCompare(b.profile.demo_meta?.time || '99:99')
      if (sort === 'nearest') return (a.profile.demo_meta?.distance ?? Infinity) - (b.profile.demo_meta?.distance ?? Infinity)
      if (sort === 'low' || sort === 'high') {
        const left = minPrice(a.profile), right = minPrice(b.profile)
        if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1
        return (sort === 'low' ? 1 : -1) * (left - right)
      }
      return 0
    }) || []
  return <main className="wrap search-page subpage">
    <div className="page-heading"><h1>Wyszukiwanie z AI</h1><p>Opisz, czego potrzebujesz, i wybierz filtry wyszukiwania.</p></div>
    <form onSubmit={event => { event.preventDefault(); send(query) }} role="search" className="search-bar ai-search" data-nav-key="1" data-nav-container="true">
      <label className="search-field"><Sparkles size={22} /><input aria-label="Opisz, czego potrzebujesz" required disabled={pending} value={query} onChange={event => setQuery(event.target.value)} maxLength={500} placeholder="Np. potrzebuję wiertarki na weekend w Gdańsku…" /></label>
      <button className="btn amber" disabled={pending || !query.trim()} type="submit"><Sparkles size={17} /> {pending ? 'Szukam…' : 'Szukaj z AI'}</button>
    </form>
    <div className="ai-summary panel">
      <span className="summary-icon"><Sparkles size={23} /></span>
      <div><h2>Asystent dopasowania</h2><p>Asystent szuka w aktywnych ofertach katalogu i pokazuje szczegóły, które pasują do Twojej potrzeby.</p></div>
    </div>
    <div className="chat-tools" data-nav-key="2" data-nav-container="true">
      <label className="city-field"><span>Kategoria</span><select value={kind} disabled={pending} onChange={event => setKind(event.target.value as Kind | '')}><option value="">Wszystkie</option>{Object.entries(kinds).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Branża</span><select aria-label="Branża" value={specialty} disabled={pending} onChange={event => setSpecialty(event.target.value as Specialty | '')}>
        <option value="">Wszystkie</option>{Object.entries(specialties).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Miejscowość</span><select value={city} disabled={pending} onChange={event => setCity(event.target.value)}><option value="">Wszystkie</option>{cities.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="city-field"><span>Dostępność (demo)</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">Wszystkie</option><option value="today">Dostępni dziś</option><option value="credentials">Z uprawnieniami</option></select></label>
      <label className="city-field"><span>Sortowanie</span><select value={fastest ? 'fastest' : sort} disabled={fastest} onChange={event => setSort(event.target.value)}>
        <option value="">Najbardziej trafne</option><option value="low">Cena rosnąco</option><option value="high">Cena malejąco</option>
        <option value="nearest">Najbliżej (demo)</option><option value="fastest">Najszybszy termin (demo)</option></select></label>
      <label className="check"><input type="checkbox" checked={fastest} onChange={event => setFastest(event.target.checked)} /> Tylko najszybsze terminy demo</label>
      <label className="check"><input type="checkbox" checked={remote} disabled={pending} onChange={event => setRemote(event.target.checked)} /> Tylko online</label>
    </div>
    {turn ? <div className="conversation" aria-live="polite">
      <div className="turn">
        <div className="turn-heading"><h2>Dopasowania</h2><p className="bubble user-bubble">{turn.query}</p></div>
        {turn.error && <p className="error" role="alert">{turn.error}</p>}
        {!turn.error && !turn.result && <p className="empty panel">Szukam w lokalnych ofertach…</p>}
        {turn.result && (matches.length ? <div className="offer-grid">
          {matches.map(({ profile, reason }, offset) => <ProfileCard key={profile.id} profile={profile} reason={reason} navKey={3 + offset} community={community} />)}
        </div> : <p className="empty panel">{turn.result.matches.length ? 'Brak wyników po zastosowaniu filtrów.' : 'W katalogu nie ma pasującej oferty. Możesz doprecyzować potrzebę albo zmienić filtry.'}</p>)}
      </div>
    </div> : <div className="empty panel suggested" data-nav-key="3" data-nav-container="true">
      <h2>Od czego zacząć?</h2><div className="examples">{examples.map(example => <button className="chip" key={example} onClick={() => send(example)}>{example} <ArrowUpRight size={14} /></button>)}</div>
    </div>}
  </main>
}

export function ProfilePage({ profile, notice, community }: { profile: Profile; notice: string; community: Community }) {
  const [reviews, setReviews] = useState<Review[]>([])
  const [issue, setIssue] = useState('')
  const saved = community.workspace.bookmarks.includes(profile.id)
  useEffect(() => {
    let current = true
    api<Review[]>('reviews/' + profile.id).then(result => { if (current) setReviews(result) })
      .catch(error => { if (current) setIssue(error.message) })
    return () => { current = false }
  }, [profile.id])
  const messagePath = '/wiadomosci?profil=' + profile.id
  const login = (path: string) => '/logowanie?dalej=' + encodeURIComponent(path)
  const Icon = categories[profile.kind].icon
  return <main className="wrap subpage">
    <a className="back" href="/szukaj"><ArrowLeft size={17} /> Wróć do wyników</a>
    <section className={'panel profile-hero ' + profile.kind} data-nav-key="1" data-nav-container="true">
      <PersonBadge profile={profile} />
      <div className="profile-identity"><div><h1>{profile.name}</h1>{profile.demo && <span className="pill">Profil demonstracyjny</span>}</div>
        <p>{profile.title}</p><p className="profile-location"><MapPin size={17} /> {profile.city}{profile.remote && ' · online'}</p></div>
      <div className="profile-actions">
        {profile.active && community.user && <button className="btn quiet" aria-pressed={saved} onClick={() => {
          setIssue('')
          void community.change('bookmarks', 'POST', { profile_id: profile.id, saved: !saved }).catch(error => setIssue(error.message))
        }}><Bookmark size={16} /> {saved ? 'Zapisano' : 'Zapisz'}</button>}
        {profile.active && (profile.contact || profile.bookable) && <a className="btn quiet" href={profile.bookable && !community.user ? login(messagePath) : messagePath}>Napisz</a>}
        {profile.active && (profile.contact || profile.bookable || profile.demo && profile.specialty) && <a className="btn quiet" href={'/rezerwuj/' + profile.id}>Zaproponuj termin</a>}
        <HireButton profile={profile} community={community} />
        {profile.owned && <a className="btn quiet" href={'/edytuj-profil/' + profile.id}>Edytuj profil</a>}
      </div>
    </section>
    {notice && <p role="status" className="notice">{notice}</p>}
    {issue && <p className="error" role="alert">{issue}</p>}
    <div className="two-columns">
      <section className="panel content-card">
        <h2>Opis wykonawcy</h2><p className="profile-description">{profile.description}</p>
        {profile.tags.length > 0 && <div className="tag-list">{profile.tags.map(tag => <span className="pill" key={tag}>{tag}</span>)}</div>}
        {profile.signals.length > 0 && <><h3>Warto wiedzieć</h3><ul>{profile.signals.map(signal => <li key={signal}>{signal}</li>)}</ul></>}
      </section>
      <aside className="panel content-card">
        <h2>Warunki i dostępność</h2>
        <dl className="facts"><dt><Icon size={17} /> Kategoria</dt><dd>{kinds[profile.kind]} · {modes[profile.mode]}</dd>
          {profile.specialty && <><dt>Branża</dt><dd>{specialties[profile.specialty]}</dd></>}
          {profile.experience_years !== null && <><dt>Lata doświadczenia</dt><dd>{profile.experience_years}</dd></>}
          {profile.demo_meta?.credential && <><dt>Uprawnienia (demo)</dt><dd>{profile.demo_meta.credential}</dd></>}
          <dt><Clock3 size={17} /> Dostępność</dt><dd>{profile.availability}</dd>
          <dt><MapPin size={17} /> Miejsce</dt><dd>{profile.city}{profile.remote && ' · online'}</dd></dl>
        {!!profile.services.length && <><h2>Cennik usług</h2><dl className="facts">{profile.services.map((service, index) =>
          <div className="service-fact" key={index}><dt>{service.name}</dt><dd>{priceLabel(service.price)}</dd></div>)}</dl></>}
        {!profile.active && <p className="hint">Ta oferta jest ukryta w katalogu.</p>}
        {!profile.contact && <p className="hint">Osoba nie udostępniła publicznego adresu e-mail.</p>}
      </aside>
    </div>
    <section className="panel content-card" data-nav-key="2" data-nav-action="focus-only">
      <h2><Star size={19} /> Opinie po spotkaniach</h2>
      {!reviews.length && <p>Brak opinii dla tej oferty.</p>}
      {reviews.map((review, index) => <article className="booking-row" key={index}><strong>{review.author} · {review.rating}/5</strong>
        {review.comment && <p>{review.comment}</p>}</article>)}
    </section>
  </main>
}
