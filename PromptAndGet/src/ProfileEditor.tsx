import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, kinds, modes } from './catalog'
import type { Draft, Kind, Mode, Profile, Suggestions } from './catalog'

const empty: Draft = {
  name: '', title: '', kind: 'thing', mode: 'lend', city: '', availability: '',
  description: '', contact: '', remote: false, active: true, tags: [], signals: [],
}

export function ProfileEditor({ profile, onCancel, onSave }: {
  profile?: Profile; onCancel: () => void; onSave: (profile: Profile) => void
}) {
  const [values, setValues] = useState<Draft>(profile || empty)
  const [tags, setTags] = useState(values.tags.join(', '))
  const [signals, setSignals] = useState(values.signals.join('\n'))
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null)
  const [pending, setPending] = useState<'ai' | 'save' | ''>('')
  const [error, setError] = useState('')
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setValues(current => ({ ...current, [key]: value }))
    setSuggestions(null)
  }
  const parse = (text: string, delimiter: string) => text.split(delimiter).map(value => value.trim()).filter(Boolean)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const enrich = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'enrich'
    setError('')
    setPending(enrich ? 'ai' : 'save')
    try {
      if (enrich) {
        setSuggestions(await api<Suggestions>('enrich', 'POST', { ...values, tags: [], signals: [] }))
      } else {
        const payload = { ...values, tags: parse(tags, ','), signals: parse(signals, '\n') }
        const saved = await api<Profile>(profile ? 'profiles/' + profile.id : 'profiles', profile ? 'PUT' : 'POST', payload)
        onSave(saved)
      }
    } catch (issue) {
      setError((issue as Error).message)
    } finally {
      setPending('')
    }
  }

  return (
    <main className="wrap subpage">
      <button className="back" onClick={onCancel}>← Wróć</button>
      <h1>{profile ? 'Edytuj profil' : 'Podziel się z sąsiadami.'}</h1>
      <p className="page-intro">Dodaj rzecz, umiejętność lub czas. Konkretny opis pomaga znaleźć osoby, które właśnie tego szukają.</p>
      <form className="editor panel" onSubmit={submit}>
        <fieldset disabled={Boolean(pending)}>
          <div className="fields">
            <label>Imię lub nazwa <input required maxLength={60} value={values.name} onChange={event => update('name', event.target.value)} placeholder="np. Ola Krawiec" /></label>
            <label>Miejscowość <input required maxLength={60} value={values.city} onChange={event => update('city', event.target.value)} placeholder="np. Gdańsk" /></label>
            <label>Kategoria <select value={values.kind} onChange={event => update('kind', event.target.value as Kind)}>
              {Object.entries(kinds).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            <label>Sposób dzielenia się <select value={values.mode} onChange={event => update('mode', event.target.value as Mode)}>
              {Object.entries(modes).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            <label className="wide">Czym się dzielisz? <input required maxLength={100} value={values.title} onChange={event => update('title', event.target.value)} placeholder="np. Wiertarka na weekend" /></label>
            <label className="wide">Opisz szczegóły <textarea required maxLength={700} rows={4} value={values.description} onChange={event => update('description', event.target.value)} placeholder="Co masz do zaoferowania? Jak wygląda odbiór lub spotkanie?" /></label>
            <label>Dostępność <input required maxLength={120} value={values.availability} onChange={event => update('availability', event.target.value)} placeholder="np. soboty po 10:00" /></label>
            <label>Publiczny e-mail <span className="hint">(opcjonalnie)</span><input type="email" maxLength={150} value={values.contact} onChange={event => update('contact', event.target.value)} placeholder="np. ola@example.com" /></label>
          </div>
          <div className="checks">
            <label><input type="checkbox" checked={values.remote} onChange={event => update('remote', event.target.checked)} /> Dostępne także zdalnie</label>
            <label><input type="checkbox" checked={values.active} onChange={event => update('active', event.target.checked)} /> Widoczne w katalogu</label>
          </div>
          <div className="metadata">
            <div className="metadata-head">
              <div><h2>Wskazówki do dopasowania</h2><p>Dodaj słowa kluczowe i szczegóły, które mogą mieć znaczenie dla szukających.</p></div>
              <button className="btn quiet" type="submit" value="enrich">✦ Zaproponuj z AI</button>
            </div>
            {suggestions && (
              <div className="suggestions">
                <p><strong>Sugestie do przejrzenia</strong></p>
                <p>{[...suggestions.tags, ...suggestions.signals].join(' · ') || 'Model potrzebuje bardziej konkretnego opisu.'}</p>
                <button className="btn quiet" type="button" onClick={() => {
                  setTags([...new Set([...parse(tags, ','), ...suggestions.tags])].slice(0, 6).join(', '))
                  setSignals([...new Set([...parse(signals, '\n'), ...suggestions.signals])].slice(0, 6).join('\n'))
                  setSuggestions(null)
                }}>Użyj sugestii</button>
              </div>
            )}
            <div className="fields">
              <label>Tagi <span className="hint">(do 6, rozdziel przecinkami)</span><input value={tags} onChange={event => setTags(event.target.value)} placeholder="np. narzędzia, majsterkowanie" /></label>
              <label>Wskazówki <span className="hint">(do 6, każda w osobnym wierszu)</span><textarea rows={3} value={signals} onChange={event => setSignals(event.target.value)} placeholder="np. odbiór we Wrzeszczu" /></label>
            </div>
          </div>
          <div className="form-actions"><button className="btn primary" type="submit">Zapisz profil</button><button type="button" className="btn quiet" onClick={onCancel}>Anuluj</button></div>
        </fieldset>
        <p role="status">{pending === 'ai' ? 'Lokalny model analizuje opis…' : pending === 'save' ? 'Zapisuję profil…' : ''}</p>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  )
}
