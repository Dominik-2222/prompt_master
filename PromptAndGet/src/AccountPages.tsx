import { ArrowLeft, Bookmark, CalendarDays, Mail, MessageSquare, UserRound } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { PersonBadge, ProfileCard } from './BrowsePages'
import { bookingLabels } from './community'
import type { Booking, Community, Message } from './community'
import type { Profile } from './catalog'

export function AuthPage({ register, community, onSuccess }: { register: boolean; community: Community; onSuccess: () => void }) {
  const [issue, setIssue] = useState('')
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    if (register && values.password !== values.repeat) { setIssue('Hasła muszą być takie same.'); return }
    setIssue('')
    setPending(true)
    try {
      await community.authenticate(register ? 'register' : 'login', values)
      onSuccess()
    } catch (error) { setIssue((error as Error).message) }
    finally { setPending(false) }
  }
  return <main className="wrap subpage account-page">
    <a className="back" href="/"><ArrowLeft size={17} /> Wróć do strony głównej</a>
    <section className="panel content-card" data-nav-key="1" data-nav-container="true">
      <span className="category-icon"><UserRound size={23} /></span>
      <div className="page-heading"><h1>{register ? 'Utwórz konto' : 'Zaloguj się'}</h1>
        <p>{register ? 'Dodawaj oferty, zapisuj profile i umawiaj spotkania.' : 'Przejdź do swoich ofert, rozmów i terminów.'}</p></div>
      <form className="vertical-form fields" onSubmit={submit}>
        {register && <label>Imię lub nazwa<input name="name" autoComplete="name" required minLength={2} maxLength={60} /></label>}
        <label>E-mail<input name="email" type="email" autoComplete="username" required maxLength={150} /></label>
        <label>Hasło<input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required minLength={8} maxLength={128} /></label>
        {register && <label>Powtórz hasło<input name="repeat" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>}
        {issue && <p className="error" role="alert">{issue}</p>}
        <button className="btn primary" type="submit" disabled={pending || !community.ready}>{pending ? 'Chwileczkę…' : register ? 'Zarejestruj się' : 'Zaloguj się'}</button>
      </form>
      <p>{register ? 'Masz już konto?' : 'Nie masz jeszcze konta?'} <a className="text-link" href={register ? '/logowanie' : '/rejestracja'}>{register ? 'Zaloguj się' : 'Zarejestruj się'}</a></p>
    </section>
  </main>
}

function actionError(setError: (message: string) => void, error: unknown) {
  setError((error as Error).message)
}

export function InboxPage({ community, profiles, profileId, customerId }: {
  community: Community; profiles: Profile[]; profileId: string; customerId: string
}) {
  const { messages, bookings } = community.workspace
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const user = community.user
  const threads = new Map<string, Message | Booking>()
  for (const entry of [...bookings, ...messages]) threads.set(entry.profile_id + ':' + entry.customer_id, entry)
  const profile = profiles.find(item => item.id === profileId)
  const ownKey = profileId + ':' + ((profile?.bookable ? user?.id : customerId || user?.id) || '')
  const existing = threads.get(ownKey)
  const canSend = Boolean(user && (existing || profile?.bookable))
  const emailContact = Boolean(profile?.contact && !canSend)
  const draft = drafts[ownKey] || ''
  const displayName = (entry: Message | Booking) => entry.customer_id === user?.id ? entry.provider_name : entry.customer_name

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (emailContact && profile) {
      window.location.href = `mailto:${profile.contact}?subject=${encodeURIComponent('PromptAndGet · ' + profile.title)}&body=${encodeURIComponent(draft.trim())}`
      return
    }
    setPending(true)
    try {
      await community.change('messages', 'POST', { profile_id: profileId, customer_id: customerId, body: draft })
      setDrafts(current => ({ ...current, [ownKey]: '' }))
    } catch (issue) { actionError(setError, issue) }
    finally { setPending(false) }
  }
  const contacts = profiles.filter(item => item.active && item.contact && !item.bookable)
  return <main className="wrap subpage">
    <div className="page-heading"><h1>Wiadomości</h1><p>Rozmawiaj o ofertach i sprawdzaj status swoich terminów.</p></div>
    {(error || community.error) && <p className="error" role="alert">{error || community.error}</p>}
    <div className="panel inbox">
      <aside className="inbox-list" aria-label="Rozmowy i kontakty" data-nav-key="1" data-nav-container="true">
        <h2>Rozmowy i kontakty</h2>
        {[...threads].reverse().map(([key, entry]) => <a key={key} href={`/wiadomosci?profil=${entry.profile_id}&klient=${entry.customer_id}`} aria-current={key === ownKey ? 'page' : undefined}>
          <span><strong>{displayName(entry)}</strong><small>{entry.title}</small></span></a>)}
        {contacts.map(item => <a key={item.id} href={'/wiadomosci?profil=' + item.id} aria-current={item.id === profileId ? 'page' : undefined}><PersonBadge profile={item} />
          <span><strong>{item.name}</strong><small>{item.title} · e-mail</small></span></a>)}
        {!contacts.length && !threads.size && <p className="hint">Tu pojawią się kontakty i rozmowy związane z ofertami.</p>}
      </aside>
      {(canSend || emailContact) ? <section className="inbox-main" data-nav-key="2" data-nav-container="true">
        <div className="section-head"><div><h2>{existing ? displayName(existing) : profile?.name}</h2><p>{existing?.title || profile?.title}</p></div>
          {profile && <a className="text-link" href={'/profil/' + profile.id}>Zobacz profil</a>}</div>
        {canSend && <div className="message-log" role="log" aria-label="Treść rozmowy">
          {messages.filter(entry => entry.profile_id + ':' + entry.customer_id === ownKey).map(entry => <p key={entry.id} className={entry.sender_id === user?.id ? 'mine' : ''}>
            <strong>{entry.sender_id === user?.id ? 'Ty' : displayName(entry)}</strong>{entry.body}</p>)}
        </div>}
        <form className="inbox-form" onSubmit={send}>
          <label>Treść wiadomości<textarea rows={3} required value={draft} maxLength={1500} placeholder="Np. czy oferta jest nadal aktualna?" onChange={event => setDrafts(current => ({ ...current, [ownKey]: event.target.value }))} /></label>
          <button type="submit" className="btn primary" disabled={!draft.trim() || pending}><Mail size={17} /> {emailContact ? 'Otwórz w poczcie' : 'Wyślij wiadomość'}</button>
        </form>
      </section> : <section className="inbox-main inbox-empty" data-nav-key="2" data-nav-container="true">
        <span className="category-icon"><MessageSquare size={25} /></span>
        <h2>{user ? 'Wybierz rozmowę lub kontakt' : 'Zaloguj się, by rozpocząć rozmowę'}</h2>
        <a className="btn quiet" href={user ? '/#katalog' : '/logowanie'}>{user ? 'Przejrzyj oferty' : 'Zaloguj się'}</a>
      </section>}
    </div>
    {user && <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <h2><CalendarDays size={20} /> Moje terminy</h2>
      {!bookings.length && <p>Brak propozycji terminów.</p>}
      {bookings.map(booking => <BookingRow key={booking.id} booking={booking} community={community} />)}
    </section>}
  </main>
}

