import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router'
import { ArrowUpRight, Bell, Boxes, BookOpen, BriefcaseBusiness, CalendarCheck, CheckCircle2, ChevronDown, CircleDollarSign, CreditCard, LayoutDashboard, LoaderCircle, LogOut, Menu, MoreHorizontal, Package, Plus, Settings, ShieldCheck, StickyNote, UserPlus, Users, WalletCards, X } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/hooks/useAppStore'
import { Button, IconButton } from '@/components/ui'
import { QuickActionModal } from '@/components/QuickActionModal'
import { LeadConversionModal } from '@/components/LeadConversionModal'
import { GlobalSearch } from '@/components/GlobalSearch'
import { daysFromToday, supplierOutstanding } from '@/lib/business'

const primaryQuickActions = [
  { type: 'lead' as const, label: 'Add lead', icon: UserPlus },
  { type: 'customer' as const, label: 'Add customer', icon: Users },
  { type: 'booking' as const, label: 'Create booking', icon: CalendarCheck },
  { type: 'payment' as const, label: 'Record payment', icon: CreditCard },
]

const groups = [
  { label: '', links: [{ to: '/', label: 'Today', icon: LayoutDashboard }] },
  { label: 'Sales', links: [{ to: '/leads', label: 'Leads', icon: BriefcaseBusiness }, { to: '/customers', label: 'Customers', icon: Users }] },
  { label: 'Trips', links: [{ to: '/bookings', label: 'Bookings', icon: BookOpen }, { to: '/travellers', label: 'Travellers', icon: CalendarCheck }] },
  { label: 'Catalogue', links: [{ to: '/packages', label: 'Packages', icon: Package }, { to: '/products', label: 'Products', icon: Boxes }] },
  { label: 'Finance', links: [{ to: '/payments', label: 'Payments', icon: CircleDollarSign }, { to: '/suppliers', label: 'Suppliers', icon: WalletCards }] },
  { label: '', links: [{ to: '/notes', label: 'Notes', icon: StickyNote }, { to: '/settings', label: 'Settings', icon: Settings }] },
]

