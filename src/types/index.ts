export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand'

export interface Lead {
  id: string
  reference: string
  name: string
  phone: string
  email?: string
  service: string
  travelPeriod: string
  preferredDepartureDate?: string
  departureLocation?: string
  state?: string
  travelTiming?: string
  paymentPlan?: string
  source: string
  campaign?: string
  products?: string[]
  documentStatus?: string
  referralCode?: string
  assignedAgent?: string
  status: 'New' | 'Contacted' | 'Follow-up Required' | 'Interested' | 'Nurture' | 'Converted' | 'Not Interested' | 'Lost'
  receivedAt: string
  followUp?: string
  groupSize: number
  city?: string
  notes?: string
}

export interface Customer {
  id: string
  reference: string
  name: string
  phone: string
  email?: string
  nationality: string
  city?: string
  leadId?: string
  historical?: boolean
  notes?: string
  createdAt: string
}

export interface PackageDeparture { id: string; name: string; departureDate: string; returnDate: string; departureLocation?: string; capacity?: number | null; price?: number | null; status?: 'Open' | 'Closed' }
export interface PackageOption { id: string; name: string; description?: string; price: number; required?: boolean; type?: 'room' | 'extra' }
export interface TravelPackage {
  id: string
  code: string
  name: string
  category: string
  destination: string
  departureLocation?: string
  departureDate?: string
  returnDate?: string
  sourceAgent?: string
  notes?: string
  duration: string
  price: number
  estimatedCost: number | null
  currency: 'NGN'
  availability: number | null
  status: 'Draft' | 'Active' | 'Fully Booked' | 'Unavailable' | 'Archived'
  departures?: PackageDeparture[]
  options?: PackageOption[]
}

export interface BookingPricingSnapshot {
  basePricePerTraveller: number
  addOnsPerTraveller: number
  calculatedTotal: number
  agreedTotal: number
  partySize: number
  manualOverride: boolean
  productsTotal?: number
  discountAmount?: number
  currency: 'NGN'
  capturedAt: string
}

export interface Booking {
  id: string
  reference: string
  customerId: string
  packageId?: string
  packageName: string
  agreedPrice: number
  partySize: number
  currency: 'NGN'
  bookingDate: string
  departureDate: string
  returnDate: string
  status: 'Draft' | 'Enquiry' | 'Pending Confirmation' | 'Confirmed' | 'In Preparation' | 'Ready for Travel' | 'Travelling' | 'Completed' | 'Cancelled'
  supplier?: string
  travelDetails?: {
    airline?: string
    flightNumber?: string
    pnr?: string
    departureAirport?: string
    arrivalAirport?: string
    departureTime?: string
    arrivalTime?: string
    terminal?: string
    ticketNumber?: string
    accommodation?: string
    additionalServices?: string
    instructions?: string
  }
  historical?: boolean
  departureId?: string
  selectedOptionIds?: string[]
  groupName?: string
  destination?: string
  discountAmount?: number
  discountReason?: string
  paymentDeadline?: string
  attachedProducts?: Array<{id:string;lineId?:string;productId?:string;name:string;category:string;supplier?:string;quantity?:number;price:number;lineTotal?:number}>
  pricingSnapshot?: BookingPricingSnapshot
}

export interface Traveller {
  id: string
  name: string
  customerId?: string
  bookingId: string
  nationality: string
  status: 'Not Started' | 'Documents Pending' | 'Documents Complete' | 'Ready for Travel' | 'Departed' | 'Abroad' | 'Returned'
  group?: string
  documentsComplete: boolean
  passportExpiry?: string
  departureId?: string
  selectedOptionIds?: string[]
  /** Per-traveller agreed price snapshot in NGN. */
  agreedPrice?: number
}

export interface Payment {
  id: string
  reference: string
  bookingId?: string
  customerId: string
  packageId?: string
  purpose: string
  amount: number
  date: string
  method: 'Bank Transfer' | 'Cash' | 'POS' | 'Other'
  status: 'Pending' | 'Confirmed' | 'Reversed' | 'Failed'
  transactionReference?: string
  reversalReason?: string
  historical?: boolean
}

export interface SupplierCost {
  id: string
  bookingId: string
  supplier: string
  category: string
  amount: number
  dueDate: string
  paid: number
  status: 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue'
}

export interface SupplierPayment {
  id: string
  supplierCostId: string
  amount: number
  date: string
  method: 'Bank Transfer' | 'Cash' | 'POS' | 'Other'
  reference?: string
  status?: 'Confirmed' | 'Voided'
  voidReason?: string
}

export interface DocumentRecord {
  id: string
  name: string
  category: string
  relatedType: 'Customer' | 'Booking' | 'Traveller' | 'Payment' | 'Supplier'
  relatedReference: string
  relatedId?: string
  url: string
  mimeType?: string
  fileSizeBytes?: number
  recordedAt: string
  status: 'Valid' | 'Expiring Soon' | 'Needs Review'
}

export type QuickActionType = 'lead' | 'customer' | 'booking' | 'payment' | 'traveller' | 'package' | 'supplier-cost' | 'supplier-payment' | 'document'
