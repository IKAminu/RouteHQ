import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Download, FileText, FileUp, LoaderCircle, LockKeyhole, Search, ShieldCheck, Trash2, X, Eye, Printer, ChevronDown } from 'lucide-react'
import { Button, Input, PageHeader } from '@/components/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { supabase } from '@/lib/supabase'
import { money } from '@/lib/business'

type Agency = { id: string; name: string; email?: string | null; phone?: string | null; website_url?: string | null; logo_path?: string | null; address?: string | null }
type Context = { agency_id: string; plan_code: string | null }
type Audience = 'internal' | 'customer'
const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[char]!))
const fmt = (value?: string | null) => value ? new Date(value.length === 10 ? value + 'T12:00:00' : value).toLocaleDateString(undefined, { day:'numeric', month:'short', year:'numeric' }) : 'Not provided'
const row = (label: string, value: unknown) => value !== undefined && value !== null && String(value).trim() !== '' ? `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>` : ''
const section = (title: string, rows: string) => rows ? `<section><h2>${escapeHtml(title)}</h2><table>${rows}</table></section>` : ''
const currency = (value: number) => money(value)
const makeDocument = (agency: Agency, logoUrl: string, title: string, reference: string, status: string, content: string) => {
  const generated = new Date().toLocaleString()
  const logo = logoUrl ? `<img class="logo" src="${escapeHtml(logoUrl)}" alt="Agency logo" />` : `<div class="agency-name">${escapeHtml(agency.name)}</div>`
  const contact = [agency.email, agency.phone, agency.website_url].filter(Boolean).map(escapeHtml).join(' · ')
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · ${escapeHtml(reference)}</title><style>
  @page{size:A4;margin:18mm 16mm 22mm}*{box-sizing:border-box}body{font:12px/1.55 Arial,sans-serif;color:#20242b;margin:0}.head{text-align:center;padding:8px 0 22px;border-bottom:2px solid #e8ebef;margin-bottom:22px}.logo{max-width:170px;max-height:72px;object-fit:contain}.agency-name{font-size:19px;font-weight:700}.eyebrow{font-size:9px;letter-spacing:1.7px;text-transform:uppercase;color:#7b8490;margin-top:8px}.title{font-size:22px;margin:8px 0 4px}.meta{font-size:10px;color:#6d7580}.status{display:inline-block;border-radius:99px;padding:4px 11px;background:#fff3df;color:#985b00;font-size:10px;font-weight:700;margin-top:10px}section{margin:0 0 20px;break-inside:auto}h2{font-size:12px;text-transform:uppercase;letter-spacing:.8px;border-bottom:1px solid #e5e8ec;padding-bottom:6px;margin:0 0 8px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #edf0f2;vertical-align:top}th{width:34%;font-weight:600;color:#6a727c}td{overflow-wrap:anywhere}.note{background:#f6f7f8;padding:11px 13px;border-radius:6px;margin:12px 0}.footer{position:fixed;bottom:-14mm;left:0;right:0;border-top:1px solid #e5e8ec;padding-top:8px;display:grid;grid-template-columns:1fr 1.5fr 1fr;gap:10px;font-size:8px;color:#78808a}.footer strong{color:#4b535d}.footer div:last-child{text-align:right}.page-number:after{content:counter(page)}@media screen{body{max-width:800px;margin:30px auto;padding:30px;box-shadow:0 3px 28px #0002}.footer{position:static;margin-top:40px}.print{position:fixed;right:20px;top:20px;background:#20242b;color:white;border:0;padding:10px 16px;border-radius:7px;cursor:pointer}}@media print{.print{display:none}}
  </style></head><body><button class="print" onclick="window.print()">Download / Print PDF</button><header class="head">${logo}<div class="eyebrow">${escapeHtml(agency.name)}</div><h1 class="title">${escapeHtml(title)}</h1><div class="meta">Reference: ${escapeHtml(reference)} · Generated: ${escapeHtml(generated)}</div>${status ? `<div class="status">${escapeHtml(status)}</div>` : ''}</header>${content}<footer class="footer"><div><strong>${escapeHtml(agency.name)}</strong><br>${contact}</div><div>Confidential. Intended only for the individual named in this document and authorised agency personnel.</div><div><strong>RouteHQ</strong><br>Prepared with RouteHQ · Page <span class="page-number"></span></div></footer></body></html>`
}
function openPdf(html: string) {
  const popup = window.open('', '_blank')
  if (!popup) { window.alert('Allow pop-ups for RouteHQ to generate this document.'); return }
  popup.opener = null; popup.document.open(); popup.document.write(html); popup.document.close()
}
export function DocumentsPage() {
  const [searchParams] = useSearchParams()
  const linkedType = searchParams.get('type')
  const linkedId = searchParams.get('id')
  const linkedRecord = Boolean(linkedId && ['lead', 'customer', 'booking'].includes(linkedType || ''))
  const { leads, customers, bookings, travellers, packages, payments, documents, deleteRecords } = useAppStore()
  const [agency, setAgency] = useState<Agency | null>(null)
  const [logoUrl, setLogoUrl] = useState('')
  const [plan, setPlan] = useState('basic')
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'generate'|'uploaded'>('generate')
  const [type, setType] = useState<'lead'|'customer'|'booking'>(() => linkedType === 'customer' || linkedType === 'booking' ? linkedType : 'lead')
  const [recordId, setRecordId] = useState(linkedId || '')
  const [audience, setAudience] = useState<Audience>('internal')
  const [search, setSearch] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadOwner, setUploadOwner] = useState<'traveller'|'payment'|'booking'>('booking')
  const [ownerId, setOwnerId] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [signedFiles, setSignedFiles] = useState<Record<string,string>>({})
  const [error, setError] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [previewLoaded, setPreviewLoaded] = useState(false)

  useEffect(() => {
    let active = true
    const load = async () => {
      if (!supabase) { setError('Database connection unavailable.'); setLoading(false); return }
      const { data: contextData, error: contextError } = await supabase.rpc('get_my_agency_context')
      if (contextError) throw contextError
      const context = (Array.isArray(contextData) ? contextData[0] : contextData) as Context | null
      if (!context?.agency_id) throw new Error('Agency workspace not found.')
      const { data, error: agencyError } = await supabase.from('agencies').select('id,name,email,phone,website_url,logo_path').eq('id', context.agency_id).single()
      if (agencyError) throw agencyError
      let signedLogo = ''
      if (data.logo_path) {
        const { data: signed } = await supabase.storage.from('routehq-brand-assets').createSignedUrl(data.logo_path, 3600)
        signedLogo = signed?.signedUrl || ''
      }
      if (!active) return
      setAgency(data as Agency); setLogoUrl(signedLogo); setPlan(context.plan_code || 'basic'); setLoading(false)
    }
    void load().catch((reason) => { if (active) { setError(reason instanceof Error ? reason.message : 'Could not load agency details.'); setLoading(false) } })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!supabase || !documents.length) { setSignedFiles({}); return }
    let active = true
    Promise.all(documents.map(async (item) => {
      if (/^https:\/\//i.test(item.url)) return [item.id, item.url] as const
      const { data } = await supabase!.storage.from('routehq-documents').createSignedUrl(item.url, 900)
      return [item.id, data?.signedUrl || ''] as const
    })).then((entries) => { if (active) setSignedFiles(Object.fromEntries(entries)) })
    return () => { active = false }
  }, [documents])

  const options = useMemo(() => type === 'lead'
    ? leads.map((item) => ({ value:item.id, label:`${item.name} · ${item.reference || item.status}` }))
    : type === 'customer'
      ? customers.map((item) => ({ value:item.id, label:`${item.name} · ${item.reference}` }))
      : bookings.map((item) => ({ value:item.id, label:`${item.reference} · ${customers.find(c=>c.id===item.customerId)?.name || 'Customer'}` })), [type,leads,customers,bookings])
  useEffect(() => { if (!options.length) return; if (!options.some((item)=>item.value===recordId)) setRecordId(options[0]?.value || '') }, [options,recordId])

  const buildDocument = () => {
    if (!agency) return
    let title = '', ref = '', status = '', content = ''
    if (type === 'lead') {
      const lead = leads.find((item)=>item.id===recordId); if (!lead) return
      title = 'Lead Application Record'; ref = lead.reference || lead.id; status = lead.status
      content = section('Applicant information', row('Full name',lead.name)+row('Phone',lead.phone)+row('Email',lead.email)+row('Application reference',ref)+row('Status',lead.status))
        + section('Travel interest',row('Service',lead.service)+row('Destination / travel period',lead.travelPeriod)+row('Preferred departure date',fmt(lead.preferredDepartureDate))+row('Departure location',lead.departureLocation)+row('Number of travellers',lead.groupSize)+row('Lead source',lead.source)+row('Received',fmt(lead.receivedAt))+row('Follow-up date',fmt(lead.followUp)))
        + (lead.notes ? `<section><h2>Application notes</h2><div class="note">${escapeHtml(lead.notes)}</div></section>` : '')
    } else if (type === 'customer') {
      const customer = customers.find((item)=>item.id===recordId); if (!customer) return
      title = audience === 'internal' ? 'Customer Profile · Internal' : 'Customer Profile'; ref = customer.reference || customer.id
      const customerBookings = bookings.filter((item)=>item.customerId===customer.id)
      const customerPayments = payments.filter((item)=>item.customerId===customer.id)
      const customerTravellers = travellers.filter((item)=>item.customerId===customer.id || customerBookings.some(b=>b.id===item.bookingId))
      const bookingRows = customerBookings.map((b)=>row(b.reference,`${b.status} · ${b.packageName || 'Individual service'} · ${fmt(b.departureDate)}`)).join('')
      const paymentRows = customerPayments.filter(p=>audience==='internal' || p.status==='Confirmed').map(p=>row(`${p.reference} · ${fmt(p.date)}`,`${currency(p.amount)} NGN · ${p.status}`)).join('')
      const travellerRows = customerTravellers.map(t=>row(t.name,`${t.nationality} · ${t.status}`)).join('')
      content = section('Customer information',row('Full name',customer.name)+row('Phone',customer.phone)+row('Email',customer.email)+row('Nationality',customer.nationality)+row('City',customer.city)+row('Customer reference',ref))
        + section('Travellers',travellerRows)+section('Booking history',bookingRows)+section('Payment history',paymentRows)
      if (audience==='internal') content += section('Account summary',row('Total confirmed payments',`${currency(customerPayments.filter(p=>p.status==='Confirmed').reduce((s,p)=>s+p.amount,0))}`)+row('Internal notes',customer.notes))
    } else {
      const booking = bookings.find((item)=>item.id===recordId); if (!booking) return
      const customer = customers.find((item)=>item.id===booking.customerId)
      const bookingTravellers = travellers.filter((item)=>item.bookingId===booking.id)
      const bookingPayments = payments.filter((item)=>item.bookingId===booking.id)
      const pkg = packages.find((item)=>item.id===booking.packageId)
      title = 'Booking Itinerary & Record'; ref = booking.reference || booking.id; status = booking.status
      content = section('Booking information',row('Booking reference',ref)+row('Status',booking.status)+row('Booking date',fmt(booking.bookingDate))+row('Customer',customer?.name)+row('Customer phone',customer?.phone)+row('Customer email',customer?.email))
        + section('Travel itinerary',row('Service / package',pkg?.name || booking.packageName || 'Individual travel service')+row('Destination',pkg?.destination)+row('Departure location',pkg?.departureLocation)+row('Departure date',fmt(booking.departureDate))+row('Return date',fmt(booking.returnDate))+row('Airline',booking.travelDetails?.airline)+row('Flight number',booking.travelDetails?.flightNumber)+row('PNR / booking reference',booking.travelDetails?.pnr)+row('Departure airport',booking.travelDetails?.departureAirport)+row('Arrival airport',booking.travelDetails?.arrivalAirport)+row('Departure time',booking.travelDetails?.departureTime)+row('Arrival time',booking.travelDetails?.arrivalTime)+row('Terminal',booking.travelDetails?.terminal)+row('Ticket number',booking.travelDetails?.ticketNumber)+row('Accommodation',booking.travelDetails?.accommodation)+row('Additional services',booking.travelDetails?.additionalServices))
        + section('Travellers',bookingTravellers.map(t=>row(t.name,`${t.nationality} · ${t.status}`)).join(''))
        + section('Booking summary',row('Agreed amount',`${currency(booking.agreedPrice)}`)+row('Payments received',`${currency(bookingPayments.filter(p=>p.status==='Confirmed').reduce((s,p)=>s+p.amount,0))}`)+(audience==='internal' ? row('Outstanding balance',`${currency(Math.max(0,booking.agreedPrice-bookingPayments.filter(p=>p.status==='Confirmed').reduce((s,p)=>s+p.amount,0)))}`) : ''))
    }
    return makeDocument(agency,logoUrl,title,ref,status,content)
  }

  const previewHtml = buildDocument() || ''
  const generate = () => { if (!previewHtml) return; openPdf(previewHtml) }

  useEffect(() => { setPreviewLoaded(false) }, [previewHtml])
  useEffect(() => { if (linkedRecord && !locked && agency && recordId) setPreviewOpen(true) }, [linkedRecord,locked,agency,recordId])

  const upload = async () => {
    if (!supabase || !agency || !file || !ownerId) return
    setUploading(true); setError('')
    const allowed = ['application/pdf','image/jpeg','image/png','image/webp']
    if (!allowed.includes(file.type) || file.size > 25*1024*1024) { setError('Choose a PDF, JPG, PNG or WebP file up to 25 MB.'); setUploading(false); return }
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g,'_').slice(-100)
    const path = `${agency.id}/${ownerId}/${crypto.randomUUID()}-${safeName}`
    try {
      const { error: storageError } = await supabase.storage.from('routehq-documents').upload(path,file,{contentType:file.type,upsert:false})
      if (storageError) throw storageError
      const insert = { agency_id:agency.id, [uploadOwner+'_id']:ownerId, document_type:uploadOwner==='traveller'?'Supporting document':uploadOwner==='payment'?'Payment evidence':'Supplier / airline confirmation', file_name:file.name, storage_path:path, mime_type:file.type, file_size_bytes:file.size }
      const { data, error: dbError } = await supabase.from('documents').insert(insert).select('id,created_at').single()
      if (dbError) { await supabase.storage.from('routehq-documents').remove([path]); throw dbError }
      window.location.reload()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Upload failed.') }
    finally { setUploading(false) }
  }

  const filtered = documents.filter((item)=>[item.name,item.category,item.relatedReference,item.relatedType].join(' ').toLowerCase().includes(search.toLowerCase()))
  const locked = !['growth','pro'].includes(plan)
  if (loading) return <div className="p-8 text-sm text-neutral-500"><LoaderCircle className="mr-2 inline animate-spin" size={16}/>Loading documents…</div>
  return <div className="space-y-6">
    <PageHeader title={linkedRecord ? 'Generate document' : 'Documents'} description={linkedRecord ? 'Prepare an agency-branded document for this record.' : 'Manage uploaded files and generate agency-branded PDFs.'} />
    {error && <div role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 p-3 text-sm text-red-600">{error}</div>}
    {<>
      {!linkedRecord && <div className="flex flex-wrap gap-2 border-b border-neutral-200 pb-3 dark:border-neutral-800"><button className={tab==='generate'?'rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-neutral-900':'rounded-lg px-4 py-2 text-sm text-neutral-500'} onClick={()=>setTab('generate')}>Generate documents</button><button className={tab==='uploaded'?'rounded-lg bg-neutral-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-neutral-900':'rounded-lg px-4 py-2 text-sm text-neutral-500'} onClick={()=>setTab('uploaded')}>Uploaded files ({documents.length})</button></div>}
      {tab==='generate' ? (locked ? <section className="rounded-2xl border border-neutral-200 p-6 dark:border-neutral-800"><LockKeyhole className="mb-3 text-orange-500"/><h2 className="text-lg font-semibold">Branded documents are available on Growth and Pro</h2><p className="mt-2 text-sm text-neutral-500">Upgrade your agency plan to generate branded lead, customer and booking documents.</p></section> : <section className="rounded-2xl border border-neutral-200 p-5 dark:border-neutral-800"><div className="mb-4 flex items-center gap-2"><FileText size={18}/><h2 className="font-semibold">Generate a document</h2></div><p className="mb-5 text-sm text-neutral-500">PDFs are generated in this browser and downloaded through your browser's print-to-PDF option. RouteHQ does not retain generated copies.</p><div className="grid gap-4 md:grid-cols-2">{!linkedRecord && <><label className="text-sm">Document type<select className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent p-2.5 dark:border-neutral-700" value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="lead">Lead application</option><option value="customer">Customer profile</option><option value="booking">Booking itinerary</option></select></label><label className="text-sm">Record<select className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent p-2.5 dark:border-neutral-700" value={recordId} onChange={e=>setRecordId(e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label></>}{type!=='lead' && <label className="text-sm">Document audience<select className="mt-1 w-full rounded-lg border border-neutral-200 bg-transparent p-2.5 dark:border-neutral-700" value={audience} onChange={e=>setAudience(e.target.value as Audience)}><option value="internal">Internal agency copy</option><option value="customer">Customer copy</option></select></label>}</div><div className="mt-5"><Button onClick={()=>{setPreviewLoaded(false);setPreviewOpen(true)}} disabled={!recordId}><Eye size={16}/> Preview document</Button></div></section>)
      : <section className="space-y-4 rounded-2xl border border-neutral-200 p-5 dark:border-neutral-800"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">Uploaded source files</h2><div className="relative"><Search className="absolute left-3 top-2.5 text-neutral-400" size={16}/><Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search documents" /></div></div><div className="grid gap-3 rounded-xl bg-neutral-50 p-4 dark:bg-neutral-900 md:grid-cols-3"><label className="text-sm">Attach to<select className="mt-1 w-full rounded-lg border bg-transparent p-2 dark:border-neutral-700" value={uploadOwner} onChange={e=>{setUploadOwner(e.target.value as typeof uploadOwner);setOwnerId('')}}><option value="booking">Booking</option><option value="traveller">Traveller</option><option value="payment">Payment</option></select></label><label className="text-sm">Related record<select className="mt-1 w-full rounded-lg border bg-transparent p-2 dark:border-neutral-700" value={ownerId} onChange={e=>setOwnerId(e.target.value)}><option value="">Choose a record</option>{uploadOwner==='traveller'?travellers.map(t=><option key={t.id} value={t.id}>{t.name}</option>):payments.map(p=><option key={p.id} value={p.id}>{p.reference} · {p.purpose}</option>)}</select></label><label className="text-sm">File<input className="mt-1 block w-full text-sm" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={e=>setFile(e.target.files?.[0]||null)}/></label><div className="md:col-span-3"><Button onClick={()=>void upload()} disabled={uploading||!ownerId||!file}>{uploading?<LoaderCircle className="animate-spin" size={16}/>:<FileUp size={16}/>} Upload source file</Button></div></div><div className="divide-y divide-neutral-100 dark:divide-neutral-800">{filtered.map(item=><div key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><div className="font-medium text-sm">{item.name}</div><div className="text-xs text-neutral-500">{item.category} · {item.relatedType}: {item.relatedReference} · {fmt(item.recordedAt)}</div></div><div className="flex items-center gap-2">{signedFiles[item.id]&&<a className="text-sm text-blue-600 hover:underline" href={signedFiles[item.id]} target="_blank" rel="noreferrer">Open</a>}<button aria-label="Delete uploaded file" title="Delete" className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800" onClick={()=>{if(window.confirm('Delete this uploaded file?'))void deleteRecords('document',[item.id])}}><Trash2 size={16}/></button></div></div>)}{!filtered.length&&<p className="py-8 text-center text-sm text-neutral-500">No uploaded files found.</p>}</div></section>}
    </>}
    {previewOpen && !locked && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-neutral-950/70 p-0 backdrop-blur-sm sm:p-5" role="dialog" aria-modal="true" aria-labelledby="document-modal-title">
      <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[var(--color-surface)] text-[var(--color-ink)] shadow-2xl sm:h-[min(900px,94dvh)] sm:max-w-[1440px] sm:rounded-[22px]">
        <header className="flex shrink-0 items-center justify-between gap-4 border-b border-[var(--color-line)] px-5 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-500/10 text-orange-500"><FileText size={19}/></div><div className="min-w-0"><h2 id="document-modal-title" className="truncate text-base font-semibold tracking-tight">Document studio</h2><p className="text-xs text-neutral-500">Prepare, review and generate an agency-branded document</p></div></div>
          <button type="button" aria-label="Close document studio" onClick={()=>{setPreviewOpen(false);if(linkedRecord)window.history.back()}} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-900 dark:hover:bg-neutral-800 dark:hover:text-white"><X size={18}/></button>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="flex min-h-0 flex-col border-b border-[var(--color-line)] lg:border-b-0 lg:border-r">
            <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-6 sm:px-7">
              <section><div className="mb-3 text-[10px] font-semibold uppercase tracking-[.18em] text-neutral-500">Document setup</div><h3 className="text-lg font-semibold tracking-tight">Make it ready to send.</h3><p className="mt-1 text-sm leading-6 text-neutral-500">Choose the document and audience. The preview updates as you make changes.</p></section>
              {!linkedRecord && <div className="space-y-4"><label className="block text-xs font-semibold text-neutral-500">DOCUMENT TYPE<select className="mt-2 w-full rounded-xl border-0 bg-neutral-100 px-3.5 py-3 text-sm text-neutral-900 outline-none ring-1 ring-transparent transition focus:ring-orange-500/50 dark:bg-neutral-900 dark:text-white" value={type} onChange={e=>setType(e.target.value as typeof type)}><option value="lead">Lead application record</option><option value="customer">Customer profile</option><option value="booking">Booking itinerary</option></select></label><label className="block text-xs font-semibold text-neutral-500">RECORD<select className="mt-2 w-full rounded-xl border-0 bg-neutral-100 px-3.5 py-3 text-sm text-neutral-900 outline-none ring-1 ring-transparent transition focus:ring-orange-500/50 dark:bg-neutral-900 dark:text-white" value={recordId} onChange={e=>setRecordId(e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label></div>}
              {linkedRecord && <div className="rounded-xl bg-neutral-100/80 p-4 dark:bg-neutral-900"><div className="text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-500">Selected record</div><div className="mt-2 text-sm font-semibold">{options.find(o=>o.value===recordId)?.label || 'Loading record…'}</div><div className="mt-1 text-xs text-neutral-500">{type==='lead'?'Lead application':type==='customer'?'Customer profile':'Booking itinerary'}</div></div>}
              {type!=='lead' && <section><div className="mb-3 text-xs font-semibold text-neutral-500">DOCUMENT AUDIENCE</div><div className="grid grid-cols-2 gap-2 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">{([{value:'internal',label:'Internal copy',detail:'Includes agency-only details'},{value:'customer',label:'Customer copy',detail:'Shareable version'}] as const).map(item=><button type="button" key={item.value} onClick={()=>setAudience(item.value)} className={`rounded-lg px-3 py-3 text-left transition ${audience===item.value?'bg-white text-neutral-900 shadow-sm dark:bg-neutral-700 dark:text-white':'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'}`}><span className="block text-xs font-semibold">{item.label}</span><span className="mt-1 block text-[10px] leading-4 opacity-70">{item.detail}</span></button>)}</div></section>}
              <section className="space-y-3"><div className="text-xs font-semibold text-neutral-500">BRANDING</div><div className="flex items-center gap-3 rounded-xl bg-neutral-100/80 p-3 dark:bg-neutral-900">{logoUrl?<img src={logoUrl} alt="" className="h-10 w-14 rounded-lg bg-white object-contain p-1"/>:<div className="grid h-10 w-14 place-items-center rounded-lg bg-neutral-200 text-xs font-bold dark:bg-neutral-800">{agency?.name.slice(0,2).toUpperCase()}</div>}<div className="min-w-0"><div className="truncate text-sm font-medium">{agency?.name}</div><div className="text-xs text-neutral-500">{logoUrl?'Agency logo applied':'Agency name used as header'}</div></div><ShieldCheck className="ml-auto shrink-0 text-emerald-600" size={16}/></div></section>
              {error && <p role="alert" className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-600">{error}</p>}
            </div>
            <footer className="shrink-0 space-y-3 border-t border-[var(--color-line)] px-5 py-4 sm:px-7"><p className="text-[11px] leading-5 text-neutral-500">Generated documents are prepared in your browser. RouteHQ does not retain a generated copy.</p><button type="button" onClick={generate} disabled={!recordId||!previewHtml} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 text-sm font-semibold text-white shadow-lg shadow-neutral-950/10 transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-200"><Download size={16}/> Generate PDF <span className="ml-1 text-white/50 dark:text-neutral-500">·</span><span className="text-xs font-medium text-white/70 dark:text-neutral-600">Print or save</span></button></footer>
          </aside>
          <section className="flex min-h-0 flex-col bg-[#e9eaec] dark:bg-[#17191d]">
            <div className="flex shrink-0 items-center justify-between gap-3 px-5 py-3 sm:px-7"><div><div className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">LIVE PREVIEW</div><div className="mt-0.5 text-[11px] text-neutral-500">A4 document · Updates automatically</div></div><div className="flex items-center gap-2 text-[11px] text-neutral-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/>{previewLoaded?'Preview ready':'Preparing preview'}</div></div>
            <div className="relative min-h-0 flex-1 overflow-hidden px-3 pb-3 sm:px-7 sm:pb-6">{!previewLoaded && <div className="absolute inset-3 z-10 animate-pulse rounded-sm bg-white shadow-xl sm:inset-x-7 sm:bottom-6"><div className="mx-auto mt-12 h-5 w-40 rounded bg-neutral-200"/><div className="mx-auto mt-4 h-2 w-64 max-w-[70%] rounded bg-neutral-100"/><div className="mx-10 mt-16 space-y-3"><div className="h-2 rounded bg-neutral-100"/><div className="h-2 w-4/5 rounded bg-neutral-100"/><div className="h-2 w-3/5 rounded bg-neutral-100"/></div></div>}<iframe title="Generated document preview" srcDoc={previewHtml} onLoad={()=>setPreviewLoaded(true)} className="relative z-0 h-full w-full rounded-sm border-0 bg-white shadow-[0_12px_48px_rgba(0,0,0,.18)]" /></div>
          </section>
        </div>
      </div>
    </div>}
    <p className="flex items-center gap-2 text-xs text-neutral-400"><ShieldCheck size={14}/> Generated PDFs are created only when requested and are never saved by RouteHQ. Uploaded source documents remain in your agency's private storage.</p>
  </div>
}
