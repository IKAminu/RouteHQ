import { Building2, BriefcaseBusiness, Package, Plane, PlusCircle, Search, Tag, UserRoundCheck, Users, X } from 'lucide-react'
import type { Dispatch, SetStateAction } from 'react'
import { Button, Field, Input, Select } from '@/components/ui'
import type { Booking, Customer, Payment, TravelPackage } from '@/types'
import './booking-form.css'

type TravellerRow = { id?: string; name: string; nationality: string; passportExpiry?: string; group: string; selectedOptionIds: string[]; agreedPrice: string }
type Setter<T> = Dispatch<SetStateAction<T>>

type BookingFormProps = {
  isEditing: boolean
  canRecordPayment: boolean
  current?: Booking
  customers: Customer[]
  payments: Payment[]
  packages: TravelPackage[]
  bookings: Booking[]
  selectedPackage?: TravelPackage
  catalogProducts: Array<{ id: string; name: string; category: string; price_minor: number; status: string }>
  attachedProductIds: string[]
  setAttachedProductIds: Setter<string[]>
  attachedProductQuantities: Record<string, number>
  setAttachedProductQuantities: Setter<Record<string, number>>
  bookingType: 'package' | 'custom'
  setBookingType: Setter<'package' | 'custom'>
  bookingPackageId: string
  setBookingPackageId: Setter<string>
  bookingPackageName: string
  setBookingPackageName: Setter<string>
  bookingCustomerId: string
  setBookingCustomerId: Setter<string>
  bookingCustomerSearch: string
  setBookingCustomerSearch: Setter<string>
  bookingGroupName: string
  setBookingGroupName: Setter<string>
  bookingPartySize: number
  setBookingPartySize: Setter<number>
  bookingDepartureDate: string
  setBookingDepartureDate: Setter<string>
  bookingReturnDate: string
  setBookingReturnDate: Setter<string>
  selectedDepartureId: string
  setSelectedDepartureId: Setter<string>
  selectedOptionIds: string[]
  setSelectedOptionIds: Setter<string[]>
  bookingTravellerRows: TravellerRow[]
  setBookingTravellerRows: Setter<TravellerRow[]>
  serviceTags: string[]
  setServiceTags: Setter<string[]>
  serviceDraft: string
  setServiceDraft: Setter<string>
  bookingAgreedPrice: string
  setBookingAgreedPrice: Setter<string>
  setBookingPriceManuallyEdited: Setter<boolean>
  bookingCustomSubtotal: string
  setBookingCustomSubtotal: Setter<string>
  bookingDiscountAmount: string
  setBookingDiscountAmount: Setter<string>
  bookingDiscountReason: string
  setBookingDiscountReason: Setter<string>
  bookingPaymentDeadline: string
  setBookingPaymentDeadline: Setter<string>
  bookingDestination: string
  setBookingDestination: Setter<string>
  recordDepositNow: boolean
  setRecordDepositNow: Setter<boolean>
  bookingDepositAmount: string
  setBookingDepositAmount: Setter<string>
  bookingDepositDate: string
  setBookingDepositDate: Setter<string>
  bookingDepositMethod: Payment['method']
  setBookingDepositMethod: Setter<Payment['method']>
  bookingDepositReference: string
  setBookingDepositReference: Setter<string>
  bookingDepositTransactionReference: string
  setBookingDepositTransactionReference: Setter<string>
  value: (key: string, fallback?: string) => string
  money: (amount: number) => string
  onAddCustomer: () => void
}

