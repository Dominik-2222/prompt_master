import { CircleHelp, LifeBuoy, Plus } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useAccessibility } from './accessibility-context'
import type { Community } from './community'

const topics = {
  rezerwacje: 'Rezerwacje i terminy', 'konto-cv': 'Konto i CV', platnosci: 'Zakupy demonstracyjne',
  'gesty-glowy': 'Gesty głowy', 'blad-techniczny': 'Błąd techniczny', inne: 'Inne',
}
const faq = [
  ['Jak włączyć sterowanie głową?', 'W Ustawieniach włącz gesty głowy, zezwól przeglądarce na dostęp do kamery i wykonaj kalibrację. Ruch w dół otwiera okno lub uruchamia zaznaczony element, ruch w górę cofa, a lewo i prawo zmienia zaznaczenie.'],
  ['Jak korzystać ze skrótów numerycznych?', 'Naciśnij numer sekcji, a potem numer wybranego przycisku lub pola. 0 wraca do widoku ogólnego. Esc zwalnia edytowane pole.'],
  ['Kiedy termin jest potwierdzony?', 'W Wiadomościach otwórz sekcję Moje terminy. Oferujący musi zaakceptować propozycję, żeby termin miał status Potwierdzona.'],
  ['Czy zakup pobierze pieniądze?', 'Rynek to wersja demonstracyjna. Zamówienia zapisują się w lokalnej bazie, bez obciążenia i bez wysyłki.'],
]

export function SupportPage({ community, selectedId, navigate }: { community: Community; selectedId: string; navigate: (path: string) => void }) {
  const { openHeadCalibration } = useAccessibility()
  const [issue, setIssue] = useState('')
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)
  const ticket = community.workspace.tickets.find(item => item.id === selectedId) || community.workspace.tickets[0]

  async function submit(event: FormEvent<HTMLFormElement>, path: string, method: 'POST' | 'PUT' = 'POST') {
    event.preventDefault()
    const form = event.currentTarget
    const values = Object.fromEntries(new FormData(form))
    setIssue('')
    setNotice('')
    setPending(true)
    try {
      await community.change(path, method, values)
      form.reset()
      if (path === 'tickets') { setNotice('Zgłoszenie zostało zapisane.'); navigate('/wsparcie') }
    } catch (error) { setIssue((error as Error).message) }
    finally { setPending(false) }
  }

  return <main className="wrap subpage">
    <div className="page-heading"><h1>Pomoc i kontakt</h1><p>Znajdź odpowiedź lub zapisz zgłoszenie dotyczące lokalnej aplikacji.</p></div>
    {(issue || community.error) && <p className="error" role="alert">{issue || community.error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <div className="two-columns">
      <section className="panel content-card" data-nav-key="1" data-nav-container="true">
        <h2><LifeBuoy size={20} /> Nowe zgłoszenie</h2>
        {community.user ? <form className="vertical-form fields" onSubmit={event => void submit(event, 'tickets')}>
          <label>Kategoria<select name="category">{Object.entries(topics).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
          <label>Temat<input name="subject" required minLength={4} maxLength={100} /></label>
          <label>Powiązany termin<select name="booking_id"><option value="">Opcjonalnie</option>
            {community.workspace.bookings.map(booking => <option key={booking.id} value={booking.id}>{booking.title} · {booking.date}</option>)}</select></label>
          <label>Opis<textarea name="body" required rows={4} minLength={10} maxLength={2000} /></label>
          <button className="btn primary" disabled={pending}><Plus size={17} /> Zapisz zgłoszenie</button>
        </form> : <a className="btn primary" href="/logowanie?dalej=%2Fwsparcie">Zaloguj się, by zgłosić problem</a>}
      </section>
      <aside className="panel content-card faq" data-nav-key="2" data-nav-container="true">
        <h2><CircleHelp size={20} /> Najczęstsze pytania</h2>
        {faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
        <button className="btn quiet" onClick={openHeadCalibration}>Otwórz kalibrację głowy</button>
      </aside>
    </div>
    {community.user && <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <h2>Moje zgłoszenia</h2>
      {!ticket ? <p>Nie masz jeszcze zgłoszeń.</p> : <>
        <div className="form-actions">{community.workspace.tickets.map(item => <a className="btn quiet" aria-current={ticket.id === item.id ? 'page' : undefined} key={item.id} href={'/wsparcie?zgloszenie=' + item.id}>{item.subject}</a>)}</div>
        <div className="booking-row"><h3>{ticket.subject}</h3><span className="pill">{ticket.status === 'open' ? 'Otwarte' : 'Zamknięte'} · PG-{ticket.id.slice(0, 8).toUpperCase()}</span>
          {ticket.messages.map((entry, index) => <p key={index}>{entry.body}</p>)}</div>
        {ticket.status === 'open' && <><form className="fields" onSubmit={event => void submit(event, 'tickets/' + ticket.id)}>
          <label className="wide">Dopisz do zgłoszenia<textarea name="body" required rows={3} maxLength={2000} /></label>
          <button className="btn primary" disabled={pending}>Zapisz dopisek</button>
        </form><form onSubmit={event => void submit(event, 'tickets/' + ticket.id, 'PUT')}><button className="btn quiet" disabled={pending}>Zamknij zgłoszenie</button></form></>}
      </>}
    </section>}
  </main>
}
