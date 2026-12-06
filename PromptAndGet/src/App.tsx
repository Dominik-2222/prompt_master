import { ArrowLeft, LogOut, Plus, Settings, Wrench } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { AccessibilityProvider } from './accessibility'
import { HiredPage } from './HiredPage'
import { AuthPage, InboxPage, SavedProfiles } from './AccountPages'
import { useCommunity } from './community'
import { HeadTrackingController } from './components/HeadTrackingController'
import { MagnifierToggle, ScreenMagnifier } from './components/ScreenMagnifier'
import { KeyboardNavigation } from './components/KeyboardNavigation'
import { Marketplace } from './Marketplace'
import { NoterPage } from './NoterPage'
import { useCart } from './market'
import type { NoterResult } from './market'
import { SupportPage } from './SupportPage'
import { HomePage, ProfilePage, SearchPage } from './BrowsePages'
import type { Turn } from './BrowsePages'
import { api, specialties } from './catalog'
import type { ChatResult, Kind, Profile, Specialty } from './catalog'
import { ProfileEditor } from './ProfileEditor'
import { BookingPage, MyOffersPage, SettingsPage } from './UtilityPages'
import type { Theme } from './UtilityPages'
import './App.css'

const themeKey = 'promptandget-theme'
const cityKey = 'promptandget-city'
const alertKey = 'promptandget-alerts'
function loadAlerts() {
  const saved = localStorage.getItem(alertKey) || '11'
  return { messages: saved[0] === '1', bookings: saved[1] === '1' }
}
const navItems = [['/', 'Katalog'], ['/szukaj', 'Szukaj z AI'], ['/uzywane', 'Używane'], ['/noter-ai', 'NoterAI'], ['/wiadomosci', 'Wiadomości'], ['/wsparcie', 'Pomoc i kontakt']]
const getLocation = () => window.location.pathname + window.location.search + window.location.hash

function Brand() {
  return <a className="brand" href="/"><span className="brand-icon"><Wrench size={19} /></span>PromptAndGet</a>
}

