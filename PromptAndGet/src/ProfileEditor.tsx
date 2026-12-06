import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { api, kinds, modes, priceUnits, specialties } from './catalog'
import { analyzeCv, cvExtensions } from './cv'
import type { CvSuggestion } from './cv'
import type { ChangeEvent } from 'react'
import type { Draft, Kind, Mode, Profile, Specialty, Suggestions } from './catalog'

const empty: Draft = {
  name: '', title: '', kind: 'thing', mode: 'lend', specialty: '', city: '', availability: '',
  description: '', contact: '', remote: false, active: true, tags: [], signals: [], services: [], experience_years: null,
}

function draftFromCv(current: Draft, proposal?: CvSuggestion): Draft {
  if (!proposal) return current
  const hasSkills = Boolean(proposal.title || proposal.description || proposal.tags.length || proposal.experience_years != null)
  return {
    ...current,
    kind: hasSkills ? 'skill' : current.kind,
    mode: hasSkills ? 'help' : current.mode,
    name: proposal.name || current.name,
    title: proposal.title || current.title,
    city: proposal.city || current.city,
    description: proposal.description || current.description,
    availability: proposal.availability || current.availability,
    experience_years: proposal.experience_years ?? current.experience_years,
    tags: proposal.tags.length ? proposal.tags : current.tags,
  }
}

