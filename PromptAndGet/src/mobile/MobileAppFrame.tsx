import { ArrowLeft, Compass, LogOut, Menu, MessageSquare, Package, Search, Settings, ShoppingBag, UserRound } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { AppLink } from '../app-links'
import type { Profile } from '../catalog'
import { RobotArt } from './RobotArt'
import { RobotDialogue } from './RobotDialogue'
import type { RobotChoice } from './RobotDialogue'
import './mobile-app.css'

const plan = { label: 'Zmień temat', href: '/mobile/plan', icon: Compass }
const search = { label: 'Szukaj z AI', href: '/szukaj', icon: Search }
const catalogue = { label: 'Otwórz katalog', href: '/katalog', icon: Search }
const market = { label: 'Rzeczy używane', href: '/uzywane', icon: Package }
const noter = { label: 'NoterAI', href: '/noter-ai' }
const inbox = { label: 'Moje rozmowy', href: '/wiadomosci', icon: MessageSquare }
const profile = { label: 'Mój profil', href: '/profil', icon: UserRound }
const settings = { label: 'Ustawienia', href: '/ustawienia', icon: Settings }
const cart = { label: 'Koszyk', href: '/uzywane?koszyk=1', icon: ShoppingBag }
const addOffer = { label: 'Dodaj ofertę', href: '/stworz-profil' }

type GuideState = { route?: string; location: string; signedIn: boolean; unread: boolean; noterUnread: number; detail?: string; offerProfile?: Profile; searchMessage?: string; searchReply?: string; unavailable?: boolean }

