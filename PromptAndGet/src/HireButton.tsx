import { AppLink } from './app-links'
import { BadgeCheck, UserPlus } from 'lucide-react'
import { useState } from 'react'
import type { Profile } from './catalog'
import type { Community } from './community'

export function HireButton({ profile, community }: { profile: Profile; community: Community }) {
  const [issue, setIssue] = useState('')
  const [pending, setPending] = useState(false)
  const [added, setAdded] = useState(false)
  if (profile.owned || profile.direction === 'request' || !profile.active || !profile.bookable && !(profile.demo && profile.specialty)) return null
  const hired = added || community.workspace.hires.some(item => item.profile_id === profile.id && ['active', 'replacement'].includes(item.status))
  if (hired) return <AppLink className="btn quiet" href="/profil?tab=zatrudnieni"><BadgeCheck size={16} /> Zobacz zlecenie</AppLink>
  if (!profile.demo) return <AppLink className="btn primary" href={'/rezerwuj/' + profile.id}><UserPlus size={16} /> {profile.kind === 'skill' ? 'Zaproponuj termin' : 'Umów spotkanie'}</AppLink>
  if (!community.user) return <AppLink className="btn primary" href={'/logowanie?dalej=' + encodeURIComponent('/fachowiec/' + profile.id)}><UserPlus size={16} /> Zapisz w zleceniach</AppLink>
  return <><button type="button" className="btn primary" disabled={pending} onClick={async () => {
    setIssue(''); setPending(true)
    try { await community.change('hires', 'POST', { profile_id: profile.id }); setAdded(true) }
    catch (error) { setIssue((error as Error).message) } finally { setPending(false) }
  }}><UserPlus size={16} /> Zapisz w zleceniach</button>{issue && <span role="alert" className="error">{issue}</span>}</>
}
