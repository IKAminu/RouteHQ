import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Boxes, FileCheck2, Hotel, Plane, Plus, Search, Truck, Pencil, Trash2, LockKeyhole, Upload } from 'lucide-react'
import { Button, EmptyState, Field, Input, Modal, PageHeader, Select, TableShell } from '@/components/ui'
import { ImportRecords } from '@/components/ImportRecords'
import { supabase } from '@/lib/supabase'
import { money } from '@/lib/business'

const categories = [
  { value: 'Visa', icon: FileCheck2 },
  { value: 'Ticket', icon: Plane },
  { value: 'Hotel', icon: Hotel },
  { value: 'Transport', icon: Truck },
  { value: 'Custom', icon: Boxes },
] as const
type Category = typeof categories[number]['value']
type Product = { id: string; name: string; category: Category; supplier: string | null; cost_minor: number; price_minor: number; status: 'Active' | 'Archived'; notes: string | null }
type Context = { agency_id: string; plan_code: string | null }
const empty = { name: '', category: 'Visa' as Category, supplier: '', cost: '', price: '', status: 'Active' as Product['status'], notes: '' }
const columns = 'id,name,category,supplier,cost_minor,price_minor,status,notes'
const errorMessage = (e: unknown) => e && typeof e === 'object' && 'message' in e ? String(e.message) : 'Something went wrong. Please try again.'

