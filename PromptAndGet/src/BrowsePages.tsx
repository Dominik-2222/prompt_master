import { AppLink } from './app-links'
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Boxes, Clock3, Droplets, KeyRound, MapPin, PaintRoller, Sparkles, Star, WashingMachine, Wrench, Zap } from 'lucide-react'
import type { FormEvent } from 'react'
import { useEffect, useRef, useState } from 'react'
import { MobileResultDeck } from './mobile/MobileSearchRobot'
import { api, transactions, priceUnits, initials, kinds, modes, specialties } from './catalog'
import type { ChatResult, SearchFilters, Match, Kind, Profile, Specialty } from './catalog'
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

export function ProfileCard({ profile, reason, navKey, community, detailHref }: { profile: Profile; reason?: string; navKey?: number; community?: Community; detailHref?: string }) {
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
      <div className={'card-actions' + (community ? ' paired' : '')}>
        <AppLink className="btn quiet" href={detailHref || '/fachowiec/' + profile.id} aria-label={'Zobacz profil: ' + profile.title}>Zobacz profil <ArrowUpRight size={16} /></AppLink>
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
      <div className="section-head"><h2>Kategorie</h2><AppLink className="text-link" href="/szukaj">Wszystkie <ArrowRight size={17} /></AppLink></div>
      <div className="trade-grid">{Object.entries(specialties).map(([id, name], index) => {
        const Icon = tradeIcons[id as Specialty]
        return <AppLink href={'/szukaj?cat=' + id} className="panel text-link trade-card" key={id} data-nav-key={index + 2}><Icon size={20} /> {name}</AppLink>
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

export function SearchPage({ profiles, query, setQuery, city, setCity, remote, setRemote, kind, setKind, specialty, setSpecialty, hybrid, filters, setFilters, turn, pending, send, community, mobile = false, selectedMatch = '', selectMatch }: {
  profiles: Profile[]; query: string; setQuery: (value: string) => void; city: string; setCity: (value: string) => void
  remote: boolean; setRemote: (value: boolean) => void; kind: Kind | ''; setKind: (value: Kind | '') => void; specialty: Specialty | ''; setSpecialty: (value: Specialty | '') => void; community: Community; turn: Turn | null; pending: boolean
  hybrid: boolean; filters: SearchFilters; setFilters: (value: SearchFilters) => void; send: (value: string) => void
  mobile?: boolean; selectedMatch?: string; selectMatch?: (value: string) => void
}) {
  const [sort, setSort] = useState('')
  const minPrice = (profile: Profile) => profile.services.length ? Math.min(...profile.services.map(service => service.price)) : null
  const cities = [...new Set(profiles.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const requirements = turn?.result?.requirements
  const matches = turn?.result?.matches.flatMap(match => {
    const profile = profiles.find(item => item.id === match.id && match.source !== 'market')
    if (!profile && match.source !== 'market') return []
    return [{ profile, match }]
  }).sort((a, b) => {
    if (sort === 'nearest') return (a.match.distance_km ?? Infinity) - (b.match.distance_km ?? Infinity)
    if (sort === 'low' || sort === 'high') {
      const left = a.match.price ?? (a.profile ? minPrice(a.profile) : null)
      const right = b.match.price ?? (b.profile ? minPrice(b.profile) : null)
      if (left === null || right === null) return left === right ? 0 : left === null ? 1 : -1
      return (sort === 'low' ? 1 : -1) * (left - right)
    }
    return 0
  }) || []
  const [plan, setPlan] = useState<{ query: string; steps?: { need: string; matches: Match[] }[]; status: string } | null>(null)
  async function planRequest() {
    if (!turn) return
    const question = turn.query
    setPlan({ query: question, status: 'Przygotowuję listę potrzeb…' })
    try {
      const result = await api<{ steps: { need: string; matches: Match[] }[] }>('solution', 'POST',
        {query: question, city, remote, kind, specialty, ...filters})
      setPlan({ query: question, steps: result.steps, status: result.steps.length ? '' : 'Brak konkretnych etapów dla tego opisu.' })
    } catch (issue) { setPlan({ query: question, status: (issue as Error).message }) }
  }
  const [explanations, setExplanations] = useState<Record<string, string>>({})
  async function explain(match: Match) {
    if (!turn) return
    const key = turn.query + ':' + match.source + ':' + match.id
    setExplanations(current => ({ ...current, [key]: 'Przygotowuję uzasadnienie…' }))
    try {
      const result = await api<{reason: string}>('explain', 'POST', { query: turn.query, source: match.source, id: match.id,
        city, remote, kind, specialty, ...filters })
      setExplanations(current => ({ ...current, [key]: result.reason }))
    } catch (error) { setExplanations(current => ({ ...current, [key]: (error as Error).message })) }
  }
  const resultRef = useRef<HTMLDivElement>(null)
  const result = turn?.result
  useEffect(() => {
    if (!mobile || !result?.matches.length) return
    const frame = requestAnimationFrame(() => {
      const area = resultRef.current
      const target = area?.querySelector('.mobile-presenter') || area
      target?.scrollIntoView({ block: 'start' })
      const heading = target?.querySelector('h2')
      if (heading) {
        heading.tabIndex = -1
        heading.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [mobile, result])
  const matchKey = (match: Match) => (match.source || 'profile') + ':' + match.id
  const selectionIndex = Math.max(0, matches.findIndex(({ match }) => matchKey(match) === selectedMatch))
  const searchControls = <div className="chat-tools" data-nav-key={mobile ? undefined : "2"} data-nav-container={mobile ? undefined : "true"}>
      <label className="city-field"><span>Kategoria</span><select value={kind} disabled={pending} onChange={event => setKind(event.target.value as Kind | '')}><option value="">Wszystkie</option>{Object.entries(kinds).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Branża</span><select aria-label="Branża" value={specialty} disabled={pending} onChange={event => setSpecialty(event.target.value as Specialty | '')}>
        <option value="">Wszystkie</option>{Object.entries(specialties).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
      <label className="city-field"><span>Miejscowość</span><select value={city} disabled={pending} onChange={event => setCity(event.target.value)}><option value="">Wszystkie</option>{cities.map(item => <option key={item}>{item}</option>)}</select></label>
      {hybrid && <>
      <label className="city-field"><span>Typ ogłoszenia</span><select value={filters.direction || ''} onChange={event =>
        setFilters({ ...filters, direction: event.target.value })}>
        <option value="">Z treści pytania</option><option value="offer">Oferty</option><option value="request">Zlecenia i potrzeby</option>
      </select></label>
      <label className="city-field"><span>Forma współpracy</span><select value={filters.mode} onChange={event => setFilters({ ...filters, mode: event.target.value })}>
        <option value="">Z treści pytania</option>{Object.entries(transactions).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label className="city-field"><span>Budżet (zł)</span><input type="number" min="0" max="1000000" step="0.01"
        value={filters.max_price === null ? '' : filters.max_price / 100} onChange={event =>
          setFilters({ ...filters, max_price: event.target.value ? Math.round(Number(event.target.value) * 100) : null })} /></label>
      <label className="city-field"><span>Promień (km)</span><input type="number" min="0" max="1000"
        value={filters.max_km ?? ''} onChange={event => setFilters({ ...filters, max_km: event.target.value ? Number(event.target.value) : null })} /></label>
      </>}
      <label className="city-field"><span>Sortowanie</span><select value={sort} onChange={event => setSort(event.target.value)}>
        <option value="">Najbardziej trafne</option><option value="low">Cena rosnąco</option><option value="high">Cena malejąco</option>
        {hybrid && <option value="nearest">Najbliżej</option>}</select></label>
      <label className="check"><input type="checkbox" checked={remote} disabled={pending} onChange={event => setRemote(event.target.checked)} /> Tylko online</label>
    </div>
  function renderMatch({ profile, match }: typeof matches[number], offset: number) {
    const key = (turn?.query || '') + ':' + match.source + ':' + match.id
    return <div key={key}>
      {profile ? <ProfileCard profile={profile} reason={match.reason} navKey={3 + offset} community={community} /> :
        <article className="offer panel" data-nav-key={3 + offset} data-nav-container="true">
          <h3>{match.title}</h3><p>{match.city} · Używane</p><p>{match.reason}</p>
          <AppLink className="btn quiet" href={'/uzywane/' + match.id}>Zobacz przedmiot <ArrowUpRight size={16} /></AppLink>
        </article>}
      {match.source && <div className="form-actions result-facts">
        {match.transaction && <span className="pill">{transactions[match.transaction]}</span>}
        {match.price != null && (!mobile || !profile?.services.length) && <span>{profile?.kind === 'skill' && profile.services.length ? 'od ' : ''}{priceLabel(match.price)} {priceUnits[match.price_unit || ''] || ''}</span>}
        {match.distance_km != null && <span>ok. {Intl.NumberFormat('pl').format(match.distance_km)} km</span>}
        {!mobile && match.score != null && <span title="Wynik fuzji rankingów, im wyższy tym trafniejsze dopasowanie">Trafność {Intl.NumberFormat('pl').format(match.score)}</span>}
        <button type="button" className="text-button" onClick={() => void explain(match)}>Rozwiń uzasadnienie</button>
      </div>}
      {explanations[key] && <p role="status" className="hint">{explanations[key]}</p>}
    </div>
  }
  return <main className={'wrap search-page subpage' + (mobile ? ' mobile-search' : '')}>
    {!mobile && <div className="page-heading"><h1>Wyszukiwanie z AI</h1><p>Opisz, czego potrzebujesz, i wybierz filtry wyszukiwania.</p></div>}
    <form onSubmit={event => { event.preventDefault(); send(query) }} role="search" className="search-bar ai-search" data-nav-key="1" data-nav-container="true">
      <label className="search-field"><Sparkles size={22} /><input id={mobile ? 'mobile-search-query' : undefined} aria-label="Opisz, czego potrzebujesz" required value={query} onChange={event => setQuery(event.target.value)} maxLength={500} placeholder="Np. potrzebuję wiertarki na weekend w Gdańsku…" /></label>
      <button className="btn amber" disabled={!query.trim()} type="submit"><Sparkles size={17} /> {pending ? 'Ponów wyszukiwanie' : mobile ? 'Wyślij do robota' : 'Szukaj z AI'}</button>
    </form>
    {!mobile && <div className="ai-summary panel">
      <span className="summary-icon"><Sparkles size={23} /></span>
      <div><h2>Asystent dopasowania</h2><p>Asystent szuka w aktywnych ofertach katalogu i pokazuje szczegóły, które pasują do Twojej potrzeby.</p></div>
    </div>}
    {mobile ? <details className="mobile-search-filters" data-nav-key="2" data-nav-container="true">
      <summary>Filtry i sortowanie</summary>
      {searchControls}
      <button type="button" className="btn quiet" disabled={!query.trim()} onClick={() => send(query)}>Zastosuj i szukaj</button>
    </details> : searchControls}
    {pending && !mobile && <p role="status" className="hint">Szukam w lokalnych ofertach…</p>}
    {requirements && <section className="panel content-card" aria-label="Rozpoznane wymagania">
      <h2>Rozpoznane wymagania</h2>
      <div className="form-actions">
        {[requirements.city, requirements.mode && transactions[requirements.mode],
          requirements.max_price === null ? '' : 'Do ' + priceLabel(requirements.max_price),
          requirements.max_km === null ? '' : 'Do ' + requirements.max_km + ' km',
          requirements.date ? [requirements.date, requirements.time].filter(Boolean).join(' · ') : requirements.weekend ? 'Weekend' : '',
          requirements.direction === 'request' ? 'Zlecenia i potrzeby' : '', requirements.remote ? 'Online' : '', ...requirements.technical].filter(Boolean)
          .map(label => <span className="pill" key={label}>{label}</span>)}
      </div>
      {requirements.issue && <p role="status">{requirements.issue}</p>}
      {requirements.path === 'deep' && <>
        <button type="button" className="btn quiet" onClick={() => void planRequest()}>Rozpisz etapy</button>
        {plan?.query === turn?.query && plan && <>
          {plan.status && <p role="status">{plan.status}</p>}
          {plan.steps && <ol>{plan.steps.map(step => <li key={step.need}>
            <strong>{step.need}</strong>
            {step.matches.length ? <ul>{step.matches.map(match => <li key={match.source + ':' + match.id}>
              <AppLink className="text-link" href={(match.source === 'market' ? '/uzywane/' : '/fachowiec/') + match.id}>{match.title}</AppLink>
            </li>)}</ul> : <p>Brak pasującej oferty dla tego etapu.</p>}
          </li>)}</ol>}
        </>}
      </>}
    </section>}
    {turn ? <div ref={resultRef} className="conversation" aria-live={mobile ? undefined : "polite"}>
      <div className="turn">
        {!mobile && <div className="turn-heading"><h2>Dopasowania</h2><p className="bubble user-bubble">{turn.query}</p></div>}
        {turn.error && <p className="error" role="alert">{turn.error}</p>}
        {turn.result && (matches.length ? (mobile ? <MobileResultDeck index={selectionIndex} count={matches.length}
          onChoose={index => selectMatch?.(matchKey(matches[index].match))}>
          {renderMatch(matches[selectionIndex], 0)}
        </MobileResultDeck> : <div className="offer-grid">{matches.map(renderMatch)}</div>) : <p className="empty panel">{turn.result.matches.length ? 'Brak wyników po zastosowaniu filtrów.' : 'W katalogu nie ma pasującej oferty. Możesz doprecyzować potrzebę albo zmienić filtry.'}</p>)}
      </div>
    </div> : <div className="empty panel suggested" data-nav-key="3" data-nav-container="true">
      <h2>Od czego zacząć?</h2><div className="examples">{examples.map(example => <button className="chip" key={example} onClick={() => send(example)}>{example} <ArrowUpRight size={14} /></button>)}</div>
      {mobile && <div className="examples mobile-search-specialties">{Object.entries(specialties).map(([id, name]) =>
        <AppLink className="chip" href={'/szukaj?cat=' + id} key={id}>{name}</AppLink>
      )}</div>}
    </div>}
  </main>
}

export function ProfilePage({ profile, notice, community, backHref }: { profile: Profile; notice: string; community: Community; backHref?: string }) {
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
    <AppLink className="back" href={backHref || "/szukaj"}><ArrowLeft size={17} /> {backHref === '/profil' ? 'Wróć do moich ofert' : backHref ? 'Wróć do katalogu' : 'Wróć do wyników'}</AppLink>
    <section className={'panel profile-hero ' + profile.kind} data-nav-key="1" data-nav-container="true">
      <PersonBadge profile={profile} />
      <div className="profile-identity"><div><h1>{profile.name}</h1></div>
        <p>{profile.title}</p><p className="profile-location"><MapPin size={17} /> {profile.city}{profile.remote && ' · online'}</p></div>
      <div className="profile-actions">
        {profile.active && community.user && <button className="btn quiet" aria-pressed={saved} onClick={() => {
          setIssue('')
          void community.change('bookmarks', 'POST', { profile_id: profile.id, saved: !saved }).catch(error => setIssue(error.message))
        }}><Bookmark size={16} /> {saved ? 'Zapisano' : 'Zapisz'}</button>}
        {!profile.owned && profile.active && (profile.contact || profile.messageable) && <AppLink className="btn quiet" href={profile.messageable && !community.user ? login(messagePath) : messagePath}>Napisz</AppLink>}
        {!profile.owned && profile.active && profile.direction !== 'request' && (profile.demo && profile.specialty || !profile.bookable && profile.contact) && <AppLink className="btn quiet" href={'/rezerwuj/' + profile.id}>{profile.demo ? 'Wybierz termin' : 'Zaproponuj termin'}</AppLink>}
        <HireButton profile={profile} community={community} />
        {profile.owned && <AppLink className="btn quiet" href={'/edytuj-profil/' + profile.id}>Edytuj profil</AppLink>}
      </div>
    </section>
    {notice && <p role="status" className="notice">{notice}</p>}
    {issue && <p className="error" role="alert">{issue}</p>}
    <div className="two-columns">
      <section className="panel content-card">
        <h2>{profile.direction === 'request' ? 'Opis zlecenia' : 'Opis oferty'}</h2><p className="profile-description">{profile.description}</p>
        {profile.tags.length > 0 && <div className="tag-list">{profile.tags.map(tag => <span className="pill" key={tag}>{tag}</span>)}</div>}
        {profile.signals.length > 0 && <><h3>Warto wiedzieć</h3><ul>{profile.signals.map(signal => <li key={signal}>{signal}</li>)}</ul></>}
      </section>
      <aside className="panel content-card">
        <h2>Warunki i dostępność</h2>
        <dl className="facts"><dt><Icon size={17} /> Kategoria</dt><dd>{kinds[profile.kind]} · {modes[profile.mode]}</dd>
          {profile.direction === 'request' && <><dt>Rodzaj</dt><dd>Zlecenie lub potrzeba</dd></>}
          {profile.listing_price != null && <><dt>{profile.direction === 'request' ? 'Budżet' : 'Cena'}</dt>
            <dd>{priceLabel(profile.listing_price)} {priceUnits[profile.price_unit || '']}</dd></>}
          {profile.specialty && <><dt>Branża</dt><dd>{specialties[profile.specialty]}</dd></>}
          {profile.experience_years !== null && <><dt>Lata doświadczenia</dt><dd>{profile.experience_years}</dd></>}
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
