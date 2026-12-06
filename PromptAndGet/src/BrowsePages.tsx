import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Boxes, Clock3, MapPin, Search, ShoppingBag, Sparkles, Star, Wrench } from 'lucide-react'
import type { FormEvent, RefObject } from 'react'
import { useEffect, useState } from 'react'
import { api, initials, kinds, modes, searchText, specialties } from './catalog'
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
        {profile.demo_price != null && ' · od ' + priceLabel(profile.demo_price)}</p>
      <div className={'card-actions' + (community ? ' paired' : '')}>
        <a className="btn quiet" href={'/profil/' + profile.id} aria-label={'Zobacz profil: ' + profile.title}>Zobacz profil <ArrowUpRight size={16} /></a>
        {community && <HireButton profile={profile} community={community} />}
      </div>
    </article>
  )
}

export function HomePage({ profiles, loading, error, reload, query, setQuery, keyword, setKeyword, category, setCategory, askAI, recommendations, community }: {
  profiles: Profile[]; loading: boolean; error: string; reload: () => void
  query: string; setQuery: (value: string) => void; keyword: string; setKeyword: (value: string) => void
  category: Kind | ''; setCategory: (value: Kind | '') => void; askAI: (value: string) => void; recommendations: { profile: Profile; reason: string }[]; community: Community
}) {
  const visible = profiles.filter(profile => (!category || category === profile.kind) && searchText(
    [profile.title, profile.name, profile.city, profile.description, ...profile.tags, ...profile.signals].join(' ')
  ).includes(searchText(keyword.trim())))
  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'ai') {
      askAI(query.trim())
      return
    }
    setCategory('')
    setKeyword(query)
    document.getElementById('katalog')?.scrollIntoView()
  }

  return <main>
    <section className="hero">
      <div className="wrap hero-compact">
        <div className="hero-copy">
          <span className="pill hero-pill"><Boxes size={15} /> Sąsiedzkie dzielenie się</span>
          <h1>Nie marnuj. Podaj dalej.</h1>
          <p>Opisz, czego potrzebujesz. Asystent AI pomoże Ci znaleźć osoby, które mogą pożyczyć rzecz, coś naprawić albo poświęcić Ci chwilę.</p>
          <form onSubmit={search} role="search" className="search-bar" data-nav-key="1" data-nav-container="true">
            <label className="search-field"><Sparkles size={22} />
              <input aria-label="Opisz, czego potrzebujesz" value={query} onChange={event => setQuery(event.target.value)} maxLength={500} placeholder="Np. naprawa kranu, remont domu albo wiertarka na weekend…" />
            </label>
            <div className="search-actions">
              <button className="btn quiet" type="submit"><Search size={17} /> Szukaj</button>
              <button className="btn amber" type="submit" value="ai"><Sparkles size={17} /> Szukaj z AI</button>
            </div>
          </form>
          <div className="examples"><span>Przykłady zapytań:</span>
            {examples.map(example => <button className="chip" key={example} onClick={() => setQuery(example)}>{example}</button>)}
          </div>
        </div>
      </div>
    </section>
    <section className="wrap categories" aria-labelledby="categories-title">
      <div className="section-head"><div><h2 id="categories-title">Popularne kategorie</h2><p>Przejrzyj rzeczy, umiejętności i czas, którymi dzieli się społeczność.</p></div>
        <a className="text-link" href="/#katalog">Zobacz katalog <ArrowRight size={16} /></a></div>
      <div className="category-grid" data-nav-key="2" data-nav-container="true">
        {Object.entries(categories).map(([id, { icon: Icon, description }]) => <button key={id} type="button" className="panel category-card" aria-pressed={category === id}
          onClick={() => { setCategory(id as Kind); setKeyword(''); document.getElementById('katalog')?.scrollIntoView() }}>
          <span className="category-icon"><Icon size={23} /></span><span className="count">{profiles.filter(profile => profile.kind === id).length}</span>
          <strong>{kinds[id as Kind]}</strong><span>{description}</span>
        </button>)}
      </div>
    </section>
    <section className="wrap trades-section" aria-label="Branże usługowe" data-nav-key="6" data-nav-container="true">
      <div className="section-head"><div><h2>Branże usługowe</h2><p>Wybierz branżę, żeby przejść do dopasowań.</p></div></div>
      <div className="trade-grid">{Object.entries(specialties).map(([id, name]) =>
        <a href={'/szukaj?cat=' + id} className="panel text-link trade-card" key={id}><Wrench size={17} /> {name}</a>)}</div>
    </section>
    {recommendations.length > 0 && <section className="wrap trades-section" data-nav-key="7" data-nav-container="true">
      <div className="section-head"><div><h2>Polecani z ostatniego wyszukiwania</h2></div></div>
      <div className="offer-grid">{recommendations.map(({ profile, reason }) =>
        <ProfileCard key={profile.id} profile={profile} reason={reason} community={community} />)}</div>
    </section>}
    <section className="wrap market-banner panel" data-nav-key="3" data-nav-container="true">
      <span className="category-icon"><ShoppingBag size={21} /></span><div><h2>Rzeczy z drugiej ręki</h2><p>Przejrzyj używany sprzęt i daj mu drugie życie.</p></div>
      <div className="form-actions"><a className="btn quiet" href="/uzywane">Zobacz przedmioty</a><a className="btn primary" href="/noter-ai">Sprawdź listę <ArrowRight size={17} /></a></div>
    </section>
    <section className="wrap catalogue" id="katalog" aria-labelledby="catalog-title">
      <div className="section-head"><div><h2 id="catalog-title">Oferty społeczności</h2><p>Otwórz profil, aby zobaczyć szczegóły i dostępność.</p></div>
        <label className="catalog-search"><Search size={18} /><input aria-label="Szukaj w katalogu bez AI" value={keyword} onChange={event => setKeyword(event.target.value)} placeholder="Szukaj w katalogu" /></label>
      </div>
      <div className="category-bar" aria-label="Filtry katalogu" data-nav-key="4" data-nav-container="true">
        <button className="chip" aria-pressed={category === ''} onClick={() => setCategory('')}>Wszystkie</button>
        {Object.entries(kinds).map(([id, label]) => <button className="chip" key={id} aria-pressed={category === id} onClick={() => setCategory(id as Kind)}>{label}</button>)}
      </div>
      {loading && <p role="status">Wczytuję katalog…</p>}
      {error && <p className="error" role="alert">{error} <button className="btn quiet" onClick={reload}>Odśwież katalog</button></p>}
      {!loading && !error && (visible.length ? <div className="offer-grid" data-nav-key="5" data-nav-container="true">
        {visible.map(profile => <ProfileCard key={profile.id} profile={profile} />)}
      </div> : <p role="status" className="empty panel">Brak ofert dla tych filtrów.</p>)}
    </section>
  </main>
}

