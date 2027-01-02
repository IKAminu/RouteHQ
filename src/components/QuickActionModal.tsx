import { useEffect, useState, type FormEvent } from 'react'
import { Building2, BriefcaseBusiness, CalendarDays, Check, CheckCircle2, Plane, PlusCircle, UserRound, UserRoundCheck, UserRoundPlus, Users, Package, Tag, X, Search } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { money, todayDate } from '@/lib/business'
import { supabase } from '@/lib/supabase'
import type { Booking, PackageDeparture, PackageOption, Payment, QuickActionType } from '@/types'

const details: Record<QuickActionType, { title: string; description: string }> = {
  lead: { title: 'Create New Lead', description: 'Add a potential customer to your CRM pipeline.' },
  customer: { title: 'Add or convert customer', description: 'Create a customer profile directly or convert an existing lead into a customer and their first booking.' },
  booking: { title: 'Create booking', description: 'The agreed amount is saved as a booking snapshot and will not change with package prices.' },
  payment: { title: 'Record payment', description: 'Only confirmed payments reduce the calculated outstanding balance.' },
  traveller: { title: 'Add traveller', description: 'Add an individual traveller to an existing booking.' },
  package: { title: 'Create package', description: 'Add a travel package to the agency catalogue.' },
  'supplier-cost': { title: 'Record supplier cost', description: 'Record an amount owed to a supplier for a booking.' },
  'supplier-payment': { title: 'Record supplier payment', description: 'Record money paid against an existing supplier cost.' },
  document: { title: 'Add document link', description: 'Save a link to a document stored in an approved location.' },
}

