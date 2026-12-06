import { AppLink } from './app-links'
import { Accessibility, CalendarDays, Camera, Contrast, Laptop, Mail, Moon, Plus, Sun, UserRound } from 'lucide-react'
import { useState } from 'react'
import { priceLabel } from './market'
import { useAccessibility } from './accessibility-context'
import { SearchPreferences } from './SearchPreferences'
import { PersonBadge } from './BrowsePages'
import type { Profile } from './catalog'
import type { Community } from './community'

const themes = {
  contrast: { name: 'Kontrastowy', description: 'Czarne tło oraz jasne i żółte elementy', icon: Contrast },
  system: { name: 'Systemowy', description: 'Używa motywu urządzenia', icon: Laptop },
  light: { name: 'Jasny', description: 'Jasne tło i zielone akcenty', icon: Sun },
  dark: { name: 'Ciemny', description: 'Ciemne tło i jaśniejszy tekst', icon: Moon },
}
export type Theme = keyof typeof themes

function email(profile: Profile, subject: string, body: string) {
  return `mailto:${profile.contact}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

const addressKey = (userId?: string) => 'pag-appointment-address-' + (userId || 'guest')


export function BookingPage({ profile, community }: { profile: Profile; community: Community }) {
  const [today] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const [date, setDate] = useState('')
  const [time, setTime] = useState('')
  const [note, setNote] = useState('')
  const [service, setService] = useState('')
  const [address, setAddress] = useState(() => localStorage.getItem(addressKey(community.user?.id)) || '')
  const chosen = service ? profile.services[Number(service)] : undefined
  const basePrice = profile.price_unit === 'total' || profile.price_unit === 'item' ? profile.listing_price ?? null : null
  const [pending, setPending] = useState(false)
  const [saved, setSaved] = useState(false)
  const [issue, setIssue] = useState('')
  const demo = profile.demo && Boolean(profile.specialty)
  const online = (profile.bookable || demo) && Boolean(community.user)
  return <main className="wrap subpage booking-page">
    <div className="page-heading"><h1>{demo ? 'Zapisz termin' : 'Zaproponuj termin'}</h1><p>{demo ? 'Termin zapiszesz na swojej liście zleceń.' : 'Wybierz dogodny termin i przekaż propozycję do potwierdzenia.'}</p></div>
    <div className="two-columns">
      <form className="panel content-card booking-form" data-nav-key="1" data-nav-container="true" onSubmit={async event => {
        event.preventDefault()
        setIssue('')
        if (online) {
          setPending(true)
          try {
            await community.change(demo ? 'hires' : 'bookings', 'POST', { profile_id: profile.id, date, time, note, address, service_index: service ? Number(service) : null, expected_service: chosen?.name ?? '', expected_price: chosen?.price ?? basePrice })
            setSaved(true)
          } catch (error) { setIssue((error as Error).message) }
          finally { setPending(false) }
        } else if (profile.contact && date && time) {
          window.location.href = email(profile, 'PromptAndGet · propozycja terminu', `Dzień dobry,\n\ninteresuje mnie oferta „${profile.title}”. Proponuję termin ${date} o ${time}.\n\n${chosen ? 'Usługa: ' + chosen.name + '\n' : ''}${address.trim() ? 'Adres: ' + address.trim() + '\n' : ''}${note.trim()}`)
        }
      }}>
        <h2><CalendarDays size={20} /> 1. Wybierz dzień i godzinę</h2>
        <div className="fields">
          <label>Data<input type="date" required min={today} value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>Godzina<input type="time" required value={time} onChange={event => setTime(event.target.value)} /></label>
        </div>
        <h2>2. Adres wizyty i opis problemu</h2>
        <div className="fields">
          <label className="wide">Adres wizyty <span className="hint">(opcjonalnie)</span><input value={address} maxLength={200} onChange={event => setAddress(event.target.value)} /></label>
          {profile.services.length > 0 && <label className="wide">Rodzaj usługi z cennika <select value={service} onChange={event => setService(event.target.value)}>
            <option value="">Do ustalenia</option>{profile.services.map((entry, index) => <option key={index} value={index}>{entry.name} · {priceLabel(entry.price)}</option>)}
          </select></label>}
          <label className="wide">Opis problemu<textarea rows={5} value={note} maxLength={1000} placeholder="Napisz, czego potrzebujesz lub jak chcesz się spotkać." onChange={event => setNote(event.target.value)} /></label>
        </div>
        {issue && <p className="error" role="alert">{issue}</p>}
        {saved ? <p className="notice" role="status">{demo ? 'Termin zapisany w Twoich zleceniach.' : 'Propozycja zapisana.'} <AppLink className="text-link" href="/profil?tab=zatrudnieni">Zobacz w zakładce Zatrudnieni</AppLink></p> : (profile.bookable || demo) && !community.user ?
          <AppLink className="btn primary" href={'/logowanie?dalej=' + encodeURIComponent('/rezerwuj/' + profile.id)}>{demo ? 'Zaloguj się, by zapisać termin' : 'Zaloguj się, by wysłać propozycję'}</AppLink> : <>
          {!online && !profile.contact && <p className="hint">Ta oferta nie ma kanału kontaktu do ustalenia terminu.</p>}
          <button type="submit" className="btn primary" disabled={pending || (!online && !profile.contact)}><Mail size={17} /> {online ? demo ? 'Zapisz termin' : 'Wyślij propozycję terminu' : 'Otwórz propozycję w poczcie'}</button>
        </>}
      </form>
      <aside className="panel content-card">
        <h2>Podsumowanie</h2><div className="person"><PersonBadge profile={profile} /><div><strong>{profile.name}</strong><span>{profile.title}</span></div></div>
        <dl className="facts"><dt>Dostępność</dt><dd>{profile.availability}</dd><dt>Miejscowość</dt><dd>{profile.city}</dd>
          {date && time && <><dt>Proponowany termin</dt><dd>{date} · {time}</dd></>}
          {chosen ? <><dt>{chosen.name}</dt><dd>{priceLabel(chosen.price)}</dd></> : basePrice !== null && <><dt>Cena</dt><dd>{priceLabel(basePrice)}</dd></>}</dl>
      </aside>
    </div>
  </main>
}

export function SettingsPage({ theme, setTheme, cities, preferredCity, setPreferredCity, alerts, setAlerts, community, onDeleted, cvProfile, hybrid }: {
  theme: Theme; setTheme: (theme: Theme) => void; cities: string[]; preferredCity: string; setPreferredCity: (city: string) => void
  alerts: { messages: boolean; bookings: boolean }; setAlerts: (alerts: { messages: boolean; bookings: boolean }) => void
  community: Community; onDeleted: () => void; cvProfile?: Profile; hybrid: boolean
}) {
  const { settings, setSetting, setHeadTrackingEnabled, openHeadCalibration, resetHeadCalibration, magnifierEnabled, setMagnifierEnabled } = useAccessibility()
  const storageKey = addressKey(community.user?.id)
  const [address, setAddress] = useState(() => localStorage.getItem(storageKey) || '')
  const [confirm, setConfirm] = useState(false)
  const [issue, setIssue] = useState('')
  const [deleting, setDeleting] = useState(false)
  return <main className="wrap subpage narrow">
    <div className="page-heading"><h1>Ustawienia</h1><p>Dostosuj wygląd i domyślną miejscowość wyszukiwania.</p></div>
    <section className="panel content-card" data-nav-key="1" data-nav-container="true">
      <h2>Wygląd i motyw aplikacji</h2>
      <div className="theme-grid">
        {Object.entries(themes).map(([id, { name, description, icon: Icon }]) => <button key={id} type="button" className="panel theme-card" aria-pressed={theme === id} onClick={() => setTheme(id as Theme)}>
          <span className="category-icon"><Icon size={20} /></span><strong>{name}</strong><small>{description}</small>
        </button>)}
      </div>
    </section>
    <section className="panel content-card" data-nav-key="2" data-nav-container="true">
      <h2><Accessibility size={20} /> Czytelność i nawigacja</h2>
      <div className="fields"><label>Wielkość tekstu<select value={settings.fontSize} onChange={event => setSetting('fontSize', event.target.value as typeof settings.fontSize)}>
        <option value="sm">Mała</option><option value="md">Standardowa</option><option value="lg">Duża</option></select></label>
        <label>Krój pisma<select value={settings.fontFamily} onChange={event => setSetting('fontFamily', event.target.value as typeof settings.fontFamily)}>
          <option value="outfit">Outfit</option><option value="atkinson">Atkinson Hyperlegible</option><option value="serif">Szeryfowy</option></select></label></div>
      <label className="check"><input type="checkbox" checked={settings.showNavNumbers} onChange={event => setSetting('showNavNumbers', event.target.checked)} /> Pokaż skróty numeryczne</label>
      <p className="hint">Naciśnij numer sekcji, a potem numer jej przycisku lub pola. 0 lub Esc wraca do widoku ogólnego.</p>
      <div className="fields"><label>Powiększenie lupy<select value={settings.magnifierZoom}
        onChange={event => setSetting('magnifierZoom', Number(event.target.value) as typeof settings.magnifierZoom)}>
        <option value="1.5">1,5×</option><option value="2">2×</option><option value="2.5">2,5×</option><option value="3">3×</option>
      </select></label></div>
      <div className="form-actions"><button type="button" className="btn quiet" aria-pressed={magnifierEnabled} onClick={() => setMagnifierEnabled(!magnifierEnabled)}>
        {magnifierEnabled ? 'Wyłącz lupę' : 'Włącz lupę'}</button>
        <span className="hint">Lupa podąża za kursorem lub fokusem. Alt + plus/minus zmienia skalę.</span></div>

    </section>
    <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <h2><Camera size={20} /> Sterowanie ruchami głowy</h2>
      <p>Potrzebna jest kamera i zgoda przeglądarki. MediaPipe analizuje punkty twarzy lokalnie w przeglądarce.</p>
      <label className="check"><input type="checkbox" checked={settings.headTrackingEnabled} onChange={event => setHeadTrackingEnabled(event.target.checked)} /> Włącz gesty głowy</label>
      <div className="fields"><label>Czułość<select value={settings.headTrackingSensitivity} onChange={event => setSetting('headTrackingSensitivity', event.target.value as typeof settings.headTrackingSensitivity)}>
        <option value="low">Niska</option><option value="medium">Średnia</option><option value="high">Wysoka</option></select></label>
        <label>Tempo reakcji<select value={settings.headGestureCalibration.speed} onChange={event => setSetting('headGestureCalibration', { ...settings.headGestureCalibration, speed: event.target.value as typeof settings.headGestureCalibration.speed })}>
          <option value="fast">Szybkie</option><option value="normal">Standardowe</option><option value="calm">Spokojne</option></select></label></div>
      <div className="form-actions"><button className="btn primary" onClick={openHeadCalibration}>Kalibruj gesty</button>
        <button className="btn quiet" onClick={resetHeadCalibration}>Przywróć ustawienia gestów</button></div>
      <p className="hint">{settings.headGestureCalibration.calibrated ? 'Kalibracja zapisana w tej przeglądarce.' : 'Kalibracja pomaga dostosować gesty do Twojego zakresu ruchu.'} Lewo/prawo zmienia zaznaczenie, dół wybiera, góra cofa.</p>
    </section>
    <section className="panel content-card" data-nav-key="4" data-nav-container="true">
      <h2>Miejscowość wyszukiwania i adres wizyty</h2>
      <label className="fields"><span>Adres do formularza wizyty (opcjonalnie)</span><input value={address} maxLength={200} onChange={event => {
        setAddress(event.target.value); localStorage.setItem(storageKey, event.target.value)
      }} /></label><p>Ustawienie zostanie zapisane w tej przeglądarce.</p>
      <label className="city-field"><span>Miejscowość w czacie</span><select value={preferredCity} onChange={event => setPreferredCity(event.target.value)}>
        <option value="">Wszystkie miejscowości</option>{cities.map(city => <option key={city}>{city}</option>)}
      </select></label>
    </section>
    <section className="panel content-card" data-nav-key="5" data-nav-container="true">
      <h2>Twoje CV i profil fachowca</h2><p>Zaimportuj CV albo uzupełnij dane w edytorze profilu. Wyszukiwarka widzi opublikowane dane oferty.</p>
      <AppLink className="btn quiet" href={cvProfile ? '/edytuj-profil/' + cvProfile.id : '/stworz-profil'}>Przejdź do profilu wykonawcy</AppLink>
    </section>
    <section className="panel content-card" data-nav-key="6" data-nav-container="true">
      <h2>Powiadomienia i prywatność</h2>
      <p className="hint">Wybierz, kiedy pokazywać znacznik nowej aktywności.</p>
      <label className="check"><input type="checkbox" checked={alerts.messages} onChange={event => setAlerts({ ...alerts, messages: event.target.checked })} /> Nowe wiadomości</label>
      <label className="check"><input type="checkbox" checked={alerts.bookings} onChange={event => setAlerts({ ...alerts, bookings: event.target.checked })} /> Zmiany terminów</label>
    </section>
    {community.user && hybrid && <SearchPreferences />}
    {community.user && <section className="panel content-card" data-nav-key="7" data-nav-container="true">
      <h2>Usuń konto</h2>
      <p>Usunie dostęp i Twoje oferty. W historii innych uczestników pozostaną zanonimizowane wpisy.</p>
      {confirm ? <form className="fields" onSubmit={async event => {
        event.preventDefault()
        const password = new FormData(event.currentTarget).get('password')
        setDeleting(true); setIssue('')
        try {
          await community.authenticate('delete', { password })
          localStorage.removeItem(storageKey)
          onDeleted()
        } catch (error) { setIssue((error as Error).message) }
        finally { setDeleting(false) }
      }}>
        <label className="wide">Bieżące hasło<input name="password" type="password" autoComplete="current-password" required /></label>
        <button className="btn primary" disabled={deleting}>Potwierdź usunięcie konta</button>
        <button className="btn quiet" type="button" onClick={() => { setConfirm(false); setIssue('') }}>Anuluj</button>
      </form> : <button className="btn quiet" onClick={() => setConfirm(true)}>Usuń konto</button>}
      {issue && <p className="error" role="alert">{issue}</p>}
    </section>}
  </main>
}

export function MyOffersPage({ profiles, loading, error, onArchive }: { profiles: Profile[]; loading: boolean; error: string; onArchive: (id: string) => Promise<void> }) {
  const [selected, setSelected] = useState('')
  const [pending, setPending] = useState(false)
  const [issue, setIssue] = useState('')
  return <div className="my-offers">
    <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <span className="category-icon"><UserRound size={23} /></span>
      <div className="page-heading"><h2>Moje oferty</h2><p>Zarządzaj ofertami zapisanymi w lokalnej bazie.</p></div>
      {loading && <p role="status">Wczytuję oferty…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {!loading && !error && !profiles.length && <p>Nie dodano jeszcze żadnej oferty.</p>}
      {issue && <p role="alert" className="error">{issue}</p>}
      {profiles.length > 0 && <ul className="owned-list">{profiles.map(profile => <li key={profile.id}><AppLink className="text-link" href={'/fachowiec/' + profile.id}>{profile.title}</AppLink>
        <span className="pill">{profile.active ? 'Widoczna' : 'Ukryta'}</span><AppLink className="btn quiet" href={'/edytuj-profil/' + profile.id}>Edytuj</AppLink>
        {selected === profile.id ? <div className="form-actions">
          <span>Oferta zniknie z katalogu. Historia rozmów i terminów będzie dostępna.</span>
          <button type="button" className="btn primary" disabled={pending} onClick={async () => {
            setPending(true)
            try { await onArchive(profile.id); setSelected('') }
            catch (error) { setIssue((error as Error).message) }
            finally { setPending(false) }
          }}>Potwierdź usunięcie</button>
          <button type="button" className="btn quiet" disabled={pending} onClick={() => setSelected('')}>Anuluj</button>
        </div> : <button type="button" className="btn quiet" disabled={pending} onClick={() => {
          setIssue(''); setSelected(profile.id)
        }} aria-label={'Usuń ofertę: ' + profile.title}>Usuń</button>}
      </li>)}</ul>}
      <div className="form-actions"><AppLink className="btn primary" href="/stworz-profil"><Plus size={18} /> Dodaj ofertę</AppLink></div>
    </section>
  </div>
}
