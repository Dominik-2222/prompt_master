import { useEffect, useRef, useState } from 'react'
import type { FormEvent, MouseEvent } from 'react'
import { api, initials, kinds, modes, searchText } from './catalog'
import type { ChatResult, Kind, Profile } from './catalog'
import { ProfileEditor } from './ProfileEditor'
import './App.css'

const examples = [
  'Szukam wiertarki na weekend w Gdańsku',
  'Kto pomoże mi z hamulcami w rowerze?',
  'Chcę poćwiczyć angielski online',
]
const symbols = { thing: '↔', skill: '✳', time: '◷' }
type Turn = { query: string; result?: ChatResult; error?: string }
type Page = { view: 'home' } | { view: 'profile'; profile: Profile } | { view: 'edit'; profile?: Profile }

function ProfileCard({ profile, reason, open }: { profile: Profile; reason?: string; open: () => void }) {
  return (
    <article className={'offer ' + profile.kind}>
      <div className="offer-top">
        <span className="offer-kind"><span aria-hidden="true">{symbols[profile.kind]}</span> {kinds[profile.kind]}</span>
        <span className="pill">{modes[profile.mode]}</span>
      </div>
      <h3>{profile.title}</h3>
      <p className="offer-description">{reason || profile.description}</p>
      <div className="person">
        <span className="avatar" aria-hidden="true">{initials(profile.name)}</span>
        <div><strong>{profile.name}</strong><span>{profile.city}{profile.remote && ' · online'}</span></div>
      </div>
      <button className="offer-link" onClick={open} aria-label={'Zobacz profil: ' + profile.title}>Zobacz profil <span aria-hidden="true">↗</span></button>
    </article>
  )
}

