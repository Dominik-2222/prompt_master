import { AppLink } from './app-links'
import { BriefcaseBusiness, CalendarDays, RotateCw, Star } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BookingRow } from './AccountPages'
import { specialties } from './catalog'
import type { Profile } from './catalog'
import type { Community, DemoHire } from './community'
import { priceLabel } from './market'

const labels = {
  active: 'Zapisane zlecenie', replacement: 'Propozycja zastępstwa', provider_cancelled: 'Oferujący zrezygnował',
  client_cancelled: 'Zrezygnowano', completed: 'Wykonane',
}


function DemoRow({ entry, community }: { entry: DemoHire; community: Community }) {
  const [busy, setBusy] = useState(false)
  const [issue, setIssue] = useState('')
  const [rating, setRating] = useState('5')
  async function update(action: string) {
    setIssue(''); setBusy(true)
    try {
      await community.change('hires/' + entry.id, 'PUT', { action, rating: Number(rating) })
      if (action === 'simulate') window.setTimeout(community.refresh, 3300)
    } catch (error) { setIssue((error as Error).message) }
    finally { setBusy(false) }
  }
  return <article className="booking-row hire-card">
    <div className="section-head"><div><h3><AppLink className="text-link" href={'/fachowiec/' + entry.profile_id}>{entry.provider_name}</AppLink></h3>
      <p>{entry.title}</p></div><span className="pill">{labels[entry.status]}</span></div>
    <p>{specialties[entry.specialty]} · {entry.city}{entry.demo_price != null && ' · od ' + priceLabel(entry.demo_price)}</p>
    {entry.service_name && <p>{entry.service_name}</p>}{entry.address && <p>{entry.address}</p>}{entry.note && <p>{entry.note}</p>}{entry.date && <p><CalendarDays size={16} /> Proponowany termin {entry.date} · {entry.time}</p>}
    {entry.former_name && <p>Zastępstwo za: {entry.former_name}</p>}
    {entry.simulate_at && <p role="status">Symulacja jest zaplanowana.</p>}
    {entry.rating && <p><Star size={16} /> Ocena {entry.rating}/5</p>}
    {issue && <p role="alert" className="error">{issue}</p>}
    <div className="form-actions">
      {entry.status === 'active' && <><button className="btn quiet" type="button" disabled={busy || Boolean(entry.simulate_at)}
        onClick={() => void update('simulate')}><RotateCw size={16} /> Symuluj rezygnację za 3 sekundy</button>
        <button className="btn primary" type="button" disabled={busy} onClick={() => void update('complete')}>Oznacz jako wykonane</button></>}
      {entry.status === 'replacement' && <button className="btn primary" type="button" disabled={busy} onClick={() => void update('accept')}>Zaakceptuj zastępstwo</button>}
      {['active', 'replacement'].includes(entry.status) ? <button className="btn quiet" type="button" disabled={busy}
        onClick={() => void update('cancel')}>{entry.status === 'replacement' ? 'Odrzuć propozycję' : 'Zrezygnuj'}</button> :
        <button className="btn quiet" type="button" disabled={busy} onClick={() => void update('archive')}>Ukryj z listy</button>}
    </div>
    {entry.status === 'completed' && !entry.rating && <form className="form-actions" onSubmit={event => { event.preventDefault(); void update('rate') }}>
      <label className="city-field"><span>Ocena</span><select aria-label="Ocena zlecenia" value={rating} onChange={event => setRating(event.target.value)}>
        {[5, 4, 3, 2, 1].map(value => <option key={value}>{value}</option>)}</select></label>
      <button className="btn primary" disabled={busy}>Zapisz ocenę</button>
    </form>}
  </article>
}

export function HiredPage({ community, profiles, unread }: { community: Community; profiles: Profile[]; unread: number }) {
  const user = community.user
  const { change } = community
  const [issue, setIssue] = useState('')
  const lastSeen = useRef('')
  const unreadKey = [
    ...community.workspace.hires.filter(item => !item.seen).map(item => item.id),
    ...community.workspace.bookings.filter(item => item.customer_id === user?.id && item.cancelled_by && item.cancelled_by !== user?.id && !item.cancellation_seen)
      .map(item => item.id),
  ].sort().join(',')
  useEffect(() => {
    if (!user || !unreadKey || lastSeen.current === unreadKey) return
    lastSeen.current = unreadKey
    void change('hires/seen', 'POST', {}).catch(error => setIssue((error as Error).message))
  }, [user, unreadKey, change])
  const appointments = community.workspace.bookings.filter(booking => booking.customer_id === user?.id)
  const counts = community.workspace.hires.filter(entry => entry.status === 'active').length + appointments.filter(entry => entry.status === 'accepted').length
  const summary = [
    ['Aktywne', counts], ['Rezygnacje wykonawców', community.workspace.hires.filter(item => item.status === 'provider_cancelled').length +
      appointments.filter(item => item.cancelled_by && item.cancelled_by !== user?.id).length],
    ['Zastępstwa', community.workspace.hires.filter(item => item.status === 'replacement').length],
    ['Twoje rezygnacje', community.workspace.hires.filter(item => item.status === 'client_cancelled').length +
      appointments.filter(item => item.cancelled_by === user?.id && item.status === 'cancelled').length],
  ]
  return <div className="panel content-card" data-nav-key="2" data-nav-container="true">
    <h2><BriefcaseBusiness size={20} /> Zatrudnieni</h2>
    <dl className="hired-totals">{summary.map(([label, total]) => <div key={label} className="panel"><dt>{label}</dt><dd>{total}</dd></div>)}</dl>
    {!user ? <AppLink className="btn primary" href="/logowanie?dalej=%2Fprofil%3Ftab%3Dzatrudnieni">Zaloguj się, by zobaczyć zlecenia</AppLink> : <>
      <p>Aktywne zlecenia: {counts}{unread > 0 && ' · Nowe rezygnacje: ' + unread}</p>
      {(issue || community.error) && <p className="error" role="alert">{issue || community.error}</p>}
      {!appointments.length && !community.workspace.hires.length && <p>Nie masz jeszcze zleceń. Wybierz ofertę w katalogu albo w wynikach AI.</p>}
      {appointments.map(booking => {
        const replacement = booking.status === 'cancelled' && booking.cancelled_by !== user.id && booking.cancelled_by && booking.specialty
          ? profiles.find(profile => profile.active && profile.id !== booking.profile_id && profile.city === booking.city && profile.specialty === booking.specialty && profile.bookable && !profile.demo)
          : undefined
        return <section key={booking.id}><BookingRow booking={booking} community={community} />
          {replacement && <p>Możliwe zastępstwo: <AppLink className="text-link" href={'/fachowiec/' + replacement.id}>{replacement.name}</AppLink>. Termin wymaga nowej propozycji.</p>}
        </section>
      })}
      {community.workspace.hires.map(entry => <DemoRow key={entry.id} entry={entry} community={community} />)}
    </>}
  </div>
}