function MobileGuide({ route, location, signedIn, unread, noterUnread, detail, offerProfile, searchMessage, searchReply, unavailable, navigate }: GuideState & {
  navigate: (href: string) => void
}) {
  const [topic, setTopic] = useState<'plan' | 'browse' | 'account' | 'tools' | 'settings'>('plan')
  const login = { label: 'Zaloguj się', href: '/logowanie?dalej=' + encodeURIComponent(location), icon: UserRound }
  const offer = { label: 'Wróć do oferty', href: '/fachowiec/' + detail, icon: ArrowLeft }
  const messagePath = '/wiadomosci?profil=' + detail
  const messageOffer = offerProfile?.active && !offerProfile.owned && (offerProfile.contact || offerProfile.messageable) ?
    { label: 'Napisz wiadomość', icon: MessageSquare, href: offerProfile.messageable && !signedIn ?
      '/logowanie?dalej=' + encodeURIComponent(messagePath) : messagePath } : null
  const bookOffer = offerProfile?.active && !offerProfile.owned && offerProfile.direction !== 'request' &&
    (offerProfile.contact || offerProfile.bookable || offerProfile.demo && offerProfile.specialty) ?
    { label: 'Wybierz termin', href: '/rezerwuj/' + detail } : null
  const params = new URLSearchParams(location.split('?')[1])
  const cartOpen = params.get('koszyk') === '1' || params.get('cart') === '1'
  const accountChoice = signedIn ? profile : login
  const guides: Record<string, [string, string, RobotChoice, RobotChoice]> = {
    start: ['Czego potrzebujesz?', searchMessage || '', { label: 'Wpisz wiadomość', action: () => document.getElementById('mobile-search-query')?.focus(), icon: MessageSquare }, catalogue],
    katalog: ['Rozejrzyjmy się', 'Wpisz nazwę albo wybierz kategorię i miejscowość. Jeśli opiszesz mi potrzebę, poszukam dopasowań.', search, plan],
    fachowiec: offerProfile?.owned
      ? ['Twoja oferta', 'Poniżej znajdziesz podgląd opublikowanych danych.', { label: 'Edytuj ofertę', href: '/edytuj-profil/' + detail }, profile]
      : ['Zobaczmy tę ofertę', 'Niżej znajdziesz opis i warunki. Co chcesz zrobić dalej?', bookOffer || messageOffer || search, (bookOffer && messageOffer) || catalogue],
    rezerwuj: ['Ustalmy termin', offerProfile?.demo ? 'Zapisz termin na swojej liście zleceń.' : 'Wybierz usługę i termin, który chcesz zaproponować.', offer, signedIn ? { label: 'Moje zlecenia', href: '/profil?tab=zatrudnieni' } : login],
    uzywane: detail
      ? ['Obejrzyjmy przedmiot', 'Sprawdź jego stan i cenę. Jeśli Ci odpowiada, możesz dodać go do koszyka.', cart, market]
      : cartOpen
        ? ['Sprawdźmy koszyk', 'Sprawdź zawartość koszyka. Jeśli wszystko się zgadza, wybierz dostawę i płatność.', market, signedIn ? plan : login]
        : ['Dajmy rzeczom drugie życie', 'Wybierz kategorię albo wpisz nazwę rzeczy, której szukasz.', cart, noter],
    'noter-ai': ['NoterAI', 'Co mam dla Ciebie znaleźć?', market, cart],
    wiadomosci: signedIn
      ? ['Zajrzyjmy do rozmów', 'Wybierz rozmowę, żeby odpowiedzieć lub sprawdzić ustalenia.', profile, plan]
      : ['Otworzyć rozmowy?', 'Zaloguj się, żebym mógł pokazać Twoje rozmowy i terminy.', login, plan],
    profil: signedIn
      ? ['Co zrobimy z Twoimi ofertami?', 'Możesz przejrzeć swoje oferty i ustalenia albo dodać nową ofertę.', addOffer, unread ? { ...inbox, label: 'Nowe rozmowy' } : settings]
      : ['Otworzyć Twój profil?', 'Zaloguj się, żeby zobaczyć swoje oferty i ustalenia.', login, plan],
    'stworz-profil': ['Przygotujmy ofertę', signedIn ? 'Uzupełnij dane. Gdy zapiszesz ofertę, otworzę jej podgląd.' : 'Zaloguj się, żebym mógł pomóc Ci dodać ofertę.', accountChoice, plan],
    'edytuj-profil': ['Zaktualizujmy ofertę', 'Dopracuj szczegóły w formularzu. Po zapisaniu pokażę Ci gotową ofertę.', accountChoice, plan],
    ustawienia: ['Ustawmy wszystko po Twojemu', 'Tu możesz zmienić wygląd, domyślną miejscowość i sposób nawigacji.', accountChoice, plan],
  }
  const scenes: Record<typeof topic, [string, string, RobotChoice, RobotChoice]> = {
    plan: ['Co dziś robimy?', 'Wskaż mi temat, a podpowiem Ci następny krok.',
      { label: 'Czegoś szukam', icon: Search, action: () => setTopic('browse') },
      { label: 'Konto i narzędzia', icon: Compass, action: () => setTopic('account') }],
    browse: ['Czego szukamy?', 'Opisz mi potrzebę albo przejrzyj używane przedmioty.', search, market],
    account: ['Gdzie Cię zabrać?', signedIn ? 'Mogę otworzyć Twój profil lub pokazać rozmowy i narzędzia.' : 'Mogę Cię zalogować lub pokazać dostępne narzędzia.',
      signedIn ? profile : { ...login, href: '/logowanie' },
      { label: 'Rozmowy i narzędzia', icon: Compass, action: () => setTopic('tools') }],
    tools: ['Co chcesz otworzyć?', unread ? 'Masz nową aktywność w rozmowach.' : 'Mogę pokazać rozmowy i terminy albo przejść do narzędzi.',
      inbox, { label: 'Narzędzia', icon: Compass, action: () => setTopic('settings') }],
    settings: ['Czym mam się zająć?', 'Mogę pomóc z listą rzeczy albo pokazać ustawienia aplikacji.', noter, settings],
  }
  const isPlan = route === 'plan'
  const isSearch = route === 'szukaj' || route === 'start'
  const isNoter = route === 'noter-ai'
  const guideRoute = isSearch ? 'start' : route || ''
  const routeScene = !unavailable && Object.hasOwn(guides, guideRoute) ? guides[guideRoute] : undefined
  const [title, message, first, second] = isPlan ? scenes[topic] : routeScene ||
    ['Wróćmy na znaną ścieżkę', 'Wybierz nowy temat albo poszukaj innej oferty.', search, plan]
  return <div className="mobile-guide">
    {isPlan && topic !== 'plan' && <button className="mobile-robot-back" type="button" onClick={() => setTopic(topic === 'settings' ? 'tools' : topic === 'tools' ? 'account' : 'plan')}><ArrowLeft size={17} /> Wróć do wyboru</button>}
    <RobotDialogue step={isPlan ? topic : route || 'unknown'} title={title} message={message}
      choices={[first, second]} navigate={navigate} pageHeading={isPlan || isSearch || isNoter} compact={isNoter} reply={searchReply} navigationKey={isPlan ? '1' : '9'} />
    {isPlan && <nav className="mobile-menu" aria-labelledby="mobile-menu-heading" data-nav-key="2" data-nav-container="true">
      <h2 id="mobile-menu-heading">Na skróty</h2>
      <div>
        {[search, { ...catalogue, label: 'Katalog ofert' }, market, cart, { ...noter, label: noterUnread ? 'NoterAI · ' + noterUnread : noter.label }, inbox, settings,
          signedIn ? profile : { ...login, href: '/logowanie' }, ...(signedIn ? [addOffer, { label: 'Moje zlecenia', href: '/profil?tab=zatrudnieni' }] : [])
        ].map(({ href, label }) => <AppLink key={href} href={href}>{label}</AppLink>)}
      </div>
    </nav>}
  </div>
}

