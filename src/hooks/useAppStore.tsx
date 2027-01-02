import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { todayDate } from '@/lib/business'
import { deleteLiveRecords, loadLiveStore, saveLiveStore } from '@/lib/supabaseStore'
import { supabase } from '@/lib/supabase'
import { waitForMinimumLoadingTime } from '@/lib/loading'
import { AppErrorScreen } from '@/components/AppErrorScreen'
import type { AppMode } from '@/auth/AuthGate'
import type { Booking, Customer, Lead, Payment, DocumentRecord, QuickActionType, SupplierCost, SupplierPayment, TravelPackage, Traveller } from '@/types'

type DeletableRecordType = 'lead' | 'customer' | 'package' | 'booking' | 'traveller' | 'supplier-cost' | 'document'
type DeletableRecord = Lead | Customer | TravelPackage | Booking | Traveller | SupplierCost | DocumentRecord
type PendingDelete = { type: DeletableRecordType; ids: string[]; records: DeletableRecord[]; relatedBookings?: Booking[]; timer: number }

type AppStore = {
  mode: AppMode
  saveNotice: string | null
  saveError: string | null
  retrySave: () => void
  dismissSaveNotice: () => void
  inlineEditOpen: boolean
  setInlineEditOpen: (open: boolean) => void
  leads: Lead[]
  customers: Customer[]
  bookings: Booking[]
  packages: TravelPackage[]
  payments: Payment[]
  travellers: Traveller[]
  supplierCosts: SupplierCost[]
  supplierPayments: SupplierPayment[]
  documents: DocumentRecord[]
  addUploadedDocument: (document: DocumentRecord) => void
  action: QuickActionType | null
  setAction: (action: QuickActionType | null, defaults?: Record<string, string>) => void
  actionDefaults: Record<string, string>
  deleteRecords: (type: DeletableRecordType, recordIds: string[]) => Promise<void>
  undoAvailable: boolean
  undoDelete: () => void
  addRecord: (type: QuickActionType, values: Record<string, string>) => string | void
  importRecords: (type: 'booking' | 'payment' | 'supplier-cost' | 'supplier-payment', records: Record<string, string>[]) => void
  editing: { type: QuickActionType; id: string } | null
  setEditing: (value: { type: QuickActionType; id: string } | null) => void
  updateRecord: (type: QuickActionType, recordId: string, values: Record<string, string>) => void
  updateLeadFollowUp: (leadId: string, date: string) => void
  convertLead: (leadId: string) => void
  conversionLeadId: string | null
  cancelLeadConversion: () => void
  completeLeadConversion: (leadId: string, values: Record<string, string>) => void
  reversePayment: (paymentId: string, reason: string) => void
  voidSupplierPayment: (paymentId: string, reason: string) => void
}

const StoreContext = createContext<AppStore | null>(null)
const id = () => crypto.randomUUID()
const parseStructuredArray = <T,>(value?: string): T[] => { if (!value?.trim()) return []; const parsed: unknown = JSON.parse(value); if (!Array.isArray(parsed)) throw new Error('Structured package data must be a JSON array.'); return parsed as T[] }
const reference = (prefix: string) => `${prefix}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`
const today = todayDate
const confirmedSupplierPaid = (costId: string, payments: SupplierPayment[]) =>
  payments.filter((payment) => payment.supplierCostId === costId && (payment.status || 'Confirmed') === 'Confirmed').reduce((sum, payment) => sum + payment.amount, 0)
const packageAvailabilityStatus = (status: TravelPackage['status'], availability: number | null): TravelPackage['status'] =>
  availability === null ? status : availability <= 0 && status === 'Active' ? 'Fully Booked' : availability > 0 && status === 'Fully Booked' ? 'Active' : status
const bookingReservesPlaces = (status: Booking['status']) => !['Draft', 'Enquiry', 'Cancelled'].includes(status)