export default function App() {
  const community = useCommunity()
  const cart = useCart()
  const [noter, setNoter] = useState<NoterResult | null>(null)
  const [alerts, setAlerts] = useState(loadAlerts)
  const [signoutError, setSignoutError] = useState('')
  const [location, setLocation] = useState(getLocation)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState(() => window.location.pathname === '/szukaj' ? new URLSearchParams(window.location.search).get('q')?.slice(0, 500) || '' : '')
  const [keyword, setKeyword] = useState('')
  const [preferredCity, setPreferredCity] = useState(() => localStorage.getItem(cityKey) || '')
  const [city, setCity] = useState(preferredCity)
  const [remote, setRemote] = useState(false)
  const [aiSpecialty, setAiSpecialty] = useState<Specialty | ''>('')
  const [aiKind, setAiKind] = useState<Kind | ''>('')
  const [category, setCategory] = useState<Kind | ''>('')
  const [turns, setTurns] = useState<Turn[]>([])
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(themeKey)
    return saved === 'light' || saved === 'dark' || saved === 'contrast' ? saved : 'system'
  })
  const conversation = useRef<HTMLDivElement>(null)
  const lastTurn = useRef<HTMLDivElement>(null)
  const lastLinkedQuery = useRef('')

  useEffect(() => {
    const updateLocation = () => { setNotice(''); setLocation(getLocation()) }
    window.addEventListener('popstate', updateLocation)
    return () => window.removeEventListener('popstate', updateLocation)
  }, [])

  const url = new URL(location, window.location.origin)
  const [route, id] = url.pathname.split('/').filter(Boolean)
  const requestedTrade = route === 'szukaj' ? url.searchParams.get('cat') || '' : ''
  const linkedTrade = Object.hasOwn(specialties, requestedTrade) ? requestedTrade as Specialty : ''
  const searchTrade = linkedTrade || aiSpecialty
  const selected = profiles.find(profile => profile.id === id)
  const active = profiles.filter(profile => profile.active)
  const mine = profiles.filter(profile => profile.owned)
  const cities = [...new Set(active.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const searchCity = cities.includes(city) ? city : ''

  const userId = community.user?.id
  const cancellationCount = community.workspace.hires.filter(item => !item.seen).length +
    community.workspace.bookings.filter(item => item.customer_id === userId && item.cancelled_by && item.cancelled_by !== userId && !item.cancellation_seen).length
  const incoming = community.workspace.messages.filter(message => message.sender_id !== userId).at(-1)?.id || ''
  const bookingUpdates = community.workspace.bookings.filter(booking => booking.provider_id === userId || booking.status !== 'pending')
    .map(booking => booking.id + ':' + booking.status).join(',')
  const seenKey = 'promptandget-seen-' + userId
  const unread = Boolean(userId && route !== 'wiadomosci' && (
    alerts.messages && incoming && localStorage.getItem(seenKey + '-messages') !== incoming ||
    alerts.bookings && bookingUpdates && localStorage.getItem(seenKey + '-bookings') !== bookingUpdates
  ))

  useEffect(() => {
    localStorage.setItem(alertKey, Number(alerts.messages).toString() + Number(alerts.bookings).toString())
  }, [alerts])

  useEffect(() => {
    if (userId && route === 'wiadomosci') {
      localStorage.setItem(seenKey + '-messages', incoming)
      localStorage.setItem(seenKey + '-bookings', bookingUpdates)
    }
  }, [incoming, bookingUpdates, route, seenKey, userId])

  useEffect(() => {
    const { hash } = new URL(location, window.location.origin)
    const target = hash && document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [location])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => document.documentElement.classList.toggle('dark', theme === 'dark' || theme === 'contrast' || theme === 'system' && media.matches)
    document.documentElement.dataset.theme = theme
    update()
    media.addEventListener('change', update)
    localStorage.setItem(themeKey, theme)
    return () => media.removeEventListener('change', update)
  }, [theme])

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
  }, [reload, community.user?.id])

  useEffect(() => {
    const turn = conversation.current?.lastElementChild
    if (turn instanceof HTMLDivElement && lastTurn.current !== turn) {
      lastTurn.current = turn
      if (turns.length > 1) turn.scrollIntoView({ block: 'nearest' })
    }
  }, [turns])

  function navigate(path: string, message = '') {
    setNotice(message)
    if (getLocation() !== path) {
      window.history.pushState(null, '', path)
      setLocation(getLocation())
    }
  }

  function handleLink(event: MouseEvent<HTMLDivElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !(event.target instanceof Element)) return
    const anchor = event.target.closest('a')
    if (!anchor || anchor.target || anchor.hasAttribute('download')) return
    const href = anchor.getAttribute('href')
    if (!href?.startsWith('/') || href.startsWith('//')) return
    event.preventDefault()
    if (href === getLocation() && anchor.hash) document.getElementById(anchor.hash.slice(1))?.scrollIntoView()
    else navigate(href)
  }

  const send = useCallback(async (text: string) => {
    const message = text.trim()
    if (!message || pending) return
    const history = turns.filter(turn => turn.result).slice(-3).map(turn => turn.query)
    setQuery('')
    setPending(true)
    setTurns(current => [...current, { query: message }])
    try {
      const result = await api<ChatResult>('chat', 'POST', { query: message, city: searchCity, remote, kind: aiKind, specialty: searchTrade, history })
      setTurns(current => [...current.slice(0, -1), { query: message, result }])
    } catch (issue) {
      setTurns(current => [...current.slice(0, -1), { query: message, error: (issue as Error).message }])
      setQuery(message)
    } finally { setPending(false) }
  }, [aiKind, pending, remote, searchCity, searchTrade, turns])

  const linkedQuery = route === 'szukaj' ? (url.searchParams.get('q') ||
    (linkedTrade ? 'Szukam fachowca w branży ' + specialties[linkedTrade] : '')).slice(0, 500).trim() : ''
  useEffect(() => {
    if (!linkedQuery || loading || pending || lastLinkedQuery.current === linkedQuery) return
    const frame = window.requestAnimationFrame(() => {
      lastLinkedQuery.current = linkedQuery
      void send(linkedQuery)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [linkedQuery, loading, pending, send])

  function saved(profile: Profile) {
    setProfiles(current => [profile, ...current.filter(item => item.id !== profile.id)])
    navigate('/profil/' + profile.id, 'Profil został zapisany.')
  }

  function changePreferredCity(value: string) {
    setPreferredCity(value)
    setCity(value)
    localStorage.setItem(cityKey, value)
  }

  const matched = turns.findLast(turn => turn.result?.matches?.length)?.result?.matches || []
  const recommendations = matched.flatMap(item => {
    const profile = active.find(value => value.id === item.id)
    return profile ? [{ profile, reason: item.reason }] : []
  }).slice(0, 3)
  const isMyProfile = route === 'moje-oferty' || route === 'edytuj-profil' && !id || route === 'profil' && !id
  const hiredTab = url.searchParams.get('tab') === 'zatrudnieni'
  const isBooking = route === 'rezerwuj' && Boolean(selected)
  let page
  if (!route) {
    page = <HomePage profiles={active} loading={loading} error={loadError} reload={() => { setLoading(true); setReload(current => current + 1) }}
      query={query} setQuery={setQuery} keyword={keyword} setKeyword={setKeyword} category={category} setCategory={setCategory}
      recommendations={recommendations} community={community}
      askAI={value => { if (value) navigate('/szukaj?q=' + encodeURIComponent(value)) }} />
  } else if (route === 'szukaj') {
    page = <SearchPage profiles={active} query={query} setQuery={setQuery} city={searchCity} setCity={setCity} remote={remote} setRemote={setRemote} kind={aiKind} setKind={setAiKind} specialty={searchTrade} setSpecialty={value => {
        setAiSpecialty(value)
        if (linkedTrade) navigate('/szukaj')
      }} community={community}
      turns={turns} pending={pending} send={value => void send(value)} reset={() => { setTurns([]); setQuery('') }} conversation={conversation} />
  } else if ((route === 'profil' || route === 'fachowiec') && id) {
    if (selected) page = <ProfilePage key={selected.id} profile={selected} notice={notice} community={community} />
  } else if (route === 'stworz-profil') {
    page = community.user ? <ProfileEditor key="new" canImport onSave={saved} onCancel={() => navigate('/moje-oferty')} /> :
      <main className="wrap subpage narrow"><section className="panel content-card"><h1>Dodaj ofertę</h1>
        <p>Zaloguj się, by dodać ofertę i zarządzać wiadomościami.</p><div className="form-actions"><a className="btn primary" href="/logowanie?dalej=%2Fstworz-profil">Zaloguj się</a>
          <a className="btn quiet" href="/rejestracja?dalej=%2Fstworz-profil">Utwórz konto</a></div></section></main>
  } else if (route === 'edytuj-profil' && id) {
    if (selected?.owned) page = <ProfileEditor key={id} canImport={Boolean(community.user)} profile={selected} onSave={saved} onCancel={() => navigate('/profil/' + id)} />
  } else if (isMyProfile) {
    page = <main className="wrap subpage narrow"><h1>Profil</h1>
      <nav className="profile-tabs" aria-label="Zakładki profilu" data-nav-key="1" data-nav-container="true">
        <a className="btn quiet" aria-current={!hiredTab ? 'page' : undefined} href="/profil">Moje oferty</a>
        <a className="btn quiet" aria-current={hiredTab ? 'page' : undefined} href="/profil?tab=zatrudnieni">Zatrudnieni
          {cancellationCount > 0 && <span className="count-badge">{cancellationCount}</span>}</a>
      </nav>
      {hiredTab ? <HiredPage community={community} profiles={active} unread={cancellationCount} /> : <>
        <MyOffersPage profiles={mine} loading={loading} error={loadError} />
        {community.user && <SavedProfiles ids={community.workspace.bookmarks} profiles={profiles} />}
      </>}
    </main>
  } else if (route === 'logowanie' || route === 'rejestracja') {
    const next = url.searchParams.get('dalej') || '/moje-oferty'
    const destination = next.startsWith('/') && !next.startsWith('//') && !next.includes(String.fromCharCode(92))
      && !Array.from(next).some(character => character.charCodeAt(0) < 32) ? next : '/moje-oferty'
    page = <AuthPage key={route} register={route === 'rejestracja'} community={community} onSuccess={() => {
      setLoading(true)
      setProfiles([])
      setNoter(null)
      setReload(current => current + 1)
      navigate(destination)
    }} />
  } else if (route === 'wiadomosci') {
    page = <InboxPage key={community.user?.id || 'guest'} community={community} profiles={active}
      profileId={url.searchParams.get('profil') || ''} customerId={url.searchParams.get('klient') || ''} />
  } else if (route === 'wsparcie') {
    page = <SupportPage community={community} selectedId={url.searchParams.get('zgloszenie') || ''} navigate={navigate} />
  } else if (route === 'noter-ai') {
    page = <NoterPage key={userId || 'guest'} userId={userId} result={noter} setResult={setNoter} cart={cart} />
  } else if (route === 'uzywane') {
    const params = url.searchParams
    const query = params.get('q') || ''
    const category = params.get('cat') || ''
    const ids = params.get('oferty') || ''
    page = <Marketplace key={JSON.stringify([query, category, ids])} community={community} itemId={id || params.get('item') || ''}
      cartOpen={params.get('koszyk') === '1' || params.get('cart') === '1'} navigate={navigate} cart={cart}
      initialQuery={query} initialCategory={category === 'rowery' ? 'sport' : category} matchedIds={ids.split(',').filter(Boolean)} />
  } else if (route === 'rezerwuj') {
    if (selected?.active) page = <BookingPage key={selected.id} profile={selected} community={community} />
  } else if (route === 'ustawienia') {
    page = <SettingsPage theme={theme} setTheme={setTheme} cities={cities} preferredCity={cities.includes(preferredCity) ? preferredCity : ''} setPreferredCity={changePreferredCity} alerts={alerts} setAlerts={setAlerts} />
  }

  return <AccessibilityProvider currentPath={location} navigate={navigate}>
    <KeyboardNavigation />
    <HeadTrackingController />
    <ScreenMagnifier />
    <div className="app-shell" id="magnifier-source" onClick={handleLink}>
    <header className="site-header" data-nav-key="0" data-nav-container="true">
      {isBooking ? <div className="wrap header-inner focused-header"><a className="back" href={'/profil/' + id}><ArrowLeft size={17} /> Wróć do profilu</a><Brand /></div> :
        <div className="wrap header-inner">
          <Brand />
          <nav aria-label="Nawigacja główna">
            {navItems.map(([path, label]) => <a key={path} href={path} aria-current={url.pathname === path || path === '/uzywane' && route === 'uzywane' ? 'page' : undefined}>{label}
              {path === '/wiadomosci' && unread && <span className="alert-dot" role="img" aria-label="Nowa aktywność" />}</a>)}
          </nav>
          <div className="header-actions">
            <MagnifierToggle />
            <a className="btn quiet icon-btn" href="/ustawienia" aria-label="Ustawienia" aria-current={route === 'ustawienia' ? 'page' : undefined}><Settings size={19} /></a>
            <a className="btn quiet header-add" href="/stworz-profil" aria-label="Dodaj ofertę"><Plus size={17} /><span>Dodaj ofertę</span></a>
            {community.user ? <>
              <a className="btn primary" href={cancellationCount ? '/profil?tab=zatrudnieni' : '/profil'}>Profil
                {cancellationCount > 0 && <span className="count-badge" aria-label={cancellationCount + ' nowe rezygnacje'}>{cancellationCount}</span>}
              </a>
              <button className="btn quiet icon-btn" aria-label="Wyloguj" onClick={() => {
                setSignoutError('')
                void community.authenticate('logout').then(() => {
                  setProfiles([])
                  setNoter(null)
                  setLoading(true)
                  setReload(current => current + 1)
                  navigate('/')
                }).catch(error => setSignoutError(error.message))
              }}><LogOut size={18} /></button>
            </> : <a className="btn primary" href="/logowanie">Zaloguj się</a>}
          </div>
        </div>}
    </header>
    {signoutError && <p className="wrap error" role="alert">{signoutError}</p>}
    {page || <main className="wrap subpage"><section className="panel content-card">
      <h1>{loading ? 'Wczytuję profil…' : loadError || 'Nie znaleziono strony lub oferty.'}</h1>
      <a className="text-link" href="/">Wróć na stronę główną</a>
    </section></main>}
    <footer className="site-footer" id="kontakt"><div className="wrap footer-inner">
      <div><Brand /><p>Nie marnuj. Podaj dalej.</p></div>
      <div><a href="/szukaj">Wyszukiwarka AI</a><a href="/stworz-profil">Dodaj ofertę</a><a href="/wsparcie">Pomoc</a><a href="/uzywane">Używane przedmioty</a><a href="/noter-ai">NoterAI</a><a href="/ustawienia">Ustawienia</a></div>
    </div></footer>
  </div></AccessibilityProvider>
}
