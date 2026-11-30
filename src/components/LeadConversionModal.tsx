import { useState, type FormEvent } from 'react'
import { useAppStore } from '@/hooks/useAppStore'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { money, todayDate } from '@/lib/business'

export function LeadConversionModal() {
  const { conversionLeadId, leads, customers, packages, completeLeadConversion, cancelLeadConversion } = useAppStore()
  const lead = leads.find((item) => item.id === conversionLeadId)
  const existingCustomer = customers.find((item) => item.leadId === conversionLeadId)
  const availablePackages = packages.filter((item) => item.status === 'Active' && (item.availability == null || item.availability > 0))
  const [packageId, setPackageId] = useState('')
  const [price, setPrice] = useState('')
  const [paymentAmount, setPaymentAmount] = useState('0')
  const [paymentStatus, setPaymentStatus] = useState<'Confirmed' | 'Pending'>('Confirmed')
  const [error, setError] = useState('')
  const selectedPackage = packages.find((item) => item.id === packageId)
  const [busy, setBusy] = useState(false)
  const initialParty = String(lead?.groupSize || 1)
  const defaultDeparture = lead?.preferredDepartureDate || ''
  const paid = Number(paymentAmount || 0)
  const remaining = Math.max(0, Number(price || 0) - (Number.isFinite(paid) && paymentStatus === 'Confirmed' ? paid : 0))
  const close = () => { setError(''); cancelLeadConversion() }

  if (!conversionLeadId || !lead) return null
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setError('')
    const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
    const total = Number(values.agreedPrice)
    const deposit = Number(values.paymentAmount || 0)
    const party = Number(values.partySize)
    if (!values.departureDate || !values.returnDate || values.returnDate <= values.departureDate) return setError('Enter valid travel dates. Return date must be after departure.')
    if (!Number.isInteger(party) || party < 1) return setError('Enter a valid number of travellers.')
    if (!Number.isFinite(total) || total <= 0) return setError('Enter the agreed booking price.')
    if (!Number.isFinite(deposit) || deposit < 0 || deposit > total) return setError('Initial payment must be zero or a valid amount no greater than the agreed price.')
    if (values.packageId) {
      const pkg = packages.find((item) => item.id === values.packageId)
      if (!pkg || pkg.status !== 'Active' || (pkg.availability != null && pkg.availability < party)) return setError('The selected package no longer has enough available places.')
    }
    if (deposit > 0 && (!values.paymentDate || !values.paymentMethod || !values.paymentStatus)) return setError('Complete the payment details or set the initial payment to zero.')
    setBusy(true)
    completeLeadConversion(conversionLeadId, values)
    setBusy(false)
  }

  return <Modal title="Convert lead into a customer" description="Create the customer profile and their first booking together. An initial payment is optional." onClose={close}>
    <form className="form-grid" onSubmit={submit}>
      <div className="conversion-section"><strong>1. Customer details</strong><span>Lead information is prefilled. Correct it before creating the permanent record.</span></div>
      <Field label="Full name"><Input name="name" defaultValue={lead.name} required /></Field>
      <Field label="Phone number"><Input name="phone" type="tel" defaultValue={lead.phone} required /></Field>
      <Field label="Email (optional)"><Input name="email" type="email" defaultValue={lead.email || ''} /></Field>
      <Field label="City"><Input name="city" defaultValue={lead.city || ''} /></Field>
      <Field label="Nationality"><Input name="nationality" defaultValue={existingCustomer?.nationality || 'Nigerian'} /></Field>
      <div className="conversion-section"><strong>2. First booking</strong><span>Every conversion creates a booking linked to this customer.</span></div>
      <Field label="Package (optional)" hint="Choose an active package or leave blank for a custom arrangement."><Select name="packageId" value={packageId} onChange={(event) => { const next = event.target.value; setPackageId(next); const pkg = packages.find((item) => item.id === next); setPrice(pkg ? String(pkg.price) : '') }}><option value="">Custom arrangement</option>{availablePackages.map((item) => <option key={item.id} value={item.id}>{item.name} · {money(item.price)}{item.availability == null ? '' : ` · ${item.availability} places`}</option>)}</Select></Field>
      <Field label="Package / arrangement name"><Input name="packageName" defaultValue={selectedPackage?.name || lead.service} key={selectedPackage?.id || 'custom'} required /></Field>
      <Field label="Agreed price (₦)"><Input name="agreedPrice" type="number" min="1" value={price} onChange={(event) => setPrice(event.target.value)} required /></Field>
      <Field label="Number of travellers"><Input name="partySize" type="number" min="1" step="1" defaultValue={initialParty} required /></Field>
      <Field label="Departure date"><Input name="departureDate" type="date" defaultValue={defaultDeparture} required /></Field>
      <Field label="Return date"><Input name="returnDate" type="date" required /></Field>
      <Field label="Booking status"><Select name="bookingStatus" defaultValue="Pending Confirmation"><option>Enquiry</option><option>Pending Confirmation</option><option>Confirmed</option><option>In Preparation</option><option>Ready for Travel</option></Select></Field>
      {selectedPackage && <p className="info-note">Catalogue price: {money(selectedPackage.price)}. The agreed price is editable. Available places: {selectedPackage.availability == null ? 'No capacity limit' : selectedPackage.availability}.</p>}
      <div className="conversion-section"><strong>3. Initial payment</strong><span>Record money received now. Leave at zero if the customer has not paid yet.</span></div>
      <Field label="Amount received now (₦)"><Input name="paymentAmount" type="number" min="0" value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></Field>
      {paid > 0 && <>
        <Field label="Payment date"><Input name="paymentDate" type="date" defaultValue={todayDate()} required /></Field>
        <Field label="Payment method"><Select name="paymentMethod" defaultValue="Bank Transfer"><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field>
        <Field label="Payment status"><Select name="paymentStatus" value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value as 'Confirmed' | 'Pending')}><option>Confirmed</option><option>Pending</option></Select></Field>
        <Field label="Transaction reference (optional)"><Input name="transactionReference" /></Field>
      </>}
      <div className="conversion-summary"><div><span>Agreed price</span><strong>{money(Number(price || 0))}</strong></div><div><span>Initial payment</span><strong>{money(Number.isFinite(paid) ? paid : 0)}</strong></div><div><span>Outstanding balance</span><strong>{money(remaining)}</strong></div></div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions"><Button type="submit" disabled={busy}>{busy ? 'Creating records…' : 'Create customer & booking'}</Button></div>
    </form>
  </Modal>
}
