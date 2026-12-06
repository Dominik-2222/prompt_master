import { AppLink } from './app-links'
import { ArrowUpRight, Bell, ListChecks, Search, ShoppingBag, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from './catalog'
import type { Community, Item } from './community'
import { categories, conditions, marketLink, matchesItem, priceLabel, useMarket } from './market'
import type { Cart, NoterPosition, NoterResult } from './market'

const examples = ['krzesło, torbę, tablicę', 'krzesło, wkrętarkę, monitor', 'ekspres do kawy, lampę, rower']

function NoterTile({ entry, index, available, cart }: { entry: NoterPosition; index: number; available: Item[]; cart: Cart }) {
  const [condition, setCondition] = useState('')
  const [sort, setSort] = useState('')
  const [maxPrice, setMaxPrice] = useState('')
  const [query, setQuery] = useState('')
  const minimum = available.length ? Math.min(...available.map(item => item.price)) : null
  const maximum = available.length ? Math.max(...available.map(item => item.price)) : null
  const visible = available.filter(item => (!condition || item.condition === condition)
    && (!maxPrice || item.price <= Math.round(Number(maxPrice) * 100)) && matchesItem(item, query))
  if (sort) visible.sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price)
  const total = available.length + (entry.alternatives?.length || 0)
  const range = minimum === null || maximum === null ? '—' : minimum === maximum ? priceLabel(minimum)
    : priceLabel(minimum) + ' – ' + priceLabel(maximum)

  return <article className="panel content-card noter-tile" data-nav-key={index + 2} data-nav-container="true" aria-labelledby={'noter-pos-' + index}>
    <div className="section-head">
      <div><h3 id={'noter-pos-' + index}>{entry.name}</h3><p>Pozycja {index + 1} · {categories[entry.category] || 'Wszystkie kategorie'}</p></div>
      {available.length > 0 && <AppLink className="btn quiet" href={marketLink(entry.keyword, entry.category, available.map(item => item.id))}>Otwórz w Używanych <ArrowUpRight size={16} /></AppLink>}
    </div>
    <dl className="noter-stats">
      <div><dt>Dostępność</dt><dd><span className={total ? 'pill' : 'pill unavailable'}>{total ? 'Dostępne' : 'Czeka na ofertę'}</span></dd></div>
      <div><dt>Pasujące oferty</dt><dd>{total}</dd></div>
      <div><dt>Zakres cen</dt><dd>{range}</dd></div>
    </dl>
    {entry.alternatives?.length ? <div className="form-actions"><span>Oferty społeczności</span>
      {entry.alternatives.map(match => <AppLink className="btn quiet" key={match.id} href={'/fachowiec/' + match.id}>{match.title}{match.price != null && ' · ' + priceLabel(match.price)}</AppLink>)}</div> : null}
    {available.length > 0 && <>
      <div className="fields noter-filters" aria-label={'Filtry ofert: ' + entry.name}>
        <label>Słowo kluczowe<input value={query} onChange={event => setQuery(event.target.value)} placeholder="np. Kraków, HDMI" /></label>
        <label>Stan<select value={condition} onChange={event => setCondition(event.target.value)}><option value="">Dowolny</option>
          {Object.entries(conditions).map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
        <label>Maks. cena (zł)<input type="number" min="0" step="0.01" value={maxPrice} onChange={event => setMaxPrice(event.target.value)} /></label>
        <label>Sortowanie<select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="">Polecane</option><option value="low">Cena rosnąco</option><option value="high">Cena malejąco</option></select></label>
      </div>
      {(condition || maxPrice || query || sort) && <button className="btn quiet" onClick={() => {
        setCondition(''); setMaxPrice(''); setQuery(''); setSort('')
      }}>Resetuj filtry pozycji</button>}
      {!visible.length && <p role="status">Brak ofert spełniających filtry tej pozycji.</p>}
      <div className="noter-offers">
        {visible.map(item => <section key={item.id} className="noter-offer panel">
          <img src={item.image} alt="" width="90" height="70" loading="lazy" />
          <div><h4>{item.title}</h4><p>{item.city} · {conditions[item.condition]}</p><strong className="product-price">{priceLabel(item.price)}</strong></div>
          <div className="form-actions"><AppLink className="btn quiet" href={'/uzywane/' + item.id}>Szczegóły <ArrowUpRight size={15} /></AppLink>
            <button type="button" className="btn primary" disabled={cart.ids.includes(item.id)} onClick={() => cart.add(item.id)}>
              <ShoppingBag size={16} /> {cart.ids.includes(item.id) ? 'W koszyku' : 'Do koszyka'}</button></div>
        </section>)}
      </div>
    </>}
  </article>
}

export function NoterPage({ result: selected, setResult, community, cart, mobile }: {
  result: NoterResult | null; setResult: (value: NoterResult | null) => void; community: Community; cart: Cart; mobile: boolean
}) {
  const { items, loading, error: catalogueError } = useMarket()
  const [input, setInput] = useState('')
  const [budget, setBudget] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState<'local' | 'assisted' | null>(null)
  const [history, setHistory] = useState<NoterResult[]>([])
  const [deleting, setDeleting] = useState(false)
  const [changingPlan, setChangingPlan] = useState(false)
  const userId = community.user?.id
  const result = selected?.id ? history.find(entry => entry.id === selected.id) || selected : selected
  const activeSearch = useRef<AbortController | null>(null)
  const historyRequest = useRef<AbortController | null>(null)
  useEffect(() => {
    if (!userId) return
    async function load() {
      if (document.hidden || historyRequest.current) return
      const request = new AbortController()
      historyRequest.current = request
      try {
        const saved = await api<NoterResult[]>('noter-ai', 'GET', undefined, request.signal)
        if (!request.signal.aborted) setHistory(saved)
      } catch (issue) {
        if (!request.signal.aborted) setError((issue as Error).message)
      } finally {
        if (historyRequest.current === request) historyRequest.current = null
      }
    }
    void load()
    document.addEventListener('visibilitychange', load)
    const timer = window.setInterval(load, 2500)
    return () => {
      historyRequest.current?.abort()
      activeSearch.current?.abort()
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', load)
    }
  }, [userId])

  useEffect(() => () => activeSearch.current?.abort(), [])

  function select(entry: NoterResult) {
    setResult(entry)
    setInput(entry.query)
    setBudget(entry.budget ? String(entry.budget.limit / 100) : '')
    setDeleting(false)
    setError('')
  }

  async function updatePlan(id: number, action: 'seen' | 'delete') {
    setChangingPlan(true)
    setError('')
    try {
      await community.change('noter-ai/' + id + '/' + action, 'POST', {})
      historyRequest.current?.abort()
      setHistory(current => action === 'delete' ? current.filter(entry => entry.id !== id) :
        current.map(entry => entry.id === id ? { ...entry, new_matches: [] } : entry))
      if (action === 'delete' && selected?.id === id) { setResult(null); setInput(''); setBudget('') }
      setDeleting(false)
    } catch (issue) { setError((issue as Error).message) }
    finally { setChangingPlan(false) }
  }

  async function search(query: string, assisted = false) {
    if (!query.trim() || mobile && pending) return
    activeSearch.current?.abort()
    const request = new AbortController()
    activeSearch.current = request
    setError('')
    setDeleting(false)
    setPending(assisted ? 'assisted' : 'local')
    try {
      const match = await api<NoterResult>('noter-ai', 'POST', {
        query, assisted, total_budget: budget ? Math.round(Number(budget) * 100) : null,
      }, request.signal)
      if (request.signal.aborted) return
      setResult(match)
      setInput(query)
      if (match.id) {
        historyRequest.current?.abort()
        setHistory(current => [match, ...current.filter(entry => entry.id !== match.id)].slice(0, 12))
      }
    } catch (issue) { if (!request.signal.aborted) setError((issue as Error).message) }
    finally { if (!request.signal.aborted) setPending(null) }
  }

  const matched = result?.items.map(entry => items.filter(item => item.available && entry.ids.includes(item.id))) || []
  const allIds = [...new Set(matched.flatMap(offers => offers.map(item => item.id)))]
  const availablePositions = result?.items.filter((entry, index) => matched[index].length || entry.alternatives?.length).length || 0
  const submitting = mobile ? Boolean(pending) : pending === 'local'
  const count = items.filter(item => item.available && cart.ids.includes(item.id)).length
  return <main className="wrap subpage noter-page">
    <section className="panel content-card noter-intro" data-nav-key="1" data-nav-container="true" aria-label="Wyszukiwanie NoterAI">
      {!mobile && <div className="section-head"><div className="page-heading"><h1>NoterAI</h1>
        <p>Zapisz listę potrzeb. Gdy pojawi się pasująca oferta, dostaniesz powiadomienie tutaj.</p></div>
        <div className="form-actions"><AppLink className="btn quiet" href="/uzywane">Wszystkie używane</AppLink>
          <AppLink className="btn quiet" href="/uzywane?koszyk=1"><ShoppingBag size={17} /> Koszyk ({count})</AppLink></div></div>}
      <form className="search-bar ai-search" role="search" onSubmit={event => { event.preventDefault(); void search(input) }}>
        <label className="search-field"><ListChecks size={21} />
          <textarea aria-label="Wpisz szukane rzeczy używane" rows={2} placeholder="Np. chcę krzesło, torbę, tablicę…" maxLength={600}
            value={input} onChange={event => setInput(event.target.value)} required /></label>
        <label className="city-field"><span>Łączny budżet (zł)</span><input type="number" min="0" max="1000000" step="0.01"
          value={budget} onChange={event => setBudget(event.target.value)} /></label>
        <button type="submit" className="btn primary" disabled={submitting || !input.trim()}><Sparkles size={17} /> {submitting ? 'Sprawdzam…' : 'Sprawdź w NoterAI'}</button>
      </form>
      <div className="form-actions"><button className="btn quiet" type="button" disabled={Boolean(pending) || !input.trim()}
        onClick={() => void search(input, true)}>Zinterpretuj dłuższy opis z AI</button></div>
      <div className="examples"><span>Przykładowe listy</span>
        {examples.map(example => <button className="chip" key={example} type="button" disabled={submitting} onClick={() => {
          setInput(example); void search(example)
        }}>{example}</button>)}</div>
    </section>
    {history.some(entry => entry.new_matches?.length) && <section className="panel content-card" aria-label="Powiadomienia NoterAI">
      <h2><Bell size={20} /> Nowe dopasowania</h2>
      <ul className="owned-list">{history.filter(entry => entry.new_matches?.length).map(entry => <li key={entry.id}>
        <button type="button" className="btn quiet" onClick={() => select(entry)}>{entry.query} · Dopasowania ({entry.new_matches?.length})</button>
        <div className="form-actions">{entry.new_matches?.map(match => <AppLink className="text-link" key={match.source + match.source_id}
          href={(match.source === 'market' ? '/uzywane/' : '/fachowiec/') + match.source_id}>{match.title}</AppLink>)}</div>
        <button type="button" className="btn quiet" disabled={changingPlan}
          onClick={() => entry.id && void updatePlan(entry.id, 'seen')}>Oznacz jako przeczytane</button>
      </li>)}</ul>
    </section>}
    {(error || catalogueError) && <p role="alert" className="error">{error || catalogueError}</p>}
    {pending && <p role="status" className="panel empty">{pending === 'assisted' ? 'Model interpretuje opis listy…' : 'Sprawdzam listę w lokalnym katalogu…'}</p>}
    {!pending && !result && <section className="panel content-card"><h2><Search size={20} /> Jak działa NoterAI?</h2>
      <p>Oddziel pozycje przecinkami lub wpisz każdą w nowym wierszu. Po zalogowaniu lista zostanie zapisana i dostanie nowe dopasowania, gdy ktoś opublikuje pasującą ofertę.</p></section>}
    {result && !loading && <section className="noter-results" aria-label="Wyniki NoterAI">
      <div className="section-head"><div><h2>Zestawienie dla „{result.query}”</h2><p role="status">Dostępne pozycje: {availablePositions} z {result.items.length}</p></div>
        {userId && result.id && <button className="btn quiet" type="button" onClick={() => setDeleting(true)} disabled={deleting || changingPlan}>Usuń zapisaną listę</button>}
        {!!allIds.length && <AppLink className="btn quiet" href={marketLink(result.items.filter((_, index) => matched[index].length).map(item => item.keyword).join(', '), '', allIds)}>
          Pokaż wszystkie znalezione w Używanych <ArrowUpRight size={16} /></AppLink>}</div>
      {deleting && <div className="panel content-card">
        <p>Usunąć listę i przestać śledzić nowe oferty dla tych pozycji?</p>
        <div className="form-actions"><button type="button" className="btn primary" disabled={changingPlan}
          onClick={() => result.id && void updatePlan(result.id, 'delete')}>Potwierdź usunięcie listy</button>
          <button type="button" className="btn quiet" onClick={() => setDeleting(false)}>Anuluj</button></div>
      </div>}
      {result.interpretation === 'fallback' && <p className="hint" role="status">Analiza modelu jest chwilowo niedostępna. Wyświetlam wyniki z katalogu.</p>}
      {result.budget && <section className="panel content-card">
        <h3>Zestaw z Używanych w budżecie {priceLabel(result.budget.limit)}</h3>
        <p>Wartość przedmiotów {priceLabel(result.budget.total)} · bez kosztu dostawy</p>
        <ul>{result.budget.selected.map(item => <li key={item.id}><AppLink href={'/uzywane/' + item.id}>{item.item}</AppLink> · {priceLabel(item.price)}</li>)}</ul>
      </section>}
      {result.items.map((entry, index) => <NoterTile key={result.query + ':' + index} entry={entry} index={index} available={matched[index]} cart={cart} />)}
    </section>}
    {userId && history.length > 0 && <section className="panel content-card" data-nav-key="14" data-nav-container="true">
      <h2>Zapisane listy</h2><div className="form-actions">{history.map(entry => <button key={entry.id} className="chip"
        disabled={Boolean(pending)} onClick={() => select(entry)}>{entry.query}</button>)}</div>
    </section>}
  </main>
}
