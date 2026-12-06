import { ArrowLeft, LogOut, Settings, UserRound, Wrench } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { MouseEvent } from 'react'
import { AccessibilityProvider } from './accessibility'
import { AppLink } from './app-links'
import { MobileNavigation, inMobile, mobilePath } from './app-navigation'
import { MobileAppFrame } from './mobile/MobileAppFrame'
import { MobileCatalogue } from './mobile/MobileCatalogue'
import MobileRobotPage from './mobile/MobileRobotPage'
import { HiredPage } from './HiredPage'
import { AuthPage, InboxPage } from './AccountPages'
import { useCommunity } from './community'
import { HeadTrackingController } from './components/HeadTrackingController'
import { MagnifierToggle, ScreenMagnifier } from './components/ScreenMagnifier'
import { KeyboardNavigation } from './components/KeyboardNavigation'
import { Marketplace } from './Marketplace'
import { NoterPage } from './NoterPage'
import { useCart } from './market'
import type { NoterResult } from './market'
import { HomePage, ProfilePage, SearchPage } from './BrowsePages'
import type { Turn } from './BrowsePages'
import { api, specialties } from './catalog'
import type { ChatResult, Kind, Profile, SearchFilters, Specialty } from './catalog'
import { ProfileEditor } from './ProfileEditor'
import type { CvSuggestion } from './cv'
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
const navItems = [['/', 'Usługi'], ['/uzywane', 'Używane'], ['/wiadomosci', 'Wiadomości'], ['/noter-ai', 'NoterAI']]
const getLocation = () => window.location.pathname + window.location.search + window.location.hash

function Brand() {
  return <a className="brand" href="/"><span className="brand-icon"><Wrench size={19} /></span>PromptAndGet</a>
}