export default function App() {
  const [page, setPage] = useState<Page>({ view: 'home' })
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [keyword, setKeyword] = useState('')
  const [city, setCity] = useState('')
  const [remote, setRemote] = useState(false)
  const [category, setCategory] = useState<Kind | ''>('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const chatInput = useRef<HTMLTextAreaElement>(null)
  const conversation = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let current = true
    api<Profile[]>('profiles').then(items => {
      if (current) { setProfiles(items); setLoadError('') }
    }).catch(error => {
      if (current) setLoadError(error.message)
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [reload])

  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight
  }, [turns])

  const navigate = (next: Page, message = '') => {
    setNotice(message)
    setPage(next)
    window.scrollTo({ top: 0 })
  }
  const active = profiles.filter(profile => profile.active)
  const cities = [...new Set(active.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const visible = active.filter(profile => (
    (!category || category === profile.kind) &&
    searchText([profile.title, profile.name, profile.city, profile.description, ...profile.tags, ...profile.signals]
      .join(' ')).includes(searchText(keyword.trim()))
  ))
  const myProfiles = profiles.filter(profile => !profile.demo)

  async function send(text: string) {
    const message = text.trim()
    if (!message || pending) return
    const history = turns.filter(turn => turn.result).slice(-3).map(turn => turn.query)
    setQuery('')
    setPending(true)
    setTurns(current => [...current, { query: message }])
    try {
      const result = await api<ChatResult>('chat', 'POST', { query: message, city, remote, history })
      setTurns(current => [...current.slice(0, -1), { query: message, result }])
    } catch (issue) {
      setTurns(current => [...current.slice(0, -1), { query: message, error: (issue as Error).message }])
      setQuery(message)
    } finally {
      setPending(false)
    }
  }

  function navigateToSection(event: MouseEvent<HTMLAnchorElement>) {
    if (page.view === 'home') return
    event.preventDefault()
    const section = event.currentTarget.hash
    navigate({ view: 'home' })
    requestAnimationFrame(() => {
      window.history.pushState(null, '', section)
      document.getElementById(section.slice(1))?.scrollIntoView()
    })
  }

  function submitChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void send(query)
  }

  function saved(profile: Profile) {
    setProfiles(current => [profile, ...current.filter(item => item.id !== profile.id)])
    navigate({ view: 'profile', profile }, 'Profil został zapisany.')
  }

  return (
    <>
      <header className="site-header">
        <div className="wrap header-inner">
          <button className="brand" onClick={() => navigate({ view: 'home' })}><span aria-hidden="true">↻</span>PromptAndGet<span className="brand-dot">.</span></button>
          <nav aria-label="Nawigacja główna">
            <a href="#szukaj" onClick={navigateToSection}>Dopasuj z AI</a>
            <a href="#katalog" onClick={navigateToSection}>Katalog ofert</a>
          </nav>
          <button className="btn primary" onClick={() => navigate({ view: 'edit' })}><span aria-hidden="true">＋</span> Dodaj ofertę</button>
        </div>
      </header>

      {page.view === 'home' && <main>
        <section className="hero wrap" aria-labelledby="main-title">
          <div className="hero-copy">
            <p className="eyebrow"><span aria-hidden="true">●</span> Sąsiedzkie dzielenie się</p>
            <h1 id="main-title">Nie marnuj.<br /><em>Podaj dalej.</em></h1>
            <p>Pożycz rzecz, napraw to, co już masz, albo wymień się umiejętnościami. Znajdź osobę, która może Ci pomóc.</p>
            <div className="hero-actions">
              <a className="btn primary" href="#szukaj" onClick={() => chatInput.current?.focus({ preventScroll: true })}>Znajdź pomoc <span aria-hidden="true">↘</span></a>
              <a className="text-link" href="#katalog">Przejrzyj oferty <span aria-hidden="true">→</span></a>
            </div>
          </div>
          <figure className="hero-photo">
            <img src="/podaj-dalej.jpg" width="1320" height="880" alt="Dwie osoby przekazują sobie skrzynkę z narzędziami przy stole warsztatowym." fetchPriority="high" />
          </figure>
        </section>

        <section className="wrap chat-section" id="szukaj" aria-labelledby="chat-title">
          <div className="panel chat">
            <div className="chat-heading">
              <span className="chat-icon" aria-hidden="true">✦</span>
              <div><h2 id="chat-title">Czego potrzebujesz?</h2><p>Opisz sytuację własnymi słowami. Asystent poszuka osób w lokalnym katalogu.</p></div>
              {turns.length > 0 && <button className="reset" type="button" disabled={pending} onClick={() => { setTurns([]); setQuery(''); chatInput.current?.focus() }}>Nowa rozmowa</button>}
            </div>
            {turns.length > 0 && <div className="conversation" ref={conversation} role="log" aria-live="polite" aria-label="Rozmowa">
              {turns.map((turn, index) => {
                const matches = turn.result?.matches.flatMap(match => {
                  const profile = active.find(item => item.id === match.id)
                  return profile ? [{ profile, reason: match.reason }] : []
                })
                return <div className="turn" key={index}>
                  <p className="bubble user-bubble">{turn.query}</p>
                  {turn.error && <p className="error" role="alert">{turn.error}</p>}
                  {!turn.error && !turn.result && <p className="bubble thinking">Szukam w lokalnych ofertach…</p>}
                  {turn.result && (matches?.length ? <>
                    <p className="bubble assistant-bubble">Znalazłem pasujące oferty. Na kartach zobaczysz, co łączy je z Twoją prośbą.</p>
                    <div className="results">
                      {matches.map(({ profile, reason }) => <ProfileCard key={profile.id} profile={profile} reason={reason} open={() => navigate({ view: 'profile', profile })} />)}
                    </div>
                  </> : <p className="bubble assistant-bubble">W katalogu nie ma pasującej oferty. Możesz doprecyzować, czego potrzebujesz, albo zmienić filtry.</p>)}
                </div>
              })}
            </div>}
            <form onSubmit={submitChat}>
              <div className="composer">
                <textarea ref={chatInput} disabled={pending} aria-label="Opisz, czego potrzebujesz" rows={2} maxLength={500} required value={query} onChange={event => setQuery(event.target.value)} placeholder="Np. potrzebuję pożyczyć wiertarkę na weekend w Gdańsku…" />
                <button className="btn primary" disabled={pending || !query.trim()} type="submit">{pending ? 'Szukam…' : 'Szukaj z AI'} <span aria-hidden="true">↗</span></button>
              </div>
              <div className="chat-tools">
                <label className="city-field"><span>Miejscowość</span><select value={city} onChange={event => setCity(event.target.value)}><option value="">Wszystkie</option>{cities.map(item => <option key={item}>{item}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={remote} onChange={event => setRemote(event.target.checked)} /> Tylko online</label>
              </div>
            </form>
            {!turns.length && <div className="examples">{examples.map(example => <button key={example} disabled={pending} onClick={() => void send(example)}>{example} <span aria-hidden="true">↗</span></button>)}</div>}
          </div>
        </section>

        <section className="wrap catalogue" id="katalog" aria-labelledby="catalog-title">
          <div className="section-head">
            <div><p className="eyebrow"><span aria-hidden="true">●</span> Katalog społeczności</p><h2 id="catalog-title">Co możesz znaleźć?</h2></div>
            <label className="catalog-search"><span aria-hidden="true">⌕</span><input aria-label="Szukaj w katalogu bez AI" value={keyword} onChange={event => setKeyword(event.target.value)} placeholder="Szukaj w katalogu" /></label>
          </div>
          <div className="category-bar" aria-label="Filtry katalogu">
            <button aria-pressed={category === ''} onClick={() => setCategory('')}>Wszystkie</button>
            {Object.entries(kinds).map(([kind, label]) => <button key={kind} aria-pressed={category === kind} onClick={() => setCategory(kind as Kind)}><span aria-hidden="true">{symbols[kind as Kind]}</span> {label}</button>)}
          </div>
          {loading && <p role="status">Wczytuję katalog…</p>}
          {loadError && <p className="error" role="alert">{loadError} <button className="btn quiet" onClick={() => { setLoading(true); setReload(current => current + 1) }}>Odśwież katalog</button></p>}
          {!loading && !loadError && (visible.length ? <div className="offer-grid">
            {visible.map(profile => <ProfileCard key={profile.id} profile={profile} open={() => navigate({ view: 'profile', profile })} />)}
          </div> : <p role="status" className="empty panel">Brak ofert dla tych filtrów.</p>)}
          {myProfiles.length > 0 && <div className="my-profiles">
            <h3>Twoje oferty w tej bazie</h3>
            {myProfiles.map(profile => <button className="btn quiet" key={profile.id} onClick={() => navigate({ view: 'profile', profile })}>{profile.title}{!profile.active && ' · ukryta'}</button>)}
          </div>}
        </section>
      </main>}

      {page.view === 'profile' && <main className="wrap subpage">
        <button className="back" onClick={() => navigate({ view: 'home' })}>← Wróć do katalogu i rozmowy</button>
        <div className={'panel profile-page ' + page.profile.kind}>
          <div className="offer-top"><span className="offer-kind">{symbols[page.profile.kind]} {kinds[page.profile.kind]}</span><span className="pill">{modes[page.profile.mode]}</span></div>
          <h1>{page.profile.title}</h1>
          <div className="person"><span className="avatar" aria-hidden="true">{initials(page.profile.name)}</span><div><strong>{page.profile.name}</strong><span>{page.profile.city}{page.profile.remote && ' · online'}</span></div></div>
          <p className="profile-description">{page.profile.description}</p>
          <dl><dt>Dostępność</dt><dd>{page.profile.availability}</dd>
            {page.profile.signals.length > 0 && <><dt>Szczegóły</dt><dd>{page.profile.signals.join(' · ')}</dd></>}
          </dl>
          {page.profile.tags.length > 0 && <div className="tag-list">{page.profile.tags.map(tag => <span className="pill" key={tag}>{tag}</span>)}</div>}
          <div className="form-actions">
            {page.profile.contact && <a className="btn primary" href={`mailto:${page.profile.contact}?subject=${encodeURIComponent('PromptAndGet · ' + page.profile.title)}`}>Napisz e-mail ↗</a>}
            {!page.profile.demo && <button className="btn quiet" onClick={() => navigate({ view: 'edit', profile: page.profile })}>Edytuj profil</button>}
          </div>
          {page.profile.demo && <p className="hint">Profil demonstracyjny z fikcyjnymi danymi.</p>}
          {!page.profile.demo && !page.profile.contact && <p className="hint">Użytkownik nie udostępnił adresu e-mail.</p>}
          {!page.profile.active && <p className="hint">Ta oferta jest ukryta w katalogu.</p>}
          {notice && <p role="status" className="notice">{notice}</p>}
        </div>
      </main>}

      {page.view === 'edit' && <ProfileEditor profile={page.profile} onSave={saved} onCancel={() => {
        if (page.profile) navigate({ view: 'profile', profile: page.profile })
        else navigate({ view: 'home' })
      }} />}

      <footer className="site-footer"><div className="wrap"><strong>PromptAndGet.</strong><span>Nie marnuj. Podaj dalej.</span></div></footer>
    </>
  )
}