export function ProfileEditor({ profile, onCancel, onSave, canImport, hybrid, initialCv }: {
  profile?: Profile; initialCv?: CvSuggestion; canImport: boolean; hybrid: boolean; onCancel: () => void; onSave: (profile: Profile) => void
}) {
  const [step, setStep] = useState(1)
  const steps = useRef<HTMLOListElement>(null)
  const previousStep = useRef(step)
  useEffect(() => {
    if (previousStep.current !== step) steps.current?.focus()
    previousStep.current = step
  }, [step])
  const [values, setValues] = useState(() => draftFromCv(profile || empty, initialCv))
  const [tags, setTags] = useState(values.tags.join(', '))
  const [signals, setSignals] = useState(values.signals.join('\n'))
  const [cv, setCv] = useState<CvSuggestion | null>(initialCv || null)
  const [suggestions, setSuggestions] = useState<Suggestions | null>(null)
  const [pending, setPending] = useState<'ai' | 'cv' | 'save' | ''>('')
  const [error, setError] = useState('')
  const update = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setValues(current => ({ ...current, [key]: value }))
    setSuggestions(null)
  }
  const parse = (text: string, delimiter: string) => text.split(delimiter).map(value => value.trim()).filter(Boolean)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
    if (!profile && step < 4 && action !== 'enrich') {
      setStep(current => current + 1)
      return
    }
    const enrich = action === 'enrich'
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

  async function importCv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setCv(null)
    setPending('cv')
    try {
      const proposal = await analyzeCv(file)
      setValues(current => draftFromCv(current, proposal))
      if (proposal.tags.length) setTags(proposal.tags.join(', '))
      setSuggestions(null)
      setCv(proposal)
    } catch (issue) { setError((issue as Error).message) }
    finally { setPending('') }
  }

  return (
    <main className="wrap subpage editor-page">
      <button className="back" onClick={onCancel}>← Wróć</button>
      <div className="page-heading"><h1>{profile ? 'Edytuj profil' : 'Stwórz swój profil'}</h1>
      <p className="page-intro">Dodaj rzecz, umiejętność lub czas. Konkretny opis pomaga znaleźć osoby, które właśnie tego szukają.</p></div>
      {!profile && <ol className="editor-steps" aria-label={'Tworzenie profilu, krok ' + step + ' z 4'} ref={steps} tabIndex={-1}>
        {['Dane podstawowe', 'Opis i widoczność', 'Cena i warunki', 'Podsumowanie'].map((label, index) =>
          <li key={label} aria-current={index + 1 === step ? 'step' : undefined}>{index + 1}. {label}</li>)}
      </ol>}
      <form className="editor panel" data-nav-key="1" data-nav-container="true" onSubmit={submit}>
        <button type="submit" className="implicit-submit" tabIndex={-1} aria-hidden="true" disabled={Boolean(pending)} />
        <fieldset hidden={!profile && step !== 1} disabled={Boolean(pending) || !profile && step !== 1}>
          <h2>Dane podstawowe</h2>
          {canImport && <div className="cv-import">
            <label>Uzupełnij z CV <span className="hint">(PDF, DOCX, TXT, MD, PNG, JPG lub WebP, do 10 MB)</span>
              <input type="file" accept={cvExtensions} onChange={event => void importCv(event)} />
            </label>
            <p className="hint">Lokalny model na serwerze odczyta CV i uzupełni formularz do Twojej edycji.</p>
            {cv && <div className="suggestions">
              <p role="status">Uzupełniono pola danymi z CV. Sprawdź je przed zapisaniem.</p>
              {cv.contact && cv.contact !== values.contact && <>
                <p>{cv.contact}</p>
                <button type="button" className="btn quiet" onClick={() => update('contact', cv.contact)}>Wstaw jako publiczny e-mail</button>
              </>}
            </div>}
          </div>}
          <div className="fields">
            <label>Imię lub nazwa <input required maxLength={60} value={values.name} onChange={event => update('name', event.target.value)} placeholder="np. Ola Krawiec" /></label>
            <label>Miejscowość <input required maxLength={60} value={values.city} onChange={event => update('city', event.target.value)} placeholder="np. Gdańsk" /></label>
            <label>Kategoria <select value={values.kind} onChange={event => update('kind', event.target.value as Kind)}>
              {Object.entries(kinds).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            {hybrid && <label>Rodzaj ogłoszenia<select value={values.direction || 'offer'}
              onChange={event => update('direction', event.target.value as Draft['direction'])}>
              <option value="offer">Oferuję</option><option value="request">Szukam wykonawcy lub przedmiotu</option>
            </select></label>}
            <label>Sposób dzielenia się <select value={values.mode} onChange={event => update('mode', event.target.value as Mode)}>
              {Object.entries(modes).filter(([id]) => hybrid || id !== 'sell').map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>
            {values.kind === 'skill' && <label className="wide">Branża <span className="hint">(opcjonalnie)</span><select value={values.specialty}
              onChange={event => update('specialty', event.target.value as Specialty | '')}>
              <option value="">Bez specjalizacji</option>{Object.entries(specialties).map(([id, name]) => <option value={id} key={id}>{name}</option>)}
            </select></label>}
            <label className="wide">Czym się dzielisz? <input required maxLength={100} value={values.title} onChange={event => update('title', event.target.value)} placeholder="np. Wiertarka na weekend" /></label>
          </div>
        </fieldset>
        <fieldset hidden={!profile && step !== 2} disabled={Boolean(pending) || !profile && step !== 2}>
          <h2>Opis i widoczność</h2><div className="fields">
            <label className="wide">Opisz szczegóły <textarea required maxLength={700} rows={4} value={values.description} onChange={event => update('description', event.target.value)} placeholder="Co masz do zaoferowania? Jak wygląda odbiór lub spotkanie?" /></label>
            {values.kind === 'skill' && <label>Lata doświadczenia <span className="hint">(opcjonalnie)</span><input type="number" min="0" max="80" step="1" value={values.experience_years ?? ''} onChange={event => {
              update('experience_years', event.target.value === '' ? null : Number(event.target.value))
            }} /></label>}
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
        </fieldset>
        <fieldset hidden={!profile && step !== 3} disabled={Boolean(pending) || !profile && step !== 3}>
          {hybrid && <div className="fields">
            <label>{values.direction === 'request' ? 'Budżet (zł)' : 'Cena ogłoszenia (zł)'} <span className="hint">(opcjonalnie)</span>
              <input type="number" min="0" max="1000000" step="0.01" value={values.listing_price == null ? '' : values.listing_price / 100}
                onChange={event => update('listing_price', event.target.value ? Math.round(Number(event.target.value) * 100) : null)} />
            </label>
            <label>Jednostka ceny<select value={values.price_unit || 'total'}
              onChange={event => update('price_unit', event.target.value as Draft['price_unit'])}>
              {Object.entries(priceUnits).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></label>
            <label>{values.direction === 'request' ? 'Potrzebna liczba sztuk' : 'Dostępna liczba sztuk'}
              <input type="number" min="0" max="100000" required value={values.quantity_available ?? 1}
                onChange={event => update('quantity_available', Number(event.target.value))} /></label>
          </div>}
          {values.kind === 'skill' && <section className="metadata" id="cennik">
            <h2>Cennik usług</h2>
            {values.services.map((service, index) => <div className="fields service-editor" key={index}>
              <label>Nazwa usługi<input required maxLength={100} value={service.name} onChange={event => {
                const name = event.target.value
                update('services', values.services.map((entry, pos) => pos === index ? { ...entry, name } : entry))
              }} /></label>
              <label>Cena (zł)<input required type="number" step="0.01" min="0" max="100000" value={service.price / 100} onChange={event => {
                const price = Math.round(Number(event.target.value) * 100)
                update('services', values.services.map((entry, pos) => pos === index ? { ...entry, price } : entry))
              }} /></label>
              <button type="button" className="btn quiet" onClick={() => update('services', values.services.filter((_, pos) => pos !== index))}>Usuń pozycję cennika</button>
            </div>)}
            {values.services.length < 8 && <button type="button" className="btn quiet" onClick={() => update('services', [...values.services, { name: '', price: 0 }])}>Dodaj usługę</button>}
          </section>}
          {values.kind !== 'skill' && !profile && !hybrid && <p className="hint">Cennik dotyczy ofert umiejętności.</p>}
        </fieldset>
        {!profile && step === 4 && <section className="metadata">
          <h2>Profil gotowy do publikacji</h2>
          <p><strong>{values.name}</strong> · {values.title} · {values.city}</p>
          <p>{values.description}</p>
          {values.kind === 'skill' && values.experience_years !== null && <p>Lata doświadczenia: {values.experience_years}</p>}
          <p>{values.active ? 'Oferta pojawi się w katalogu i wyszukiwaniu AI.' : 'Oferta będzie ukryta do zmiany widoczności.'}</p>
        </section>}
        <div className="form-actions">
          {!profile && step > 1 && <button type="button" className="btn quiet" disabled={Boolean(pending)} onClick={() => setStep(current => current - 1)}>Poprzedni krok</button>}
          <button className="btn primary" type="submit" disabled={Boolean(pending)}>{profile ? 'Zapisz profil' : step === 4 ? 'Utwórz profil' : 'Dalej'}</button>
          <button type="button" className="btn quiet" onClick={onCancel}>Anuluj</button>
        </div>
        <p role="status">{pending === 'ai' ? 'Lokalny model analizuje opis…' : pending === 'cv' ? 'Lokalny model na serwerze analizuje CV…' : pending === 'save' ? 'Zapisuję profil…' : ''}</p>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </main>
  )
}