export function BookingForm(props: BookingFormProps) {
  const {
    isEditing, canRecordPayment, current, customers, payments, packages, bookings, selectedPackage, catalogProducts, attachedProductIds, setAttachedProductIds, attachedProductQuantities, setAttachedProductQuantities,
    bookingType, setBookingType, bookingPackageId, setBookingPackageId, bookingPackageName, setBookingPackageName,
    bookingCustomerId, setBookingCustomerId, bookingCustomerSearch, setBookingCustomerSearch, bookingGroupName, setBookingGroupName,
    bookingPartySize, setBookingPartySize, bookingDepartureDate, setBookingDepartureDate, bookingReturnDate, setBookingReturnDate,
    selectedDepartureId, setSelectedDepartureId, selectedOptionIds, setSelectedOptionIds, bookingTravellerRows, setBookingTravellerRows,
    serviceTags, setServiceTags, serviceDraft, setServiceDraft, bookingAgreedPrice, setBookingAgreedPrice, setBookingPriceManuallyEdited,
    bookingCustomSubtotal, setBookingCustomSubtotal, bookingDiscountAmount, setBookingDiscountAmount, bookingDiscountReason, setBookingDiscountReason,
    bookingPaymentDeadline, setBookingPaymentDeadline, bookingDestination, setBookingDestination, recordDepositNow, setRecordDepositNow,
    bookingDepositAmount, setBookingDepositAmount, bookingDepositDate, setBookingDepositDate, bookingDepositMethod, setBookingDepositMethod,
    bookingDepositReference, setBookingDepositReference, bookingDepositTransactionReference, setBookingDepositTransactionReference, value, money, onAddCustomer,
  } = props

  const existingProducts = (current?.attachedProducts || []).filter(product => !catalogProducts.some(item => item.id === product.id)).map(product => ({ id: product.id, lineId:product.lineId, productId:product.productId, supplier:product.supplier, name: product.name, category: product.category, price_minor: Math.round(product.price * 100), status: 'Existing' }))
  const availableProducts: Array<{id:string;lineId?:string;productId?:string;supplier?:string;name:string;category:string;price_minor:number;status:string}> = [...catalogProducts, ...existingProducts]
  const selectedCustomer = customers.find(customer => customer.id === (bookingCustomerId || current?.customerId))
  const customerOutstanding = selectedCustomer ? Math.max(0, bookings.filter(booking => booking.customerId === selectedCustomer.id).reduce((sum, booking) => sum + booking.agreedPrice, 0) - payments.filter(payment => payment.customerId === selectedCustomer.id && payment.status === 'Confirmed').reduce((sum, payment) => sum + payment.amount, 0)) : 0
  const basePrice = selectedPackage?.departures?.find(item => item.id === selectedDepartureId)?.price ?? selectedPackage?.price ?? 0
  const optionPrice = (ids: string[]) => (selectedPackage?.options || []).filter(option => ids.includes(option.id)).reduce((sum, option) => sum + option.price, 0)
  const setTravellerOptions = (index: number, ids: string[]) => {
    setBookingPriceManuallyEdited(false)
    setBookingTravellerRows(rows => rows.map((row, rowIndex) => rowIndex === index ? { ...row, selectedOptionIds: ids, agreedPrice: String(basePrice + optionPrice(ids)) } : row))
  }

  return <div className="booking-form-sections">
    <section className="booking-form-section">
      <div className="booking-section-heading"><UserRoundCheck size={17}/><div><h3>1. Customer &amp; Booking Type</h3><p>Every booking belongs to an existing customer profile.</p></div></div>
      {!isEditing ? <div className="booking-customer-picker"><Field label="Select existing customer"><div className="booking-customer-input"><Search size={16}/><Input value={bookingCustomerSearch} onChange={event => { const next = event.target.value; setBookingCustomerSearch(next); const found = customers.find(customer => customer.name + ' · ' + customer.reference === next); setBookingCustomerId(found?.id || '') }} list="booking-customer-options" placeholder="Search by customer name or reference…" required/><datalist id="booking-customer-options">{customers.filter(customer => [customer.name, customer.reference, customer.phone, customer.email || ''].join(' ').toLowerCase().includes(bookingCustomerSearch.toLowerCase())).map(customer => <option key={customer.id} value={customer.name + ' · ' + customer.reference}/>)}</datalist></div></Field><button type="button" className="booking-add-customer" onClick={onAddCustomer}><PlusCircle size={14}/> Add Customer</button><input type="hidden" name="customerId" value={bookingCustomerId}/></div> : <Field label="Customer"><Input value={current ? customers.find(customer => customer.id === current.customerId)?.name || 'Customer unavailable' : 'Customer unavailable'} readOnly/><small>Booking ownership cannot be changed after creation.</small><input type="hidden" name="customerId" value={current?.customerId || ''}/></Field>}{selectedCustomer && <div className="booking-customer-summary"><div><strong>{selectedCustomer.name}</strong><small>{selectedCustomer.reference} · {selectedCustomer.phone}</small><small>{selectedCustomer.email || selectedCustomer.city || 'Customer profile'}</small></div><div><span>Outstanding balance</span><b>{money(customerOutstanding)}</b></div></div>}
      <div className="booking-status-row"><Field label="Booking status"><Select name="status" defaultValue={value('status','Confirmed')}><option>Draft</option><option>Enquiry</option><option>Pending Confirmation</option><option>Confirmed</option><option>In Preparation</option><option>Ready for Travel</option><option>Travelling</option><option>Completed</option><option>Cancelled</option></Select></Field></div>
      <div className="booking-type-switch"><button type="button" className={bookingType === 'package' ? 'active' : ''} onClick={() => { setBookingType('package'); setBookingPackageId(''); setBookingDestination('') }}><Package size={15}/> Existing Package</button><button type="button" className={bookingType === 'custom' ? 'active' : ''} onClick={() => { setBookingType('custom'); setBookingPackageId(''); setBookingPackageName(''); setSelectedOptionIds([]); setBookingTravellerRows(rows => rows.map(row => ({ ...row, selectedOptionIds: [], agreedPrice: '' }))); setBookingPriceManuallyEdited(false) }}><BriefcaseBusiness size={15}/> Custom Booking</button></div>
      <Field label="Group (optional)"><Input name="groupName" value={bookingGroupName} onChange={event => setBookingGroupName(event.target.value)} placeholder="e.g. Ibrahim Family / Corporate Trip"/></Field>
    </section>

    <section className="booking-form-section">
      <div className="booking-section-heading"><Package size={17}/><div><h3>2. Trip &amp; Departure</h3><p>Select the package, travel dates and an available departure. Capacity is checked before saving.</p></div></div>
      {bookingType === 'package' ? <Field label="Select package"><Select value={bookingPackageId} onChange={event => { const nextId = event.target.value; const item = packages.find(pkg => pkg.id === nextId); setBookingPackageId(nextId); setBookingPackageName(item?.name || ''); setBookingDestination(item?.destination || ''); setBookingPriceManuallyEdited(false); setSelectedDepartureId(''); const defaults = item?.options?.filter(option => option.required && option.type !== 'room').map(option => option.id) || []; setSelectedOptionIds(defaults); setBookingTravellerRows(rows => rows.map(row => ({ ...row, selectedOptionIds: defaults, agreedPrice: String((item?.price || 0) + (item?.options || []).filter(option => defaults.includes(option.id)).reduce((sum, option) => sum + option.price, 0)) }))); setBookingDepartureDate(item?.departureDate || ''); setBookingReturnDate(item?.returnDate || '') }} required><option value="">Choose an active package</option>{packages.filter(item => item.status === 'Active' && (item.availability == null || item.availability > 0)).map(item => <option key={item.id} value={item.id}>{item.name} · {money(item.price)}</option>)}</Select></Field> : <><Field label="Package / arrangement name"><Input name="packageName" value={bookingPackageName} onChange={event => setBookingPackageName(event.target.value)} placeholder="e.g. Family Umrah arrangement" required/></Field><Field label="Destination"><Input name="destination" value={bookingDestination} onChange={event => setBookingDestination(event.target.value)} placeholder="e.g. Dubai, UAE" required/></Field></>}
      {bookingType === 'package' && <><input type="hidden" name="packageName" value={bookingPackageName || selectedPackage?.name || ''}/><input type="hidden" name="destination" value={bookingDestination || selectedPackage?.destination || ''}/></>}
      <input type="hidden" name="packageId" value={bookingType === 'package' ? bookingPackageId : ''}/>

      <div className="booking-fields-two"><Field label="Number of travellers"><Input name="partySize" type="number" min="1" max="100" step="1" value={bookingPartySize} onChange={event => { const count = Math.max(1, Math.min(100, Number(event.target.value) || 1)); setBookingPartySize(count); setBookingPriceManuallyEdited(false); setBookingTravellerRows(rows => Array.from({ length: count }, (_, index) => rows[index] || { name: '', nationality: 'Nigerian', group: bookingGroupName, selectedOptionIds, agreedPrice: bookingType === 'package' ? String(basePrice + optionPrice(selectedOptionIds)) : '' })) }} required/></Field><Field label="Departure date"><Input name="departureDate" type="date" value={bookingDepartureDate || value('departureDate')} onChange={event => setBookingDepartureDate(event.target.value)} required/></Field><Field label="Return date"><Input name="returnDate" type="date" value={bookingReturnDate || value('returnDate')} onChange={event => setBookingReturnDate(event.target.value)}/></Field></div>
      {bookingType === 'package' && selectedPackage?.departures?.length ? <Field label="Scheduled departure"><Select name="departureId" value={selectedDepartureId} required onChange={event => { const next = event.target.value; const row = selectedPackage.departures?.find(item => item.id === next); setSelectedDepartureId(next); setBookingPriceManuallyEdited(false); const price = row?.price ?? selectedPackage.price; setBookingTravellerRows(rows => rows.map(traveller => ({ ...traveller, agreedPrice: String(price + optionPrice(traveller.selectedOptionIds)) }))); setBookingDepartureDate(row?.departureDate || selectedPackage.departureDate || ''); setBookingReturnDate(row?.returnDate || selectedPackage.returnDate || '') }}><option value="">Choose an available departure</option>{selectedPackage.departures.filter(item => item.status !== 'Closed' && (item.capacity == null || item.capacity - bookings.filter(booking => booking.id !== current?.id && booking.packageId === selectedPackage.id && booking.departureId === item.id && !['Draft','Enquiry','Cancelled'].includes(booking.status)).reduce((sum, booking) => sum + booking.partySize, 0) >= bookingPartySize)).map(item => { const reserved = bookings.filter(booking => booking.id !== current?.id && booking.packageId === selectedPackage.id && booking.departureId === item.id && !['Draft','Enquiry','Cancelled'].includes(booking.status)).reduce((sum, booking) => sum + booking.partySize, 0); const remaining = item.capacity == null ? null : Math.max(0, item.capacity - reserved); return <option key={item.id} value={item.id}>{item.name} · {item.departureDate} to {item.returnDate}{remaining == null ? '' : ' · ' + remaining + ' left'}</option> })}</Select></Field> : <input type="hidden" name="departureId" value=""/>}

    </section>

    <section className="booking-form-section">
      <div className="booking-section-heading"><Users size={17}/><div><h3>3. Travellers on This Booking</h3><p>One booking can contain the whole family or group. Manage documents and travel status separately for each traveller.</p></div></div>
      <div className="booking-traveller-editor">{bookingTravellerRows.map((traveller, index) => <div className="booking-traveller-card" key={traveller.id || index}><div className="booking-traveller-card-head"><strong>{'Traveller ' + (index + 1)}</strong>{bookingTravellerRows.length > 1 && <button type="button" aria-label={'Remove traveller ' + (index + 1)} onClick={() => { setBookingPriceManuallyEdited(false); setBookingTravellerRows(rows => rows.filter((_, i) => i !== index)); setBookingPartySize(size => Math.max(1, size - 1)) }}><X size={14}/></button>}</div><div className="booking-fields-two"><Field label="Full name"><Input value={traveller.name} onChange={event => setBookingTravellerRows(rows => rows.map((row, i) => i === index ? { ...row, name: event.target.value } : row))} placeholder="Traveller's full legal name" required/></Field><Field label="Passport expiry"><Input type="date" value={traveller.passportExpiry || ''} onChange={event => setBookingTravellerRows(rows => rows.map((row, i) => i === index ? { ...row, passportExpiry:event.target.value } : row))}/></Field><Field label="Nationality"><Input value={traveller.nationality} onChange={event => setBookingTravellerRows(rows => rows.map((row, i) => i === index ? { ...row, nationality: event.target.value } : row))} placeholder="Nigerian"/></Field>{bookingType === 'package' && <Field label="Agreed price (NGN)"><Input type="number" min="0" value={traveller.agreedPrice} onChange={event => { setBookingPriceManuallyEdited(false); setBookingTravellerRows(rows => rows.map((row, i) => i === index ? { ...row, agreedPrice: event.target.value } : row)) }} placeholder="Per-traveller price"/></Field>}</div>{bookingType === 'package' && selectedPackage?.options?.length ? <div className="booking-option-list">{selectedPackage.options.some(option => option.type === 'room') && <div className="booking-option-group"><strong>Room choice</strong>{selectedPackage.options.filter(option => option.type === 'room').map(option => <label className="booking-option-row" key={option.id}><input type="radio" name={'room-choice-' + index} checked={traveller.selectedOptionIds.includes(option.id)} onChange={() => setTravellerOptions(index, [...traveller.selectedOptionIds.filter(id => !selectedPackage.options?.some(item => item.type === 'room' && item.id === id)), option.id])}/><span><strong>{option.name}</strong><small>{option.description || 'Room option'}</small></span><b>{money(option.price)}</b></label>)}</div>}{selectedPackage.options.some(option => option.type !== 'room') && <div className="booking-option-group"><strong>Extras</strong>{selectedPackage.options.filter(option => option.type !== 'room').map(option => <label className="booking-option-row" key={option.id}><input type="checkbox" checked={Boolean(option.required) || traveller.selectedOptionIds.includes(option.id)} disabled={Boolean(option.required)} onChange={event => setTravellerOptions(index, event.target.checked ? [...traveller.selectedOptionIds, option.id] : traveller.selectedOptionIds.filter(id => id !== option.id))}/><span><strong>{option.name}</strong><small>{option.description || 'Optional extra'}</small></span><b>{money(option.price)}</b></label>)}</div>}</div> : null}</div>)}</div>
      <input type="hidden" name="travellersJson" value={JSON.stringify(bookingTravellerRows.map(row => ({ ...row, group: bookingGroupName || row.group })))}/>
      <input type="hidden" name="selectedOptionIds" value={Array.from(new Set(bookingTravellerRows.flatMap(row => row.selectedOptionIds))).join(',')}/>
      <Button type="button" variant="secondary" onClick={() => { setBookingPriceManuallyEdited(false); setBookingTravellerRows(rows => [...rows, { name: '', nationality: 'Nigerian', group: bookingGroupName, selectedOptionIds, agreedPrice: bookingType === 'package' ? String(basePrice + optionPrice(selectedOptionIds)) : '' }]); setBookingPartySize(size => size + 1) }}><PlusCircle size={15}/> Add Traveller</Button>
    </section>

    <section className="booking-form-section">
      <div className="booking-section-heading"><Tag size={17}/><div><h3>4. Products &amp; Pricing</h3><p>Choose extras, attach products, apply discounts and record an initial deposit.</p></div></div>
      {bookingType === 'package' && selectedPackage?.options?.some(option => option.type !== 'room') ? <div className="booking-attach-list"><strong>Apply extras to all travellers</strong>{selectedPackage.options.filter(option => option.type !== 'room').map(option => <label className="booking-attach-item" key={option.id}><input type="checkbox" checked={Boolean(option.required) || selectedOptionIds.includes(option.id)} disabled={Boolean(option.required)} onChange={event => { const ids = event.target.checked ? [...selectedOptionIds, option.id] : selectedOptionIds.filter(id => id !== option.id); setSelectedOptionIds(ids); setBookingPriceManuallyEdited(false); setBookingTravellerRows(rows => rows.map(row => { const roomIds = selectedPackage.options?.filter(item => item.type === 'room').map(item => item.id) || []; const nextIds = Array.from(new Set([...row.selectedOptionIds.filter(id => roomIds.includes(id)), ...ids])); return { ...row, selectedOptionIds: nextIds, agreedPrice: String(basePrice + optionPrice(nextIds)) } })) }}/><span>{option.name}<small>{option.description || 'Included extra'}</small></span><b>{money(option.price)} / traveller</b></label>)}</div> : null}
      <div className="booking-attach-list"><div className="booking-attach-title"><strong>Attached products</strong><span>{attachedProductIds.length} selected</span></div>{availableProducts.length ? availableProducts.map(product => <label className="booking-attach-item" key={product.id}><input type="checkbox" checked={attachedProductIds.includes(product.id)} onChange={event => { setBookingPriceManuallyEdited(false); if(event.target.checked){setAttachedProductIds(ids => [...ids, product.id]);setAttachedProductQuantities(items => ({...items,[product.id]:items[product.id]||1}))}else{setAttachedProductIds(ids => ids.filter(id => id !== product.id));setAttachedProductQuantities(items=>{const next={...items};delete next[product.id];return next})} }}/><span>{product.name}<small>{product.category}{product.status === 'Existing' ? ' · Existing item' : ''}</small></span>{attachedProductIds.includes(product.id)?<Input aria-label={'Quantity for '+product.name} className="booking-product-quantity" type="number" min="1" max="100" value={attachedProductQuantities[product.id]||1} onChange={event=>{setBookingPriceManuallyEdited(false);setAttachedProductQuantities(items=>({...items,[product.id]:Math.max(1,Math.min(100,Number(event.target.value)||1))}))}}/>:<span/>}<b>{money(product.price_minor/100*(attachedProductQuantities[product.id]||1))}</b></label>) : <p className="booking-empty-products">No active products in the agency catalogue.</p>}<input type="hidden" name="attachedProductsJson" value={JSON.stringify(availableProducts.filter(product => attachedProductIds.includes(product.id)).map(product => ({ id:product.id, lineId:product.lineId || current?.attachedProducts?.find(item=>item.id===product.id)?.lineId, productId:product.productId || (catalogProducts.some(item=>item.id===product.id)?product.id:undefined), name:product.name, category:product.category, supplier:product.supplier, quantity:attachedProductQuantities[product.id]||1, price:product.price_minor/100 })))}/></div>
      {bookingType === 'custom' && <Field label="Custom arrangement subtotal (NGN)"><Input name="customSubtotal" type="number" min="0" value={bookingCustomSubtotal} onChange={event => { setBookingCustomSubtotal(event.target.value); setBookingPriceManuallyEdited(false) }} required/></Field>}
      <div className="booking-fields-two"><Field label="Discount (NGN)"><Input name="discountAmount" type="number" min="0" value={bookingDiscountAmount} onChange={event => { setBookingDiscountAmount(event.target.value); setBookingPriceManuallyEdited(false) }}/></Field><Field label="Payment deadline"><Input name="paymentDeadline" type="date" value={bookingPaymentDeadline} onChange={event => setBookingPaymentDeadline(event.target.value)}/></Field></div>
      {Number(bookingDiscountAmount) > 0 ? <Field label="Discount reason"><Input name="discountReason" value={bookingDiscountReason} onChange={event => setBookingDiscountReason(event.target.value)} placeholder="Why is this discount being applied?" required/></Field> : <input type="hidden" name="discountReason" value=""/>}
      <Field label="Agreed booking total after discount (NGN)" hint="Calculated from traveller selections and attached products, less discount. You can override the final amount."><Input name="agreedPrice" type="number" min="1" value={bookingAgreedPrice || value('agreedPrice')} onChange={event => { setBookingAgreedPrice(event.target.value); setBookingPriceManuallyEdited(true) }} required/></Field>
      <div className="booking-price-note">{selectedPackage ? 'Package base: ' + money(selectedPackage.price) + ' per traveller' : 'Custom arrangement pricing'} · Attached products are included before discount.</div>
      {!isEditing && canRecordPayment && <div className="booking-deposit-panel"><label className="booking-deposit-toggle"><input type="checkbox" checked={recordDepositNow} onChange={event => setRecordDepositNow(event.target.checked)}/><span><strong>Record a deposit now</strong><small>Link an initial payment to this booking.</small></span></label>{recordDepositNow && <div className="booking-fields-two"><Field label="Deposit amount (NGN)"><Input name="depositAmount" type="number" min="1" value={bookingDepositAmount} onChange={event => setBookingDepositAmount(event.target.value)} required/></Field><Field label="Payment date"><Input name="depositDate" type="date" value={bookingDepositDate} onChange={event => setBookingDepositDate(event.target.value)} required/></Field><Field label="Payment method"><Select name="depositMethod" value={bookingDepositMethod} onChange={event => setBookingDepositMethod(event.target.value as Payment['method'])}><option>Bank Transfer</option><option>Cash</option><option>POS</option><option>Other</option></Select></Field><Field label="Payment reference"><Input name="depositReference" value={bookingDepositReference} onChange={event => setBookingDepositReference(event.target.value)} placeholder="Optional internal reference"/></Field><Field label="Transaction reference"><Input name="depositTransactionReference" value={bookingDepositTransactionReference} onChange={event => setBookingDepositTransactionReference(event.target.value)} placeholder="Bank / POS reference (optional)"/></Field><p className="booking-deposit-note">The deposit is saved as pending. A finance-authorised user must confirm it before it reduces the outstanding balance.</p></div>}<input type="hidden" name="depositAmount" value={recordDepositNow ? bookingDepositAmount : '0'}/>{!recordDepositNow && <><input type="hidden" name="depositDate" value=""/><input type="hidden" name="depositMethod" value="Bank Transfer"/><input type="hidden" name="depositReference" value=""/><input type="hidden" name="depositTransactionReference" value=""/></>}</div>}
    </section>

    <section className="booking-form-section">
      <div className="booking-section-heading"><Plane size={17}/><div><h3>5. Travel &amp; Accommodation</h3><p>Record confirmed flights, hotels, transfers and special arrangements. These can be completed later.</p></div></div>
</div>
      <div className="booking-fields-two"><Field label="Airline name"><Input name="airline" defaultValue={value('airline')} placeholder="e.g. Emirates"/></Field><Field label="Flight number"><Input name="flightNumber" defaultValue={value('flightNumber')} placeholder="e.g. EK 786"/></Field><Field label="PNR / booking ref"><Input name="pnr" defaultValue={value('pnr')}/></Field><Field label="Ticket number"><Input name="ticketNumber" defaultValue={value('ticketNumber')}/></Field><Field label="Departure airport"><Input name="departureAirport" defaultValue={value('departureAirport')} placeholder="e.g. ABV"/></Field><Field label="Arrival airport"><Input name="arrivalAirport" defaultValue={value('arrivalAirport')} placeholder="e.g. DXB"/></Field><Field label="Departure time"><Input name="departureTime" type="datetime-local" defaultValue={value('departureTime')}/></Field><Field label="Arrival time"><Input name="arrivalTime" type="datetime-local" defaultValue={value('arrivalTime')}/></Field><Field label="Terminal"><Input name="terminal" defaultValue={value('terminal')}/></Field></div>

</div>
      <Field label="Accommodation"><Input name="accommodation" defaultValue={value('accommodation')} placeholder="Hotel, room type and stay duration"/></Field>
      <Field label="Additional services"><div className="booking-service-editor"><div className="booking-service-chips">{serviceTags.map(tag => <span key={tag}>{tag}<button type="button" aria-label={'Remove ' + tag} onClick={() => setServiceTags(tags => tags.filter(item => item !== tag))}><X size={12}/></button></span>)}</div><div className="booking-service-add"><Input value={serviceDraft} onChange={event => setServiceDraft(event.target.value)} placeholder="e.g. Airport transfer"/><Button type="button" variant="secondary" disabled={!serviceDraft.trim() || serviceTags.includes(serviceDraft.trim())} onClick={() => { setServiceTags(tags => [...tags, serviceDraft.trim()]); setServiceDraft('') }}><PlusCircle size={14}/> Add service</Button></div><input type="hidden" name="additionalServices" value={serviceTags.join(', ')}/></div></Field>
      <Field label="Travel instructions"><textarea className="input" name="instructions" rows={3} defaultValue={value('instructions')} placeholder="Special requests, dietary needs, accessibility or check-in instructions…"/></Field>

    </section>
  </div>
}