export function SearchPage({ profiles, query, setQuery, city, setCity, remote, setRemote, kind, setKind, specialty, setSpecialty, turns, pending, send, reset, conversation, community }: {
  profiles: Profile[]; query: string; setQuery: (value: string) => void; city: string; setCity: (value: string) => void
  remote: boolean; setRemote: (value: boolean) => void; kind: Kind | ''; setKind: (value: Kind | '') => void; specialty: Specialty | ''; setSpecialty: (value: Specialty | '') => void; community: Community; turns: Turn[]; pending: boolean
  send: (value: string) => void; reset: () => void; conversation: RefObject<HTMLDivElement | null>
}) {
  const cities = [...new Set(profiles.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const results = turns.map(turn => turn.result?.matches.flatMap(match => {
    const profile = profiles.find(item => item.id === match.id)
    return profile ? [{ profile, reason: match.reason }] : []
  }) || [])
  return <main className="wrap search-page subpage">
    <div className="page-heading"><h1>Wyszukiwanie z AI</h1><p>Opisz, czego potrzebujesz, albo doprecyzuj poprzednie pytanie.</p></div>
    <form onSubmit={event => { event.preventDefault(); send(query) }} role="search" className="search-bar ai-search" data-nav-key="1" data-nav-container="true">
      <label className="search-field"><Sparkles size={22} /><input aria-label="Opisz, czego potrzebujesz" required disabled={pending} value={query} onChange={event => setQuery(event.target.value)} maxLength={500} placeholder="Np. potrzebuję wiertarki na weekend w Gdańsku…" /></label>
      <button className="btn amber" disabled={pending || !query.trim()} type="submit"><Sparkles size={17} /> {pending ? 'Szukam…' : 'Szukaj z AI'}</button>
    </form>
    <div className="ai-summary panel">
      <span className="summary-icon"><Sparkles size={23} /></span>
      <div><h2>Asystent dopasowania</h2><p>Asystent szuka w aktywnych ofertach katalogu i pokazuje szczegóły, które pasują do Twojej potrzeby.</p></div>
      {turns.length > 0 && <button className="btn quiet" disabled={pending} onClick={reset}>Nowa rozmowa</button>}
    </div>
    <div className="chat-tools" data-nav-key="2" data-nav-container="true">
      <label className="city-field"><span>Kategoria</span><select value={kind} disabled={pending} onChange={event => setKind(event.target.value as Kind | '')}><option value="">Wszystkie</option>{Object.entries(kinds).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Branża</span><select aria-label="Branża" value={specialty} disabled={pending} onChange={event => setSpecialty(event.target.value as Specialty | '')}>
        <option value="">Wszystkie</option>{Object.entries(specialties).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Miejscowość</span><select value={city} disabled={pending} onChange={event => setCity(event.target.value)}><option value="">Wszystkie</option>{cities.map(item => <option key={item}>{item}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={remote} disabled={pending} onChange={event => setRemote(event.target.checked)} /> Tylko online</label>
    </div>
    {turns.length > 0 ? <div ref={conversation} className="conversation" role="log" aria-live="polite" aria-label="Rozmowa">
      {turns.map((turn, index) => {
        const matches = results[index]
        const firstKey = 3 + results.slice(0, index).reduce((sum, items) => sum + items.length, 0)
        return <div className="turn" key={index}>
          <div className="turn-heading"><h2>Dopasowania</h2><p className="bubble user-bubble">{turn.query}</p></div>
          {turn.error && <p className="error" role="alert">{turn.error}</p>}
          {!turn.error && !turn.result && <p className="empty panel">Szukam w lokalnych ofertach…</p>}
          {turn.result && (matches?.length ? <div className="offer-grid">
            {matches.map(({ profile, reason }, offset) => <ProfileCard key={profile.id} profile={profile} reason={reason} navKey={firstKey + offset} community={community} />)}
          </div> : <p className="empty panel">W katalogu nie ma pasującej oferty. Możesz doprecyzować potrzebę albo zmienić filtry.</p>)}
        </div>
      })}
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
    <a className="back" href="/#katalog"><ArrowLeft size={17} /> Wróć do katalogu</a>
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
        <h2>O ofercie</h2><p className="profile-description">{profile.description}</p>
        {profile.tags.length > 0 && <div className="tag-list">{profile.tags.map(tag => <span className="pill" key={tag}>{tag}</span>)}</div>}
        {profile.signals.length > 0 && <><h3>Warto wiedzieć</h3><ul>{profile.signals.map(signal => <li key={signal}>{signal}</li>)}</ul></>}
      </section>
      <aside className="panel content-card">
        <h2>Warunki i dostępność</h2>
        <dl className="facts"><dt><Icon size={17} /> Kategoria</dt><dd>{kinds[profile.kind]} · {modes[profile.mode]}</dd>
          {profile.specialty && <><dt>Branża</dt><dd>{specialties[profile.specialty]}</dd></>}
          {profile.demo_price != null && <><dt>Cena demonstracyjna</dt><dd>od {priceLabel(profile.demo_price)}</dd></>}
          <dt><Clock3 size={17} /> Dostępność</dt><dd>{profile.availability}</dd>
          <dt><MapPin size={17} /> Miejsce</dt><dd>{profile.city}{profile.remote && ' · online'}</dd></dl>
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
