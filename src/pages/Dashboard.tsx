import { useEffect, useState } from 'react'
import { ArrowRight, CalendarDays, CircleDollarSign, Clock3, PlaneLanding, PlaneTakeoff, Users } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { Link } from 'react-router'
import { Badge, PageHeader, TableShell } from '@/components/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { bookingBalance, confirmedPaid, daysFromToday, money, shortDate, todayDate, travellerCount } from '@/lib/business'

export function Dashboard() {
  const { mode, leads, bookings, customers, payments, travellers, packages } = useAppStore()
  const [setupAgency,setSetupAgency] = useState('')
  const [dismissed,setDismissed] = useState(false)
  const [setup,setSetup] = useState<{logo_path?:string; email?:string; phone?:string; brand_primary?:string; brand_secondary?:string; brand_accent?:string}|null>(null)
  useEffect(() => {
    if (mode === 'demo' || !supabase) return
    let active = true
    const load = async () => {
      const {data: context} = await supabase!.rpc('get_my_agency_context')
      const agency = Array.isArray(context) ? context[0] : context
      if (!agency?.agency_id) return
      if (active) { setSetupAgency(agency.agency_id); setDismissed(localStorage.getItem('routehq-onboarding-dismissed:' + agency.agency_id) === '1') }
      const {data} = await supabase!.from('agencies').select('logo_path,email,phone,brand_primary,brand_secondary,brand_accent').eq('id',agency.agency_id).single()
      if (active && data) setSetup(data)
    }
    void load()
    return () => { active = false }
  }, [mode])
  const [greetingName, setGreetingName] = useState(mode === 'demo' ? 'guest' : 'there')
  const [trendRange, setTrendRange] = useState<'7d' | '30d' | '6m' | '12m'>('7d')
  const [hoveredTrendPoint, setHoveredTrendPoint] = useState<{ key: string; x: number; y: number } | null>(null)
  useEffect(() => {
    if (mode === 'demo') { setGreetingName('guest'); return }
    let active = true
    supabase?.auth.getUser().then(({ data }) => {
      const email = data.user?.email?.toLowerCase()
      if (!active || !email) return
      setGreetingName(data.user?.user_metadata?.full_name || data.user?.user_metadata?.name || email.split('@')[0])
    })
    return () => { active = false }
  }, [mode])
  const activeLeads = leads.filter((lead) => !['Converted', 'Lost', 'Not Interested'].includes(lead.status))
  const activeBookings = bookings.filter((booking) => !['Completed', 'Cancelled'].includes(booking.status))
  const upcoming = bookings.filter((booking) => !['Completed', 'Cancelled'].includes(booking.status) && daysFromToday(booking.departureDate) >= 0 && daysFromToday(booking.departureDate) <= 7)
  const abroad = travellers.filter((traveller) => traveller.status === 'Abroad')
  const outstanding = bookings.reduce((sum, booking) => sum + bookingBalance(booking, payments), 0)
  const received = payments.filter((payment) => payment.status === 'Confirmed').reduce((sum, payment) => sum + payment.amount, 0)
  const todayParts = todayDate().split('-').map(Number)
  const todayUTC = new Date(Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]))
  const shiftMonths = (date: Date, months: number) => {
    const targetMonth = date.getUTCMonth() + months
    const year = date.getUTCFullYear() + Math.floor(targetMonth / 12)
    const month = ((targetMonth % 12) + 12) % 12
    const day = Math.min(date.getUTCDate(), new Date(Date.UTC(year, month + 1, 0)).getUTCDate())
    return new Date(Date.UTC(year, month, day))
  }
  const startDate = trendRange === '7d'
    ? new Date(todayUTC.getTime() - 6 * 86400000)
    : trendRange === '30d'
      ? new Date(todayUTC.getTime() - 29 * 86400000)
      : shiftMonths(todayUTC, trendRange === '6m' ? -5 : -11)
  const dateKey = (date: Date) => date.toISOString().slice(0, 10)
  const rangeStartKey = dateKey(startDate)
  const checkpoints = trendRange === '7d'
    ? Array.from({ length: 7 }, (_, index) => new Date(startDate.getTime() + index * 86400000))
    : trendRange === '30d'
      ? Array.from({ length: 5 }, (_, index) => new Date(startDate.getTime() + Math.round(index * 29 / 4) * 86400000))
      : Array.from({ length: trendRange === '6m' ? 6 : 12 }, (_, index) => shiftMonths(startDate, index))
  const bookingTrend = checkpoints.map((date) => {
    const key = dateKey(date)
    const periodBookings = bookings.filter((booking) => booking.status !== 'Cancelled' && booking.bookingDate >= rangeStartKey && booking.bookingDate <= key)
    const bookingIds = new Set(periodBookings.map((booking) => booking.id))
    const bookedAmount = periodBookings.reduce((sum, booking) => sum + booking.agreedPrice, 0)
    const confirmedTransactions = payments.filter((payment) => { const bookingId = payment.bookingId; return bookingId !== undefined && bookingIds.has(bookingId) && payment.status === 'Confirmed' && payment.date <= key })
    const paidAmount = confirmedTransactions.reduce((sum, payment) => sum + payment.amount, 0)
    const label = trendRange === '7d'
      ? date.toLocaleDateString('en-NG', { weekday: 'short', timeZone: 'UTC' })
      : trendRange === '30d'
        ? date.toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' })
        : date.toLocaleDateString('en-NG', { month: 'short', timeZone: 'UTC' })
    return { key, label, bookedAmount, paidAmount: Math.min(bookedAmount, paidAmount), outstanding: Math.max(0, bookedAmount - paidAmount), paymentCount: confirmedTransactions.length }
  })
  const trendCurrent = bookingTrend[bookingTrend.length - 1]
  const highestBookingValue = Math.max(0, ...bookingTrend.map((day) => day.bookedAmount))
  const chartStep = highestBookingValue <= 1_000_000
    ? 100_000
    : highestBookingValue < 10_000_000
      ? 1_000_000
      : Math.ceil(highestBookingValue / 5 / 1_000_000) * 1_000_000
  const chartAxisMax = highestBookingValue <= 1_000_000
    ? 1_000_000
    : Math.max(chartStep, Math.ceil(highestBookingValue / chartStep) * chartStep)
  const chartTicks = Array.from({ length: Math.round(chartAxisMax / chartStep) + 1 }, (_, index) => index * chartStep)
  const chartTickLabel = (amount: number) => amount === 0 ? '0' : amount >= 1_000_000 ? `${amount / 1_000_000}m` : `${amount / 1_000}k`
  const chartY = (amount: number) => 150 - (amount / chartAxisMax) * 126
  const chartX = (index: number) => 112 + index * (900 / Math.max(1, bookingTrend.length - 1))
  const bookedPoints = bookingTrend.map((day, index) => ({ ...day, x: chartX(index), y: chartY(day.bookedAmount) }))
  const paidPoints = bookingTrend.map((day, index) => ({ ...day, x: chartX(index), y: chartY(day.paidAmount) }))
  const smoothPath = (points: typeof bookedPoints) => {
    if (points.length < 2) return ''
    return points.reduce((path, point, index) => {
      if (index === 0) return `M ${point.x} ${point.y}`
      const previous = points[index - 1]
      const beforePrevious = points[index - 2] || previous
      const next = points[index + 1] || point
      const cp1x = previous.x + (point.x - beforePrevious.x) / 6
      const cp1y = previous.y + (point.y - beforePrevious.y) / 6
      const cp2x = point.x - (next.x - previous.x) / 6
      const cp2y = point.y - (next.y - previous.y) / 6
      return `${path} C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${point.x} ${point.y}`
    }, '')
  }
  const bookedLine = smoothPath(bookedPoints)
  const paidLine = smoothPath(paidPoints)
  const outstandingArea = `${bookedLine} ${smoothPath([...paidPoints].reverse()).replace(/^M/, 'L')} Z`
  const hour = Number(new Intl.DateTimeFormat('en-NG', { timeZone: 'Africa/Lagos', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  const metrics = [
    { label: 'Active leads', value: activeLeads.length, detail: `${leads.filter((lead) => lead.status === 'New').length} awaiting attention`, icon: Users, to: '/leads' },
    { label: 'Active bookings', value: activeBookings.length, detail: `${upcoming.length} departing soon`, icon: CalendarDays, to: '/bookings' },
    { label: 'Confirmed payments', value: money(received), detail: 'Across recorded transactions', icon: CircleDollarSign, to: '/payments' },
    { label: 'Outstanding balance', value: money(outstanding), detail: 'Calculated from transactions', icon: Clock3, to: '/payments' },
    { label: 'Travellers abroad', value: abroad.length, detail: `${travellers.filter((item) => item.status === 'Ready for Travel').length} ready to travel`, icon: PlaneTakeoff, to: '/travellers' },
    { label: 'Upcoming returns', value: bookings.filter((booking) => !['Completed', 'Cancelled'].includes(booking.status) && daysFromToday(booking.returnDate) >= 0 && daysFromToday(booking.returnDate) <= 10).length, detail: 'Within the next 10 days', icon: PlaneLanding, to: '/travellers' },
  ]

  const visibleMetrics = metrics.filter((_,i) => [activeLeads.length,activeBookings.length,received,outstanding,abroad.length,bookings.filter(b => !['Completed','Cancelled'].includes(b.status) && daysFromToday(b.returnDate)>=0 && daysFromToday(b.returnDate)<=10).length][i] > 0)
  return <div className="page">
    <PageHeader title={`${greeting}, ${greetingName}`} description="Here is what needs attention across your agency today." action={<div className="date-chip"><CalendarDays size={16} /> {shortDate(todayDate())}</div>} />
    {mode !== 'demo' && !dismissed && (() => {
      const steps = [
        {label:'Complete your personal profile', to:'/settings?tab=personal&section=profile', done:greetingName !== 'there'},
        {label:'Set up agency details', to:'/settings?tab=agency&section=profile', done:!!(setup?.email && setup?.phone)},
        {label:'Upload agency logo', to:'/settings?tab=agency&section=profile', done:!!setup?.logo_path},
        {label:'Set brand colours', to:'/settings?tab=agency&section=profile', done:!!(setup?.brand_primary && setup?.brand_secondary && setup?.brand_accent && (setup.brand_primary.toLowerCase() !== '#f97316' || setup.brand_secondary.toLowerCase() !== '#111111' || setup.brand_accent.toLowerCase() !== '#fed7aa'))},
        {label:'Add or import leads', to:'/leads?import=1', done:leads.length>0},
        {label:'Add or import customers', to:'/customers?import=1', done:customers.length>0},
        {label:'Add or import packages', to:'/packages?import=1', done:packages.length>0},
        {label:'Connect your website', to:'/settings?tab=integrations&section=connections', done:false},
        {label:'Connect Meta Pixel and ads', to:'/settings?tab=integrations&section=connections', done:false}
      ]
      const completed = steps.filter(step => step.done).length
      return <section className="content-section rounded-2xl border border-neutral-200/80 p-5 dark:border-white/[0.08] sm:p-6">
        <div className="section-title"><div><span className="eyebrow">GETTING STARTED</span><h2>Set up your agency</h2><p>{completed} of {steps.length} steps complete</p></div>{setupAgency && <button type="button" className="text-sm underline" onClick={() => { localStorage.setItem("routehq-onboarding-dismissed:" + setupAgency, "1"); setDismissed(true) }}>Dismiss setup checklist</button>}</div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800"><div className="h-full bg-orange-500" style={{width: (completed / steps.length * 100) + '%'}}/></div>
        <div className="mt-5 grid gap-2 sm:grid-cols-2">{steps.map((step,i) => <Link key={step.label} to={step.to} className="onboarding-step"><span className="onboarding-step-number">{step.done ? '✓' : String(i+1).padStart(2,'0')}</span><span><strong>{step.label}</strong><small className="mt-1 block text-xs text-neutral-500">{step.done ? 'Completed' : i >= 7 ? 'Contact the RouteHQ team for setup' : 'Continue setup'}</small></span><ArrowRight size={17}/></Link>)}</div>
      </section>
    })()}
    {mode === 'demo' && <section className="demo-banner"><div><strong>Demo workspace</strong><span>Sample records only. Changes stay in this session and are discarded when you leave.</span></div><Link to="/settings">View workspace settings <ArrowRight size={15} /></Link></section>}
    <section className="metrics-grid">{visibleMetrics.map(({ label, value, detail, icon: Icon, to }) => <Link className="metric" to={to} key={label}><div className="metric-head"><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><p>{detail}</p></Link>)}</section>
    {bookings.length > 0 && <section className="revenue-panel">
      <div className="revenue-panel-head">
        <div>
          <span className="eyebrow">BOOKING PERFORMANCE · {trendRange === '7d' ? 'LAST 7 DAYS' : trendRange === '30d' ? 'LAST 30 DAYS' : trendRange === '6m' ? 'LAST 6 MONTHS' : 'LAST 12 MONTHS'}</span>
          <h2>{money(trendCurrent.bookedAmount)}</h2>
          <p>{money(trendCurrent.paidAmount)} confirmed · {money(trendCurrent.outstanding)} outstanding on these bookings</p>
          <div className="revenue-legend"><span><i className="legend-booked" />Total booking value</span><span><i className="legend-paid" />Confirmed payments</span><span><i className="legend-gap" />Outstanding balance</span></div>
        </div>
        <select className="revenue-period-select" aria-label="Chart date range" value={trendRange} onChange={(event) => { setTrendRange(event.target.value as typeof trendRange); setHoveredTrendPoint(null) }}><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="6m">Last 6 months</option><option value="12m">Last 12 months</option></select>
      </div>
      <div className="revenue-line-chart" aria-label={`Cumulative booking performance for the selected date range. Booking value ${money(trendCurrent.bookedAmount)}, confirmed payments ${money(trendCurrent.paidAmount)}, outstanding ${money(trendCurrent.outstanding)}.`}>
        {hoveredTrendPoint && (() => {
          const point = bookingTrend.find((day) => day.key === hoveredTrendPoint.key)
          if (!point) return null
          const fullDate = new Date(`${point.key}T12:00:00Z`).toLocaleDateString('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
          return <div className="chart-tooltip" role="status" style={{ left: `clamp(0px, calc(${hoveredTrendPoint.x / 1040 * 100}% - 6rem), calc(100% - 12rem))`, top: `${Math.max(4, hoveredTrendPoint.y - 88)}px` }}>
            <strong>{fullDate}</strong>
            <span><i className="tooltip-booked" />Booking value <b>{money(point.bookedAmount)}</b></span>
            <span><i className="tooltip-paid" />Confirmed payments <b>{money(point.paidAmount)}</b></span>
            <span><i className="tooltip-outstanding" />Outstanding <b>{money(point.outstanding)}</b></span>
            <small>{point.paymentCount} confirmed transaction{point.paymentCount === 1 ? '' : 's'} recorded</small>
          </div>
        })()}
        <svg viewBox="0 0 1040 180" preserveAspectRatio="none" aria-label="Booking value and confirmed payments over time">
          <defs>
            <linearGradient id="outstandingGapFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7897f7" stopOpacity=".20" /><stop offset="100%" stopColor="#7897f7" stopOpacity=".035" /></linearGradient>
            <filter id="bookingLineGlow" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="1.1" result="blur" /><feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          {chartTicks.map((tick) => {
            const y = chartY(tick)
            return <g key={tick}>
              <line x1="102" x2="1020" y1={y} y2={y} className="chart-gridline" />
              <text x="88" y={y + 3.5} textAnchor="end" className="chart-y-label">{chartTickLabel(tick)}</text>
            </g>
          })}
          <path d={outstandingArea} fill="url(#outstandingGapFill)" />
          <path d={bookedLine} fill="none" className="chart-booked-line" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" filter="url(#bookingLineGlow)" vectorEffect="non-scaling-stroke" />
          <path d={paidLine} fill="none" className="chart-paid-line" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" filter="url(#bookingLineGlow)" vectorEffect="non-scaling-stroke" />
          {bookedPoints.map((point) => <g key={`booked-${point.key}`}>
            <circle cx={point.x} cy={point.y} r="10" className="chart-hit-target" tabIndex={0} role="button" aria-label={`${point.key}: booking value ${money(point.bookedAmount)}`} onMouseEnter={() => setHoveredTrendPoint({ key: point.key, x: point.x, y: point.y })} onMouseLeave={() => setHoveredTrendPoint(null)} onFocus={() => setHoveredTrendPoint({ key: point.key, x: point.x, y: point.y })} onBlur={() => setHoveredTrendPoint(null)} />
            <circle cx={point.x} cy={point.y} r="2.5" className="chart-booked-dot" />
          </g>)}
          {paidPoints.map((point) => <g key={`paid-${point.key}`}>
            <circle cx={point.x} cy={point.y} r="10" className="chart-hit-target" tabIndex={0} role="button" aria-label={`${point.key}: confirmed payments ${money(point.paidAmount)}`} onMouseEnter={() => setHoveredTrendPoint({ key: point.key, x: point.x, y: point.y })} onMouseLeave={() => setHoveredTrendPoint(null)} onFocus={() => setHoveredTrendPoint({ key: point.key, x: point.x, y: point.y })} onBlur={() => setHoveredTrendPoint(null)} />
            <circle cx={point.x} cy={point.y} r="2.5" className="chart-paid-dot" />
          </g>)}
        </svg>
        <div className="revenue-axis" style={{ gridTemplateColumns: `repeat(${bookingTrend.length}, minmax(0, 1fr))` }}>{bookingTrend.map((day) => <span key={day.key}>{day.label}</span>)}</div>
      </div>
    </section>}
    <div className="dashboard-grid">
      {upcoming.length > 0 && <section className="content-section span-two">
        <div className="section-title"><div><h2>Upcoming departures</h2><p>Bookings departing in the next seven days.</p></div><Link to="/bookings">See more <ArrowRight size={15} /></Link></div>
        <TableShell><table><thead><tr><th>Booking</th><th>Customer</th><th>Package</th><th>Departure</th><th>Travellers</th><th>Status</th><th>Requirements</th></tr></thead><tbody>{upcoming.slice(0, 4).map((booking) => {
          const customer = customers.find((item) => item.id === booking.customerId)
          const count = travellerCount(booking.id, travellers)
          const missing = travellers.filter((item) => item.bookingId === booking.id && !item.documentsComplete).length
          return <tr key={booking.id}><td><strong>{booking.reference}</strong></td><td>{customer?.name}</td><td>{booking.packageName}</td><td>{shortDate(booking.departureDate)}</td><td>{count}</td><td><Badge>{booking.status}</Badge></td><td>{!count ? 'Add travellers' : missing ? `${missing} document check${missing > 1 ? 's' : ''}` : 'Ready'}</td></tr>
        })}</tbody></table>{!upcoming.length && <div className="empty"><strong>No upcoming departures</strong><p>Bookings departing within the next seven days will appear here.</p></div>}</TableShell>
      </section>}
      {leads.some(l => l.followUp && daysFromToday(l.followUp)<=1 && !['Converted','Lost','Not Interested'].includes(l.status)) && <section className="content-section">
        <div className="section-title"><div><h2>Pending follow-ups</h2><p>Due and overdue lead activity.</p></div><Link to="/leads">See more <ArrowRight size={15} /></Link></div>
        <div className="list">{leads.filter((lead) => lead.followUp && daysFromToday(lead.followUp) <= 1 && !['Converted', 'Lost', 'Not Interested'].includes(lead.status)).slice(0, 4).map((lead) => <div className="list-row" key={lead.id}><div className="avatar">{lead.name.split(' ').map((part) => part[0]).join('')}</div><div><strong>{lead.name}</strong><span>{lead.service} · {lead.source}</span></div><div className="list-end"><Badge>{lead.status}</Badge><small>{daysFromToday(lead.followUp!) < 0 ? 'Overdue' : 'Due today'}</small></div></div>)}</div>{!leads.some((lead) => lead.followUp && daysFromToday(lead.followUp) <= 1 && !['Converted', 'Lost', 'Not Interested'].includes(lead.status)) && <div className="empty"><strong>No follow-ups due</strong><p>There are no overdue or due-today lead follow-ups.</p></div>}
      </section>}
      {abroad.length > 0 && <section className="content-section">
        <div className="section-title"><div><h2>Currently abroad</h2><p>Travel has commenced; not marked returned.</p></div><Link to="/travellers">See more <ArrowRight size={15} /></Link></div>
        <div className="list">{abroad.slice(0, 4).map((traveller) => {
          const booking = bookings.find((item) => item.id === traveller.bookingId)!
          return <div className="list-row" key={traveller.id}><div className="avatar">{traveller.name.split(' ').map((part) => part[0]).join('')}</div><div><strong>{traveller.name}</strong><span>{booking?.reference || 'Booking unavailable'} · {booking?.packageName || 'No package details'}</span></div><div className="list-end"><Badge>{traveller.status}</Badge><small>{booking ? `Returns ${shortDate(booking.returnDate)}` : 'Check booking link'}</small></div></div>
        })}</div>{!abroad.length && <div className="empty"><strong>No travellers currently abroad</strong><p>Travellers marked Abroad will appear here.</p></div>}
      </section>}
      {outstanding > 0 && <section className="content-section span-two">
        <div className="section-title"><div><h2>Outstanding balances</h2><p>Calculated from agreed prices and confirmed transactions.</p></div><Link to="/payments">See more <ArrowRight size={15} /></Link></div>
        <TableShell><table><thead><tr><th>Customer</th><th>Booking</th><th>Agreed price</th><th>Confirmed paid</th><th>Outstanding</th></tr></thead><tbody>{bookings.filter((booking) => bookingBalance(booking, payments) > 0).slice(0, 4).map((booking) => <tr key={booking.id}><td>{customers.find((item) => item.id === booking.customerId)?.name}</td><td><strong>{booking.reference}</strong></td><td>{money(booking.agreedPrice)}</td><td>{money(confirmedPaid(booking.id, payments))}</td><td><strong>{money(bookingBalance(booking, payments))}</strong></td></tr>)}</tbody></table>{!bookings.some((booking) => bookingBalance(booking, payments) > 0) && <div className="empty"><strong>No outstanding balances</strong><p>Bookings with an unpaid balance will appear here.</p></div>}</TableShell>
      </section>}
    </div>
  </div>
}