export function AppLayout() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [quickActionsOpen, setQuickActionsOpen] = useState(false)
  const [accountEmail, setAccountEmail] = useState('')
  const [accountName, setAccountName] = useState('')
  const [isOnline, setIsOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine)
  const notificationRef = useRef<HTMLDivElement>(null)
  const accountRef = useRef<HTMLDivElement>(null)
  const quickActionsRef = useRef<HTMLDivElement>(null)
  const mobileQuickActionsRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const { mode, saveNotice, saveError, retrySave, dismissSaveNotice, undoAvailable, undoDelete, leads, customers, bookings, travellers, supplierCosts, setAction, setEditing, conversionLeadId } = useAppStore()

  useEffect(() => {
    let active = true
    if (mode === 'demo') { setAccountName('Guest user'); setAccountEmail('Demo access'); return () => { active = false } }
    supabase?.auth.getUser().then(({ data }) => {
      if (!active || !data.user) return
      const user = data.user
      const email = user.email || ''
      const metadataName = user.user_metadata?.full_name || user.user_metadata?.name || ''
      const fallbackName = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (letter: string) => letter.toUpperCase())
      setAccountEmail(email)
      setAccountName(metadataName || fallbackName || 'RouteHQ user')
    })
    return () => { active = false }
  }, [mode])

  useEffect(() => {
    let active = true
    let probeTimer: number | undefined
    const probeServer = async () => {
      if (!navigator.onLine || !supabase) { if (active) setIsOnline(false); return }
      try {
        const { error } = await supabase.from('leads').select('id', { head: true, count: 'exact' }).limit(1)
        if (active) setIsOnline(!error)
      } catch {
        if (active) setIsOnline(false)
      }
    }
    const updateConnection = () => { if (!navigator.onLine) setIsOnline(false); else void probeServer() }
    void probeServer()
    probeTimer = window.setInterval(() => { void probeServer() }, 30000)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      active = false
      if (probeTimer) window.clearInterval(probeTimer)
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [])

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      const target = event.target as Node
      if (!notificationRef.current?.contains(target)) setNotificationsOpen(false)
      if (!accountRef.current?.contains(target)) setAccountOpen(false)
      if (!quickActionsRef.current?.contains(target) && !mobileQuickActionsRef.current?.contains(target)) setQuickActionsOpen(false)
    }
    const closeOnScroll = (event: Event) => {
      const target = event.target
      if (target instanceof Node && notificationRef.current?.contains(target)) return
      setNotificationsOpen(false)
      setAccountOpen(false)
      setQuickActionsOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    document.addEventListener('scroll', closeOnScroll, true)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick)
      document.removeEventListener('scroll', closeOnScroll, true)
    }
  }, [])
  useEffect(() => {
    const closeOverlays = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false)
        setAccountOpen(false)
        setQuickActionsOpen(false)
        setMenuOpen(false)
      }
    }
    window.addEventListener('keydown', closeOverlays)
    return () => window.removeEventListener('keydown', closeOverlays)
  }, [])


  const alerts = useMemo(() => {
    const followUps = leads.filter((item) => item.followUp && daysFromToday(item.followUp) <= 1 && !['Converted', 'Lost', 'Not Interested'].includes(item.status))
    const departures = bookings.filter((item) => daysFromToday(item.departureDate) >= 0 && daysFromToday(item.departureDate) <= 7 && !['Cancelled', 'Completed'].includes(item.status))
    const overdueCosts = supplierCosts.filter((item) => supplierOutstanding(item) > 0 && (item.status === 'Overdue' || daysFromToday(item.dueDate) < 0))
    return [
      ...followUps.map((item) => ({ title: item.name, detail: `${daysFromToday(item.followUp!) < 0 ? 'Overdue follow-up' : 'Follow-up due today'} · ${item.phone}`, path: '/leads', action: () => { setEditing({ type: 'lead', id: item.id }); setAction('lead') }, actionLabel: 'Reschedule follow-up' })),
      ...departures.map((item) => ({ title: item.reference, detail: `Departure ${item.departureDate} · Review travel readiness`, path: '/bookings', action: () => { setEditing({ type: 'booking', id: item.id }); setAction('booking') }, actionLabel: 'Review booking' })),
      ...overdueCosts.map((item) => ({ title: item.supplier, detail: `Overdue supplier balance · ${item.category}`, path: '/suppliers', action: () => { setEditing({ type: 'supplier-cost', id: item.id }); setAction('supplier-cost') }, actionLabel: 'Review supplier cost' })),
    ].slice(0, 8)
  }, [leads, bookings, supplierCosts])



  return <div className="app-shell">
    <a className="skip-link" href="#main-content">Skip to main content</a>
    {(saveNotice || undoAvailable) && <div className={`save-toast ${saveError && saveNotice?.includes('Could not') ? 'save-toast-error save-toast-expanded' : ''}`} role={saveError && saveNotice?.includes('Could not') ? 'alert' : 'status'} aria-live="polite">{saveNotice?.includes('Updating') || saveNotice?.includes('Saving') ? <LoaderCircle size={16} className="toast-spinner" /> : saveError && saveNotice?.includes('Could not') ? <X size={16} /> : <CheckCircle2 size={16} />}<div className="save-toast-copy"><strong>{undoAvailable ? 'Records removed' : saveError && saveNotice?.includes('Could not') ? 'Save failed' : saveNotice}</strong>{saveError && saveNotice?.includes('Could not') && <span>Your changes are still here. Retry saving or dismiss this message and continue working.</span>}</div>{undoAvailable && <button type="button" className="save-toast-undo" onClick={undoDelete}>Undo</button>}{saveError && saveNotice?.includes('Could not') && <div className="save-toast-actions"><button type="button" onClick={retrySave}>Retry</button><button type="button" className="save-toast-dismiss" aria-label="Dismiss save notification" onClick={dismissSaveNotice}><X size={14}/></button></div>}</div>}
    <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
      <div className="brand"><img className="brand-logo" src={`${import.meta.env.BASE_URL}brand/routehq-logo.svg`} alt="RouteHQ" /><div className="brand-name"><strong>RouteHQ</strong><span>Travel operations</span></div><IconButton label="Close navigation" className="mobile-close" onClick={() => setMenuOpen(false)}><X size={18} /></IconButton></div>
      <nav>{groups.map((group) => <div className="nav-group" key={group.label}><p>{group.label}</p>{group.links.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} viewTransition prefetch="intent" onClick={() => setMenuOpen(false)} title={label} aria-label={label} className={({ isActive }) => isActive ? 'active' : ''}><Icon size={18} /><span>{label}</span></NavLink>)}</div>)}</nav>
      <div className={`sidebar-foot ${mode === 'live' ? (isOnline ? 'mode-live' : 'mode-offline') : 'mode-demo'}`}><span className="status-dot" /> <div><strong>{mode === 'live' ? (isOnline ? 'Live' : navigator.onLine ? 'Connection issue' : 'Offline') : 'Demo Mode'}</strong><span>{mode === 'live' ? (isOnline ? 'Connected to server' : navigator.onLine ? 'Server unavailable' : 'No internet connection') : 'Session-only sample records'}</span></div></div>
    </aside>
    {menuOpen && <div className="mobile-overlay" onClick={() => setMenuOpen(false)} />}
    <div className="main-column">
      <header className="topbar">
        <IconButton label="Open navigation" className="menu-button" onClick={() => setMenuOpen(true)}><Menu size={20} /></IconButton>
        <GlobalSearch />
        <div className="top-actions">
          <div className="popover-wrap" ref={notificationRef}><IconButton label={alerts.length ? `View ${alerts.length} notifications` : 'No current notifications'} aria-expanded={notificationsOpen} onClick={() => { setNotificationsOpen((open) => !open); setAccountOpen(false) }}><Bell size={19} />{alerts.length > 0 && <span className="notification-dot" />}</IconButton>{notificationsOpen && <div className="notifications"><div><strong>Current alerts</strong><span>{alerts.length} items · Based on current records</span></div>{alerts.length ? alerts.map((alert, index) => <button key={`${alert.path}-${index}`} onClick={() => { navigate(alert.path); alert.action?.(); setNotificationsOpen(false) }}><strong>{alert.title}</strong><span>{alert.detail}</span>{alert.actionLabel && <small>{alert.actionLabel} <ArrowUpRight size={12}/></small>}</button>) : <p className="notification-empty">Nothing needs attention right now.</p>}</div>}</div>
          <div className="quick-action-wrap" ref={quickActionsRef}><Button className="quick-button" aria-expanded={quickActionsOpen} onClick={() => { setQuickActionsOpen((open) => !open); setNotificationsOpen(false); setAccountOpen(false) }}><Plus size={17} /> Quick action <ChevronDown size={15} /></Button>{quickActionsOpen && <div className="quick-action-menu" role="menu" aria-label="Quick actions">{primaryQuickActions.map(({ type, label, icon: Icon }) => <button key={type} type="button" role="menuitem" onClick={() => { setAction(type); setQuickActionsOpen(false) }}><Icon size={17} /><span>{label}</span></button>)}</div>}</div>
          <div className="account-wrap" ref={accountRef}>
            <button className="account-trigger" type="button" aria-label="Open account centre" aria-expanded={accountOpen} onClick={() => { setAccountOpen((open) => !open); setNotificationsOpen(false) }}>
              {(accountName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('') || accountEmail.slice(0, 2) || 'DU').toUpperCase()}
            </button>
            {accountOpen && <section className="account-popover" aria-label="Account centre">
              <div className="account-identity"><div className="account-avatar">{(accountName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('') || 'DU').toUpperCase()}</div><div><strong>{accountName || 'RouteHQ user'}</strong><span>{accountEmail}</span></div></div>
              <div className="account-detail"><span>Workspace</span><strong>RouteHQ workspace</strong></div>
              <div className="account-detail"><span>Access</span><strong>{mode === 'live' ? 'Authorised account' : 'Guest demonstration'}</strong></div>
              {mode === 'live' ? <div className="account-security"><ShieldCheck size={16} /><div><strong>Two-step verification</strong><span>Authenticator app enabled</span></div></div> : <div className="account-security account-demo-note"><ShieldCheck size={16} /><div><strong>Demo environment</strong><span>Changes are not saved to the agency database</span></div></div>}
              <button className="account-logout" type="button" onClick={() => { setAccountOpen(false); if (mode === 'live') void supabase?.auth.signOut(); else window.location.reload() }}><LogOut size={16} /> {mode === 'live' ? 'Sign out' : 'Exit demo'}</button>
            </section>}
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1}><Outlet /></main>
    </div>
    <nav className="mobile-bottom-nav" aria-label="Primary navigation">
      <NavLink to="/" end aria-label="Today" title="Today" onClick={() => setQuickActionsOpen(false)}><LayoutDashboard size={19}/><span>Today</span></NavLink>
      <NavLink to="/bookings" aria-label="Bookings" title="Bookings" onClick={() => setQuickActionsOpen(false)}><BookOpen size={19}/><span>Bookings</span></NavLink>
      <button className="mobile-nav-create" type="button" aria-label={quickActionsOpen ? "Close quick actions" : "Create new"} aria-expanded={quickActionsOpen} onClick={() => setQuickActionsOpen((open) => !open)}><Plus size={23}/></button>
      <NavLink to="/payments" aria-label="Payments" title="Payments" onClick={() => setQuickActionsOpen(false)}><CircleDollarSign size={19}/><span>Payments</span></NavLink>
      <button type="button" aria-label="More navigation" title="More" onClick={() => { setMenuOpen(true); setQuickActionsOpen(false) }}><MoreHorizontal size={20}/><span>More</span></button>
    </nav>
    <div className={`mobile-quick-actions ${quickActionsOpen ? 'is-open' : ''}`} ref={mobileQuickActionsRef}>
      <div className="mobile-quick-menu" aria-hidden={!quickActionsOpen}>{primaryQuickActions.map(({ type, label, icon: Icon }, index) => <button className={`mobile-quick-option mobile-quick-option-${index + 1}`} key={type} type="button" tabIndex={quickActionsOpen ? 0 : -1} onClick={() => { setAction(type); setQuickActionsOpen(false) }}><Icon size={17} /><span>{label}</span></button>)}</div>
    </div>
    <QuickActionModal />
    <LeadConversionModal key={conversionLeadId || 'closed'} />
  </div>
}
