import { useEffect, useState } from 'react'
import { api } from './catalog'

const fields = {
  city: 'Miejscowość',
  transport: 'Transport i odbiór',
  skills: 'Moje umiejętności',
  needs: 'Moje potrzeby',
  resources: 'Moje zasoby',
  availability: 'Moja dostępność',
} as const
const proposedFields = ['skills', 'needs', 'resources', 'availability'] as const
type Suggestion = Partial<Record<typeof proposedFields[number], string>>

export function SearchPreferences() {
  const [values, setValues] = useState<Partial<Record<keyof typeof fields, string>> & {
    max_price?: number | null; max_km?: number | null; used_first?: boolean; allow_swap?: boolean
  } | null>(null)
  const [description, setDescription] = useState('')
  const [suggestions, setSuggestions] = useState<Suggestion | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    void api<typeof values>('search-preferences', 'GET', undefined, request.signal).then(setValues).catch(issue => {
      if (!request.signal.aborted) setError((issue as Error).message)
    })
    return () => request.abort()
  }, [])
  async function submit(action: 'save' | 'suggest') {
    setPending(true); setError(''); setStatus('')
    try {
      if (action === 'save') {
        setValues(await api<typeof values>('search-preferences', 'PUT', values || {}))
        setStatus('Zapisano kontekst wyszukiwania.')
      } else {
        const response = await api<Suggestion>('profile-suggestions', 'POST', { description })
        setSuggestions(response)
        if (!Object.values(response).some(Boolean)) setStatus('Opis nie zawierał konkretnych informacji do uzupełnienia.')
      }
    } catch (issue) { setError((issue as Error).message) }
    finally { setPending(false) }
  }
  return <section className="panel content-card" data-nav-key="8" data-nav-container="true">
    <h2>Mój kontekst wyszukiwania</h2>
    <p className="hint">Te dane są prywatne. Wyszukiwarka korzysta z domyślnego budżetu, promienia, miejscowości i preferencji rzeczy używanych. Treść nowego pytania może zmienić te ustawienia dla jednego wyszukiwania.</p>
    {values && <form className="fields" onSubmit={event => { event.preventDefault(); void submit('save') }}>
      {Object.entries(fields).map(([field, label]) => {
        const key = field as keyof typeof fields
        return <label key={field}>{label}<input maxLength={field === 'city' ? 60 : 400} value={values[key] || ''}
          onChange={event => setValues({ ...values, [key]: event.target.value })} /></label>
      })}
      <label>Domyślny budżet (zł)<input type="number" min="0" max="1000000" step="0.01"
        value={values.max_price == null ? '' : values.max_price / 100} onChange={event => setValues({
          ...values, max_price: event.target.value ? Math.round(Number(event.target.value) * 100) : null,
        })} /></label>
      <label>Domyślny promień (km)<input type="number" min="0" max="1000" value={values.max_km ?? ''}
        onChange={event => setValues({ ...values, max_km: event.target.value ? Number(event.target.value) : null })} /></label>
      <label className="check"><input type="checkbox" checked={values.used_first || false}
        onChange={event => setValues({ ...values, used_first: event.target.checked })} /> Preferuj oferty używane</label>
      <label className="check"><input type="checkbox" checked={values.allow_swap || false}
        onChange={event => setValues({ ...values, allow_swap: event.target.checked })} /> Interesuje mnie wymiana</label>
      <div className="wide metadata">
        <label>Opis do analizy AI<textarea value={description} rows={3} maxLength={1500} onChange={event => setDescription(event.target.value)} /></label>
        <button type="button" className="btn quiet" disabled={pending || !description.trim()} onClick={() => void submit('suggest')}>Zaproponuj uzupełnienia</button>
        {suggestions && <div className="suggestions">
          {proposedFields.filter(key => suggestions[key]).map(key => <p key={key}><strong>{fields[key]}</strong> {suggestions[key]}</p>)}
          <button type="button" className="btn quiet" onClick={() => {
            setValues({ ...values, ...Object.fromEntries(Object.entries(suggestions).filter(([, value]) => value)) }); setSuggestions(null)
          }}>Użyj propozycji w formularzu</button>
          <button type="button" className="text-button" onClick={() => setSuggestions(null)}>Odrzuć propozycje</button>
        </div>}
      </div>
      <div className="wide form-actions"><button className="btn primary" disabled={pending}>Zapisz kontekst</button></div>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}
    {(pending || status) && <p role="status">{pending ? 'Przetwarzam…' : status}</p>}
  </section>
}