export function MobileAppFrame({ route, location, detail, offerProfile, signedIn, unread, noterUnread, searchMessage, searchReply, unavailable, onboarding, navigate, signOut, children }: GuideState & {
  onboarding: boolean; navigate: (href: string) => void; signOut: () => void; children?: ReactNode
}) {
  const frame = useRef<HTMLDivElement>(null)
  const previous = useRef(location)
  useEffect(() => {
    if (previous.current === location) return
    previous.current = location
    if (location.includes('#')) return
    const heading = frame.current?.querySelector<HTMLElement>('.mobile-app-content h1, .mobile-guide h1') ||
      frame.current?.querySelector<HTMLElement>('[data-mobile-dialogue-heading]')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
  }, [location])

  const sceneKey = location.split('#', 1)[0]
  return <div className="mobile-app" data-dialogue-only={onboarding || route === 'plan' || undefined} ref={frame}>
    <header className="mobile-app-header" data-nav-key="0" data-nav-container="true">
      <AppLink href="/mobile" className="mobile-app-brand">
        <span className="mobile-app-mascot"><RobotArt mood="happy" trackPointer={false} /></span>
        PromptAndGet
      </AppLink>
      <div className="mobile-app-actions">
        <AppLink href="/mobile/plan" className="mobile-app-entry" aria-current={route === 'plan' ? 'page' : undefined}>
          <Menu size={17} aria-hidden="true" /> Menu {(unread || noterUnread > 0) && <span className="mobile-app-alert" role="img" aria-label={noterUnread ? 'Nowe dopasowania w NoterAI (' + noterUnread + ')' : 'Nowa aktywność'} />}
        </AppLink>
        {signedIn && (route === 'profil' || route === 'ustawienia') &&
          <button type="button" className="mobile-app-icon" onClick={signOut} aria-label="Wyloguj"><LogOut size={18} /></button>}
      </div>
    </header>
    {!onboarding && <MobileGuide key={sceneKey} route={route} location={sceneKey} detail={detail} offerProfile={offerProfile} signedIn={signedIn}
      unread={unread} noterUnread={noterUnread} searchMessage={searchMessage} searchReply={searchReply} unavailable={unavailable} navigate={navigate} />}
    {children && <div className="mobile-app-content">{children}</div>}
  </div>
}
