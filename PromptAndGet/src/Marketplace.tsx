import { ArrowLeft, ArrowUpRight, Boxes, PackageCheck, Search, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { api, searchText } from './catalog'
import type { Community, Item } from './community'

const categories: Record<string, string> = { narzedzia: 'Narzędzia', agd: 'AGD', meble: 'Meble', elektronika: 'Elektronika', sport: 'Sport i rower', oswietlenie: 'Oświetlenie' }
const conditions: Record<string, string> = { 'jak-nowy': 'Jak nowy', 'bardzo-dobry': 'Bardzo dobry', dobry: 'Dobry' }
const deliveries = { courier: 'Kurier', pickup: 'Odbiór osobisty', cod: 'Kurier za pobraniem' }
const money = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' })

export function Marketplace({ community, itemId, cartOpen, navigate }: {
  community: Community; itemId: string; cartOpen: boolean; navigate: (path: string) => void
}) {
  const [items, setItems] = useState<Item[]>([])
  const [cart, setCart] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('pag-market-cart') || '[]')
      return Array.isArray(saved) ? saved.filter(item => typeof item === 'string') : []
    } catch { return [] }
  })
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [condition, setCondition] = useState('')
  const [sort, setSort] = useState('')
  const [delivery, setDelivery] = useState<keyof typeof deliveries>('courier')
  const [payment, setPayment] = useState('blik')
  const [receipt, setReceipt] = useState('')
  const [issue, setIssue] = useState('')
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState(false)
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let current = true
    api<Item[]>('market').then(data => { if (current) setItems(data) })
      .catch(error => { if (current) setIssue(error.message) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [refresh])

  useEffect(() => { sessionStorage.setItem('pag-market-cart', JSON.stringify(cart)) }, [cart])

  const selected = items.find(item => item.id === itemId)
  const availableCart = items.filter(item => item.available && cart.includes(item.id))
  const subtotal = availableCart.reduce((sum, item) => sum + item.price, 0)
  const shipping = !subtotal || delivery === 'pickup' ? 0 : (subtotal >= 35000 ? 0 : 1900) + (delivery === 'cod' ? 500 : 0)
  const visible = items.filter(item => (!category || category === item.category) && (!condition || condition === item.condition)
    && searchText([item.title, item.city, item.description].join(' ')).includes(searchText(query.trim())))
  if (sort) visible.sort((a, b) => sort === 'low' ? a.price - b.price : b.price - a.price)
  const add = (id: string) => {
    setReceipt('')
    setIssue('')
    setCart(current => current.includes(id) ? current : [...current, id])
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
      setCart([])
      setReceipt(order.id)
    } catch (error) {
      setIssue((error as Error).message)
    } finally { setPending(false); setRefresh(value => value + 1) }
  }

  if (itemId) return <main className="wrap subpage">
    <a className="back" href="/uzywane"><ArrowLeft size={17} /> Wróć do przedmiotów</a>
    {selected ? <div className="two-columns" data-nav-key="1" data-nav-container="true">
      <figure className="panel product-detail"><img src={selected.image} alt={selected.title} /></figure>
      <section className="panel content-card">
        <span className="pill">{conditions[selected.condition]}</span><h1>{selected.title}</h1>
        <p>{selected.seller} · {selected.city}</p>
        <strong className="product-price">{money.format(selected.price / 100)}</strong>
        <p>{selected.description}</p><p>{selected.condition_note}</p><ul>{selected.specs.map(spec => <li key={spec}>{spec}</li>)}</ul>
        <div className="form-actions"><button className="btn quiet" disabled={!selected.available || cart.includes(selected.id)} onClick={() => add(selected.id)}>
          {!selected.available ? 'Wyprzedany' : cart.includes(selected.id) ? 'W koszyku' : 'Dodaj do koszyka'}</button>
          <button className="btn primary" disabled={!selected.available} onClick={() => { add(selected.id); navigate('/uzywane?koszyk=1') }}>Kup teraz · demo</button></div>
      </section>
    </div> : <h1>{loading ? 'Wczytuję przedmiot…' : issue || 'Nie znaleziono przedmiotu.'}</h1>}
  </main>

  return <main className="wrap subpage">
    <div className="section-head"><div className="page-heading"><h1>Używane przedmioty</h1>
      <p>Sprzęt i rzeczy z drugiej ręki. Dostawa kurierem od 19 zł, odbiór bezpłatny.</p></div>
      <a className="btn primary" href="/uzywane?koszyk=1"><ShoppingBag size={18} /> Koszyk ({availableCart.length})</a></div>
    {issue && <p className="error" role="alert">{issue}</p>}
    {cartOpen ? <div className="two-columns">
      <section className="panel content-card" data-nav-key="1" data-nav-container="true">
        <h2><ShoppingBag size={20} /> Koszyk</h2>
        {receipt && <p className="notice" role="status">Zapisano zamówienie demonstracyjne PG-{receipt.slice(0, 8).toUpperCase()}.</p>}
        {!availableCart.length && <p>Koszyk jest pusty.</p>}
        {availableCart.map(item => <article className="cart-item" key={item.id}>
          <img src={item.image} alt="" /><div><a className="text-link" href={'/uzywane/' + item.id}>{item.title}</a><p>{money.format(item.price / 100)}</p></div>
          <button className="btn quiet" type="button" onClick={() => setCart(current => current.filter(id => id !== item.id))}>Usuń</button></article>)}
        <a className="text-link" href="/uzywane"><ArrowLeft size={16} /> Wróć do katalogu przedmiotów</a>
      </section>
      <form className="panel content-card" data-nav-key="2" data-nav-container="true" onSubmit={placeOrder}>
        <h2><PackageCheck size={20} /> Złóż zamówienie demonstracyjne</h2>
        <p>Testowy zakup zapisuje się w bazie. Nie pobiera pieniędzy i nie tworzy wysyłki.</p>
        <div className="fields">
          <label>Dostawa<select value={delivery} onChange={event => setDelivery(event.target.value as keyof typeof deliveries)}>
            {Object.entries(deliveries).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label>Płatność testowa<select disabled={delivery === 'cod'} value={delivery === 'cod' ? 'cod' : payment} onChange={event => setPayment(event.target.value)}>
            <option value="blik">BLIK</option><option value="card">Karta</option><option value="cod" disabled={delivery !== 'cod'}>Pobranie</option></select></label>
        </div>
        <dl className="facts"><dt>Przedmioty</dt><dd>{money.format(subtotal / 100)}</dd><dt>Dostawa</dt><dd>{money.format(shipping / 100)}</dd>
          <dt><strong>Razem</strong></dt><dd><strong>{money.format((subtotal + shipping) / 100)}</strong></dd></dl>
        {community.user ? <button className="btn primary" disabled={!availableCart.length || pending}>Potwierdź zamówienie demo</button> :
          <a className="btn primary" href="/logowanie?dalej=%2Fuzywane%3Fkoszyk%3D1">Zaloguj się, by zamówić</a>}
      </form>
    </div> : <>
      <section className="panel content-card market-filters" data-nav-key="1" data-nav-container="true">
        <label className="catalog-search"><Search size={18} /><input aria-label="Szukaj używanych przedmiotów" value={query} onChange={event => setQuery(event.target.value)} placeholder="Szukaj przedmiotu…" /></label>
        <label className="city-field"><span>Kategoria</span><select value={category} onChange={event => setCategory(event.target.value)}><option value="">Wszystkie</option>{Object.entries(categories).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label className="city-field"><span>Stan</span><select value={condition} onChange={event => setCondition(event.target.value)}><option value="">Dowolny</option>{Object.entries(conditions).map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label className="city-field"><span>Sortowanie</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="">Polecane</option><option value="low">Cena rosnąco</option><option value="high">Cena malejąco</option></select></label>
      </section>
      {loading && <p role="status">Wczytuję przedmioty…</p>}
      {!loading && !visible.length && <p className="panel empty">Brak przedmiotów dla tych filtrów.</p>}
      <div className="offer-grid" data-nav-key="2" data-nav-container="true">
        {visible.map(item => <article className="panel market-card" key={item.id}>
          <a href={'/uzywane/' + item.id} tabIndex={-1} aria-hidden="true"><img src={item.image} alt="" loading="lazy" /></a>
          <div className="content-card"><div className="market-badges"><span className="pill">{conditions[item.condition]}</span><span className="hint">{categories[item.category]}</span></div>
            <h2>{item.title}</h2><p>{item.city}</p><strong className="product-price">{money.format(item.price / 100)}</strong>
            <div className="form-actions"><a className="btn quiet" href={'/uzywane/' + item.id} aria-label={'Szczegóły: ' + item.title}>Szczegóły <ArrowUpRight size={16} /></a>
              <button className="btn primary" type="button" disabled={!item.available || cart.includes(item.id)} onClick={() => add(item.id)}>
                {!item.available ? 'Wyprzedany' : cart.includes(item.id) ? 'W koszyku' : 'Do koszyka'}</button></div></div>
        </article>)}
      </div>
    </>}
    {community.workspace.orders.length > 0 && <section className="panel content-card" data-nav-key="3" data-nav-container="true">
      <h2><Boxes size={20} /> Historia zamówień demo</h2>
      {community.workspace.orders.map(order => <article className="booking-row" key={order.id}>
        <div className="section-head"><strong>PG-{order.id.slice(0, 8).toUpperCase()}</strong><span>{money.format((order.subtotal + order.shipping) / 100)}</span></div>
        <p>{order.items.map(item => item.title).join(' · ')}</p>
      </article>)}
    </section>}
  </main>
}
