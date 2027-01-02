import { useEffect, useState, type FormEvent } from 'react'
import { CheckCircle2, CreditCard, Plane, Users, UserRound } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { money, todayDate } from '@/lib/business'

type TravellerRow = { name: string; group: string }

export function LeadConversionModal() {
  const { conversionLeadId, leads, customers, packages, completeLeadConversion, cancelLeadConversion } = useAppStore()
  const lead = leads.find(item => item.id === conversionLeadId)
  const availablePackages = packages.filter(item => item.status === 'Active' && (item.availability == null || item.availability > 0))
  const [packageId, setPackageId] = useState('')
  const [packageName, setPackageName] = useState('')
  const [departureId, setDepartureId] = useState('')
  const [departureDate, setDepartureDate] = useState('')
  const [returnDate, setReturnDate] = useState('')
  const [partySize, setPartySize] = useState(1)
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([])
  const [price, setPrice] = useState('')
  const [priceEdited, setPriceEdited] = useState(false)
  const [travellers, setTravellers] = useState<TravellerRow[]>([{ name: '', group: '' }])
  const [paymentAmount, setPaymentAmount] = useState('0')
  const [paymentDate, setPaymentDate] = useState(todayDate())
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer')
  const [paymentStatus, setPaymentStatus] = useState<'Confirmed' | 'Pending'>('Confirmed')
  const [transactionReference, setTransactionReference] = useState('')
  const [bookingStatus, setBookingStatus] = useState('Pending Confirmation')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const selectedPackage = packages.find(item => item.id === packageId)
  const departures = (selectedPackage?.departures || []).filter(item => item.status !== 'Closed')
  const selectedDeparture = departures.find(item => item.id === departureId)
  const basePrice = selectedDeparture?.price ?? selectedPackage?.price ?? 0
  const addOns = (selectedPackage?.options || []).filter(item => selectedOptionIds.includes(item.id)).reduce((sum, item) => sum + item.price, 0)
  const calculatedTotal = (basePrice + addOns) * partySize
  const paid = Number(paymentAmount || 0)
  const total = Number(price || 0)
  const remaining = Math.max(0, total - (Number.isFinite(paid) && paymentStatus === 'Confirmed' ? paid : 0))
  const close = () => { setError(''); cancelLeadConversion() }

  useEffect(() => {
    if (!lead) return
    setPackageId('')
    setPackageName(lead.service || 'Custom arrangement')
    setDepartureId('')
    setDepartureDate(lead.preferredDepartureDate || '')
    setReturnDate('')
    setPartySize(Math.max(1, lead.groupSize || 1))
    setSelectedOptionIds([])
    setPrice('')
    setPriceEdited(false)
    setTravellers(Array.from({ length: Math.max(1, lead.groupSize || 1) }, () => ({ name: '', group: '' })))
    setPaymentAmount('0')
    setPaymentDate(todayDate())
    setPaymentMethod('Bank Transfer')
    setPaymentStatus('Confirmed')
    setTransactionReference('')
    setBookingStatus('Pending Confirmation')
    setError('')
  }, [lead?.id])

  if (!conversionLeadId || !lead) return null

  const updatePartySize = (next: number) => {
    const count = Math.max(1, Math.min(100, next || 1))
    setPartySize(count)
    setTravellers(rows => Array.from({ length: count }, (_, index) => rows[index] || { name: '', group: '' }))
    if (!priceEdited) setPrice(String((basePrice + addOns) * count))
  }
  const selectPackage = (nextId: string) => {
    const item = packages.find(pkg => pkg.id === nextId)
    setPackageId(nextId)
    setPackageName(item?.name || lead.service || 'Custom arrangement')
    setDepartureId('')
    setDepartureDate(item?.departureDate || lead.preferredDepartureDate || '')
    setReturnDate(item?.returnDate || '')
    const requiredOptions = (item?.options || []).filter(option => option.required)
    setSelectedOptionIds(requiredOptions.map(option => option.id))
    setPrice(item ? String((item.price + requiredOptions.reduce((sum, option) => sum + option.price, 0)) * partySize) : '')
    setPriceEdited(false)
  }
  const selectDeparture = (nextId: string) => {
    const item = departures.find(row => row.id === nextId)
    setDepartureId(nextId)
    if (item) {
      setDepartureDate(item.departureDate)
      setReturnDate(item.returnDate)
      if (!priceEdited) setPrice(String(((item.price ?? selectedPackage?.price ?? 0) + addOns) * partySize))
    }
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
    const deposit = Number(paymentAmount || 0)
    if (!values.name?.trim() || !values.phone?.trim()) return setError('Enter the customer name and phone number.')
    if (!packageName.trim()) return setError('Enter a package or arrangement name.')
    if (!departureDate || !returnDate || returnDate <= departureDate) return setError('Enter valid travel dates. Return date must be after departure.')
    if (!Number.isInteger(partySize) || partySize < 1 || travellers.length !== partySize || travellers.some(row => !row.name.trim())) return setError('Enter the full name of every traveller on this booking.')
    if (!Number.isFinite(total) || total <= 0) return setError('Enter the agreed booking price.')
    if (!Number.isFinite(deposit) || deposit < 0 || deposit > total) return setError('Initial payment must be zero or a valid amount no greater than the agreed price.')
    if (selectedPackage && selectedPackage.availability != null && selectedPackage.availability < partySize) return setError('The selected package no longer has enough available places.')
    if (selectedDeparture?.capacity != null && selectedDeparture.capacity < partySize) return setError('The selected departure no longer has enough available places.')
    if (deposit > 0 && !paymentDate) return setError('Enter the payment date.')
    setBusy(true)
    completeLeadConversion(conversionLeadId, {
      ...values, name: values.name, phone: values.phone, email: values.email,
      packageId, packageName, departureId, departureDate, returnDate,
      partySize: String(partySize), selectedOptionIds: selectedOptionIds.join(','),
      agreedPrice: String(total), bookingStatus, travellersJson: JSON.stringify(travellers),
      paymentAmount: String(deposit), paymentDate, paymentMethod, paymentStatus, transactionReference,
    })
    setBusy(false)
  }

  return <Modal title="Convert lead into a customer" description="Create the customer, booking, travelling party and initial payment in one flow." onClose={close} className="modal-conversion">
    <form className="form-grid conversion-wizard" onSubmit={submit}>
      <section className="conversion-step">
        <div className="conversion-step-heading"><UserRound size={18}/><div><h3>Customer</h3><p>Lead information is carried over. Only contact details that need correcting are editable here.</p></div></div>
        <Field label="Full name"><Input name="name" defaultValue={lead.name} required /></Field>
        <Field label="Phone number"><Input name="phone" type="tel" defaultValue={lead.phone} required /></Field>
        <Field label="Email address (optional)"><Input name="email" type="email" defaultValue={lead.email || ''} /></Field>
        <p className="conversion-inherited-detail">Lead location and other existing details are retained. No duplicate nationality or state fields.</p>
      </section>
      <section className="conversion-step">
        <div className="conversion-step-heading"><Plane size={18}/><div><h3>Booking details</h3><p>Choose a package or record a custom arrangement. Package pricing is a starting point, not a restriction on the agreed deal.</p></div></div>
        <Field label="Package"><Select value={packageId} onChange={event => selectPackage(event.target.value)}><option value="">Custom arrangement</option>{availablePackages.map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.price)}{item.availability == null ? '' : ' · ' + item.availability + ' places'}</option>)}</Select></Field>
        <Field label="Package / arrangement name"><Input name="packageName" value={packageName} onChange={event => { setPackageName(event.target.value); if (packageId) setPackageId('') }} required /></Field>
        {departures.length > 0 && <Field label="Departure option"><Select value={departureId} onChange={event => selectDeparture(event.target.value)}><option value="">Choose a scheduled departure</option>{departures.map(item => <option key={item.id} value={item.id}>{item.name} · {item.departureDate} to {item.returnDate}{item.departureLocation ? ' · ' + item.departureLocation : ''}</option>)}</Select></Field>}
        <div className="conversion-field-grid"><Field label="Departure date"><Input type="date" value={departureDate} onChange={event => setDepartureDate(event.target.value)} required /></Field><Field label="Return date"><Input type="date" value={returnDate} onChange={event => setReturnDate(event.target.value)} required /></Field></div>
        <Field label="Number of travellers"><Input type="number" min="1" max="100" value={partySize} onChange={event => updatePartySize(Number(event.target.value))} required /></Field>
        {selectedPackage?.options?.length ? <Field label="Package add-ons" hint="Prices apply per traveller. Required options cannot be removed."><div className="booking-option-list">{selectedPackage.options.map(option => <label className="booking-option-row" key={option.id}><input type="checkbox" checked={Boolean(option.required) || selectedOptionIds.includes(option.id)} disabled={Boolean(option.required)} onChange={event => { setSelectedOptionIds(ids => event.target.checked ? [...ids, option.id] : ids.filter(id => id !== option.id)); if (!priceEdited) setPrice(String((basePrice + (event.target.checked ? addOns + option.price : addOns - option.price)) * partySize)) }}/><span><strong>{option.name}</strong><small>{option.description || 'Optional service'}</small></span><b>{money(option.price)} / traveller</b></label>)}</div></Field> : null}
        <Field label="Agreed booking total (₦)" hint="Calculated from the package, departure and add-ons. You can enter the negotiated total."><Input name="agreedPrice" type="number" min="1" value={price} onChange={event => { setPrice(event.target.value); setPriceEdited(true) }} required /></Field>
        <Field label="Booking status"><Select name="bookingStatus" value={bookingStatus} onChange={event => setBookingStatus(event.target.value)}><option>Enquiry</option><option>Pending Confirmation</option><option>Confirmed</option><option>In Preparation</option><option>Ready for Travel</option></Select></Field>
        <div className="conversion-price-breakdown"><div><span>Base per traveller</span><strong>{money(basePrice)}</strong></div><div><span>Add-ons per traveller</span><strong>{money(addOns)}</strong></div><div><span>Calculated total</span><strong>{money(calculatedTotal)}</strong></div></div>
        {selectedPackage && <p className="info-note">Catalogue price: {money(selectedPackage.price)}. The agreed total is saved to this booking and will not change if the package is repriced.</p>}
      </section>
      <section className="conversion-step">
        <div className="conversion-step-heading"><Users size={18}/><div><h3>Travelling party</h3><p>One booking can contain the whole family or group. Add each traveller once.</p></div></div>
        <div className="conversion-travellers">{travellers.map((traveller, index) => <div className="conversion-traveller-row" key={index}><span>Traveller {index + 1}</span><Field label="Full name"><Input value={traveller.name} onChange={event => setTravellers(rows => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} placeholder="Full legal name" required /></Field><Field label="Group (optional)"><Input value={traveller.group} onChange={event => setTravellers(rows => rows.map((row, i) => i === index ? { ...row, group: event.target.value } : row))} placeholder="e.g. Aminu family" /></Field></div>)}</div>
      </section>
      <section className="conversion-step">
        <div className="conversion-step-heading"><CreditCard size={18}/><div><h3>Initial payment</h3><p>Record money received now. Leave at zero if the customer has not paid yet. Pending payments do not reduce the balance.</p></div></div>
        <Field label="Amount received now (₦)"><Input type="number" min="0" value={paymentAmount} onChange={event => setPaymentAmount(event.target.value)} /></Field>
        {paid > 0 && <>
          <div className="conversion-field-grid"><Field label="Payment date"><Input type="date" value={paymentDate} onChange={event => setPaymentDate(event.target.value)} required /></Field><Field label="Payment method"><Select value={paymentMethod} onChange={event => setPaymentMethod(event.target.value)}><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field></div>
          <Field label="Payment status"><Select value={paymentStatus} onChange={event => setPaymentStatus(event.target.value as 'Confirmed' | 'Pending')}><option>Confirmed</option><option>Pending</option></Select></Field>
          <Field label="Transaction reference (optional)"><Input value={transactionReference} onChange={event => setTransactionReference(event.target.value)} /></Field>
        </>}
        <div className="conversion-summary conversion-summary-detailed"><div><span>Agreed price</span><strong>{money(Number.isFinite(total) ? total : 0)}</strong></div><div><span>Initial payment</span><strong>{money(Number.isFinite(paid) ? paid : 0)}</strong></div><div><span>Outstanding balance</span><strong>{money(remaining)}</strong></div></div>
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions conversion-actions"><Button type="button" variant="secondary" onClick={close} disabled={busy}>Cancel</Button><Button type="submit" disabled={busy}>{busy ? 'Creating records…' : <><CheckCircle2 size={16}/> Create customer & booking</>}</Button></div>
    </form>
  </Modal>
}
