import { ArrowUpRight, ListChecks, Search, ShoppingBag, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from './catalog'
import type { Item } from './community'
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
  const range = minimum === null || maximum === null ? '—' : minimum === maximum ? priceLabel(minimum)
    : priceLabel(minimum) + ' – ' + priceLabel(maximum)

  return <article className="panel content-card noter-tile" data-nav-key={index + 2} data-nav-container="true" aria-labelledby={'noter-pos-' + index}>
    <div className="section-head">
      <div><h3 id={'noter-pos-' + index}>{entry.name}</h3><p>Pozycja {index + 1} · {categories[entry.category] || 'Wszystkie kategorie'}</p></div>
      <a className="btn quiet" href={marketLink(entry.keyword, entry.category, available.map(item => item.id))}>Otwórz w Używanych <ArrowUpRight size={16} /></a>
    </div>
    <dl className="noter-stats">
      <div><dt>Dostępność</dt><dd><span className={available.length ? 'pill' : 'pill unavailable'}>{available.length ? 'Dostępne' : 'Brak w katalogu'}</span></dd></div>
      <div><dt>Pasujące oferty</dt><dd>{available.length}</dd></div>
      <div><dt>Zakres cen</dt><dd>{range}</dd></div>
    </dl>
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
          <div className="form-actions"><a className="btn quiet" href={'/uzywane/' + item.id}>Szczegóły <ArrowUpRight size={15} /></a>
            <button type="button" className="btn primary" disabled={cart.ids.includes(item.id)} onClick={() => cart.add(item.id)}>
              <ShoppingBag size={16} /> {cart.ids.includes(item.id) ? 'W koszyku' : 'Do koszyka'}</button></div>
        </section>)}
      </div>
    </>}
  </article>
}

export function NoterPage({ result, setResult, userId, cart }: {
  result: NoterResult | null; setResult: (value: NoterResult) => void; userId: string | undefined; cart: Cart
}) {
  const { items, loading, error: catalogueError } = useMarket()
  const [input, setInput] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [history, setHistory] = useState<NoterResult[]>([])
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    let current = true
    if (userId) void api<NoterResult[]>('noter-ai').then(saved => {
      if (current) setHistory(latest => [...latest, ...saved.filter(entry => !latest.some(item => item.query === entry.query))].slice(0, 12))
    }).catch(issue => { if (current) setError((issue as Error).message) })
    return () => { current = false; mounted.current = false }
  }, [userId])

  async function search(query: string) {
    if (!query.trim() || pending) return
    setError('')
    setPending(true)
    try {
      const match = await api<NoterResult>('noter-ai', 'POST', { query })
      if (!mounted.current) return
      setResult(match)
      setInput('')
      if (match.id) setHistory(current => [match, ...current.filter(entry => entry.query !== match.query)].slice(0, 12))
    } catch (issue) { if (mounted.current) setError((issue as Error).message) }
    finally { if (mounted.current) setPending(false) }
  }

  const matched = result?.items.map(entry => items.filter(item => item.available && entry.ids.includes(item.id))) || []
  const allIds = [...new Set(matched.flatMap(offers => offers.map(item => item.id)))]
  const availablePositions = matched.filter(offers => offers.length).length
  const count = items.filter(item => item.available && cart.ids.includes(item.id)).length
  return <main className="wrap subpage noter-page">
    <section className="panel content-card noter-intro" data-nav-key="1" data-nav-container="true" aria-label="Wyszukiwanie NoterAI">
      <div className="section-head"><div className="page-heading"><h1>NoterAI</h1>
        <p>Wpisz listę rzeczy używanych. Sprawdzisz dostępność, ceny i pasujące oferty w kolejności z listy.</p></div>
        <div className="form-actions"><a className="btn quiet" href="/uzywane">Wszystkie używane</a>
          <a className="btn quiet" href="/uzywane?koszyk=1"><ShoppingBag size={17} /> Koszyk ({count})</a></div></div>
      <form className="search-bar ai-search" role="search" onSubmit={event => { event.preventDefault(); void search(input) }}>
        <label className="search-field"><ListChecks size={21} />
          <textarea aria-label="Wpisz szukane rzeczy używane" rows={2} placeholder="Np. chcę krzesło, torbę, tablicę…" maxLength={600}
            value={input} onChange={event => setInput(event.target.value)} required disabled={pending} /></label>
        <button className="btn primary" disabled={pending || !input.trim()}><Sparkles size={17} /> {pending ? 'Sprawdzam…' : 'Sprawdź w NoterAI'}</button>
      </form>
      <div className="examples"><span>Przykładowe listy</span>
        {examples.map(example => <button className="chip" key={example} type="button" disabled={pending} onClick={() => {
          setInput(example); void search(example)
        }}>{example}</button>)}</div>
    </section>
    {(error || catalogueError) && <p role="alert" className="error">{error || catalogueError}</p>}
    {pending && <p role="status" className="panel empty">Sprawdzam listę w lokalnym katalogu…</p>}
    {!pending && !result && <section className="panel content-card"><h2><Search size={20} /> Jak działa NoterAI?</h2>
      <p>Oddziel pozycje przecinkami lub wpisz każdą w nowym wierszu. Przy brakującym przedmiocie zobaczysz status dostępności i skrót do wyszukiwania w katalogu.</p></section>}
    {!pending && result && !loading && <section className="noter-results" aria-label="Wyniki NoterAI">
      <div className="section-head"><div><h2>Zestawienie dla „{result.query}”</h2><p role="status">Dostępne pozycje: {availablePositions} z {result.items.length}</p></div>
        {!!allIds.length && <a className="btn quiet" href={marketLink(result.items.filter((_, index) => matched[index].length).map(item => item.keyword).join(', '), '', allIds)}>
          Pokaż wszystkie znalezione w Używanych <ArrowUpRight size={16} /></a>}</div>
      {result.items.map((entry, index) => <NoterTile key={result.query + ':' + index} entry={entry} index={index} available={matched[index]} cart={cart} />)}
    </section>}
    {userId && history.length > 0 && <section className="panel content-card" data-nav-key="14" data-nav-container="true">
      <h2>Ostatnie listy</h2><div className="form-actions">{history.map(entry => <button key={entry.id} className="chip"
        disabled={pending} onClick={() => { setResult(entry); setError('') }}>{entry.query}</button>)}</div>
    </section>}
  </main>
}