export function QuickActionModal({ inline = false }: { inline?: boolean } = {}) {
  const { mode, action, setAction, inlineEditOpen, setInlineEditOpen, actionDefaults, addRecord, updateRecord, editing, setEditing, leads, convertLead, customers, bookings, packages, payments, travellers, supplierCosts, documents, saveNotice, saveError, dismissSaveNotice } = useAppStore()
  const [error, setError] = useState('')
  const [customerMode, setCustomerMode] = useState<'convert' | 'create'>('convert')
  const [selectedLeadId, setSelectedLeadId] = useState('')
  const [leadSearch, setLeadSearch] = useState('')
  const selectedLead = leads.find((lead) => lead.id === selectedLeadId)
  const convertibleLeads = leads.filter((lead) => !['Converted', 'Lost'].includes(lead.status) && !customers.some((customer) => customer.leadId === lead.id))
  const [leadService, setLeadService] = useState('General Travel')
  const [leadProducts, setLeadProducts] = useState<string[]>([])
  const [leadStatus, setLeadStatus] = useState('New')
  const [leadDocumentStatus, setLeadDocumentStatus] = useState('')
  const [awaitingSave, setAwaitingSave] = useState(false)
  const [paymentPurposeType, setPaymentPurposeType] = useState<'package' | 'custom'>('package')
  const [bookingPackageId, setBookingPackageId] = useState(actionDefaults.packageId || '')
  const [bookingType, setBookingType] = useState<'package'|'custom'>('package')
  const [bookingCustomerId, setBookingCustomerId] = useState(actionDefaults.customerId || '')
  const [bookingCustomerSearch, setBookingCustomerSearch] = useState('')
  const [bookingGroupName, setBookingGroupName] = useState('')
  const [serviceTags, setServiceTags] = useState<string[]>([])
  const [serviceDraft, setServiceDraft] = useState('')
  const [returnToBooking, setReturnToBooking] = useState(false)
  const [catalogProducts, setCatalogProducts] = useState<Array<{id:string;name:string;category:string;price_minor:number;status:string}>>([])
  const [attachedProductIds, setAttachedProductIds] = useState<string[]>([])
  const [bookingPackageName, setBookingPackageName] = useState(actionDefaults.packageName || '')
  const [bookingAgreedPrice, setBookingAgreedPrice] = useState(actionDefaults.agreedPrice || '')
  const [bookingCustomSubtotal, setBookingCustomSubtotal] = useState('')
  const [bookingDiscountAmount, setBookingDiscountAmount] = useState('0')
  const [bookingDiscountReason, setBookingDiscountReason] = useState('')
  const [bookingPaymentDeadline, setBookingPaymentDeadline] = useState('')
  const [bookingDestination, setBookingDestination] = useState('')
  const [recordDepositNow, setRecordDepositNow] = useState(false)
  const [bookingDepositAmount, setBookingDepositAmount] = useState('')
  const [bookingDepositDate, setBookingDepositDate] = useState(todayDate())
  const [bookingDepositMethod, setBookingDepositMethod] = useState<Payment['method']>('Bank Transfer')
  const [bookingDepositReference, setBookingDepositReference] = useState('')
  const [bookingDepositTransactionReference, setBookingDepositTransactionReference] = useState('')
  const [bookingPriceManuallyEdited, setBookingPriceManuallyEdited] = useState(false)
  const [bookingDepartureDate, setBookingDepartureDate] = useState('')
  const [bookingReturnDate, setBookingReturnDate] = useState('')
  const [paymentBookingId, setPaymentBookingId] = useState(actionDefaults.bookingId || '')
  const [travellerBookingId, setTravellerBookingId] = useState(actionDefaults.bookingId || '')
  const [travellerCustomerId, setTravellerCustomerId] = useState<string | null>(null)
  const [travellerName, setTravellerName] = useState<string | null>(null)
  const [departureRows, setDepartureRows] = useState<PackageDeparture[]>([])
  const [optionRows, setOptionRows] = useState<PackageOption[]>([])
  const [bookingPartySize, setBookingPartySize] = useState(1)
  const [selectedDepartureId, setSelectedDepartureId] = useState('')
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([])
  const [travellerOptionIds, setTravellerOptionIds] = useState<string[]>([])
  const [bookingTravellerRows, setBookingTravellerRows] = useState<Array<{ id?: string; name: string; nationality: string; group: string; selectedOptionIds: string[]; agreedPrice: string }>>([])
  const selectedBooking = bookings.find((booking) => booking.id === paymentBookingId)
  const selectedBookingCustomer = selectedBooking ? customers.find((customer) => customer.id === selectedBooking.customerId) : undefined
  const selectedBookingPackage = selectedBooking ? packages.find((item) => item.id === selectedBooking.packageId) : undefined
  const selectedPackage = packages.find((item) => item.id === (bookingPackageId || (editing?.type === 'booking' ? bookings.find((booking) => booking.id === editing.id)?.packageId : undefined)))
  const selectedTravellerBooking = bookings.find((booking) => booking.id === (travellerBookingId || (editing?.type === 'traveller' ? travellers.find(item => item.id === editing.id)?.bookingId : undefined)))
  const selectedTravellerOwner = selectedTravellerBooking ? customers.find((customer) => customer.id === selectedTravellerBooking.customerId) : undefined

  useEffect(() => {
    setBookingPackageId(actionDefaults.packageId || '')
    setBookingCustomerId(actionDefaults.customerId || '')
    const defaultCustomer = customers.find(customer => customer.id === actionDefaults.customerId)
    setBookingCustomerSearch(defaultCustomer ? `${defaultCustomer.name} · ${defaultCustomer.reference}` : '')
    setBookingType(action === 'booking' ? 'package' : actionDefaults.packageId ? 'package' : 'custom')
    setAttachedProductIds([])
    setBookingGroupName('')
    setBookingPackageName(actionDefaults.packageName || '')
    setBookingAgreedPrice(actionDefaults.agreedPrice || '')
    setPaymentBookingId(actionDefaults.bookingId || '')
    setTravellerBookingId(actionDefaults.bookingId || '')
    setTravellerCustomerId(actionDefaults.customerId || null)
    setTravellerName(actionDefaults.name || null)
    setPaymentPurposeType('package')
    setBookingPriceManuallyEdited(false)
    if (action === 'customer' && !editing) { setCustomerMode(actionDefaults.createNew === 'true' ? 'create' : 'convert'); setSelectedLeadId(''); setLeadSearch('') }
  }, [action, actionDefaults, editing])
  const close = () => { setAwaitingSave(false); setInlineEditOpen(false); setAction(null); setEditing(null); setError(''); setPaymentPurposeType('package'); setBookingPackageId(''); setBookingPackageName(''); setBookingAgreedPrice(''); setPaymentBookingId(''); setTravellerBookingId(''); setTravellerCustomerId(null); setTravellerName(null); setSelectedLeadId(''); setLeadSearch(''); setCustomerMode('convert'); setReturnToBooking(false) }

  useEffect(() => {
    if (!inline || !awaitingSave) return
    if (saveNotice === 'Changes saved') { setAwaitingSave(false); close() }
    else if (saveNotice === 'Could not save changes' && saveError) { setAwaitingSave(false); setError(`Save failed: ${saveError}`) }
  }, [inline, awaitingSave, saveNotice, saveError])

  const current = editing?.type === action ? ({
    lead: leads.find((item) => item.id === editing.id),
    customer: customers.find((item) => item.id === editing.id),
    booking: bookings.find((item) => item.id === editing.id),
    payment: payments.find((item) => item.id === editing.id),
    traveller: travellers.find((item) => item.id === editing.id),
    package: packages.find((item) => item.id === editing.id),
    'supplier-cost': supplierCosts.find((item) => item.id === editing.id),
    'supplier-payment': undefined,
    document: documents.find((item) => item.id === editing.id),
  }[action]) : undefined
  const isEditing = Boolean(current)
  useEffect(() => { if (action !== 'lead') return; setLeadService(String((current as unknown as Record<string, unknown> | undefined)?.service || actionDefaults.service || 'General Travel')); setLeadProducts((current as unknown as { products?: string[] } | undefined)?.products || []); setLeadStatus(String((current as unknown as Record<string, unknown> | undefined)?.status || 'New')); setLeadDocumentStatus(String((current as unknown as Record<string, unknown> | undefined)?.documentStatus || '')) }, [action, editing?.id])

  useEffect(() => {
    if (action !== 'booking' || !supabase) return
    let active = true
    const load = async () => {
      const { data: context, error: contextError } = await supabase!.rpc('get_my_agency_context')
      if (contextError) throw contextError
      const agency = Array.isArray(context) ? context[0] : context
      if (!agency?.agency_id) return
      const { data, error: productError } = await supabase!.from('agency_products').select('id,name,category,price_minor,status').eq('agency_id', agency.agency_id).eq('status','Active').order('name')
      if (productError) throw productError
      if (active) setCatalogProducts((data || []) as Array<{id:string;name:string;category:string;price_minor:number;status:string}>)
    }
    void load().catch(() => { if (active) setCatalogProducts([]) })
    return () => { active = false }
  }, [action])

  useEffect(() => {
    if (action === 'package') {
      const item = current as (typeof packages)[number] | undefined
      setDepartureRows(item?.departures ? item.departures.map(row => ({ ...row })) : [])
      setOptionRows(item?.options ? item.options.map(row => ({ ...row, type:row.type || 'extra' })) : [])
    }
    if (action === 'booking') {
      const booking = current as Booking | undefined
      const partySize = booking?.partySize || 1
      const packageForBooking = packages.find(item => item.id === (booking?.packageId || actionDefaults.packageId))
      const defaultOptionIds = Array.from(new Set([...(booking?.selectedOptionIds || []), ...(packageForBooking?.options || []).filter(option => option.required).map(option => option.id)]))
      const basePrice = booking?.pricingSnapshot?.basePricePerTraveller ?? packageForBooking?.departures?.find(item => item.id === booking?.departureId)?.price ?? packageForBooking?.price ?? 0
      const optionPrice = (ids: string[]) => (packageForBooking?.options || []).filter(option => ids.includes(option.id)).reduce((sum, option) => sum + option.price, 0)
      setBookingType(booking?.packageId || actionDefaults.packageId ? 'package' : 'custom')
      setBookingPackageId(booking?.packageId || actionDefaults.packageId || '')
      setBookingPackageName(booking?.packageName || packageForBooking?.name || '')
      setBookingAgreedPrice(String(booking?.agreedPrice ?? actionDefaults.agreedPrice ?? ''))
      setBookingDiscountAmount(String(booking?.discountAmount ?? 0))
      setBookingDiscountReason(booking?.discountReason || '')
      setBookingPaymentDeadline(booking?.paymentDeadline || '')
      setBookingDestination(booking?.destination || packageForBooking?.destination || '')
      setBookingCustomSubtotal(String((booking?.agreedPrice ?? 0) + (booking?.discountAmount ?? 0)))
      setRecordDepositNow(false)
      setBookingDepositAmount('')
      setBookingDepositDate(todayDate())
      setBookingDepositMethod('Bank Transfer')
      setBookingDepositReference('')
      setBookingDepositTransactionReference('')
      setBookingGroupName(booking?.groupName || '')
      setBookingPartySize(partySize)
      setServiceTags((booking?.travelDetails?.additionalServices || '').split(',').map(item => item.trim()).filter(Boolean))
      setServiceDraft('')
      setBookingPriceManuallyEdited(Boolean(booking && (!booking.pricingSnapshot || booking.pricingSnapshot.manualOverride)))
      setBookingDepartureDate(booking?.departureDate || packageForBooking?.departureDate || '')
      setBookingReturnDate(booking?.returnDate || packageForBooking?.returnDate || '')
      setSelectedDepartureId(booking?.departureId || '')
      setSelectedOptionIds(defaultOptionIds)
      setTravellerOptionIds([])
      const existingTravellers = booking ? travellers.filter(item => item.bookingId === booking.id) : []
      setBookingTravellerRows(existingTravellers.length
        ? existingTravellers.map(item => {
            const ids = item.selectedOptionIds?.length ? item.selectedOptionIds : defaultOptionIds
            return { id: item.id, name: item.name, nationality: item.nationality || 'Nigerian', group: item.group || '', selectedOptionIds: ids, agreedPrice: String(item.agreedPrice ?? basePrice + optionPrice(ids)) }
          })
        : Array.from({ length: partySize }, () => ({ name: '', nationality: 'Nigerian', group: '', selectedOptionIds: defaultOptionIds, agreedPrice: String(basePrice + optionPrice(defaultOptionIds)) })))
    }
  }, [action, editing?.id])
  useEffect(() => {
    if (action === 'traveller') {
      const traveller = editing?.type === 'traveller' ? travellers.find(item => item.id === editing.id) : undefined
      setTravellerOptionIds(traveller?.selectedOptionIds || selectedTravellerBooking?.selectedOptionIds || [])
    }
  }, [action, editing?.id, travellerBookingId])

  useEffect(() => {
    if (action !== 'booking' || bookingPriceManuallyEdited) return
    const discount = Math.max(0, Number(bookingDiscountAmount) || 0)
    const productsTotal = catalogProducts.filter(product=>attachedProductIds.includes(product.id)).reduce((sum,product)=>sum+product.price_minor/100,0)
    if (selectedPackage) {
      const base = selectedPackage.departures?.find(item => item.id === selectedDepartureId)?.price ?? selectedPackage.price
      const travellerTotal = bookingTravellerRows.reduce((sum,row)=>sum+(row.agreedPrice.trim() !== '' && Number.isFinite(Number(row.agreedPrice)) ? Number(row.agreedPrice) : base + (selectedPackage.options || []).filter(option=>row.selectedOptionIds.includes(option.id)).reduce((optionSum,option)=>optionSum+option.price,0)),0)
      setBookingAgreedPrice(String(Math.max(0, travellerTotal + productsTotal - discount)))
    } else if (bookingCustomSubtotal.trim() !== '') {
      setBookingAgreedPrice(String(Math.max(0, Number(bookingCustomSubtotal) - discount)))
    }
  }, [action, selectedPackage, selectedDepartureId, selectedOptionIds, bookingPartySize, bookingPriceManuallyEdited, attachedProductIds, catalogProducts, bookingTravellerRows, bookingDiscountAmount, bookingCustomSubtotal])


  if (!action || (inline ? !inlineEditOpen : inlineEditOpen)) return null

  const structuredValue = (key: 'departures' | 'options') => JSON.stringify((current as unknown as Record<string, unknown> | undefined)?.[key] ?? [], null, 2)
  const value = (key: string, fallback = '') => { const record = current as unknown as Record<string, unknown> | undefined; const travel = record?.travelDetails as Record<string, unknown> | undefined; return current && key in current ? String(record?.[key] ?? '') : travel && key in travel ? String(travel[key] ?? '') : (actionDefaults[key] ?? fallback) }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
    if (action === 'customer' && !isEditing && customerMode === 'convert') {
      if (!selectedLead) return setError('Select an eligible lead to convert.')
      if (customers.some((customer) => customer.leadId === selectedLead.id)) return setError('This lead is already linked to a customer profile.')
      convertLead(selectedLead.id)
      close()
      return
    }
    if (action === 'customer') { const rawPhone = values.phone.replace(/[\s()-]/g, ''); values.phone = rawPhone.startsWith('+') ? rawPhone : rawPhone.startsWith('0') ? `+234${rawPhone.slice(1)}` : `+234${rawPhone}` }
    if (!values.name && (action === 'lead' || action === 'customer' || action === 'traveller')) return setError('Please enter a full name.')
    if (action === 'traveller' && !isEditing && !values.bookingId) return setError('Select the booking this traveller belongs to.')
    if (action === 'traveller' && values.customerId && !customers.some((customer) => customer.id === values.customerId)) return setError('Select a valid customer profile.')
    if (action === 'booking' && values.travellersJson) {
      try {
        const rows = JSON.parse(values.travellersJson)
        if (!Array.isArray(rows) || rows.length !== Number(values.partySize)) return setError('The traveller list must match the number of travellers on the booking.')
        if (!['Draft', 'Enquiry'].includes(values.status) && rows.some((row: { name?: string }) => !row.name?.trim())) return setError('Enter each traveller’s name before confirming the booking. Drafts and enquiries can keep names pending.')
        if (isEditing && editing && rows.length < travellers.filter(item => item.bookingId === editing.id).length) return setError('Remove individual traveller records from the Travellers module before reducing this booking party size. This protects their documents and operational history.')
      } catch { return setError('Check the traveller list and try again.') }
    }
    if (action === 'booking' && (!values.departureDate || !Number.isFinite(Date.parse(values.departureDate)) || (values.returnDate && !Number.isFinite(Date.parse(values.returnDate))))) return setError('Enter a valid departure date and, if known, a valid return date.')
    if (action === 'booking' && values.returnDate && new Date(values.returnDate) <= new Date(values.departureDate)) return setError('Return date must be after the departure date.')
    if (action === 'booking' && (!Number.isFinite(Number(values.agreedPrice)) || Number(values.agreedPrice) <= 0)) return setError('Agreed price must be a valid number greater than zero.')
    if (action === 'booking' && values.travellersJson) { try { const rows = JSON.parse(values.travellersJson) as Array<{agreedPrice?:string|number}>; if (rows.some(row => row.agreedPrice != null && String(row.agreedPrice).trim() !== '' && (!Number.isFinite(Number(row.agreedPrice)) || Number(row.agreedPrice) < 0))) return setError('Each traveller price must be a valid amount of zero or more.') } catch { return setError('Check the traveller prices and try again.') } }
    if (action === 'booking' && (!Number.isFinite(Number(values.discountAmount || 0)) || Number(values.discountAmount || 0) < 0)) return setError('Discount must be a valid amount of zero or more.')
    if (action === 'booking' && Number(values.discountAmount || 0) > 0 && !values.discountReason?.trim()) return setError('Add a reason for the booking discount.')
    if (action === 'booking' && values.paymentDeadline && !Number.isFinite(Date.parse(values.paymentDeadline))) return setError('Enter a valid payment deadline.')
    if (action === 'booking' && Number(values.depositAmount || 0) > 0 && (!Number.isFinite(Number(values.depositAmount)) || Number(values.depositAmount) <= 0 || Number(values.depositAmount) > Number(values.agreedPrice))) return setError('Deposit must be greater than zero and cannot exceed the agreed booking total.')
    if (action === 'booking' && Number(values.depositAmount || 0) > 0 && (!values.depositDate || !Number.isFinite(Date.parse(values.depositDate)) || !values.depositMethod)) return setError('Enter a valid deposit date and payment method.')
    if (action === 'booking' && (!Number.isInteger(Number(values.partySize)) || Number(values.partySize) < 1)) return setError('Enter the number of travellers as a whole number of at least one.')
    if (action === 'lead' && values.followUp && !Number.isFinite(Date.parse(values.followUp))) return setError('Enter a valid follow-up date.')
    if (action === 'lead' && (!Number.isInteger(Number(values.groupSize || 1)) || Number(values.groupSize || 1) < 1)) return setError('Number of travellers must be a whole number of at least one.')
    if (action === 'lead') { const rawPhone = values.phone.replace(/[\s()-]/g, ''); values.phone = rawPhone.startsWith('+') ? rawPhone : rawPhone.startsWith('0') ? `+234${rawPhone.slice(1)}` : `+234${rawPhone}`; }
    if (action === 'booking' && !isEditing && !customers.some((customer) => customer.id === values.customerId)) return setError('Select a valid customer for this booking.')
    if (action === 'payment' && (!Number.isFinite(Number(values.amount)) || Number(values.amount) <= 0)) return setError('Amount must be a valid number greater than zero.')
    if (action === 'payment' && !['Pending', 'Confirmed'].includes(values.status)) return setError('Select whether this payment is pending or confirmed.')
    if (action === 'payment' && (!values.date || !Number.isFinite(Date.parse(values.date)))) return setError('Enter a valid date the payment was received.')
    if (action === 'payment' && !isEditing) {
      const enteredName = values.customerName.split(' — ')[0].trim().toLocaleLowerCase()
      const matchingCustomers = customers.filter((customer) => customer.name.trim().toLocaleLowerCase() === enteredName)
      const selectedCustomer = customers.find((customer) => customer.reference === values.customerName.split(' — ').at(-1)) || (matchingCustomers.length === 1 ? matchingCustomers[0] : undefined)
      if (!selectedCustomer && !values.customerPhone?.trim()) return setError('Enter a phone number when adding a new customer.')
      if (values.purposeType === 'package' && !values.packageId && !values.bookingId) return setError('Select the package this payment is for.')
      if (values.purposeType === 'custom' && !values.customPurpose?.trim()) return setError('Enter a description for this custom payment.')
      if (!selectedCustomer && values.bookingId) return setError("A new customer cannot be linked to an existing customer's booking. Create their booking separately first.")
      if (values.bookingId && selectedCustomer && bookings.find((booking) => booking.id === values.bookingId)?.customerId !== selectedCustomer.id) return setError('The selected booking does not belong to this customer.')
      if (values.bookingId && values.purposeType === 'package' && bookings.find((booking) => booking.id === values.bookingId)?.packageId && bookings.find((booking) => booking.id === values.bookingId)?.packageId !== values.packageId) return setError('The selected booking is not for this package.')
      if (values.bookingId && selectedCustomer && bookings.find((booking) => booking.id === values.bookingId) && payments.filter((payment) => payment.bookingId === values.bookingId && payment.status === 'Confirmed').reduce((sum, payment) => sum + payment.amount, 0) + Number(values.amount) > (bookings.find((booking) => booking.id === values.bookingId)?.agreedPrice ?? 0)) return setError('This payment exceeds the booking balance. Check the existing payments or adjust the amount.')
    }
    if (action === 'payment' && isEditing && current && 'status' in current && current.status === 'Pending' && values.status === 'Confirmed' && current.bookingId) {
      const booking = bookings.find((item) => item.id === current.bookingId)
      const alreadyConfirmed = payments.filter((item) => item.bookingId === current.bookingId && item.id !== current.id && item.status === 'Confirmed').reduce((sum, item) => sum + item.amount, 0)
      if (booking && alreadyConfirmed + Number(values.amount) > booking.agreedPrice) return setError('Confirming this payment would exceed the booking balance. Check other confirmed payments or correct the amount.')
    }
    if (action === 'supplier-cost' && (!Number.isFinite(Number(values.amount)) || Number(values.amount) <= 0)) return setError('Supplier cost must be a valid number greater than zero.')
    if (action === 'supplier-cost' && (!values.dueDate || !Number.isFinite(Date.parse(values.dueDate)))) return setError('Enter a valid supplier cost due date.')
    if (action === 'supplier-cost' && values.bookingId && !bookings.some((booking) => booking.id === values.bookingId)) return setError('Select a valid booking for this supplier cost.')
    if (action === 'supplier-cost' && isEditing && Number(values.amount) < (supplierCosts.find((cost) => cost.id === editing?.id)?.paid ?? 0)) return setError('Supplier cost cannot be reduced below the amount already paid.')
    if (action === 'supplier-payment' && (!Number.isFinite(Number(values.amount)) || Number(values.amount) <= 0)) return setError('Payment amount must be a valid number greater than zero.')
    if (action === 'supplier-payment' && (!values.date || !Number.isFinite(Date.parse(values.date)))) return setError('Enter a valid date the supplier payment was made.')
    if (action === 'supplier-payment' && !supplierCosts.some((cost) => cost.id === values.supplierCostId && cost.paid < cost.amount)) return setError('Select a supplier cost with an outstanding balance.')
    if (action === 'supplier-payment' && Number(values.amount) > (supplierCosts.find((cost) => cost.id === values.supplierCostId)?.amount ?? 0) - (supplierCosts.find((cost) => cost.id === values.supplierCostId)?.paid ?? 0)) return setError('Payment cannot exceed the outstanding supplier balance.')
    if (action === 'package' && values.departureDate && values.returnDate && new Date(values.returnDate) <= new Date(values.departureDate)) return setError('Package return date must be after the departure date.')
    if (action === 'package' && (!Number.isFinite(Number(values.price)) || Number(values.price) <= 0)) return setError('Package selling price must be a valid number greater than zero.')
    if (action === 'package' && (!Number.isFinite(Number(values.estimatedCost || 0)) || Number(values.estimatedCost || 0) < 0)) return setError('Estimated cost must be a valid amount of zero or more.')
    if (action === 'package' && Number(values.estimatedCost || 0) > Number(values.price)) return setError('Estimated cost cannot exceed the selling price.')
    if (action === 'package') {
      try {
        const departures = values.departuresJson?.trim() ? JSON.parse(values.departuresJson) : []
        const options = values.optionsJson?.trim() ? JSON.parse(values.optionsJson) : []
        if (!Array.isArray(departures) || !Array.isArray(options)) throw new Error()
        const departureIds = departures.map((item: { id?: unknown }) => item?.id)
        const optionIds = options.map((item: { id?: unknown }) => item?.id)
        if (departureIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(departureIds).size !== departureIds.length) return setError('Every departure needs a unique, non-empty ID.')
        if (optionIds.some(id => typeof id !== 'string' || !id.trim()) || new Set(optionIds).size !== optionIds.length) return setError('Every package add-on needs a unique, non-empty ID.')
        if (departures.some((item: { name?: unknown; departureDate?: unknown; returnDate?: unknown; capacity?: unknown; price?: unknown }) => !item.name || typeof item.name !== 'string' || !item.departureDate || !item.returnDate || Date.parse(String(item.returnDate)) <= Date.parse(String(item.departureDate)) || (item.capacity != null && (!Number.isInteger(Number(item.capacity)) || Number(item.capacity) < 0)) || (item.price != null && (!Number.isFinite(Number(item.price)) || Number(item.price) < 0)))) return setError('Check each departure name, date range, capacity and optional price.')
        if (options.some((item: { name?: unknown; price?: unknown }) => !item.name || typeof item.name !== 'string' || !Number.isFinite(Number(item.price)) || Number(item.price) < 0)) return setError('Every package add-on needs a name and a valid non-negative price.')
        if (options.some((item: { required?: unknown; type?: unknown }) => (item.required != null && typeof item.required !== 'boolean') || (item.type != null && !['room','extra'].includes(String(item.type))))) return setError('Package options must have a valid room or extra type and required flag.')
      } catch { return setError('Departures and package options must each be valid JSON arrays. Check the brackets and commas.') }
    }
    if (action === 'booking' && values.departureId && selectedPackage && !selectedPackage.departures?.some(departure => departure.id === values.departureId && departure.status !== 'Closed')) return setError('Choose an available departure belonging to this package.')
    if (action === 'booking' && selectedPackage && values.travellersJson) {
      try {
        const rows = JSON.parse(values.travellersJson) as Array<{selectedOptionIds?:string[]}>
        const options = selectedPackage.options || []
        const roomIds = options.filter(option => option.type === 'room').map(option => option.id)
        if (rows.some(row => (row.selectedOptionIds || []).some(id => !options.some(option => option.id === id)) || options.some(option => option.required && !(row.selectedOptionIds || []).includes(option.id)) || (roomIds.length > 0 && (row.selectedOptionIds || []).filter(id => roomIds.includes(id)).length !== 1))) return setError('Each traveller must have valid package options, including exactly one room choice where room options exist.')
        const ids = (values.selectedOptionIds || '').split(',').map(id => id.trim()).filter(Boolean)
        if (new Set(ids).size !== ids.length || ids.some(id => !options.some(option => option.id === id))) return setError('One or more selected option IDs do not belong to this package.')
      } catch { return setError('Check the traveller package options and try again.') }
    }
    if (action === 'package' && (!Number.isInteger(Number(values.availability)) || Number(values.availability) < 0)) return setError('Available places must be a whole number of zero or more.')
    if (action === 'document') {
      if (!values.relatedReference?.trim()) return setError('Enter the reference or name of the related record.')
      try {
        const url = new URL(values.url)
        if (url.protocol !== 'https:') return setError('Use a secure HTTPS link for this document.')
      } catch { return setError('Enter a valid document link beginning with https://.') }
    }
    if (inline) {
      dismissSaveNotice()
      setError('')
      setAwaitingSave(true)
    }
    let createdRecordId: string | void = undefined
    if (isEditing && editing) updateRecord(action, editing.id, values)
    else createdRecordId = addRecord(action, values)
    if (action === 'customer' && returnToBooking && createdRecordId) {
      setReturnToBooking(false)
      setAction('booking', { customerId: createdRecordId })
      setError('')
      return
    }
    if (!inline) close()
  }

  const form = <form className="form-grid" onSubmit={submit}>
      {action === 'customer' && !isEditing && <div className="customer-mode-switch" role="group" aria-label="Customer creation method">
        <button type="button" className={customerMode === 'convert' ? 'active' : ''} aria-pressed={customerMode === 'convert'} onClick={() => { setCustomerMode('convert'); setError('') }}><UserRoundCheck size={16}/> Convert existing lead</button>
        <button type="button" className={customerMode === 'create' ? 'active' : ''} aria-pressed={customerMode === 'create'} onClick={() => { setCustomerMode('create'); setError('') }}><UserRoundPlus size={16}/> Create new customer</button>
      </div>}
      {action === 'customer' && !isEditing && customerMode === 'convert' && <>
        <div className="customer-form-section"><strong>Select a lead</strong><span>Start typing in the field to narrow the list by name, phone, email or service.</span></div>
        <Field label="Lead"><Input value={leadSearch} onChange={(event) => { const next = event.target.value; setLeadSearch(next); const match = convertibleLeads.find(lead => `${lead.name} · ${lead.phone} · ${lead.service}` === next); setSelectedLeadId(match?.id || '') }} list="convertible-lead-options" placeholder="Type a name, phone number or service…" required /><datalist id="convertible-lead-options">{convertibleLeads.map(lead => <option key={lead.id} value={`${lead.name} · ${lead.phone} · ${lead.service}`} />)}</datalist></Field>
        {selectedLead ? <div className="customer-lead-summary">
          <div className="customer-lead-summary-head"><strong>{selectedLead.name}</strong><span>{selectedLead.reference}</span></div>
          <div className="customer-lead-summary-grid">
            <div><span>Phone</span><strong>{selectedLead.phone || 'Not provided'}</strong></div>
            <div><span>Email</span><strong>{selectedLead.email || 'Not provided'}</strong></div>
            <div><span>Service needed</span><strong>{[selectedLead.service, ...(selectedLead.products || [])].filter(Boolean).join(' · ') || 'Not recorded'}</strong></div>
            <div><span>Lead source</span><strong>{selectedLead.source || 'Not recorded'}</strong></div>
            <div><span>Location</span><strong>{[selectedLead.city, selectedLead.state].filter(Boolean).join(', ') || 'Not recorded'}</strong></div>
            <div><span>Preferred departure</span><strong>{selectedLead.preferredDepartureDate || selectedLead.travelPeriod || 'Not specified'}</strong></div>
            <div><span>Assigned agent</span><strong>{selectedLead.assignedAgent || 'Not assigned'}</strong></div>
          </div>
        </div> : <p className="customer-form-hint">{convertibleLeads.length ? 'Select a lead to review its details before continuing.' : 'There are no eligible leads to convert.'}</p>}
      </>}
      {action === 'customer' && (isEditing || customerMode === 'create') && <>
        <div className="customer-form-section"><strong>Customer information</strong><span>Create a customer profile directly, without requiring an enquiry record.</span></div>
        <Field label="Full name"><Input name="name" defaultValue={value('name')} autoFocus required placeholder="Customer’s full name" /></Field>
        <Field label="Phone number"><div className="lead-phone-control"><span className="lead-phone-prefix" aria-label="Nigeria country code"><b>NG</b><b>+234</b></span><Input name="phone" type="tel" defaultValue={value('phone')} placeholder="803 123 4567" autoComplete="tel-national" required /></div></Field>
        <Field label="Email address (optional)"><Input name="email" type="email" defaultValue={value('email')} placeholder="name@example.com" /></Field>
        <Field label="Nationality"><Select name="nationality" defaultValue={value('nationality', 'Nigerian')}><option>Nigerian</option><option>British</option><option>American</option><option>Emirati</option><option>Saudi</option><option>Other</option></Select></Field>
        <Field label="City"><Input name="city" list="customer-city-options" defaultValue={value('city')} placeholder="e.g. Kano" required={!isEditing} /><datalist id="customer-city-options"><option value="Kano"/><option value="Abuja"/><option value="Lagos"/><option value="Kaduna"/><option value="Port Harcourt"/></datalist></Field>
      </>}
      {action === 'lead' && <div className="lead-form-sections">
        <section className="lead-form-section"><div className="lead-section-heading"><UserRound size={17}/><h3>Lead Identity &amp; Contact</h3></div>
          <div className="lead-grid lead-grid-two">
            <Field label="Full Name"><Input name="name" defaultValue={value('name')} placeholder="e.g. Aliyu Ibrahim" autoFocus required /></Field>
            <Field label="Phone Number"><div className="lead-phone-control"><span className="lead-phone-prefix" aria-label="Nigeria country code"><b>NG</b><b>+234</b></span><Input name="phone" type="tel" defaultValue={value('phone')} placeholder="803 123 4567" autoComplete="tel-national" required /></div></Field>
          </div>
          <div className="lead-grid lead-grid-three">
            <Field label="Email Address"><Input name="email" type="email" defaultValue={value('email')} placeholder="e.g. aliyu.ibrahim@email.com" /></Field>
            <Field label="Lead Source"><Select name="source" defaultValue={value('source', 'Social Media / Referral')} required><option>Meta / Facebook Ads</option><option>WhatsApp Inbound</option><option>Website Funnel</option><option>Social Media / Referral</option><option>Walk-in</option><option>Repeat Client</option>{value('source') && !['Meta / Facebook Ads','WhatsApp Inbound','Website Funnel','Social Media / Referral','Walk-in','Repeat Client'].includes(value('source')) && <option>{value('source')}</option>}</Select></Field>
            <Field label="State / Location"><Select name="state" defaultValue={value('state')}><option value="">Select state</option>{['Abia','Adamawa','Akwa Ibom','Anambra','Bauchi','Bayelsa','Benue','Borno','Cross River','Delta','Ebonyi','Edo','Ekiti','Enugu','Gombe','Imo','Jigawa','Kaduna','Kano','Katsina','Kebbi','Kogi','Kwara','Lagos','Nasarawa','Niger','Ogun','Ondo','Osun','Oyo','Plateau','Rivers','Sokoto','Taraba','Yobe','Zamfara','Federal Capital Territory (Abuja)','Other'].map(state=><option key={state}>{state}</option>)}</Select></Field>
          </div>
        </section>
        <section className="lead-form-section"><div className="lead-section-heading"><BriefcaseBusiness size={17}/><h3>Services &amp; Products</h3></div>
          <div className="lead-grid lead-grid-two">
            <div className="lead-field"><span className="lead-field-label" id="lead-service-label">Service Needed <i>*</i></span>
              <div className="lead-service-segment" role="radiogroup" aria-labelledby="lead-service-label">{['Umrah','Hajj','General Travel','Other Tours'].map(service=><button type="button" role="radio" aria-checked={leadService===service} className={leadService===service?'is-selected':''} key={service} onClick={()=>setLeadService(service)}>{service}</button>)}</div><input type="hidden" name="service" value={leadService}/>
            </div>
            <div className="lead-field"><span className="lead-field-label" id="lead-products-label">Products</span>
              <div className="lead-product-picker" role="group" aria-labelledby="lead-products-label">{['Visa Processing','Flight Booking','Travel Insurance','Hotel Accommodation','Other Products'].map(product=><button type="button" key={product} className={leadProducts.includes(product)?'is-selected':''} aria-pressed={leadProducts.includes(product)} onClick={()=>setLeadProducts(items=>items.includes(product)?items.filter(item=>item!==product):[...items,product])}><span className="lead-product-check">{leadProducts.includes(product)?<Check size={12}/>:null}</span>{product}</button>)}</div><input type="hidden" name="products" value={leadProducts.join('|')}/><input type="hidden" name="travelPeriod" value={value('travelPeriod', 'Flexible')}/>
            </div>
            <Field label="Time of Interest"><Select name="travelTiming" defaultValue={value('travelTiming')}><option value="">Not specified</option><option>Immediate (&lt; 2 Weeks)</option><option>Within 1-2 Months</option><option>3-6 Months</option><option>Flexible / Exploring</option>{value('travelTiming') && !['Immediate (< 2 Weeks)','Within 1-2 Months','3-6 Months','Flexible / Exploring'].includes(value('travelTiming')) && <option>{value('travelTiming')}</option>}</Select></Field>
            <Field label="Payment Plan"><Select name="paymentPlan" defaultValue={value('paymentPlan')}><option value="">Not specified</option><option>Full Upfront Payment</option><option>Deposit + Balance</option><option>Installment Plan (3 Parts)</option><option>Corporate Invoice</option>{value('paymentPlan') && !['Full Upfront Payment','Deposit + Balance','Installment Plan (3 Parts)','Corporate Invoice'].includes(value('paymentPlan')) && <option>{value('paymentPlan')}</option>}</Select></Field>
          </div>
        </section>
        <section className="lead-form-section"><div className="lead-section-heading"><Plane size={17}/><h3>Travel Details</h3><span className="lead-section-note">Optional, if known</span></div>
          <div className="lead-grid lead-grid-three">
            <Field label="Preferred Departure Date"><div className="lead-date-control"><Input name="preferredDepartureDate" type="date" defaultValue={value('preferredDepartureDate')}/><CalendarDays size={15}/></div></Field>
            <Field label="Departure From"><Select name="departureLocation" defaultValue={value('departureLocation')}><option value="">Select departure airport</option><option>Abuja (ABV - Nnamdi Azikiwe)</option><option>Kano (KAN - Mallam Aminu Kano)</option><option>Lagos (LOS - Murtala Muhammed)</option><option>Kaduna (KAD)</option><option>Port Harcourt (PHC)</option><option>Other / Not decided</option>{value('departureLocation') && !['Abuja (ABV - Nnamdi Azikiwe)','Kano (KAN - Mallam Aminu Kano)','Lagos (LOS - Murtala Muhammed)','Kaduna (KAD)','Port Harcourt (PHC)','Other / Not decided'].includes(value('departureLocation')) && <option>{value('departureLocation')}</option>}</Select></Field>
            <Field label="Document Status"><Select name="documentStatus" value={leadDocumentStatus} onChange={event=>setLeadDocumentStatus(event.target.value)}><option value="">Not specified</option><option>Passport Ready (Valid &gt; 6 months)</option><option>Passport Renewal Needed</option><option>No Passport Yet</option><option>Documents Under Review</option></Select></Field>
          </div>
          {leadDocumentStatus === 'Passport Ready (Valid > 6 months)' && <p className="lead-document-ready"><CheckCircle2 size={14}/> All Required Documents Ready</p>}
        </section>
        <section className="lead-form-section lead-form-section-last"><div className="lead-section-heading"><Building2 size={17}/><h3>Internal &amp; General</h3></div>
          <div className="lead-grid lead-grid-four">
            <Field label="Follow-up Date"><div className="lead-date-control"><Input name="followUp" type="date" defaultValue={value('followUp')}/><CalendarDays size={15}/></div></Field>
            <Field label="Referral Code"><Input name="referralCode" defaultValue={value('referralCode')} placeholder="Optional code"/></Field>
            <div className="lead-field"><label className="lead-field-label" htmlFor="lead-status">Lead Status</label><div className="lead-status-control"><span className={`lead-status-pill lead-status-${leadStatus.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{leadStatus === 'Follow-up Required' ? 'Follow-up Needed' : leadStatus === 'New' ? 'New Lead' : leadStatus}</span><Select id="lead-status" name="status" value={leadStatus} onChange={event=>setLeadStatus(event.target.value)}><option value="New">New Lead</option><option value="Contacted">Contacted</option><option value="Follow-up Required">Follow-up Needed</option><option value="Interested">Interested</option><option value="Nurture">Nurture</option><option value="Not Interested">Not Interested</option><option value="Lost">Lost</option><option value="Converted">Converted</option></Select></div></div>
            <Field label="Assigned Agent"><Input name="assignedAgent" defaultValue={value('assignedAgent')} placeholder="Unassigned"/></Field>
          </div>
          <Field label="Number of Travellers"><Input name="groupSize" type="number" min="1" step="1" defaultValue={value('groupSize','1')}/></Field>
        </section>
      </div>}
      {action === 'customer' && <>
        <Field label="Nationality"><Input name="nationality" defaultValue={value('nationality', 'Nigerian')} /></Field>
        <Field label="City"><Input name="city" defaultValue={value('city')} /></Field>
        <Field label="Customer type"><Select name="historical" defaultValue={value('historical', 'false')}><option value="false">Current customer</option><option value="true">Historical customer</option></Select></Field>
      </>}
      {action === 'booking' && <>
        <div className="booking-form-sections">
          <section className="booking-form-section">
            <div className="booking-section-heading"><UserRoundCheck size={17}/><div><h3>1. Customer &amp; Booking Type</h3><p>Every booking belongs to an existing customer profile.</p></div></div>
            {!isEditing ? <div className="booking-customer-picker"><Field label="Select existing customer"><div className="booking-customer-input"><Search size={16}/><Input value={bookingCustomerSearch} onChange={event=>{const next=event.target.value;setBookingCustomerSearch(next);const found=customers.find(customer=>`${customer.name} · ${customer.reference}`===next);setBookingCustomerId(found?.id || '')}} list="booking-customer-options" placeholder="Search by customer name or reference…" required/><datalist id="booking-customer-options">{customers.filter(customer=>[customer.name,customer.reference,customer.phone,customer.email||''].join(' ').toLowerCase().includes(bookingCustomerSearch.toLowerCase())).map(customer=><option key={customer.id} value={`${customer.name} · ${customer.reference}`}/>)}</datalist></div></Field><button type="button" className="booking-add-customer" onClick={()=>{setReturnToBooking(true);setAction('customer',{createNew:'true'});setError('')}}><PlusCircle size={14}/> Add Customer</button><input type="hidden" name="customerId" value={bookingCustomerId}/></div> : <Field label="Customer"><Input value={current && 'customerId' in current ? customers.find(customer=>customer.id===current.customerId)?.name || 'Customer unavailable' : 'Customer unavailable'} readOnly/><small>Booking ownership cannot be changed after creation.</small><input type="hidden" name="customerId" value={(current as Booking | undefined)?.customerId || ''}/></Field>}
            <div className="booking-status-row"><Field label="Booking status"><Select name="status" defaultValue={value('status','Confirmed')}><option>Draft</option><option>Enquiry</option><option>Pending Confirmation</option><option>Confirmed</option><option>In Preparation</option><option>Ready for Travel</option><option>Travelling</option><option>Completed</option><option>Cancelled</option></Select></Field></div>
            <div className="booking-type-switch"><button type="button" className={bookingType==='package'?'active':''} onClick={()=>{setBookingType('package');setBookingPackageId('')}}><Package size={15}/> Existing Package</button><button type="button" className={bookingType==='custom'?'active':''} onClick={()=>{setBookingType('custom');setBookingPackageId('');setBookingPackageName('');setBookingPriceManuallyEdited(false)}}><BriefcaseBusiness size={15}/> Custom Booking</button></div>
            {bookingType==='package' ? <Field label="Select package"><Select value={bookingPackageId} onChange={event=>{const nextId=event.target.value;const item=packages.find(pkg=>pkg.id===nextId);setBookingPackageId(nextId);setBookingPackageName(item?.name||'');setBookingPriceManuallyEdited(false);setSelectedDepartureId('');const defaults=item?.options?.filter(option=>option.required).map(option=>option.id)||[];setSelectedOptionIds(defaults);setBookingTravellerRows(rows=>rows.map(row=>({...row,selectedOptionIds:defaults,agreedPrice:String((item?.price||0)+(item?.options||[]).filter(option=>defaults.includes(option.id)).reduce((sum,option)=>sum+option.price,0))})));setBookingDepartureDate(item?.departureDate||'');setBookingReturnDate(item?.returnDate||'')}} required><option value="">Choose an active package</option>{packages.filter(item=>item.status==='Active'&&(item.availability==null||item.availability>0)).map(item=><option key={item.id} value={item.id}>{item.name} · {money(item.price)}</option>)}</Select></Field> : <Field label="Package / arrangement name"><Input name="packageName" value={bookingPackageName} onChange={event=>setBookingPackageName(event.target.value)} placeholder="e.g. Family Umrah arrangement" required/></Field>}
            {bookingType==='package' && <input type="hidden" name="packageName" value={bookingPackageName || selectedPackage?.name || ''}/>}{bookingType==='custom' && <Field label="Destination"><Input name="destination" value={bookingDestination} onChange={event=>setBookingDestination(event.target.value)} placeholder="e.g. Dubai, UAE" required/></Field>}
            <input type="hidden" name="packageId" value={bookingType==='package'?bookingPackageId:''}/>
            <Field label="Group (optional)"><Input name="groupName" value={bookingGroupName} onChange={event=>setBookingGroupName(event.target.value)} placeholder="e.g. Ibrahim Family / Corporate Trip"/></Field>
            <div className="booking-fields-two"><Field label="Number of travellers"><Input name="partySize" type="number" min="1" max="100" step="1" value={bookingPartySize} onChange={event=>{const count=Math.max(1,Math.min(100,Number(event.target.value)||1));setBookingPartySize(count);setBookingPriceManuallyEdited(false);setBookingTravellerRows(rows=>Array.from({length:count},(_,index)=>rows[index]||{name:'',nationality:'Nigerian',group:'',selectedOptionIds:selectedOptionIds,agreedPrice:String((selectedPackage?.departures?.find(item=>item.id===selectedDepartureId)?.price??selectedPackage?.price??0)+(selectedPackage?.options||[]).filter(option=>selectedOptionIds.includes(option.id)).reduce((sum,option)=>sum+option.price,0))}))}} required/></Field><Field label="Departure date"><Input name="departureDate" type="date" value={bookingDepartureDate||value('departureDate')} onChange={event=>setBookingDepartureDate(event.target.value)} required/></Field><Field label="Return date"><Input name="returnDate" type="date" value={bookingReturnDate||value('returnDate')} onChange={event=>setBookingReturnDate(event.target.value)}/></Field></div>
            {bookingType==='package' && selectedPackage?.departures?.length ? <Field label="Scheduled departure"><Select name="departureId" value={selectedDepartureId} onChange={event=>{const next=event.target.value;const row=selectedPackage.departures?.find(item=>item.id===next);setSelectedDepartureId(next);const base=row?.price??selectedPackage.price;setBookingTravellerRows(rows=>rows.map(traveller=>({...traveller,agreedPrice:String(base+(selectedPackage.options||[]).filter(option=>traveller.selectedOptionIds.includes(option.id)).reduce((sum,option)=>sum+option.price,0))})));setBookingDepartureDate(row?.departureDate||selectedPackage.departureDate||'');setBookingReturnDate(row?.returnDate||selectedPackage.returnDate||'')}}><option value="">Choose departure or use dates above</option>{selectedPackage.departures.filter(item=>item.status!=='Closed').map(item=><option key={item.id} value={item.id}>{item.name} · {item.departureDate} to {item.returnDate}</option>)}</Select></Field> : <input type="hidden" name="departureId" value=""/>}
          </section>
          <section className="booking-form-section">
            <div className="booking-section-heading"><Tag size={17}/><div><h3>2. Attached Products &amp; Pricing</h3><p>Add catalogue products and package services to this booking.</p></div></div>
            {bookingType==='package' && selectedPackage?.options?.some(option=>option.type!=='room') ? <div className="booking-attach-list"><strong>Apply extras to all travellers</strong>{selectedPackage.options.filter(option=>option.type!=='room').map(option=><label className="booking-attach-item" key={option.id}><input type="checkbox" checked={Boolean(option.required)||selectedOptionIds.includes(option.id)} disabled={Boolean(option.required)} onChange={event=>{const ids=event.target.checked?[...selectedOptionIds,option.id]:selectedOptionIds.filter(id=>id!==option.id);setSelectedOptionIds(ids);setBookingTravellerRows(rows=>rows.map(row=>{const nextIds=Array.from(new Set([...row.selectedOptionIds.filter(id=>selectedPackage.options?.some(item=>item.type==='room'&&item.id===id)),...ids]));const base=selectedPackage.departures?.find(item=>item.id===selectedDepartureId)?.price??selectedPackage.price;return {...row,selectedOptionIds:nextIds,agreedPrice:String(base+(selectedPackage.options||[]).filter(item=>nextIds.includes(item.id)).reduce((sum,item)=>sum+item.price,0))}}))}}/><span>{option.name}<small>{option.description||'Included extra'}</small></span><b>{money(option.price)} / traveller</b></label>)}</div>:null}
            <div className="booking-attach-list"><div className="booking-attach-title"><strong>Attached products</strong><span>{attachedProductIds.length} selected</span></div>{catalogProducts.length ? catalogProducts.map(product=><label className="booking-attach-item" key={product.id}><input type="checkbox" checked={attachedProductIds.includes(product.id)} onChange={event=>setAttachedProductIds(ids=>event.target.checked?[...ids,product.id]:ids.filter(id=>id!==product.id))}/><span>{product.name}<small>{product.category}</small></span><b>{money(product.price_minor/100)}</b></label>):<p className="booking-empty-products">No active products in the agency catalogue.</p>}<input type="hidden" name="attachedProductsJson" value={JSON.stringify(catalogProducts.filter(product=>attachedProductIds.includes(product.id)).map(product=>({id:product.id,name:product.name,category:product.category,price:product.price_minor/100})))}/></div>
            <div className="booking-fields-two">{bookingType==='custom'&&<Field label="Custom arrangement subtotal (NGN)"><Input name="customSubtotal" type="number" min="0" value={bookingCustomSubtotal} onChange={event=>{setBookingCustomSubtotal(event.target.value);setBookingPriceManuallyEdited(false)}} required/></Field>}<Field label="Discount (NGN)"><Input name="discountAmount" type="number" min="0" value={bookingDiscountAmount} onChange={event=>{setBookingDiscountAmount(event.target.value);setBookingPriceManuallyEdited(false)}}/></Field><Field label="Payment deadline"><Input name="paymentDeadline" type="date" value={bookingPaymentDeadline} onChange={event=>setBookingPaymentDeadline(event.target.value)}/></Field></div>{Number(bookingDiscountAmount)>0&&<Field label="Discount reason"><Input name="discountReason" value={bookingDiscountReason} onChange={event=>setBookingDiscountReason(event.target.value)} placeholder="Why is this discount being applied?" required/></Field>}{Number(bookingDiscountAmount)<=0&&<input type="hidden" name="discountReason" value=""/>}<Field label="Agreed booking total after discount (NGN)" hint="Calculated from each traveller’s selections and attached products, less any discount. You can override the final amount."><Input name="agreedPrice" type="number" min="1" value={bookingAgreedPrice||value('agreedPrice')} onChange={event=>{setBookingAgreedPrice(event.target.value);setBookingPriceManuallyEdited(true)}} required/></Field>
            <div className="booking-price-note">{selectedPackage ? `Package base: ${money(selectedPackage.price)} per traveller` : 'Custom arrangement pricing'} · Attached products are included before discount.</div>
            {!isEditing&&<div className="booking-deposit-panel"><label className="booking-deposit-toggle"><input type="checkbox" checked={recordDepositNow} onChange={event=>setRecordDepositNow(event.target.checked)}/><span><strong>Record a deposit now</strong><small>Link an initial payment to this booking.</small></span></label>{recordDepositNow&&<div className="booking-fields-two"><Field label="Deposit amount (NGN)"><Input name="depositAmount" type="number" min="1" value={bookingDepositAmount} onChange={event=>setBookingDepositAmount(event.target.value)} required/></Field><Field label="Payment date"><Input name="depositDate" type="date" value={bookingDepositDate} onChange={event=>setBookingDepositDate(event.target.value)} required/></Field><Field label="Payment method"><Select name="depositMethod" value={bookingDepositMethod} onChange={event=>setBookingDepositMethod(event.target.value as Payment['method'])}><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field><Field label="Payment reference"><Input name="depositReference" value={bookingDepositReference} onChange={event=>setBookingDepositReference(event.target.value)} placeholder="Optional internal reference"/></Field><Field label="Transaction reference"><Input name="depositTransactionReference" value={bookingDepositTransactionReference} onChange={event=>setBookingDepositTransactionReference(event.target.value)} placeholder="Bank / POS reference (optional)"/></Field><p className="booking-deposit-note">The deposit is saved as pending. A finance-authorised user must confirm it before it reduces the outstanding balance.</p></div>}<input type="hidden" name="depositAmount" value={recordDepositNow?bookingDepositAmount:'0'}/>{!recordDepositNow&&<><input type="hidden" name="depositDate" value=""/><input type="hidden" name="depositMethod" value="Bank Transfer"/><input type="hidden" name="depositReference" value=""/><input type="hidden" name="depositTransactionReference" value=""/></>}</div>}
          </section>
          <section className="booking-form-section">
            <div className="booking-section-heading"><Plane size={17}/><div><h3>3. Travel &amp; Flight Details</h3><p>Record itinerary details when confirmed. These fields can be completed later.</p></div></div>
            <div className="booking-fields-two"><Field label="Airline name"><Input name="airline" defaultValue={value('airline')} placeholder="e.g. Emirates"/></Field><Field label="Flight number"><Input name="flightNumber" defaultValue={value('flightNumber')} placeholder="e.g. EK 786"/></Field><Field label="PNR / booking ref"><Input name="pnr" defaultValue={value('pnr')}/></Field><Field label="Ticket number"><Input name="ticketNumber" defaultValue={value('ticketNumber')}/></Field><Field label="Departure airport"><Input name="departureAirport" defaultValue={value('departureAirport')} placeholder="e.g. ABV"/></Field><Field label="Arrival airport"><Input name="arrivalAirport" defaultValue={value('arrivalAirport')} placeholder="e.g. DXB"/></Field><Field label="Departure time"><Input name="departureTime" type="datetime-local" defaultValue={value('departureTime')}/></Field><Field label="Arrival time"><Input name="arrivalTime" type="datetime-local" defaultValue={value('arrivalTime')}/></Field><Field label="Terminal"><Input name="terminal" defaultValue={value('terminal')}/></Field></div>
          </section>
          <section className="booking-form-section">
            <div className="booking-section-heading"><Building2 size={17}/><div><h3>4. Accommodation &amp; Services</h3><p>Capture hotels, transfers and special arrangements.</p></div></div>
            <Field label="Accommodation"><Input name="accommodation" defaultValue={value('accommodation')} placeholder="Hotel, room type and stay duration"/></Field>
            <Field label="Additional services"><div className="booking-service-editor"><div className="booking-service-chips">{serviceTags.map(tag=><span key={tag}>{tag}<button type="button" aria-label={`Remove ${tag}`} onClick={()=>setServiceTags(tags=>tags.filter(item=>item!==tag))}><X size={12}/></button></span>)}</div><div className="booking-service-add"><Input value={serviceDraft} onChange={event=>setServiceDraft(event.target.value)} placeholder="e.g. Airport transfer"/><Button type="button" variant="secondary" disabled={!serviceDraft.trim()||serviceTags.includes(serviceDraft.trim())} onClick={()=>{setServiceTags(tags=>[...tags,serviceDraft.trim()]);setServiceDraft('')}}><PlusCircle size={14}/> Add service</Button></div><input type="hidden" name="additionalServices" value={serviceTags.join(', ')}/></div></Field>
            <Field label="Travel instructions"><textarea className="input" name="instructions" rows={3} defaultValue={value('instructions')} placeholder="Special requests, dietary needs, accessibility or check-in instructions…"/></Field>
          </section>
          <section className="booking-form-section booking-form-section-last">
            <div className="booking-section-heading"><Users size={17}/><div><h3>5. Travellers on This Booking</h3><p>One booking can contain the whole family or group. Manage documents and travel status separately for each traveller.</p></div></div>
            <div className="booking-traveller-editor">{bookingTravellerRows.map((traveller,index)=><div className="booking-traveller-card" key={traveller.id||index}><div className="booking-traveller-card-head"><strong>Traveller {index+1}</strong>{bookingTravellerRows.length>1&&<button type="button" aria-label={`Remove traveller ${index+1}`} onClick={()=>{setBookingTravellerRows(rows=>rows.filter((_,i)=>i!==index));setBookingPartySize(size=>Math.max(1,size-1))}}><X size={14}/></button>}</div><div className="booking-fields-two"><Field label="Full name"><Input value={traveller.name} onChange={event=>setBookingTravellerRows(rows=>rows.map((row,i)=>i===index?{...row,name:event.target.value}:row))} placeholder="Traveller's full legal name" required/></Field><Field label="Nationality"><Input value={traveller.nationality} onChange={event=>setBookingTravellerRows(rows=>rows.map((row,i)=>i===index?{...row,nationality:event.target.value}:row))} placeholder="Nigerian"/></Field><Field label="Agreed price (NGN)"><Input type="number" min="0" value={traveller.agreedPrice} onChange={event=>{setBookingPriceManuallyEdited(false);setBookingTravellerRows(rows=>rows.map((row,i)=>i===index?{...row,agreedPrice:event.target.value}:row))}} placeholder="Per-traveller price"/></Field></div>{bookingType==='package' && selectedPackage?.options?.length ? <div className="booking-option-list">{selectedPackage.options.some(option=>option.type==='room')&&<div className="booking-option-group"><strong>Room choice</strong>{selectedPackage.options.filter(option=>option.type==='room').map(option=><label className="booking-option-row" key={option.id}><input type="radio" name={`room-choice-${index}`} checked={traveller.selectedOptionIds.includes(option.id)} onChange={()=>setBookingTravellerRows(rows=>rows.map((row,i)=>{if(i!==index)return row;const roomIds=selectedPackage.options?.filter(item=>item.type==='room').map(item=>item.id)||[];const ids=Array.from(new Set([...row.selectedOptionIds.filter(id=>!roomIds.includes(id)),option.id]));const base=selectedPackage.departures?.find(item=>item.id===selectedDepartureId)?.price??selectedPackage.price;return {...row,selectedOptionIds:ids,agreedPrice:String(base+(selectedPackage.options||[]).filter(item=>ids.includes(item.id)).reduce((sum,item)=>sum+item.price,0))}}))}/><span><strong>{option.name}</strong><small>{option.description||'Room option'}</small></span><b>{money(option.price)}</b></label>)}</div>}{selectedPackage.options.some(option=>option.type!=='room')&&<div className="booking-option-group"><strong>Extras</strong>{selectedPackage.options.filter(option=>option.type!=='room').map(option=><label className="booking-option-row" key={option.id}><input type="checkbox" checked={Boolean(option.required)||traveller.selectedOptionIds.includes(option.id)} disabled={Boolean(option.required)} onChange={event=>setBookingTravellerRows(rows=>rows.map((row,i)=>{if(i!==index)return row;const ids=event.target.checked?[...row.selectedOptionIds,option.id]:row.selectedOptionIds.filter(id=>id!==option.id);const base=selectedPackage.departures?.find(item=>item.id===selectedDepartureId)?.price??selectedPackage.price;return {...row,selectedOptionIds:ids,agreedPrice:String(base+(selectedPackage.options||[]).filter(item=>ids.includes(item.id)).reduce((sum,item)=>sum+item.price,0))}}))}/><span><strong>{option.name}</strong><small>{option.description||'Optional extra'}</small></span><b>{money(option.price)}</b></label>)}</div>}</div> : null}</div>)}</div><input type="hidden" name="travellersJson" value={JSON.stringify(bookingTravellerRows.map(row=>({...row,group:bookingGroupName||row.group})))}/><input type="hidden" name="selectedOptionIds" value={Array.from(new Set(bookingTravellerRows.flatMap(row=>row.selectedOptionIds))).join(',')}/><Button type="button" variant="secondary" onClick={()=>{setBookingTravellerRows(rows=>[...rows,{name:'',nationality:'Nigerian',group:bookingGroupName,selectedOptionIds:selectedOptionIds,agreedPrice:String((selectedPackage?.departures?.find(item=>item.id===selectedDepartureId)?.price??selectedPackage?.price??0)+(selectedPackage?.options||[]).filter(option=>selectedOptionIds.includes(option.id)).reduce((sum,option)=>sum+option.price,0))}]);setBookingPartySize(size=>size+1)}}><PlusCircle size={15}/> Add Traveller</Button>
          </section>
        </div>
      </>}{action === 'payment' && <>
        {!isEditing && <>
          <Field label="Related booking (optional)" hint="Choose a booking to automatically fill its owner, package and agreed price."><Select name="bookingId" value={paymentBookingId} onChange={(event) => setPaymentBookingId(event.target.value)}><option value="">Not linked to a booking</option>{bookings.filter((booking) => booking.status !== 'Cancelled').map((booking) => <option key={booking.id} value={booking.id}>{customers.find((customer) => customer.id === booking.customerId)?.name} · {booking.reference} · {booking.packageName}</option>)}</Select></Field>
          {selectedBooking ? <>
            <Field label="Booking owner"><Input value={selectedBookingCustomer?.name || 'Customer unavailable'} readOnly /></Field>
            <Field label="Booking / package"><Input value={selectedBooking.packageName} readOnly /></Field>
            <Field label="Agreed booking price"><Input value={money(selectedBooking.agreedPrice)} readOnly /></Field>
            <Field label="Departure date"><Input value={selectedBooking.departureDate} readOnly /></Field>
            <Field label="Return date"><Input value={selectedBooking.returnDate} readOnly /></Field>
            <Field label="Travellers on booking"><Input value={String(selectedBooking.partySize || 1)} readOnly /></Field>
            <Field label="Booking status"><Input value={selectedBooking.status} readOnly /></Field>
            <Field label="Outstanding balance"><Input value={money(Math.max(0, selectedBooking.agreedPrice - payments.filter((payment) => payment.bookingId === selectedBooking.id && payment.status === 'Confirmed').reduce((sum, payment) => sum + payment.amount, 0)))} readOnly /></Field>
            <input type="hidden" name="customerName" value={selectedBookingCustomer ? `${selectedBookingCustomer.name} — ${selectedBookingCustomer.reference}` : ''} />
            <input type="hidden" name="packageId" value={selectedBooking.packageId || ''} />
            <input type="hidden" name="purposeType" value="package" />
            <input type="hidden" name="bookingId" value={selectedBooking.id} />
          </> : <>
            <Field label="Customer" hint="Start typing a name. Choose a suggestion, or enter a new customer's name."><Input name="customerName" list="payment-customer-options" placeholder="Search or enter customer name" required /><datalist id="payment-customer-options">{customers.map((customer) => <option key={customer.id} value={`${customer.name} — ${customer.reference}`} />)}</datalist></Field>
            <Field label="New customer's phone number" hint="Only needed when adding a new customer."><Input name="customerPhone" type="tel" placeholder="e.g. +234..." /></Field>
            <Field label="New customer's email (optional)"><Input name="customerEmail" type="email" /></Field>
            <Field label="New customer's nationality"><Input name="customerNationality" defaultValue="Nigerian" /></Field>
            <Field label="What is this payment for?"><Select name="purposeType" value={paymentPurposeType} onChange={(event) => setPaymentPurposeType(event.target.value as 'package' | 'custom')}><option value="package">Existing package</option><option value="custom">Custom service or item</option></Select></Field>
            {paymentPurposeType === 'package' ? <Field label="Package"><Select name="packageId" defaultValue=""><option value="">Select a package</option>{packages.filter((item) => item.status !== 'Archived').map((item) => <option key={item.id} value={item.id}>{item.name} · {money(item.price)}</option>)}</Select></Field> : <Field label="Custom payment description"><Input name="customPurpose" placeholder="e.g. Visa processing, flight ticket, hotel" required /></Field>}
          </>}

        </>}
        {isEditing && <Field label="Customer"><Input value={(current && 'customerId' in current ? customers.find((customer) => customer.id === current.customerId)?.name : undefined) || 'Customer unavailable'} readOnly /></Field>}
        <Field label="Amount received"><Input name="amount" type="number" min="1" defaultValue={value('amount')} readOnly={isEditing && (!current || !('status' in current) || current.status !== 'Pending')} required /></Field>
        <Field label="Payment date"><Input name="date" type="date" defaultValue={value('date', todayDate())} required /></Field>
        <Field label="Payment method"><Select name="method" defaultValue={value('method', 'Bank Transfer')}><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field>
        {!isEditing && <Field label="Confirmation state"><Select name="status" defaultValue="" required><option value="">Select confirmation state</option><option>Pending</option><option>Confirmed</option></Select></Field>}
        {isEditing && current && 'status' in current && current.status === 'Pending' && <Field label="Status"><Select name="status" defaultValue="Pending"><option>Pending</option><option>Confirmed</option><option>Failed</option></Select></Field>}
        {isEditing && current && 'status' in current && current.status !== 'Pending' && <Field label="Status"><Input value={value('status')} readOnly /></Field>}
        <Field label="Transaction reference"><Input name="transactionReference" defaultValue={value('transactionReference')} /></Field>
      </>}
      {action === 'document' && <>
        <input type="hidden" name="relatedId" value={actionDefaults.relatedId || ''} />
        <Field label="Document name"><Input name="name" defaultValue={value('name')} required /></Field>
        <Field label="Category"><Select name="category" defaultValue={value('category', 'Passport')}><option>Passport</option><option>Visa</option><option>Flight Ticket</option><option>Hotel Voucher</option><option>Payment Receipt</option><option>Invoice</option><option>Other</option></Select></Field>
        <Field label="Related record type"><Select name="relatedType" defaultValue={value('relatedType', 'Booking')}><option>Customer</option><option>Booking</option><option>Traveller</option><option>Payment</option><option>Supplier</option></Select></Field>
        <Field label="Related record reference"><Input name="relatedReference" defaultValue={value('relatedReference')} placeholder="Customer ID, booking reference, etc." required /></Field>
        <Field label="Document URL"><Input name="url" type="url" defaultValue={value('url')} placeholder="https://..." required /></Field>
        <Field label="Review status"><Select name="status" defaultValue={value('status', 'Needs Review')}><option>Valid</option><option>Expiring Soon</option><option>Needs Review</option></Select></Field>
      </>}
      {action === 'supplier-cost' && <>
        <Field label="Booking"><Select name="bookingId" required>{bookings.map((booking) => <option key={booking.id} value={booking.id}>{booking.reference} · {booking.packageName}</option>)}</Select></Field>
        <Field label="Supplier"><Input name="supplier" required /></Field>
        <Field label="Cost description"><Input name="category" placeholder="e.g. Accommodation, flights, visa" required /></Field>
        <Field label="Total cost (NGN)"><Input name="amount" type="number" min="1" required /></Field>
        <Field label="Payment due date"><Input name="dueDate" type="date" required /></Field>
      </>}
      {action === 'supplier-payment' && <>
        <Field label="Supplier cost"><Select name="supplierCostId" required defaultValue={editing?.type === 'supplier-payment' ? editing.id : actionDefaults.supplierCostId || ''}><option value="">Select supplier cost</option>{supplierCosts.filter((cost) => cost.paid < cost.amount).map((cost) => <option key={cost.id} value={cost.id}>{cost.supplier} · {cost.category} · Outstanding ₦{(cost.amount-cost.paid).toLocaleString('en-NG')}</option>)}</Select></Field>
        <Field label="Amount paid (NGN)"><Input name="amount" type="number" min="1" required /></Field>
        <Field label="Payment date"><Input name="date" type="date" defaultValue={value('date', todayDate())} required /></Field>
        <Field label="Payment method"><Select name="method"><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field>
        <Field label="Transaction reference (optional)"><Input name="reference" /></Field>
      </>}
      {action === 'package' && <>
        <Field label="Package code"><Input name="code" defaultValue={value('code')} required /></Field>
        <Field label="Package name"><Input name="name" defaultValue={value('name')} required /></Field>
        <Field label="Category"><Select name="category" defaultValue={value('category', 'Umrah')}><option>Umrah</option><option>Hajj</option><option>Other Tours</option><option>General Travel</option></Select></Field>
        <Field label="Departure location" hint="City the package departs from. Use a consistent city name so packages can be filtered and sorted."><Input name="departureLocation" list="package-departure-locations" defaultValue={value('departureLocation')} placeholder="e.g. Kano, Abuja, Lagos" /><datalist id="package-departure-locations"><option value="Abuja" /><option value="Lagos" /><option value="Kano" /><option value="Kaduna" /><option value="Port Harcourt" /><option value="Other" /></datalist></Field>
        <Field label="Departure date"><Input name="departureDate" type="date" defaultValue={value('departureDate')} /></Field>
        <Field label="Return date"><Input name="returnDate" type="date" defaultValue={value('returnDate')} /></Field>
        <Field label="Source agent"><Input name="sourceAgent" defaultValue={value('sourceAgent')} placeholder="e.g. Raudah Travels" /></Field>
        <Field label="Destination"><Input name="destination" defaultValue={value('destination', 'Makkah & Madinah')} required /></Field>
        <Field label="Duration"><Input name="duration" defaultValue={value('duration')} placeholder="e.g. 10 days" required /></Field>
        <Field label="Selling price (NGN)"><Input name="price" type="number" min="1" defaultValue={value('price')} required /></Field>
        <Field label="Estimated cost (NGN)" hint="Leave blank if not yet confirmed."><Input name="estimatedCost" type="number" min="0" defaultValue={value('estimatedCost')} /></Field>
        <Field label="Available places" hint="Leave blank if the confirmed capacity is not yet known."><Input name="availability" type="number" min="0" defaultValue={value('availability')} /></Field>
        <Field label="Status"><Select name="status" defaultValue={value('status', 'Draft')}><option>Draft</option><option>Active</option><option>Fully Booked</option><option>Unavailable</option><option>Archived</option></Select></Field>
        <Field label="Package notes" hint="Optional operational details that do not fit the structured fields, such as special requirements, transport, hotel arrangements, inclusions or exclusions."><textarea className="input" name="notes" rows={4} defaultValue={value('notes')} placeholder="Add any other package details..." /></Field>
        <Field label="Scheduled departures" hint="Create individual departure dates and capacity limits for this package."><div className="package-structured-editor">{departureRows.map((row,index)=><div className="package-structured-card" key={row.id}><div className="package-structured-heading"><strong>Departure {index+1}</strong><button type="button" className="text-button" onClick={()=>setDepartureRows(rows=>rows.filter(item=>item.id!==row.id))}>Remove</button></div><Input aria-label="Departure name" placeholder="Departure name" value={row.name} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,name:event.target.value}:item))}/><div className="package-structured-grid"><Input aria-label="Departure date" type="date" value={row.departureDate} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,departureDate:event.target.value}:item))}/><Input aria-label="Return date" type="date" value={row.returnDate} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,returnDate:event.target.value}:item))}/><Input aria-label="Departure location" placeholder="Departure location" value={row.departureLocation || ''} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,departureLocation:event.target.value}:item))}/><Input aria-label="Capacity" type="number" min="0" placeholder="Capacity (optional)" value={row.capacity ?? ''} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,capacity:event.target.value===''?null:Number(event.target.value)}:item))}/><Input aria-label="Departure price" type="number" min="0" placeholder="Price override (optional)" value={row.price ?? ''} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,price:event.target.value===''?null:Number(event.target.value)}:item))}/><Select aria-label="Departure status" value={row.status || 'Open'} onChange={event=>setDepartureRows(rows=>rows.map(item=>item.id===row.id?{...item,status:event.target.value as PackageDeparture['status']}:item))}><option>Open</option><option>Closed</option></Select></div></div>)}<Button type="button" variant="secondary" onClick={()=>setDepartureRows(rows=>[...rows,{id:crypto.randomUUID(),name:'',departureDate:'',returnDate:'',status:'Open'}])}>Add departure</Button></div><input type="hidden" name="departuresJson" value={JSON.stringify(departureRows)} /></Field>
        <Field label="Package options" hint="Add room choices and optional extras. Room choices are selected separately for each traveller; extras can be selected individually."><div className="package-structured-editor">{optionRows.map((row,index)=><div className="package-structured-card" key={row.id}><div className="package-structured-heading"><strong>{row.type==='room'?'Room option':'Extra'} {index+1}</strong><button type="button" className="text-button" onClick={()=>setOptionRows(rows=>rows.filter(item=>item.id!==row.id))}>Remove</button></div><div className="package-structured-grid"><Select aria-label="Option type" value={row.type||'extra'} onChange={event=>setOptionRows(rows=>rows.map(item=>item.id===row.id?{...item,type:event.target.value as 'room'|'extra',required:event.target.value==='room'?false:item.required}:item))}><option value="room">Room choice</option><option value="extra">Optional extra</option></Select><Input aria-label="Option price" type="number" min="0" placeholder="Price per traveller" value={row.price} onChange={event=>setOptionRows(rows=>rows.map(item=>item.id===row.id?{...item,price:Number(event.target.value)}:item))}/></div><Input aria-label="Option name" placeholder={row.type==='room'?'e.g. Quad sharing':'e.g. Travel insurance'} value={row.name} onChange={event=>setOptionRows(rows=>rows.map(item=>item.id===row.id?{...item,name:event.target.value}:item))}/><Input aria-label="Option description" placeholder="Description (optional)" value={row.description||''} onChange={event=>setOptionRows(rows=>rows.map(item=>item.id===row.id?{...item,description:event.target.value}:item))}/>{row.type!=='room'&&<label className="package-required-option"><input type="checkbox" checked={Boolean(row.required)} onChange={event=>setOptionRows(rows=>rows.map(item=>item.id===row.id?{...item,required:event.target.checked}:item))}/>Required for every booking</label>}</div>)}<Button type="button" variant="secondary" onClick={()=>setOptionRows(rows=>[...rows,{id:crypto.randomUUID(),name:'',price:0,required:false,type:'extra'}])}>Add option</Button></div><input type="hidden" name="optionsJson" value={JSON.stringify(optionRows)} /></Field>
      </>}
      {action === 'traveller' && <>
        {!isEditing && <Field label="Booking"><Select name="bookingId" required value={travellerBookingId} onChange={(event) => { const nextBookingId = event.target.value; const nextBooking = bookings.find((booking) => booking.id === nextBookingId); const owner = customers.find((customer) => customer.id === nextBooking?.customerId); setTravellerBookingId(nextBookingId); setTravellerCustomerId(owner?.id || null); setTravellerName(owner?.name || null) }}><option value="">Select booking</option>{bookings.filter((booking) => booking.status !== 'Cancelled').map((booking) => <option key={booking.id} value={booking.id}>{booking.reference} · {customers.find((customer) => customer.id === booking.customerId)?.name} · {booking.packageName}</option>)}</Select></Field>}
        <Field label="Link to customer profile" hint="The booking owner is linked automatically. Change this only when the traveller is a different person with their own customer record."><Select name="customerId" value={travellerCustomerId !== null ? travellerCustomerId : (!isEditing ? selectedTravellerOwner?.id || '' : value('customerId'))} onChange={(event) => { const customerId = event.target.value; setTravellerCustomerId(customerId); if (customerId) { const customer = customers.find((item) => item.id === customerId); if (customer) setTravellerName(customer.name) } }}><option value="">No linked customer profile</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.name} · {customer.reference}</option>)}</Select></Field>
        <Field label="Traveller's full name"><Input name="name" value={travellerName !== null ? travellerName : (!isEditing ? selectedTravellerOwner?.name || '' : value('name'))} onChange={(event) => setTravellerName(event.target.value)} required /></Field>
        <Field label="Nationality"><Input name="nationality" defaultValue={value('nationality', 'Nigerian')} /></Field>
        <Field label="Traveller group"><Input name="group" defaultValue={value('group')} placeholder="e.g. Bello Family" /></Field>
        <Field label="Passport expiry (optional)" hint="Used to flag passports that may expire before travel."><Input name="passportExpiry" type="date" defaultValue={value('passportExpiry')} /></Field>
        <Field label="Document readiness"><Select name="documentsComplete" defaultValue={value('documentsComplete', 'false')}><option value="false">Documents incomplete / pending</option><option value="true">Documents complete</option></Select></Field>
        {selectedTravellerBooking?.packageId && packages.find(item=>item.id===selectedTravellerBooking.packageId)?.departures?.length ? <Field label="Assigned departure"><Select name="departureId" defaultValue={value('departureId', selectedTravellerBooking.departureId || '')}><option value="">Use booking departure</option>{packages.find(item=>item.id===selectedTravellerBooking.packageId)?.departures?.map(departure=><option key={departure.id} value={departure.id}>{departure.name} · {departure.departureDate}</option>)}</Select></Field> : <input type="hidden" name="departureId" value={selectedTravellerBooking?.departureId || ''}/>}
        {selectedTravellerBooking?.packageId && packages.find(item=>item.id===selectedTravellerBooking.packageId)?.options?.length ? <Field label="Traveller add-ons" hint="Select any individual add-ons that differ from the booking's default selection."><div className="booking-option-list">{packages.find(item=>item.id===selectedTravellerBooking.packageId)?.options?.map(option=><label className="booking-option-row" key={option.id}><input type="checkbox" checked={travellerOptionIds.includes(option.id)} onChange={event=>setTravellerOptionIds(ids=>event.target.checked?[...ids,option.id]:ids.filter(id=>id!==option.id))}/><span><strong>{option.name}</strong><small>{option.description || 'Optional service'}</small></span><b>{money(option.price)}</b></label>)}</div><input type="hidden" name="selectedOptionIds" value={travellerOptionIds.join(',')}/></Field> : <input type="hidden" name="selectedOptionIds" value={value('selectedOptionIds', selectedTravellerBooking?.selectedOptionIds?.join(',') || '')}/>} 
        <Field label="Travel status"><Select name="status" defaultValue={value('status', 'Not Started')}><option>Not Started</option><option>Documents Pending</option><option>Documents Complete</option><option>Ready for Travel</option><option>Departed</option><option>Abroad</option><option>Returned</option></Select></Field>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className={`form-actions ${action === 'lead' ? 'lead-form-actions' : ''}`}><Button type="button" variant="secondary" onClick={close} disabled={awaitingSave}>Cancel</Button><Button type="submit" disabled={awaitingSave}>{awaitingSave ? 'Saving…' : action === 'lead' ? <><PlusCircle size={15}/> {isEditing ? 'Save Lead' : 'Create Lead'}</> : isEditing ? 'Save changes' : mode === 'demo' ? 'Save demo record' : 'Save record'}</Button></div>
    </form>
  return inline ? <section className="record-inline-editor"><div className="record-inline-editor-heading"><strong>{isEditing ? `Edit ${details[action].title.replace(/^(Add|Create) /, '')}` : details[action].title}</strong><span>{awaitingSave ? 'Saving your changes to this agency record…' : 'Changes are saved to this agency record.'}</span></div>{form}</section> : <Modal title={isEditing ? `Edit ${action === 'lead' ? 'Lead' : action}` : details[action].title} description={details[action].description} onClose={close} className={action === 'lead' ? 'modal-lead' : ''}>{form}</Modal>
}