export function ProductsPage() {
  const [agency, setAgency] = useState<Context | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [products, setProducts] = useState<Product[]>([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [form, setForm] = useState(empty)
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, setDeleting] = useState<Product | null>(null)
  const allowed = agency?.plan_code === 'growth' || agency?.plan_code === 'pro'
  const load = useCallback(async () => {
    if (!supabase) throw new Error('Database connection unavailable.')
    const { data, error } = await supabase.rpc('get_my_agency_context')
    if (error) throw error
    const context = (Array.isArray(data) ? data[0] : data) as Context | null
    if (!context?.agency_id) throw new Error('Agency workspace not found.')
    setAgency(context)
    if (!['growth', 'pro'].includes(context.plan_code || '')) { setProducts([]); return }
    const all: Product[] = []
    for (let start = 0; ; start += 500) {
      const { data: rows, error: readError } = await supabase.from('agency_products').select(columns).eq('agency_id', context.agency_id).order('id').range(start, start + 499)
      if (readError) throw readError
      all.push(...(rows || []) as Product[])
      if (!rows || rows.length < 500) break
    }
    setProducts(all)
  }, [])
  useEffect(() => {
    let active = true
    void load().catch(e => { if (active) setError(errorMessage(e)) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [load])
  const open = (product?: Product) => {
    setFormError('')
    setForm(product ? { name: product.name, category: product.category, supplier: product.supplier || '', cost: String(product.cost_minor / 100), price: String(product.price_minor / 100), status: product.status, notes: product.notes || '' } : empty)
    setEditing(product || 'new')
  }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!supabase || !agency || !allowed || !editing || busy) return
    const cost = Number(form.cost || 0), price = Number(form.price)
    if (!form.name.trim() || !form.price.trim() || !Number.isFinite(cost) || !Number.isFinite(price) || cost < 0 || price <= 0 || !Number.isSafeInteger(Math.round(cost * 100)) || !Number.isSafeInteger(Math.round(price * 100))) { setFormError('Enter a name, a valid selling price and a non-negative cost.'); return }
    setBusy(true); setFormError('')
    const values = { name: form.name.trim(), category: form.category, supplier: form.supplier.trim() || null, cost_minor: Math.round(cost * 100), price_minor: Math.round(price * 100), status: form.status, notes: form.notes.trim() || null }
    try {
      const result = editing === 'new'
        ? await supabase.from('agency_products').insert({ ...values, agency_id: agency.agency_id }).select(columns).single()
        : await supabase.from('agency_products').update(values).eq('agency_id', agency.agency_id).eq('id', editing.id).select(columns).single()
      if (result.error) throw result.error
      const saved = result.data as Product
      setProducts(current => [saved, ...current.filter(p => p.id !== saved.id)])
      setEditing(null)
    } catch (e) { setFormError(errorMessage(e)) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!supabase || !agency || !allowed || !deleting || busy) return
    setBusy(true); setFormError('')
    try {
      const { data, error } = await supabase.from('agency_products').delete().eq('agency_id', agency.agency_id).eq('id', deleting.id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('Product could not be deleted. Check your access.')
      setProducts(current => current.filter(p => p.id !== deleting.id)); setDeleting(null)
    } catch (e) { setFormError(errorMessage(e)) } finally { setBusy(false) }
  }
  const visible = products.filter(p => (!filter || p.category === filter) && [p.name, p.category, p.supplier || ''].join(' ').toLowerCase().includes(search.trim().toLowerCase()))
  const [importOpen,setImportOpen]=useState(false)
  const openImport=()=>setImportOpen(true)
  return <div className="page">
    <PageHeader title="Products" description="Manage your agency's standalone travel services and selling prices." action={allowed && <div className="page-header-actions"><Button variant="secondary" onClick={openImport}><Upload size={16}/> Import</Button><Button onClick={() => open()}><Plus size={17}/> Add product</Button></div>}/>
    {loading ? <p role="status">Loading products…</p> : error ? <div role="alert"><p>{error}</p><Button variant="secondary" onClick={() => { setError(''); setLoading(true); void load().catch(e => setError(errorMessage(e))).finally(() => setLoading(false)) }}>Retry</Button></div> : !allowed ? <div className="empty"><LockKeyhole size={22}/><strong>Available on Growth and Pro</strong><p>Upgrade your agency plan to manage standalone products.</p></div> : <>
      <div className="toolbar"><div className="table-search"><Search size={17}/><Input aria-label="Search products" placeholder="Search products…" value={search} onChange={e => setSearch(e.target.value)}/></div><Select aria-label="Filter by product type" value={filter} onChange={e => setFilter(e.target.value)}><option value="">All product types</option>{categories.map(c => <option key={c.value}>{c.value}</option>)}</Select></div>
      {!visible.length ? <EmptyState title={products.length ? 'No matching products' : 'No products yet'} text={products.length ? 'Try a different search or product type.' : 'Add a visa, ticket, hotel, transport or custom service to your catalogue.'}/> : <TableShell><table><thead><tr><th>Product</th><th>Type</th><th>Supplier</th><th>Cost</th><th>Selling price</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visible.map(p => { const Icon = categories.find(c => c.value === p.category)?.icon || Boxes; return <tr key={p.id}><td><strong>{p.name}</strong></td><td><span className="product-type"><Icon size={16}/>{p.category}</span></td><td>{p.supplier || 'Not specified'}</td><td>{money(p.cost_minor / 100)}</td><td>{money(p.price_minor / 100)}</td><td>{p.status}</td><td><div className="table-actions"><button className="row-action-trigger" aria-label={'Edit ' + p.name} onClick={() => open(p)}><Pencil size={16}/></button><button className="row-action-trigger" aria-label={'Delete ' + p.name} onClick={() => { setFormError(''); setDeleting(p) }}><Trash2 size={16}/></button></div></td></tr> })}</tbody></table></TableShell>}
    </>}
    {editing && <Modal title={editing === 'new' ? 'Add product' : 'Edit product'} description="Set the service details and agency pricing." onClose={() => { if (!busy) setEditing(null) }}>
      <form className="product-form" onSubmit={save}>
        <Field label="Product type"><Select value={form.category} onChange={e => setForm({ ...form, category: e.target.value as Category })}>{categories.map(c => <option key={c.value}>{c.value}</option>)}</Select></Field>
        <Field label="Product name"><Input required maxLength={160} placeholder={form.category === 'Custom' ? 'e.g. Personal tour guide' : 'e.g. Saudi tourist visa'} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}/></Field>
        <Field label="Supplier (optional)"><Input maxLength={160} value={form.supplier} onChange={e => setForm({ ...form, supplier: e.target.value })}/></Field>
        <div className="product-form-row"><Field label="Cost (NGN)"><Input type="number" min="0" step="0.01" value={form.cost} onChange={e => setForm({ ...form, cost: e.target.value })}/></Field><Field label="Selling price (NGN)"><Input required type="number" min="0.01" step="0.01" value={form.price} onChange={e => setForm({ ...form, price: e.target.value })}/></Field></div>
        <Field label="Status"><Select value={form.status} onChange={e => setForm({ ...form, status: e.target.value as Product['status'] })}><option>Active</option><option>Archived</option></Select></Field>
        <Field label="Notes (optional)"><textarea className="field" rows={3} maxLength={4000} value={form.notes} onChange={e => setForm({ ...form, notes: e.target.value })}/></Field>
        {formError && <p role="alert">{formError}</p>}<div className="product-form-actions"><Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save product'}</Button></div>
      </form>
    </Modal>}
    {deleting && <Modal title="Delete product" description={'Delete ' + deleting.name + ' from the catalogue?'} onClose={() => { if (!busy) setDeleting(null) }}><div className="product-form">{formError && <p role="alert">{formError}</p>}<div className="product-form-actions"><Button variant="secondary" disabled={busy} onClick={() => setDeleting(null)}>Cancel</Button><Button variant="danger" disabled={busy} onClick={() => void remove()}>{busy ? 'Deleting…' : 'Delete product'}</Button></div></div></Modal>}
    {importOpen && <ImportRecords kind="product" onClose={()=>{setImportOpen(false);setLoading(true);void load().catch(e=>setError(errorMessage(e))).finally(()=>setLoading(false))}}/>}
  </div>
}
