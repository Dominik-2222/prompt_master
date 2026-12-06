import { AppLink } from './app-links'
import { ArrowLeft, ArrowUpRight, Boxes, PackageCheck, Search, ShoppingBag } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import type { Community } from './community'
import { categories, conditions, matchesItem, priceLabel, useMarket } from './market'
import type { Cart } from './market'

const deliveries = { courier: 'Kurier', pickup: 'Odbiór osobisty', cod: 'Kurier za pobraniem' }

export function Marketplace({ community, itemId, cartOpen, navigate, cart, initialQuery, initialCategory, matchedIds }: {
  community: Community; itemId: string; cartOpen: boolean; navigate: (path: string) => void; cart: Cart
  initialQuery: string; initialCategory: string; matchedIds: string[]
}) {
  const { items, loading, error: catalogueError, reload } = useMarket()
  const [query, setQuery] = useState(initialQuery)
  const [category, setCategory] = useState(Object.hasOwn(categories, initialCategory) ? initialCategory : '')
  const [fromNoter, setFromNoter] = useState(matchedIds.length > 0)
  const [condition, setCondition] = useState('')
  const [sort, setSort] = useState('')
  const [delivery, setDelivery] = useState<keyof typeof deliveries>('courier')
  const [payment, setPayment] = useState('blik')
  const [receipt, setReceipt] = useState('')
  const [issue, setIssue] = useState('')
  const [pending, setPending] = useState(false)
  const selected = items.find(item => item.id === itemId || item.export_id === itemId)
  const availableCart = items.filter(item => item.available && cart.ids.includes(item.id))
  const subtotal = availableCart.reduce((sum, item) => sum + item.price, 0)
  const shipping = !subtotal || delivery === 'pickup' ? 0 : (subtotal >= 35000 ? 0 : 1900) + (delivery === 'cod' ? 500 : 0)
  const visible = items.filter(item => (!category || category === item.category) && (!condition || condition === item.condition)
    && (fromNoter ? item.available && matchedIds.includes(item.id) : matchesItem(item, query)))
  if (sort) visible.sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price)
  const add = (id: string) => {
    setReceipt('')
    setIssue('')
    cart.add(id)
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!availableCart.length) return
    setIssue('')
    setPending(true)
    try {
      const order = await community.change<{ id: string; total: number }>('orders', 'POST', {
        items: availableCart.map(item => item.id), delivery, payment: delivery === 'cod' ? 'cod' : payment,
      })
      cart.clear()
      setReceipt(order.id)
    } catch (error) {
      setIssue((error as Error).message)
    } finally { setPending(false); reload() }
  }

  if (itemId) return <main className="wrap subpage">
    <AppLink className="back" href="/uzywane"><ArrowLeft size={17} /> Wróć do przedmiotów</AppLink>
    {selected ? <div className="two-columns" data-nav-key="1" data-nav-container="true">
      <figure className="panel product-detail"><img src={selected.image} alt={selected.title} /></figure>
      <section className="panel content-card">
        <span className="pill">{conditions[selected.condition]}</span><h1>{selected.title}</h1>
        <p>{selected.seller} · {selected.city}</p>
        <strong className="product-price">{priceLabel(selected.price)}</strong>
        <p>{selected.description}</p><p>{selected.condition_note}</p><ul>{selected.specs.map(spec => <li key={spec}>{spec}</li>)}</ul>
        <div className="form-actions"><button className="btn quiet" disabled={!selected.available || cart.ids.includes(selected.id)} onClick={() => add(selected.id)}>
          {!selected.available ? 'Wyprzedany' : cart.ids.includes(selected.id) ? 'W koszyku' : 'Dodaj do koszyka'}</button>
          <button className="btn primary" disabled={!selected.available} onClick={() => { add(selected.id); navigate('/uzywane?koszyk=1') }}>Przejdź do koszyka</button></div>
      </section>
    </div> : <h1>{loading ? 'Wczytuję przedmiot…' : catalogueError || 'Nie znaleziono przedmiotu.'}</h1>}
  </main>

  return <main className="wrap subpage">
    <div className="section-head"><div className="page-heading"><h1>{cartOpen ? 'Koszyk' : 'Używane przedmioty'}</h1>
      {!cartOpen && <p>Sprawdź ceny, stan i sposób odbioru rzeczy z drugiej ręki.</p>}</div>
      {!cartOpen && <div className="form-actions"><AppLink className="btn quiet" href="/noter-ai">Sprawdź listę w NoterAI</AppLink>
        <AppLink className="btn primary" href="/uzywane?koszyk=1"><ShoppingBag size={18} /> Koszyk ({availableCart.length})</AppLink></div>}</div>
    {(issue || catalogueError) && <p className="error" role="alert">{issue || catalogueError}</p>}
    {cartOpen ? <div className="two-columns">
      <section className="panel content-card" data-nav-key="1" data-nav-container="true">
        <h2><ShoppingBag size={20} /> Przedmioty w koszyku</h2>
        {receipt && <p className="notice" role="status">Zapisano zamówienie PG-{receipt.slice(0, 8).toUpperCase()}.</p>}
        {loading ? <p role="status">Wczytuję koszyk…</p> : !availableCart.length && <p>{receipt ? 'Zamówienie znajdziesz w historii poniżej.' : 'Koszyk jest pusty. Wybierz przedmiot z katalogu.'}</p>}
        {availableCart.map(item => <article className="cart-item" key={item.id}>
          <img src={item.image} alt="" /><div><AppLink className="text-link" href={'/uzywane/' + item.id}>{item.title}</AppLink><p>{priceLabel(item.price)}</p></div>
          <button className="btn quiet" type="button" onClick={() => cart.remove(item.id)}>Usuń</button></article>)}
        <AppLink className="text-link" href="/uzywane"><ArrowLeft size={16} /> Wróć do katalogu przedmiotów</AppLink>
      </section>
      {availableCart.length > 0 && <form className="panel content-card" data-nav-key="2" data-nav-container="true" onSubmit={placeOrder}>
        <h2><PackageCheck size={20} /> Podsumowanie zamówienia</h2>
        <p>Zamówienie zapisuje się w Twojej historii. Płatność i dostawa są symulowane.</p>
        <div className="fields">
          <label>Dostawa<select value={delivery} onChange={event => setDelivery(event.target.value as keyof typeof deliveries)}>
            {Object.entries(deliveries).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Płatność testowa<select disabled={delivery === 'cod'} value={delivery === 'cod' ? 'cod' : payment} onChange={event => setPayment(event.target.value)}>
            <option value="blik">BLIK</option><option value="card">Karta</option><option value="cod" disabled={delivery !== 'cod'}>Pobranie</option></select></label>
        </div>
        <dl className="facts"><dt>Przedmioty</dt><dd>{priceLabel(subtotal)}</dd><dt>Dostawa</dt><dd>{priceLabel(shipping)}</dd>
          <dt><strong>Razem</strong></dt><dd><strong>{priceLabel((subtotal + shipping))}</strong></dd></dl>
        {community.user ? <button className="btn primary" disabled={!availableCart.length || pending}>Zapisz zamówienie</button> :
          <AppLink className="btn primary" href="/logowanie?dalej=%2Fuzywane%3Fkoszyk%3D1">Zaloguj się, by zamówić</AppLink>}
      </form>}
    </div> : <>
      <section className="panel content-card market-filters" data-nav-key="1" data-nav-container="true">
        <label className="catalog-search"><Search size={18} /><input aria-label="Szukaj używanych przedmiotów" value={query} onChange={event => { setQuery(event.target.value); setFromNoter(false) }} placeholder="Szukaj przedmiotu…" /></label>
        <label className="city-field"><span>Kategoria</span><select value={category} onChange={event => setCategory(event.target.value)}><option value="">Wszystkie</option>{Object.entries(categories).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label className="city-field"><span>Stan</span><select value={condition} onChange={event => setCondition(event.target.value)}><option value="">Dowolny</option>{Object.entries(conditions).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label className="city-field"><span>Sortowanie</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="">Polecane</option><option value="low">Cena rosnąco</option><option value="high">Cena malejąco</option></select></label>
        {(query || category || condition || sort || fromNoter) && <button className="btn quiet" type="button" onClick={() => {
          setQuery(''); setCategory(''); setCondition(''); setSort(''); setFromNoter(false)
        }}>Resetuj filtry</button>}
      </section>
      {fromNoter && <p className="hint">Oferty wskazane przez NoterAI</p>}
      {loading && <p role="status">Wczytuję przedmioty…</p>}
      {!loading && !visible.length && <p className="panel empty">Brak przedmiotów dla tych filtrów.</p>}
      <div className="offer-grid" data-nav-key="2" data-nav-container="true">
        {visible.map(item => <article className="panel market-card" key={item.id}>
          <AppLink href={'/uzywane/' + item.id} tabIndex={-1} aria-hidden="true"><img src={item.image} alt="" loading="lazy" /></AppLink>
          <div className="content-card"><div className="market-badges"><span className="pill">{conditions[item.condition]}</span><span className="hint">{categories[item.category]}</span></div>
            <h2>{item.title}</h2><p>{item.city}</p><strong className="product-price">{priceLabel(item.price)}</strong>
            <div className="form-actions"><AppLink className="btn quiet" href={'/uzywane/' + item.id} aria-label={'Szczegóły: ' + item.title}>Szczegóły <ArrowUpRight size={16} /></AppLink>
              <button className="btn primary" type="button" disabled={!item.available || cart.ids.includes(item.id)} onClick={() => add(item.id)}>
                {!item.available ? 'Wyprzedany' : cart.ids.includes(item.id) ? 'W koszyku' : 'Do koszyka'}</button></div></div>
        </article>)}
      </div>
    </>}
    {community.workspace.orders.length > 0 && <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <h2><Boxes size={20} /> Historia zamówień</h2>
      {community.workspace.orders.map(order => <article className="booking-row" key={order.id}>
        <div className="section-head"><strong>PG-{order.id.slice(0, 8).toUpperCase()}</strong><span>{priceLabel((order.subtotal + order.shipping))}</span></div>
        <p>{order.items.map(item => item.title).join(' · ')}</p>
      </article>)}
    </section>}
  </main>
}