export default function App() {
  const community = useCommunity()
  const cart = useCart()
  const [cvDraft, setCvDraft] = useState<{ accountId: string; proposal: CvSuggestion } | null>(null)
  const [noter, setNoter] = useState<NoterResult | null>(null)
  const [detailCheck, setDetailCheck] = useState<{ id: string; error: string }>()
  const [alerts, setAlerts] = useState(loadAlerts)
  const [signoutError, setSignoutError] = useState('')
  const [location, setLocation] = useState(getLocation)
  const [hybrid, setHybrid] = useState(false)
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loadError, setLoadError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState(() => /^(?:\/mobile)?\/(?:szukaj|start)\/?$/.test(window.location.pathname) ? new URLSearchParams(window.location.search).get('q')?.slice(0, 500) || '' : '')
  const [preferredCity, setPreferredCity] = useState(() => localStorage.getItem(cityKey) || '')
  const [city, setCity] = useState(preferredCity)
  const [remote, setRemote] = useState(false)
  const [aiSpecialty, setAiSpecialty] = useState<Specialty | ''>('')
  const [searchFilters, setSearchFilters] = useState<SearchFilters>({ max_price: null, max_km: null, mode: '' })
  const activeSearch = useRef<AbortController | null>(null)
  const [aiKind, setAiKind] = useState<Kind | ''>('')
  const [mobileSelection, setMobileSelection] = useState('')
  const [searchResult, setSearchResult] = useState<Turn | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(themeKey)
    return saved === 'light' || saved === 'dark' || saved === 'contrast' ? saved : 'system'
  })
  const lastLinkedQuery = useRef('')

  useEffect(() => {
    const request = new AbortController()
    void api<{search: string}>('health', 'GET', undefined, request.signal)
      .then(result => setHybrid(result.search === 'postgres-hybrid')).catch(() => undefined)
    return () => request.abort()
  }, [])

  useEffect(() => {
    const updateLocation = () => {
      if (!/^(?:\/mobile)?\/stworz-profil\/?$/.test(window.location.pathname)) setCvDraft(null)
      setNotice(''); setLocation(getLocation())
    }
    window.addEventListener('popstate', updateLocation)
    return () => window.removeEventListener('popstate', updateLocation)
  }, [])

  const url = new URL(location, window.location.origin)
  const mobile = inMobile(url.pathname)
  const [route, id] = (mobile ? url.pathname.slice('/mobile'.length) : url.pathname).split('/').filter(Boolean)
  const isMobileEntry = mobile && !route
  const isSearch = route === 'szukaj' || (mobile && route === 'start')
  const requestedTrade = isSearch ? url.searchParams.get('cat') || '' : ''
  const linkedTrade = Object.hasOwn(specialties, requestedTrade) ? requestedTrade as Specialty : ''
  const searchTrade = linkedTrade || aiSpecialty
  const selected = profiles.find(profile => profile.id === id)
  const missingDetail = !selected && (route === 'fachowiec' || route === 'rezerwuj' || route === 'edytuj-profil') ? id : ''
  const checkingDetail = Boolean(missingDetail && detailCheck?.id !== missingDetail)
  const active = profiles.filter(profile => profile.active)
  const mine = profiles.filter(profile => profile.owned)
  const cities = [...new Set(active.map(profile => profile.city))].sort((a, b) => a.localeCompare(b, 'pl'))
  const searchCity = cities.includes(city) ? city : ''

  const userId = community.user?.id
  const noterUnread = community.workspace.noter_unread || 0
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
    if (!missingDetail || loading) return
    const request = new AbortController()
    void api<Profile[]>('profiles', 'GET', undefined, request.signal).then(items => {
      if (!request.signal.aborted) {
        setProfiles(items)
        setDetailCheck({ id: missingDetail, error: '' })
      }
    }).catch(error => {
      if (!request.signal.aborted) setDetailCheck({ id: missingDetail, error: error.message })
    })
    return () => request.abort()
  }, [missingDetail, loading, userId])

  function navigate(path: string, message = '') {
    const currentPath = window.location.pathname
    const next = inMobile(currentPath) ? mobilePath(path) : path
    if (/^(?:\/mobile)?\/stworz-profil\/?$/.test(currentPath) && next.split(/[?#]/, 1)[0] !== currentPath) setCvDraft(null)
    setNotice(message)
    if (getLocation() !== next) {
      window.history.pushState(null, '', next)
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

  async function send(text: string) {
    const message = text.trim()
    if (!message) return
    activeSearch.current?.abort()
    const request = new AbortController()
    activeSearch.current = request
    setQuery(message)
    setPending(true)
    setSearchResult(previous => !mobile && previous?.result ? previous : { query: message })
    try {
      const result = await api<ChatResult>('chat', 'POST', { query: message, city: searchCity, remote, kind: aiKind, specialty: searchTrade, ...searchFilters }, request.signal)
      if (!request.signal.aborted) {
        setMobileSelection('')
        setSearchResult({ query: message, result })
      }
    } catch (issue) {
      if (!request.signal.aborted) setSearchResult({ query: message, error: (issue as Error).message })
    } finally { if (activeSearch.current === request) setPending(false) }
  }
  const sendLinkedQuery = useEffectEvent((text: string) => { void send(text) })

  useEffect(() => {
    if (isSearch) return () => {
      activeSearch.current?.abort()
      lastLinkedQuery.current = ''
    }
  }, [isSearch, mobile])

  const linkedQuery = isSearch ? (url.searchParams.get('q') ||
    (linkedTrade ? 'Szukam fachowca w branży ' + specialties[linkedTrade] : '')).slice(0, 500).trim() : ''
  useEffect(() => {
    if (!linkedQuery || loading || pending || lastLinkedQuery.current === linkedQuery) return
    const frame = window.requestAnimationFrame(() => {
      lastLinkedQuery.current = linkedQuery
      sendLinkedQuery(linkedQuery)
    })
    return () => window.cancelAnimationFrame(frame)
  }, [linkedQuery, loading, pending])

  function saved(profile: Profile) {
    setProfiles(current => [profile, ...current.filter(item => item.id !== profile.id)])
    navigate('/fachowiec/' + profile.id, 'Profil został zapisany.')
  }

  function changePreferredCity(value: string) {
    setPreferredCity(value)
    setCity(value)
    localStorage.setItem(cityKey, value)
  }

  const mobileTurn = pending || searchResult?.result || searchResult?.error ? searchResult : null
  const matched = searchResult?.result?.matches || []
  const recommendations = matched.flatMap(item => {
    const profile = active.find(value => value.id === item.id)
    return profile ? [{ profile, reason: item.reason }] : []
  }).slice(0, 3)
  const isMyProfile = (route === 'profil' || route === 'edytuj-profil') && !id
  const hiredTab = url.searchParams.get('tab') === 'zatrudnieni'
  const isBooking = route === 'rezerwuj' && Boolean(selected)
  function refreshAfterAuth() {
    setLoading(true)
    setProfiles([])
    setNoter(null)
    setSearchResult(null)
    setCvDraft(null)
    setReload(current => current + 1)
  }

  function signOut() {
    setSignoutError('')
    void community.authenticate('logout').then(() => {
      refreshAfterAuth()
      navigate(mobile ? '/mobile' : '/')
    }).catch(error => setSignoutError(error.message))
  }

  const isMobileAuth = mobile && (route === 'logowanie' || route === 'rejestracja')
  const isMobilePlan = mobile && route === 'plan'
  const mobileOnboarding = isMobileEntry || isMobileAuth
  const requestedDestination = url.searchParams.get('dalej')
  const safeDestination = requestedDestination?.startsWith('/') && !requestedDestination.startsWith('//')
    && !requestedDestination.includes(String.fromCharCode(92))
    && !Array.from(requestedDestination).some(character => character.charCodeAt(0) < 32)
    ? requestedDestination : undefined

  let page
  if (mobileOnboarding) {
    page = <MobileRobotPage key={location.split('#')[0]} community={community} navigate={navigate}
      initialPhase={isMobileEntry ? 'choose' : route === 'rejestracja' ? 'register' : 'login'}
      destination={isMobileAuth ? safeDestination : undefined}
      onAuthenticated={refreshAfterAuth} onCv={(accountId, proposal) => {
        setCvDraft({ accountId, proposal })
        navigate('/stworz-profil')
      }} />
  } else if (!route && !mobile) {
    page = <HomePage error={loadError} reload={() => { setLoading(true); setReload(current => current + 1) }}
      query={query} setQuery={setQuery}
      recommendations={recommendations} community={community}
      askAI={value => { if (value) navigate('/szukaj?q=' + encodeURIComponent(value)) }} />
  } else if (isSearch) {
    page = <SearchPage profiles={active} query={query} setQuery={setQuery} city={searchCity} setCity={setCity} remote={remote} setRemote={setRemote} kind={aiKind} setKind={setAiKind} specialty={searchTrade} setSpecialty={value => {
        setAiSpecialty(value)
        if (linkedTrade) navigate('/szukaj')
      }} community={community}
      hybrid={hybrid} filters={searchFilters} setFilters={setSearchFilters} turn={mobile ? mobileTurn : searchResult} pending={pending} send={value => void send(value)}
      mobile={mobile} selectedMatch={mobileSelection} selectMatch={setMobileSelection} />
  } else if (mobile && route === 'katalog' && !id) {
    page = <MobileCatalogue key={url.search} filters={url.searchParams} profiles={active} community={community} loading={loading} />
  } else if (route === 'fachowiec' && id) {
    const fromCatalogue = mobile && url.searchParams.get('z') === 'katalog'
    const catalogueFilters = new URLSearchParams(url.search)
    catalogueFilters.delete('z')
    if (selected) page = <ProfilePage key={selected.id} profile={selected} notice={notice} community={community}
      backHref={fromCatalogue ? '/katalog' + (catalogueFilters.size ? '?' + catalogueFilters : '') : mobile && selected.owned ? '/profil' : undefined} />
  } else if (route === 'stworz-profil') {
    page = community.user ? <ProfileEditor key="new" canImport hybrid={hybrid} initialCv={cvDraft?.accountId === community.user.id ? cvDraft.proposal : undefined} onSave={saved} onCancel={() => navigate('/profil')} /> :
      <main className="wrap subpage narrow"><section className="panel content-card"><h1>Dodaj ofertę</h1>
        <p>Zaloguj się, by dodać ofertę i zarządzać wiadomościami.</p><div className="form-actions"><AppLink className="btn primary" href="/logowanie?dalej=%2Fstworz-profil">Zaloguj się</AppLink>
          <AppLink className="btn quiet" href="/rejestracja?dalej=%2Fstworz-profil">Utwórz konto</AppLink></div></section></main>
  } else if (route === 'edytuj-profil' && id) {
    if (selected?.owned) page = <ProfileEditor key={id} canImport={Boolean(community.user)} hybrid={hybrid} profile={selected} onSave={saved} onCancel={() => navigate('/fachowiec/' + id)} />
  } else if (isMyProfile) {
    page = <main className="wrap subpage narrow"><h1>Profil</h1>
      <nav className="profile-tabs" aria-label="Zakładki profilu" data-nav-key="1" data-nav-container="true">
        <AppLink className="btn quiet" aria-current={!hiredTab ? 'page' : undefined} href="/profil">Moje oferty</AppLink>
        <AppLink className="btn quiet" aria-current={hiredTab ? 'page' : undefined} href="/profil?tab=zatrudnieni">Zatrudnieni
          {cancellationCount > 0 && <span className="count-badge">{cancellationCount}</span>}</AppLink>
      </nav>
      {hiredTab ? <HiredPage community={community} profiles={active} unread={cancellationCount} /> :
        <MyOffersPage profiles={mine} loading={loading} error={loadError} onArchive={async identifier => {
          await community.change('profiles/' + identifier + '/archive', 'POST', {})
          setProfiles(current => current.filter(profile => profile.id !== identifier))
        }} />}
    </main>
  } else if (route === 'logowanie' || route === 'rejestracja') {
    const destination = safeDestination || '/profil'
    page = <AuthPage key={route} register={route === 'rejestracja'} community={community}
      returnTo={url.searchParams.has('dalej') ? destination : undefined} onSuccess={() => {
      refreshAfterAuth()
      navigate(destination)
    }} />
  } else if (route === 'wiadomosci') {
    page = <InboxPage key={community.user?.id || 'guest'} community={community} mobile={mobile} profiles={active}
      profileId={url.searchParams.get('profil') || ''} customerId={url.searchParams.get('klient') || ''} />
  } else if (route === 'noter-ai') {
    page = <NoterPage key={userId || 'guest'} result={noter} setResult={setNoter} cart={cart} mobile={mobile} community={community} />
  } else if (route === 'uzywane') {
    const params = url.searchParams
    const query = params.get('q') || ''
    const category = params.get('cat') || ''
    const ids = params.get('oferty') || ''
    page = <Marketplace key={JSON.stringify([query, category, ids])} community={community} itemId={id || params.get('item') || ''}
      cartOpen={params.get('koszyk') === '1' || params.get('cart') === '1'} navigate={navigate} cart={cart}
      initialQuery={query} initialCategory={category === 'rowery' ? 'sport' : category} matchedIds={ids.split(',').filter(Boolean)} />
  } else if (route === 'rezerwuj') {
    if (selected?.active && !selected.owned && selected.direction !== 'request') page = <BookingPage key={selected.id + ':' + (userId || '')} profile={selected} community={community} />
  } else if (route === 'ustawienia') {
    page = <SettingsPage key={userId || 'guest'} community={community} hybrid={hybrid} cvProfile={mine.find(profile => profile.kind === 'skill')} onDeleted={() => {
      setProfiles([]); setSearchResult(null); setNoter(null); setLoading(true); setReload(current => current + 1); navigate('/')
    }} theme={theme} setTheme={setTheme} cities={cities} preferredCity={cities.includes(preferredCity) ? preferredCity : ''} setPreferredCity={changePreferredCity} alerts={alerts} setAlerts={setAlerts} />
  }

  const pageContent = isMobilePlan ? null : page || <main className="wrap subpage"><section className="panel content-card">
    <h1>{loading || checkingDetail ? 'Wczytuję profil…' : (detailCheck?.id === missingDetail && detailCheck.error) || loadError || 'Nie znaleziono strony lub oferty.'}</h1>
    <AppLink className="text-link" href={mobile ? '/katalog' : '/'}>{mobile ? 'Przejdź do katalogu' : 'Wróć na stronę główną'}</AppLink>
  </section></main>

  return <MobileNavigation.Provider value={mobile}><AccessibilityProvider currentPath={location} navigate={navigate}>
    <KeyboardNavigation />
    <HeadTrackingController />
    <ScreenMagnifier />
    <div className="app-shell" id="magnifier-source" onClick={handleLink}>
    {!mobile && <header className="site-header" data-nav-key="0" data-nav-container="true">
      {isBooking ? <div className="wrap header-inner focused-header"><a className="back" href={'/fachowiec/' + id}><ArrowLeft size={17} /> Wróć do profilu</a><Brand /></div> :
        <div className="wrap header-inner">
          <Brand />
          <nav aria-label="Nawigacja główna">
            {navItems.map(([path, label]) => <a key={path} href={path} aria-current={url.pathname === path || path === '/uzywane' && route === 'uzywane' ? 'page' : undefined}>{label}
              {path === '/wiadomosci' && unread && <span className="alert-dot" role="img" aria-label="Nowa aktywność" />}
              {path === '/noter-ai' && noterUnread > 0 && <span className="count-badge" aria-label={'Nowe dopasowania (' + noterUnread + ')'}>{noterUnread}</span>}</a>)}
          </nav>
          <div className="header-actions">
            <MagnifierToggle />
            <a className="btn quiet icon-btn" href="/ustawienia" aria-label="Ustawienia" aria-current={route === 'ustawienia' ? 'page' : undefined}><Settings size={19} /></a>
            {community.user ? <>
              <a className="btn primary" href={cancellationCount ? '/profil?tab=zatrudnieni' : '/profil'}>Profil
                {cancellationCount > 0 && <span className="count-badge" aria-label={cancellationCount + ' nowe rezygnacje'}>{cancellationCount}</span>}
              </a>
              <button className="btn quiet icon-btn" aria-label="Wyloguj" onClick={signOut}><LogOut size={18} /></button>
            </> : <><a className="btn quiet header-add" href="/profil" aria-label="Profil"><UserRound size={17} /><span>Profil</span></a>
              <a className="btn primary" href="/logowanie">Zaloguj się</a></>}
          </div>
        </div>}
    </header>}
    {mobile ? <MobileAppFrame route={route} location={location} detail={route === 'uzywane' ? id || url.searchParams.get('item') || undefined : id}
      offerProfile={route === 'fachowiec' || route === 'rezerwuj' ? selected : undefined} onboarding={mobileOnboarding} signedIn={Boolean(community.user)} unread={unread} noterUnread={noterUnread} signOut={signOut}
      unavailable={!page && !isMobilePlan && !loading && !checkingDetail}
      searchReply={isSearch ? mobileTurn?.query : undefined}
      searchMessage={isSearch ? (pending ? 'Szukam osób, usług i przedmiotów pasujących do Twojej wiadomości…' :
        searchResult?.error ? 'Coś przerwało wyszukiwanie. Możesz wysłać wiadomość ponownie.' :
        searchResult?.result ? (matched.length ? 'Mam propozycje. Przewiń niżej, żeby je przejrzeć, lub napisz mi więcej.' :
          'Nie znalazłem dopasowania. Spróbuj podać inne szczegóły albo zajrzyj do katalogu.') :
          'Napisz do mnie. Mogę znaleźć osobę, usługę lub przedmiot.') : undefined}
      navigate={navigate}>
      {signoutError && <p className="wrap error" role="alert">{signoutError}</p>}
      {pageContent}
    </MobileAppFrame> : <>
      {signoutError && <p className="wrap error" role="alert">{signoutError}</p>}
      {pageContent}
    </>}
    {!mobile && <footer className="site-footer" ><div className="wrap footer-inner">
      <div><Brand /><p>Nie marnuj. Podaj dalej.</p></div>
      <div><a href="/szukaj">Wyszukiwarka AI</a><a href="/uzywane">Używane przedmioty</a>
        <a href={community.user ? '/edytuj-profil' : '/stworz-profil'}>{community.user ? 'Edytuj profil' : 'Dla wykonawców'}</a>
        <a href="/noter-ai">NoterAI</a><a href="/ustawienia">Ustawienia</a><a href="/mobile">Wejście mobilne</a></div>
    </div></footer>}
  </div></AccessibilityProvider></MobileNavigation.Provider>
}