export function BookingRow({ booking, community }: { booking: Booking; community: Community }) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const customer = community.user?.id === booking.customer_id
  async function update(path: string, method: 'POST' | 'PUT', data: object) {
    setError('')
    setPending(true)
    try { await community.change(path, method, data) }
    catch (issue) { actionError(setError, issue) }
    finally { setPending(false) }
  }
  const changeStatus = (status: Booking['status']) => void update('bookings/' + booking.id, 'PUT', { status })
  return <article className="booking-row">
    <div className="section-head"><div><strong>{booking.title}</strong><p>{booking.date} · {booking.time} · {customer ? booking.provider_name : booking.customer_name}</p></div>
      <span className="pill">{bookingLabels[booking.status]}</span></div>
    {booking.note && <p>{booking.note}</p>}
    <div className="form-actions">
      {!customer && booking.status === 'pending' && <><button className="btn primary" disabled={pending} onClick={() => changeStatus('accepted')}>Potwierdź</button>
        <button className="btn quiet" disabled={pending} onClick={() => changeStatus('declined')}>Odrzuć</button></>}
      {!customer && booking.status === 'accepted' && <><button className="btn primary" disabled={pending} onClick={() => changeStatus('completed')}>Zakończ spotkanie</button>
        <button className="btn quiet" disabled={pending} onClick={() => changeStatus('cancelled')}>Odwołaj jako oferujący</button></>}
      {customer && ['pending', 'accepted'].includes(booking.status) && <button className="btn quiet" disabled={pending} onClick={() => changeStatus('cancelled')}>Anuluj propozycję</button>}
    </div>
    {customer && booking.status === 'completed' && !booking.reviewed && <form className="fields" onSubmit={event => {
      event.preventDefault()
      const fields = new FormData(event.currentTarget)
      void update('reviews', 'POST', { booking_id: booking.id, rating: Number(fields.get('rating')), comment: fields.get('comment') })
    }}>
      <label>Ocena<select name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map(rating => <option key={rating}>{rating}</option>)}</select></label>
      <label>Opinia<input name="comment" maxLength={800} /></label>
      <button className="btn quiet" disabled={pending}>Dodaj opinię</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
  </article>
}

export function SavedProfiles({ profiles, ids }: { profiles: Profile[]; ids: string[] }) {
  const saved = profiles.filter(profile => profile.active && ids.includes(profile.id))
  return <section className="panel content-card" data-nav-key="2" data-nav-container="true">
    <h2><Bookmark size={20} /> Zapisane profile</h2>
    {saved.length ? <div className="offer-grid">{saved.map(profile => <ProfileCard key={profile.id} profile={profile} />)}</div> : <p>Profile zapisane podczas przeglądania trafią tutaj.</p>}
  </section>
}