function WorkspaceSkeleton() {
  return <div className="workspace-skeleton" role="status" aria-label="Loading workspace">
    <aside className="workspace-skeleton-sidebar">
      <div className="workspace-skeleton-brand"><span /><i /></div>
      <div className="workspace-skeleton-nav">{Array.from({ length: 11 }, (_, index) => <i key={index} />)}</div>
      <div className="workspace-skeleton-profile" />
    </aside>
    <div className="workspace-skeleton-main">
      <header className="workspace-skeleton-topbar"><span /><i /></header>
      <main className="workspace-skeleton-page">
        <div className="workspace-skeleton-heading"><i /><span /></div>
        <div className="workspace-skeleton-metrics">{Array.from({ length: 6 }, (_, index) => <i key={index} />)}</div>
        <div className="workspace-skeleton-panels"><section><i /><i /><i /><i /></section><section><i /><i /><i /><i /></section></div>
        <section className="workspace-skeleton-table"><i /><i /><i /><i /><i /></section>
      </main>
    </div>
  </div>
}

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const mode: AppMode = 'live'
  const [leads, setLeads] = useState<Lead[]>([])
  const [customers, setCustomers] = useState<Customer[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [packages, setPackages] = useState<TravelPackage[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [travellers, setTravellers] = useState<Traveller[]>([])
  const [supplierCosts, setSupplierCosts] = useState<SupplierCost[]>([])
  const [supplierPayments, setSupplierPayments] = useState<SupplierPayment[]>([])
  const [documents, setDocuments] = useState<DocumentRecord[]>([])
  const [dataReady, setDataReady] = useState(false)
  const [showLoadingSkeleton, setShowLoadingSkeleton] = useState(false)
  const [dataError, setDataError] = useState<string | null>(null)
  const [loadRetry, setLoadRetry] = useState(0)
  const [saveNotice, setSaveNotice] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveRetry, setSaveRetry] = useState(0)
  const [inlineEditOpen, setInlineEditOpen] = useState(false)
  const [undoAvailable, setUndoAvailable] = useState(false)
  const pendingDeleteRef = useRef<PendingDelete | null>(null)
  const saveQueue = useRef<Promise<void>>(Promise.resolve())
  const lastSavedSnapshot = useRef<Awaited<ReturnType<typeof loadLiveStore>> | null>(null)
  const failedSnapshotRef = useRef<Awaited<ReturnType<typeof loadLiveStore>> | null>(null)
  const latestSnapshotRef = useRef<Awaited<ReturnType<typeof loadLiveStore>> | null>(null)
  const skipNextSave = useRef(false)
  const noticeTimer = useRef<number | undefined>(undefined)
  const showNotice = (message: string, duration = 2600) => {
    setSaveNotice(message)
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    if (message !== 'Updating records…' && message !== 'Saving changes…') {
      noticeTimer.current = window.setTimeout(() => setSaveNotice(null), duration)
    }
  }

  useEffect(() => {
    if (dataReady) { setShowLoadingSkeleton(false); return }
    const timer = window.setTimeout(() => setShowLoadingSkeleton(true), 300)
    return () => window.clearTimeout(timer)
  }, [dataReady])

  useEffect(() => {
    let active = true
    setDataReady(false)
    setDataError(null)
    loadLiveStore().then(async (data) => {
      await waitForMinimumLoadingTime()
      if (!active) return
      skipNextSave.current = true
      lastSavedSnapshot.current = data
      setLeads(data.leads); setCustomers(data.customers); setPackages(data.packages)
      setBookings(data.bookings); setTravellers(data.travellers); setPayments(data.payments)
      setSupplierCosts(data.supplierCosts); setSupplierPayments(data.supplierPayments); setDocuments(data.documents)
      setDataReady(true)
    }).catch((error: unknown) => {
      if (active) { setDataError(error instanceof Error ? error.message : [String((error as { message?: unknown })?.message || ''), String((error as { details?: unknown })?.details || ''), String((error as { hint?: unknown })?.hint || ''), (error as { code?: unknown })?.code ? `Code: ${String((error as { code?: unknown }).code)}` : ''].filter(Boolean).join(' · ') || 'The database returned an unexpected error while loading agency records.'); setDataReady(true) }
    })
    return () => { active = false }
  }, [loadRetry])

  useEffect(() => {
    if (!dataReady || dataError) return
    if (skipNextSave.current) { skipNextSave.current = false; return }
    const snapshot = { leads, customers, packages, bookings, travellers, payments, supplierCosts, supplierPayments, documents }
    latestSnapshotRef.current = snapshot
    const timer = window.setTimeout(() => {
      showNotice('Saving changes…')
      // Serialize full snapshots so an older, slower save cannot overwrite a newer one.
      saveQueue.current = saveQueue.current.catch(() => undefined).then(() => saveLiveStore(snapshot, lastSavedSnapshot.current || undefined))
        .then(() => {
          lastSavedSnapshot.current = snapshot
          failedSnapshotRef.current = null
          setSaveError(null)
          showNotice('Changes saved')
        })
        .catch((error: unknown) => {
          failedSnapshotRef.current = snapshot
          setSaveError(error instanceof Error ? error.message : 'Could not save agency records to Supabase.')
          showNotice('Could not save changes', 5200)
        })
    }, 500)
    return () => window.clearTimeout(timer)
  }, [leads, customers, packages, bookings, travellers, payments, supplierCosts, supplierPayments, documents, dataReady, dataError, saveRetry])

  useEffect(() => {
    if (!dataReady || dataError || !supabase) return
    let active = true
    let refreshTimer: number | undefined
    const tables = ['leads', 'customers', 'packages', 'bookings', 'travellers', 'payments', 'supplier_costs', 'supplier_payments', 'documents']
    let channel = supabase.channel('agency-record-updates')
    for (const table of tables) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        if (refreshTimer) window.clearTimeout(refreshTimer)
        showNotice('Updating records…')
        refreshTimer = window.setTimeout(async () => {
          try {
            const data = await loadLiveStore()
            if (!active) return
            skipNextSave.current = true
            lastSavedSnapshot.current = data
            setLeads(data.leads); setCustomers(data.customers); setPackages(data.packages)
            setBookings(data.bookings); setTravellers(data.travellers); setPayments(data.payments)
            setSupplierCosts(data.supplierCosts); setSupplierPayments(data.supplierPayments); setDocuments(data.documents)
            showNotice('Records updated')
          } catch {
            if (active) showNotice('Could not refresh records')
          }
        }, 350)
      })
    }
    channel.subscribe()
    return () => {
      active = false
      if (refreshTimer) window.clearTimeout(refreshTimer)
      void supabase!.removeChannel(channel)
    }
  }, [dataReady, dataError])
  const addUploadedDocument = (document: DocumentRecord) => setDocuments((items) => [document, ...items])

  const [action, setActionState] = useState<QuickActionType | null>(null)
  const [actionDefaults, setActionDefaults] = useState<Record<string, string>>({})
  const setAction = (nextAction: QuickActionType | null, defaults: Record<string, string> = {}) => { setActionState(nextAction); setActionDefaults(nextAction ? defaults : {}) }
  const [editing, setEditing] = useState<{ type: QuickActionType; id: string } | null>(null)
  const [conversionLeadId, setConversionLeadId] = useState<string | null>(null)

  const importRecords: AppStore['importRecords'] = (type, records) => {
    if (!records.length) return
    if (type === 'booking') {
      const imported: Booking[] = records.map(values => ({
        id:id(), reference:values.reference || reference('BKG'), customerId:values.customerId,
        packageId:values.packageId || undefined, packageName:values.packageName,
        agreedPrice:Number(values.agreedPrice), partySize:Number(values.partySize || 1), currency:'NGN',
        bookingDate:values.bookingDate || today(), departureDate:values.departureDate, returnDate:values.returnDate,
        status:(values.status || 'Pending Confirmation') as Booking['status'], supplier:values.supplier || undefined,
        historical:values.historical === 'true',
      }))
      setBookings(items => [...imported, ...items])
      const importedTravellers: Traveller[] = records.flatMap((values,index) => {
        const names=(values.travellerNames||'').split(/[;,|]+/).map(value=>value.trim()).filter(Boolean)
        const nationalities=(values.travellerNationalities||'').split(/[;,|]+/).map(value=>value.trim())
        const expiries=(values.travellerPassportExpiry||'').split(/[;,|]+/).map(value=>value.trim())
        const count=Math.max(imported[index].partySize,names.length)
        return Array.from({length:count},(_,travellerIndex)=>({id:id(),name:names[travellerIndex]||`Traveller ${travellerIndex+1} (details pending)`,customerId:undefined,bookingId:imported[index].id,nationality:nationalities[travellerIndex]||'Nigerian',status:'Not Started' as Traveller['status'],group:undefined,documentsComplete:false,passportExpiry:expiries[travellerIndex]||undefined}))
      })
      if(importedTravellers.length)setTravellers(items=>[...importedTravellers,...items])
    }
    if (type === 'payment') {
      const imported: Payment[] = records.map(values => ({
        id:id(), reference:values.reference || reference('PAY'), bookingId:values.bookingId || undefined,
        customerId:values.customerId, packageId:values.packageId || undefined, purpose:values.purpose || 'Imported customer payment',
        amount:Number(values.amount), date:values.date, method:(values.method || 'Other') as Payment['method'],
        status:(values.status || 'Confirmed') as Payment['status'], transactionReference:values.transactionReference || undefined,
        historical:values.historical === 'true',
      }))
      setPayments(items => [...imported, ...items])
    }
    if (type === 'supplier-cost') {
      const imported: SupplierCost[] = records.map(values => {
        const amount = Number(values.amount)
        const dueDate = values.dueDate
        return { id:id(), bookingId:values.bookingId || '', supplier:values.supplier, category:values.category,
          amount, dueDate, paid:0, status:dueDate < today() ? 'Overdue' : 'Unpaid' }
      })
      setSupplierCosts(items => [...imported, ...items])
    }
    if (type === 'supplier-payment') {
      const imported: SupplierPayment[] = records.map(values => ({
        id:id(), supplierCostId:values.supplierCostId, amount:Number(values.amount), date:values.date,
        method:(values.method || 'Other') as SupplierPayment['method'], reference:values.reference || undefined, status:'Confirmed',
      }))
      setSupplierPayments(items => [...imported, ...items])
      const totals = new Map<string, number>()
      imported.forEach(payment => totals.set(payment.supplierCostId, (totals.get(payment.supplierCostId) || 0) + payment.amount))
      setSupplierCosts(items => items.map(cost => {
        const added = totals.get(cost.id) || 0
        if (!added) return cost
        const paid = confirmedSupplierPaid(cost.id, supplierPayments) + added
        const status: SupplierCost['status'] = paid >= cost.amount ? 'Paid' : cost.dueDate < today() ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Unpaid'
        return { ...cost, paid, status }
      }))
    }
  }

  const addRecord = (type: QuickActionType, values: Record<string, string>) => {
    if (type === 'document') { const relatedType = values.relatedType as DocumentRecord['relatedType']; const relatedId = relatedType === 'Traveller' ? travellers.find((item) => item.id === values.relatedId || item.name.trim().toLowerCase() === values.relatedReference.trim().toLowerCase())?.id : relatedType === 'Customer' ? customers.find((item) => item.id === values.relatedId || item.reference === values.relatedReference || item.name.trim().toLowerCase() === values.relatedReference.trim().toLowerCase())?.id : relatedType === 'Booking' ? bookings.find((item) => item.id === values.relatedId || item.reference === values.relatedReference)?.id : relatedType === 'Payment' ? payments.find((item) => item.id === values.relatedId || item.reference === values.relatedReference)?.id : supplierCosts.find((item) => item.id === values.relatedId || item.supplier.trim().toLowerCase() === values.relatedReference.trim().toLowerCase())?.id; setDocuments((items) => [{ id: id(), name: values.name, category: values.category, relatedType, relatedReference: values.relatedReference, relatedId, url: values.url, recordedAt: today(), status: values.status as DocumentRecord['status'] }, ...items]) }
    if (type === 'supplier-cost') setSupplierCosts((items) => [{ id: id(), bookingId: values.bookingId, supplier: values.supplier, category: values.category, amount: Number(values.amount), dueDate: values.dueDate, paid: 0, status: values.dueDate < today() ? 'Overdue' : 'Unpaid' }, ...items])
    if (type === 'supplier-payment') {
      const cost = supplierCosts.find((item) => item.id === values.supplierCostId)
      const amount = Number(values.amount)
      if (!cost || !Number.isFinite(amount) || amount <= 0 || amount > cost.amount - confirmedSupplierPaid(cost.id, supplierPayments)) return
      const payment: SupplierPayment = { id: id(), supplierCostId: values.supplierCostId, amount, date: values.date, method: values.method as SupplierPayment['method'], reference: values.reference || undefined }
      const paid = confirmedSupplierPaid(cost.id, supplierPayments) + amount
      const status: SupplierCost['status'] = paid >= cost.amount ? 'Paid' : cost.dueDate < today() ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Unpaid'
      payment.status = 'Confirmed'
      setSupplierPayments((items) => [payment, ...items])
      setSupplierCosts((items) => items.map((item) => item.id === cost.id ? { ...item, paid, status } : item))
    }
    if (type === 'package') setPackages((items) => [{ id: id(), code: values.code, name: values.name, category: values.category, destination: values.destination, departureLocation: values.departureLocation?.trim() || undefined, departureDate: values.departureDate?.trim() || undefined, returnDate: values.returnDate?.trim() || undefined, sourceAgent: values.sourceAgent?.trim() || undefined, notes: values.notes?.trim() || undefined, duration: values.duration, price: Number(values.price), estimatedCost: values.estimatedCost?.trim() ? Number(values.estimatedCost) : null, currency: 'NGN', availability: values.availability?.trim() ? Number(values.availability) : null, status: (values.status || 'Draft') as TravelPackage['status'], departures:parseStructuredArray(values.departuresJson), options:parseStructuredArray(values.optionsJson) }, ...items])
    if (type === 'lead') setLeads((items) => [{ id: id(), reference: `RHQ-${today().slice(0, 4)}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, name: values.name, phone: values.phone, email: values.email, service: values.service, travelPeriod: values.travelPeriod || 'Flexible', preferredDepartureDate: values.preferredDepartureDate || undefined, departureLocation: values.departureLocation?.trim() || undefined, state: values.state?.trim() || undefined, travelTiming: values.travelTiming || undefined, paymentPlan: values.paymentPlan || undefined, source: values.source, products: values.products ? values.products.split('|').filter(Boolean) : [], documentStatus: values.documentStatus || undefined, referralCode: values.referralCode?.trim() || undefined, assignedAgent: values.assignedAgent?.trim() || undefined, status: (values.status || 'New') as Lead['status'], receivedAt: today(), followUp: values.followUp || undefined, groupSize: Number(values.groupSize || 1), city: values.city }, ...items])
    if (type === 'customer') { const customerId=id(); setCustomers((items) => [{ id: customerId, reference: reference('CUS'), name: values.name, phone: values.phone, email: values.email, nationality: values.nationality || 'Nigerian', city: values.city, historical: values.historical === 'true', createdAt: today() }, ...items]); return customerId }
    if (type === 'booking') {
      const selectedPackage = packages.find((item) => item.id === values.packageId)
      const partySize = Number(values.partySize || 1)
      const status = (values.status || 'Draft') as Booking['status']
      const selectedIds = Array.from(new Set((values.selectedOptionIds || '').split(',').map(value => value.trim()).filter(Boolean)))
      const agreedTotal = Number(values.agreedPrice || values.amount)
      let attachedProducts: NonNullable<Booking['attachedProducts']> = []
      try { attachedProducts = (values.attachedProductsJson ? JSON.parse(values.attachedProductsJson) : []).map((product: any) => { const quantity = Math.max(1, Math.round(Number(product.quantity) || 1)); const price = Math.max(0, Number(product.price) || 0); return { ...product, lineId:product.lineId || id(), productId:product.productId || (product.lineId ? undefined : product.id), quantity, price, lineTotal:price * quantity } }) } catch { attachedProducts = [] }
      const productsTotal = attachedProducts.reduce((sum,item)=>sum+Number(item.lineTotal ?? item.price * (item.quantity || 1)),0)
      const discountAmount = Math.max(0, Number(values.discountAmount || 0))
      const basePricePerTraveller = selectedPackage ? (selectedPackage.departures?.find(departure => departure.id === values.departureId)?.price ?? selectedPackage.price) : Math.max(0,(agreedTotal + discountAmount - productsTotal)/partySize)
       const enteredTravellers: Array<{ name?:string; nationality?:string; passportExpiry?:string; group?:string; selectedOptionIds?:string[]; agreedPrice?:string|number }> = (() => { try { return values.travellersJson ? JSON.parse(values.travellersJson) : [] } catch { return [] } })()
      const addOnsPerTraveller = enteredTravellers.length === partySize ? enteredTravellers.reduce((sum,row)=>sum+(selectedPackage?.options || []).filter(option=>(row.selectedOptionIds || selectedIds).includes(option.id)).reduce((optionSum,option)=>optionSum+option.price,0),0)/partySize : (selectedPackage?.options || []).filter(option => selectedIds.includes(option.id)).reduce((sum, option) => sum + option.price, 0)
      const travellerPriceTotal = selectedPackage && enteredTravellers.length === partySize ? enteredTravellers.reduce((sum,row)=>sum+(row.agreedPrice != null && String(row.agreedPrice).trim() !== '' && Number.isFinite(Number(row.agreedPrice)) ? Number(row.agreedPrice) : basePricePerTraveller + (selectedPackage.options || []).filter(option=>(row.selectedOptionIds || selectedIds).includes(option.id)).reduce((optionSum,option)=>optionSum+option.price,0)),0) : (basePricePerTraveller + addOnsPerTraveller) * partySize
      const calculatedTotal = Math.max(0, travellerPriceTotal + productsTotal - discountAmount)
      const bookingId = id()
      const booking: Booking = { id: bookingId, groupName:values.groupName?.trim() || undefined, destination:values.destination?.trim() || selectedPackage?.destination || undefined, discountAmount, discountReason:values.discountReason?.trim() || undefined, paymentDeadline:values.paymentDeadline || undefined, attachedProducts, reference: values.reference || `BKG-${today().slice(0, 4)}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, customerId: values.customerId, packageId: values.packageId || undefined, packageName: values.packageName, agreedPrice: agreedTotal, partySize, currency: 'NGN', bookingDate: values.bookingDate || today(), departureDate: values.departureDate, returnDate: values.returnDate, status, departureId: values.departureId || undefined, selectedOptionIds: selectedIds, pricingSnapshot: { basePricePerTraveller, addOnsPerTraveller, productsTotal, discountAmount, calculatedTotal, agreedTotal, partySize, manualOverride: Math.abs(agreedTotal - calculatedTotal) > 0.01, currency:'NGN', capturedAt:new Date().toISOString() }, travelDetails: { airline:values.airline || undefined, flightNumber:values.flightNumber || undefined, pnr:values.pnr || undefined, departureAirport:values.departureAirport || undefined, arrivalAirport:values.arrivalAirport || undefined, departureTime:values.departureTime || undefined, arrivalTime:values.arrivalTime || undefined, terminal:values.terminal || undefined, ticketNumber:values.ticketNumber || undefined, accommodation:values.accommodation || undefined, additionalServices:values.additionalServices || undefined, instructions:values.instructions || undefined } }
      setBookings(items => [booking, ...items])
            const travellerRecords: Traveller[] = Array.from({ length:partySize }, (_, index) => {
        const entered = enteredTravellers[index]
        return { id:id(), name:entered?.name?.trim() || `Traveller ${index + 1} (details pending)`, customerId:undefined, bookingId, nationality:entered?.nationality?.trim() || 'Nigerian', passportExpiry:entered?.passportExpiry || undefined, status:'Not Started', group:entered?.group?.trim() || undefined, documentsComplete:false, departureId:values.departureId || undefined, selectedOptionIds:entered?.selectedOptionIds || selectedIds, agreedPrice:entered?.agreedPrice != null && String(entered.agreedPrice).trim() !== '' && Number.isFinite(Number(entered.agreedPrice)) && Number(entered.agreedPrice) >= 0 ? Number(entered.agreedPrice) : undefined }
      })
      setTravellers(items => [...travellerRecords, ...items])
      const depositAmount = Number(values.depositAmount || 0)
      if (depositAmount > 0) setPayments(items => [{ id:id(), reference:values.depositReference?.trim() || reference('PAY'), bookingId, customerId:values.customerId, packageId:values.packageId || undefined, purpose:`Deposit for ${values.packageName || 'custom booking'}`, amount:depositAmount, date:values.depositDate || today(), method:(values.depositMethod || 'Bank Transfer') as Payment['method'], status:'Pending', transactionReference:values.depositTransactionReference?.trim() || undefined }, ...items])
    }
    if (type === 'payment') {
      const enteredCustomerName = values.customerName?.split(' — ')[0].trim().toLocaleLowerCase()
      const matchingCustomers = customers.filter((item) => item.name.trim().toLocaleLowerCase() === enteredCustomerName)
      let customer = customers.find((item) => item.reference === values.customerName?.split(' — ').at(-1)) || (matchingCustomers.length === 1 ? matchingCustomers[0] : undefined)
      if (!customer && values.customerName?.trim()) {
        customer = { id: id(), reference: reference('CUS'), name: values.customerName.trim(), phone: values.customerPhone.trim(), email: values.customerEmail.trim() || undefined, nationality: values.customerNationality || 'Nigerian', createdAt: today() }
        setCustomers((items) => [customer!, ...items])
      }
      if (customer) {
        const selectedBooking = bookings.find((booking) => booking.id === values.bookingId && booking.customerId === customer!.id)
        setPayments((items) => [{ id: id(), reference: values.reference || reference('PAY'), bookingId: selectedBooking?.id, customerId: customer!.id, packageId: values.purposeType === 'package' ? values.packageId || undefined : undefined, purpose: values.purposeType === 'package' ? (selectedBooking?.packageName || packages.find((item) => item.id === values.packageId)?.name || 'Package payment') : values.customPurpose.trim(), amount: Number(values.amount), date: values.date, method: values.method as Payment['method'], status: (values.status || 'Confirmed') as Payment['status'], transactionReference: values.transactionReference || undefined }, ...items])
      }
    }
    if (type === 'traveller') {
      const linkedCustomer = customers.find((customer) => customer.id === values.customerId)
      const booking = bookings.find(item => item.id === values.bookingId)
      const travellerOptions = (values.selectedOptionIds || '').split(',').map(value=>value.trim()).filter(Boolean)
      setTravellers(items => [{ id:id(), name:values.name?.trim() || linkedCustomer?.name || 'Unnamed traveller', customerId:linkedCustomer?.id, bookingId:values.bookingId, nationality:values.nationality || linkedCustomer?.nationality || 'Nigerian', passportExpiry:values.passportExpiry || undefined, status:(values.status || 'Not Started') as Traveller['status'], group:values.group?.trim() || undefined, documentsComplete:values.documentsComplete === 'true', departureId:values.departureId || booking?.departureId, selectedOptionIds:travellerOptions.length ? travellerOptions : booking?.selectedOptionIds || [] }, ...items])
      if (booking) {
        const packageItem = packages.find(item => item.id === booking.packageId)
        const base = booking.pricingSnapshot?.basePricePerTraveller ?? packageItem?.departures?.find(item=>item.id===booking.departureId)?.price ?? packageItem?.price ?? booking.agreedPrice / Math.max(1,booking.partySize)
        const addOns = booking.pricingSnapshot?.addOnsPerTraveller ?? (packageItem?.options || []).filter(option=>(booking.selectedOptionIds || []).includes(option.id)).reduce((sum,option)=>sum+option.price,0)
        const partySize = booking.partySize + 1
        const agreedPrice = booking.agreedPrice * (partySize / Math.max(1, booking.partySize))
        const calculatedTotal = (base + addOns) * partySize
        setBookings(items => items.map(item => item.id === booking.id ? { ...item, partySize, agreedPrice, pricingSnapshot:booking.pricingSnapshot ? { ...booking.pricingSnapshot, partySize, calculatedTotal, agreedTotal:agreedPrice, manualOverride:Math.abs(agreedPrice-calculatedTotal)>0.01, capturedAt:new Date().toISOString() } : undefined } : item))
      }
    }
    setAction(null)
  }


  const restorePendingDelete = (pending: PendingDelete) => {
    const { type, ids, records } = pending
    if (type === 'lead') setLeads((items) => [...records as Lead[], ...items.filter((item) => !ids.includes(item.id))])
    if (type === 'customer') setCustomers((items) => [...records as Customer[], ...items.filter((item) => !ids.includes(item.id))])
    if (type === 'package') setPackages((items) => [...records as TravelPackage[], ...items.filter((item) => !ids.includes(item.id))])
    if (type === 'booking') setBookings((items) => [...records as Booking[], ...items.filter((item) => !ids.includes(item.id))])
    if (type === 'traveller') setTravellers((items) => [...records as Traveller[], ...items.filter((item) => !ids.includes(item.id))])
    if (pending.relatedBookings?.length) setBookings(items => pending.relatedBookings!.reduce((next,booking) => next.some(item=>item.id===booking.id)?next.map(item=>item.id===booking.id?booking:item):[booking,...next],items))
    if (type === 'supplier-cost') setSupplierCosts((items) => [...records as SupplierCost[], ...items.filter((item) => !ids.includes(item.id))])
    if (type === 'document') setDocuments((items) => [...records as DocumentRecord[], ...items.filter((item) => !ids.includes(item.id))])
  }

  const finalizePendingDelete = async () => {
    const pending = pendingDeleteRef.current
    if (!pending) return
    window.clearTimeout(pending.timer)
    pendingDeleteRef.current = null
    setUndoAvailable(false)
    try {
      {
        const tableByType: Record<DeletableRecordType, string> = { lead: 'leads', customer: 'customers', package: 'packages', booking: 'bookings', traveller: 'travellers', 'supplier-cost': 'supplier_costs', document: 'documents' }
        await saveQueue.current.catch(() => undefined)
        saveQueue.current = saveQueue.current.catch(() => undefined).then(() => deleteLiveRecords(tableByType[pending.type], pending.ids))
        await saveQueue.current
      }
      setUndoAvailable(false)
      showNotice('Records deleted')
    } catch (error) {
      restorePendingDelete(pending)
      setUndoAvailable(false)
      setSaveError(error instanceof Error ? error.message : 'Could not delete the selected records.')
      showNotice('Could not delete records')
    }
  }

  const undoDelete = () => {
    const pending = pendingDeleteRef.current
    if (!pending) return
    window.clearTimeout(pending.timer)
    pendingDeleteRef.current = null
    restorePendingDelete(pending)
    setUndoAvailable(false)
    showNotice('Deletion undone')
  }

  const deleteRecords = async (type: DeletableRecordType, recordIds: string[]) => {
    const ids = Array.from(new Set(recordIds)).filter(Boolean)
    if (!ids.length) return
    const dependencies: Partial<Record<DeletableRecordType, boolean>> = {
      lead: ids.some((recordId) => customers.some((item) => item.leadId === recordId)),
      customer: ids.some((recordId) => bookings.some((item) => item.customerId === recordId) || payments.some((item) => item.customerId === recordId) || travellers.some((item) => item.customerId === recordId)),
      package: ids.some((recordId) => bookings.some((item) => item.packageId === recordId) || payments.some((item) => item.packageId === recordId)),
      booking: ids.some((recordId) => travellers.some((item) => item.bookingId === recordId) || payments.some((item) => item.bookingId === recordId) || supplierCosts.some((item) => item.bookingId === recordId)),
      traveller: ids.some(recordId => documents.some(item => item.relatedType === 'Traveller' && item.relatedId === recordId)),
      'supplier-cost': ids.some((recordId) => supplierPayments.some((item) => item.supplierCostId === recordId)),
    }
    if (dependencies[type]) throw new Error('Some selected records have linked records. Remove or reassign those links first. Booking and financial history is protected.')
    if (type === 'traveller') { const selected = travellers.filter(item => ids.includes(item.id)); const counts = new Map<string,number>(); selected.forEach(item=>counts.set(item.bookingId,(counts.get(item.bookingId)||0)+1)); for (const [bookingId,count] of counts) { const booking=bookings.find(item=>item.id===bookingId); if (booking && count >= booking.partySize) throw new Error('A booking must retain at least one traveller. Cancel or delete the booking instead of deleting its entire travelling party.') } }
    if (pendingDeleteRef.current) await finalizePendingDelete()
    const recordsByType: Record<DeletableRecordType, DeletableRecord[]> = {
      lead: leads.filter((item) => ids.includes(item.id)),
      customer: customers.filter((item) => ids.includes(item.id)),
      package: packages.filter((item) => ids.includes(item.id)),
      booking: bookings.filter((item) => ids.includes(item.id)),
      traveller: travellers.filter((item) => ids.includes(item.id)),
      'supplier-cost': supplierCosts.filter((item) => ids.includes(item.id)),
      document: documents.filter((item) => ids.includes(item.id)),
    }
    const records = recordsByType[type]
    const relatedBookings = type === 'traveller' ? bookings.filter(booking => records.some(record => (record as Traveller).bookingId === booking.id)) : []
    if (!records.length) return
    if (type === 'lead') setLeads((items) => items.filter((item) => !ids.includes(item.id)))
    if (type === 'customer') setCustomers((items) => items.filter((item) => !ids.includes(item.id)))
    if (type === 'package') setPackages((items) => items.filter((item) => !ids.includes(item.id)))
    if (type === 'booking') setBookings((items) => items.filter((item) => !ids.includes(item.id)))
    if (type === 'traveller') {
      const removed = records as Traveller[]
      const counts = new Map<string,number>()
      removed.forEach(item => counts.set(item.bookingId,(counts.get(item.bookingId)||0)+1))
      setTravellers(items => items.filter(item => !ids.includes(item.id)))
      setBookings(items => items.map(booking => {
        const count = counts.get(booking.id) || 0
        if (!count) return booking
        const partySize = Math.max(1, booking.partySize - count)
        const base = booking.pricingSnapshot?.basePricePerTraveller ?? packages.find(item=>item.id===booking.packageId)?.price ?? booking.agreedPrice / Math.max(1,booking.partySize)
        const addOns = booking.pricingSnapshot?.addOnsPerTraveller ?? (packages.find(item=>item.id===booking.packageId)?.options || []).filter(option=>(booking.selectedOptionIds || []).includes(option.id)).reduce((sum,option)=>sum+option.price,0)
        const agreedPrice = Math.max(0, booking.agreedPrice * (partySize / Math.max(1, booking.partySize)))
        const calculatedTotal = (base + addOns) * partySize
        return { ...booking, partySize, agreedPrice, pricingSnapshot: booking.pricingSnapshot ? { ...booking.pricingSnapshot, partySize, calculatedTotal, agreedTotal:agreedPrice, manualOverride:Math.abs(agreedPrice-calculatedTotal)>0.01, capturedAt:new Date().toISOString() } : undefined }
      }))
    }
    if (type === 'supplier-cost') setSupplierCosts((items) => items.filter((item) => !ids.includes(item.id)))
    if (type === 'document') setDocuments((items) => items.filter((item) => !ids.includes(item.id)))
    const pending: PendingDelete = { type, ids, records, relatedBookings, timer: 0 }
    pending.timer = window.setTimeout(() => { void finalizePendingDelete() }, 7000)
    pendingDeleteRef.current = pending
    setUndoAvailable(true)
    showNotice('Records removed', 7000)
  }

  const updateLeadFollowUp = (leadId: string, date: string) => {
    setLeads((items) => items.map((item) => item.id === leadId ? { ...item, followUp: date } : item))
  }

  const convertLead = (leadId: string) => {
    const lead = leads.find((item) => item.id === leadId)
    if (lead && lead.status !== 'Converted' && lead.status !== 'Lost') setConversionLeadId(leadId)
  }

  const cancelLeadConversion = () => setConversionLeadId(null)

  const completeLeadConversion = (leadId: string, values: Record<string, string>) => {
    const original = leads.find(item => item.id === leadId)
    if (!original || original.status === 'Converted' || original.status === 'Lost' || customers.some(customer => customer.leadId === leadId)) return
    const partySize = Number(values.partySize || original.groupSize || 1)
    const agreedPrice = Number(values.agreedPrice)
    const paymentAmount = Number(values.paymentAmount || 0)
    const selectedPackage = values.packageId ? packages.find(item => item.id === values.packageId) : undefined
    const selectedDeparture = selectedPackage?.departures?.find(item => item.id === values.departureId && item.status !== 'Closed')
    const selectedOptionIds = (values.selectedOptionIds || '').split(',').map(value => value.trim()).filter(Boolean)
    const bookingStatus = (values.bookingStatus || 'Pending Confirmation') as Booking['status']
    let enteredTravellers: Array<{name?:string;group?:string}> = []
    try { enteredTravellers = values.travellersJson ? JSON.parse(values.travellersJson) : [] } catch { return }
    if (!Number.isInteger(partySize) || partySize < 1 || !Number.isFinite(agreedPrice) || agreedPrice <= 0 || enteredTravellers.length !== partySize || enteredTravellers.some(row => !row.name?.trim())) return
    if (!values.departureDate || !values.returnDate || values.returnDate <= values.departureDate) return
    if (values.packageId && (!selectedPackage || selectedPackage.status !== 'Active' || (selectedPackage.availability != null && selectedPackage.availability < partySize))) return
    if (values.departureId && (!selectedDeparture || (selectedDeparture.capacity != null && selectedDeparture.capacity < partySize))) return
    if (selectedPackage && selectedOptionIds.some(optionId => !selectedPackage.options?.some(option => option.id === optionId))) return
    if (!Number.isFinite(paymentAmount) || paymentAmount < 0 || paymentAmount > agreedPrice) return
    if (paymentAmount > 0 && !['Confirmed','Pending'].includes(values.paymentStatus || '')) return
    const lead: Lead = { ...original, name: values.name?.trim() || original.name, phone: values.phone?.trim() || original.phone, email: values.email?.trim() || undefined, status: 'Converted' }
    const existing = customers.find(customer => customer.leadId === leadId)
    const customer: Customer = existing || { id:id(), reference:reference('CUS'), name:lead.name, phone:lead.phone, email:lead.email, nationality:'Nigerian', city:original.city, leadId, createdAt:today() }
    const basePricePerTraveller = selectedDeparture?.price ?? selectedPackage?.price ?? agreedPrice / partySize
    const addOnsPerTraveller = (selectedPackage?.options || []).filter(option => selectedOptionIds.includes(option.id)).reduce((sum, option) => sum + option.price, 0)
    const calculatedTotal = (basePricePerTraveller + addOnsPerTraveller) * partySize
    const bookingId = id()
    const booking: Booking = {
      id:bookingId, reference:'BKG-' + today().slice(0,4) + '-' + crypto.randomUUID().slice(0,8).toUpperCase(),
      customerId:customer.id, packageId:selectedPackage?.id, packageName:selectedPackage?.name || values.packageName?.trim() || original.service,
      agreedPrice, partySize, currency:'NGN', bookingDate:today(), departureDate:values.departureDate, returnDate:values.returnDate, status:bookingStatus,
      departureId:values.departureId || undefined, selectedOptionIds,
      pricingSnapshot:{basePricePerTraveller,addOnsPerTraveller,calculatedTotal,agreedTotal:agreedPrice,partySize,manualOverride:Math.abs(agreedPrice-calculatedTotal)>0.01,currency:'NGN',capturedAt:new Date().toISOString()},
    }
    const newTravellers: Traveller[] = enteredTravellers.map((row,index) => ({
      id:id(), name:row.name?.trim() || 'Traveller ' + (index + 1), bookingId,
      nationality:'Nigerian', status:'Not Started', group:row.group?.trim() || undefined, documentsComplete:false,
      departureId:values.departureId || undefined, selectedOptionIds,
    }))
    const newPayments: Payment[] = paymentAmount > 0 ? [{
      id:id(), reference:reference('PAY'), bookingId, customerId:customer.id, packageId:selectedPackage?.id,
      purpose:booking.packageName + ' booking payment', amount:paymentAmount, date:values.paymentDate || today(),
      method:(values.paymentMethod || 'Bank Transfer') as Payment['method'], status:(values.paymentStatus || 'Confirmed') as Payment['status'],
      transactionReference:values.transactionReference?.trim() || undefined,
    }] : []
    if (!existing) setCustomers(items => [customer, ...items])
    else setCustomers(items => items.map(item => item.id === existing.id ? {...item,name:lead.name,phone:lead.phone,email:lead.email} : item))
    setBookings(items => [booking, ...items])
    setTravellers(items => [...newTravellers, ...items])
    if (newPayments.length) setPayments(items => [...newPayments, ...items])
    setLeads(items => items.map(item => item.id === leadId ? lead : item))
    setConversionLeadId(null)
    showNotice('Lead converted and booking created')
  }

  const reversePayment = (paymentId: string, reason: string) => {
    if (!reason.trim()) return
    setPayments((items) => items.map((payment) => payment.id === paymentId && payment.status === 'Confirmed' ? { ...payment, status: 'Reversed', reversalReason: reason.trim() } : payment))
  }

  const voidSupplierPayment = (paymentId: string, reason: string) => {
    const cleanReason = reason.trim()
    if (!cleanReason) return
    const payment = supplierPayments.find((item) => item.id === paymentId)
    if (!payment || payment.status === 'Voided') return
    const cost = supplierCosts.find((item) => item.id === payment.supplierCostId)
    if (!cost || (payment.status || 'Confirmed') !== 'Confirmed') return
    const paid = Math.max(0, confirmedSupplierPaid(cost.id, supplierPayments) - payment.amount)
    const status: SupplierCost['status'] = paid >= cost.amount ? 'Paid' : cost.dueDate < today() ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Unpaid'
    setSupplierPayments((items) => items.map((item) => item.id === paymentId ? { ...item, status: 'Voided', voidReason: cleanReason } : item))
    setSupplierCosts((items) => items.map((item) => item.id === cost.id ? { ...item, paid, status } : item))
  }

  const updateRecord = (type: QuickActionType, recordId: string, values: Record<string, string>) => {
    if (type === 'document') setDocuments((items) => items.map((item) => item.id === recordId ? { ...item, name: values.name, category: values.category, relatedType: values.relatedType as DocumentRecord['relatedType'], relatedReference: values.relatedReference, url: values.url, status: values.status as DocumentRecord['status'] } : item))
    if (type === 'supplier-cost') setSupplierCosts((items) => items.map((item) => { if (item.id !== recordId) return item; const paid = confirmedSupplierPaid(item.id, supplierPayments); const amount = Math.max(Number(values.amount), paid); const status: SupplierCost['status'] = paid >= amount ? 'Paid' : values.dueDate < today() ? 'Overdue' : paid > 0 ? 'Partially Paid' : 'Unpaid'; return { ...item, supplier: values.supplier, category: values.category, amount, paid, dueDate: values.dueDate, status } }))
    if (type === 'package') setPackages((items) => items.map((item) => { if (item.id !== recordId) return item; const availability = Number(values.availability || 0); const requestedStatus = values.status as TravelPackage['status']; return { ...item, code: values.code, name: values.name, category: values.category, destination: values.destination, departureLocation: values.departureLocation?.trim() || undefined, departureDate: values.departureDate?.trim() || undefined, returnDate: values.returnDate?.trim() || undefined, sourceAgent: values.sourceAgent?.trim() || undefined, notes: values.notes?.trim() || undefined, duration: values.duration, price: Number(values.price), estimatedCost: values.estimatedCost?.trim() ? Number(values.estimatedCost) : null, availability: values.availability?.trim() ? Number(values.availability) : null, status: packageAvailabilityStatus(requestedStatus, values.availability?.trim() ? availability : null), departures:parseStructuredArray(values.departuresJson), options:parseStructuredArray(values.optionsJson) } }))
    if (type === 'lead' && values.status === 'Converted') convertLead(recordId)
    if (type === 'lead' && values.status !== 'Converted') setLeads((items) => items.map((item) => item.id === recordId ? { ...item, name: values.name, phone: values.phone, email: values.email || undefined, service: values.service, source: values.source, travelPeriod: values.travelPeriod || 'Flexible', preferredDepartureDate: values.preferredDepartureDate || undefined, departureLocation: values.departureLocation?.trim() || undefined, state: values.state?.trim() || undefined, travelTiming: values.travelTiming || undefined, paymentPlan: values.paymentPlan || undefined, products: values.products ? values.products.split('|').filter(Boolean) : [], documentStatus: values.documentStatus || undefined, referralCode: values.referralCode?.trim() || undefined, assignedAgent: values.assignedAgent?.trim() || undefined, status: values.status as Lead['status'], followUp: values.followUp || undefined, groupSize: Number(values.groupSize || 1), city: values.city || undefined, notes: values.notes || undefined } : item))
    if (type === 'customer') setCustomers((items) => items.map((item) => item.id === recordId ? { ...item, name: values.name, phone: values.phone, email: values.email || undefined, nationality: values.nationality, city: values.city || undefined, historical: values.historical === 'true', notes: values.notes || undefined } : item))
    if (type === 'booking') {
      const existing = bookings.find((item) => item.id === recordId)
      if (existing) {
        const nextPartySize = Number(values.partySize || existing.partySize || 1)
        const nextStatus = values.status as Booking['status']
        const existingTravellers = travellers.filter(item => item.bookingId === recordId)
        if (nextPartySize < existingTravellers.length) return
        const selectedPackage = packages.find(item => item.id === (values.packageId || existing.packageId))
        const selectedIds = (values.selectedOptionIds || '').split(',').map(value => value.trim()).filter(Boolean)
        const agreedTotal = Number(values.agreedPrice)
        let attachedProducts: NonNullable<Booking['attachedProducts']> = []
        try { attachedProducts = (values.attachedProductsJson ? JSON.parse(values.attachedProductsJson) : existing.attachedProducts || []).map((product: any) => { const quantity = Math.max(1, Math.round(Number(product.quantity) || 1)); const price = Math.max(0, Number(product.price) || 0); return { ...product, lineId:product.lineId || id(), productId:product.productId || (product.lineId ? undefined : product.id), quantity, price, lineTotal:price * quantity } }) } catch { attachedProducts = existing.attachedProducts || [] }
        const productsTotal = attachedProducts.reduce((sum,item)=>sum+Number(item.lineTotal ?? item.price * (item.quantity || 1)),0)
        const discountAmount = Math.max(0, Number(values.discountAmount || 0))
        const basePricePerTraveller = selectedPackage ? (selectedPackage.departures?.find(departure => departure.id === values.departureId)?.price ?? selectedPackage.price) : Math.max(0,(agreedTotal+discountAmount-productsTotal)/nextPartySize)
                let enteredTravellers: Array<{id?:string;name?:string;nationality?:string;passportExpiry?:string;group?:string;selectedOptionIds?:string[];agreedPrice?:string|number}> = []
        try { enteredTravellers = values.travellersJson ? JSON.parse(values.travellersJson) : [] } catch { enteredTravellers = [] }
        const addOnsPerTraveller = enteredTravellers.length === nextPartySize ? enteredTravellers.reduce((sum,row)=>sum+(selectedPackage?.options || []).filter(option=>(row.selectedOptionIds || selectedIds).includes(option.id)).reduce((optionSum,option)=>optionSum+option.price,0),0)/nextPartySize : (selectedPackage?.options || []).filter(option => selectedIds.includes(option.id)).reduce((sum, option) => sum + option.price, 0)
        const travellerPriceTotal = selectedPackage && enteredTravellers.length === nextPartySize ? enteredTravellers.reduce((sum,row)=>sum+(row.agreedPrice != null && String(row.agreedPrice).trim() !== '' && Number.isFinite(Number(row.agreedPrice)) ? Number(row.agreedPrice) : basePricePerTraveller + (selectedPackage.options || []).filter(option=>(row.selectedOptionIds || selectedIds).includes(option.id)).reduce((optionSum,option)=>optionSum+option.price,0)),0) : (basePricePerTraveller + addOnsPerTraveller) * nextPartySize
        const calculatedTotal = Math.max(0, travellerPriceTotal + productsTotal - discountAmount)
      const updatedBooking: Booking = { ...existing, groupName:values.groupName?.trim() || undefined, destination:values.destination?.trim() || selectedPackage?.destination || undefined, discountAmount, discountReason:values.discountReason?.trim() || undefined, paymentDeadline:values.paymentDeadline || undefined, attachedProducts, packageName: values.packageName, agreedPrice: agreedTotal, partySize: nextPartySize, departureDate: values.departureDate, returnDate: values.returnDate, status: nextStatus, departureId:values.departureId || undefined, selectedOptionIds:selectedIds, pricingSnapshot:{basePricePerTraveller,addOnsPerTraveller,productsTotal,discountAmount,calculatedTotal,agreedTotal,partySize:nextPartySize,manualOverride:Math.abs(agreedTotal-calculatedTotal)>0.01,currency:'NGN',capturedAt:new Date().toISOString()}, travelDetails: { airline:values.airline || undefined, flightNumber:values.flightNumber || undefined, pnr:values.pnr || undefined, departureAirport:values.departureAirport || undefined, arrivalAirport:values.arrivalAirport || undefined, departureTime:values.departureTime || undefined, arrivalTime:values.arrivalTime || undefined, terminal:values.terminal || undefined, ticketNumber:values.ticketNumber || undefined, accommodation:values.accommodation || undefined, additionalServices:values.additionalServices || undefined, instructions:values.instructions || undefined } }
        setBookings(items => items.map(item => item.id === recordId ? updatedBooking : item))
        const updatedRows = enteredTravellers.map((row,index) => {
          const existingTraveller = row.id ? existingTravellers.find(item => item.id === row.id) : existingTravellers[index]
          const rowOptionIds = Array.from(new Set((row.selectedOptionIds || selectedIds).filter(Boolean)))
          const rowPrice = Number(row.agreedPrice)
          if (existingTraveller) return { ...existingTraveller, name:row.name?.trim() || existingTraveller.name, nationality:row.nationality?.trim() || existingTraveller.nationality, passportExpiry:row.passportExpiry || undefined, group:row.group?.trim() || undefined, departureId:values.departureId || undefined, selectedOptionIds:rowOptionIds, agreedPrice:Number.isFinite(rowPrice) && row.agreedPrice != null && String(row.agreedPrice).trim() !== '' && rowPrice >= 0 ? rowPrice : existingTraveller.agreedPrice }
          return { id:id(), name:row.name?.trim() || `Traveller ${index+1} (details pending)`, customerId:undefined, bookingId:recordId, nationality:row.nationality?.trim() || 'Nigerian', passportExpiry:row.passportExpiry || undefined, status:'Not Started' as Traveller['status'], group:row.group?.trim() || undefined, documentsComplete:false, departureId:values.departureId || undefined, selectedOptionIds:rowOptionIds, agreedPrice:Number.isFinite(rowPrice) && row.agreedPrice != null && String(row.agreedPrice).trim() !== '' && rowPrice >= 0 ? rowPrice : undefined }
        })
        setTravellers(items => [...updatedRows, ...items.filter(item => item.bookingId !== recordId)])
      }
    }
    if (type === 'payment') setPayments((items) => items.map((item) => item.id === recordId ? { ...item, amount: item.status === 'Pending' ? Number(values.amount) : item.amount, date: values.date, method: values.method as Payment['method'], status: item.status === 'Pending' ? (values.status as Payment['status']) : item.status, transactionReference: values.transactionReference || undefined } : item))
    if (type === 'traveller') setTravellers((items) => items.map((item) => { if (item.id !== recordId) return item; const linkedCustomer = customers.find((customer) => customer.id === values.customerId); return { ...item, name: values.name?.trim() || item.name, customerId: linkedCustomer?.id, nationality: values.nationality || linkedCustomer?.nationality || item.nationality, group: values.group?.trim() || undefined, passportExpiry: values.passportExpiry || undefined, status: values.status as Traveller['status'], documentsComplete: values.documentsComplete === 'true', departureId:values.departureId || undefined, selectedOptionIds:(values.selectedOptionIds || '').split(',').map(value=>value.trim()).filter(Boolean) } }))
    setEditing(null)
  }

  const retrySave = () => {
    const pending = failedSnapshotRef.current
    if (!pending) return
    setSaveError(null)
    showNotice('Saving changes…')
    saveQueue.current = saveQueue.current.catch(() => undefined).then(() => saveLiveStore(pending, lastSavedSnapshot.current || undefined))
      .then(async () => {
        lastSavedSnapshot.current = pending
        failedSnapshotRef.current = null
        const latest = latestSnapshotRef.current
        const differs = Boolean(latest && Object.keys(pending).some((key) => latest[key as keyof typeof pending] !== pending[key as keyof typeof pending]))
        if (latest && differs) {
          await saveLiveStore(latest, lastSavedSnapshot.current)
          lastSavedSnapshot.current = latest
        }
        setSaveError(null)
        showNotice('Changes saved')
      })
      .catch((error: unknown) => {
        failedSnapshotRef.current = latestSnapshotRef.current || pending
        setSaveError(error instanceof Error ? error.message : 'Could not save agency records to Supabase.')
        showNotice('Could not save changes', 5200)
      })
  }
  const dismissSaveNotice = () => {
    if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
    setSaveNotice(null)
  }
  const retryLoad = () => { setDataError(null); setDataReady(false); setLoadRetry((attempt) => attempt + 1) }

  const value = useMemo(() => ({ mode, saveNotice, saveError, retrySave, dismissSaveNotice, inlineEditOpen, setInlineEditOpen, leads, customers, bookings, packages, payments, travellers, supplierCosts, supplierPayments, documents, addUploadedDocument, action, setAction, actionDefaults, deleteRecords, undoAvailable, undoDelete, addRecord, importRecords, editing, setEditing, updateRecord, updateLeadFollowUp, convertLead, conversionLeadId, cancelLeadConversion, completeLeadConversion, reversePayment, voidSupplierPayment }), [mode, saveNotice, saveError, retrySave, dismissSaveNotice, inlineEditOpen, undoAvailable, leads, customers, bookings, packages, payments, travellers, supplierCosts, supplierPayments, documents, action, actionDefaults, editing, conversionLeadId])
  return <StoreContext.Provider value={value}>{dataError ? <AppErrorScreen kind="database" detail={dataError} onRetry={retryLoad} /> : !dataReady ? (showLoadingSkeleton ? <WorkspaceSkeleton /> : <div className="workspace-loading-pending" role="status" aria-label="Loading workspace" />) : <>{children}</>}</StoreContext.Provider>
}

export const useAppStore = () => {
  const context = useContext(StoreContext)
  if (!context) throw new Error('useAppStore must be used inside AppStoreProvider')
  return context
}
