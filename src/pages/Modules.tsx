import { ImportRecords } from '@/components/ImportRecords'
import { createPortal } from 'react-dom'
import { createContext, useContext, useEffect, useMemo, useState, useRef } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { CalendarDays, Clock3, Download, ExternalLink, Eye, FileText, FileUp, Filter, Grid2X2, Info, List, LoaderCircle, MapPin, Moon, MoreHorizontal, Pencil, Plus, RotateCcw, Search, Sun, Trash2, Upload, UserRoundCheck, Users, X } from 'lucide-react'
import { Badge, Button, EmptyState, Input, Modal, PageHeader, Select, TableShell } from '@/components/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { QuickActionModal } from '@/components/QuickActionModal'
import { RecordDetailsPanel } from '@/components/RecordDetailsPanel'
import { bookingBalance, confirmedPaid, money, shortDate, supplierOutstanding, travellerCount, todayDate } from '@/lib/business'
import { supabase } from '@/lib/supabase'
import type { Booking, QuickActionType } from '@/types'
import { useTheme } from '@/theme/ThemeProvider'

type DeletableRecordType = 'lead' | 'customer' | 'package' | 'booking' | 'traveller' | 'supplier-cost' | 'document'
type SelectableRecord = { id: string }
type SelectionContextValue = { ids: string[]; selected: string[]; toggle: (id: string) => void; toggleAll: () => void }
const SelectionContext = createContext<SelectionContextValue | null>(null)

function RecordCheckbox({ id }: { id: string }) {
  const selection = useContext(SelectionContext)
  if (!selection) return null
  return <input aria-label={`Select record ${id}`} type="checkbox" checked={selection.selected.includes(id)} onChange={() => selection.toggle(id)} />
}

function IdentityCell({ name, email, secondary }: { name: string; email?: string; secondary?: string }) {
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?'
  return <div className="record-identity"><span className="record-avatar" aria-hidden="true">{initials}</span><span className="record-identity-copy"><strong>{name}</strong><span>{email || secondary || 'No additional contact information'}</span></span></div>
}

type RowAction = { label: string; onClick: () => void; danger?: boolean; icon?: React.ComponentType<{ size?: number; className?: string }> }
function ViewRecordButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="row-action-view" aria-label={label} title={label} onClick={onClick}><Eye size={16}/></button>
}
function RowActions({ primary, actions }: { primary: React.ReactNode; actions: RowAction[] }) {
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState({top: 0, left: 0})
  const menuRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect()
      if (!rect) return
      const width = menuRef.current?.offsetWidth || 210
      const height = menuRef.current?.offsetHeight || actions.length * 36 + 12
      const below = rect.bottom + 6
      const top = below + height <= window.innerHeight - 8 ? below : Math.max(8, rect.top - height - 6)
      setPosition({top, left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8))})
    }
    const outside = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node) && !triggerRef.current?.contains(event.target as Node)) setOpen(false) }
    const close = () => setOpen(false)
    const scroll = (event: Event) => { if (!menuRef.current?.contains(event.target as Node)) close() }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { close(); triggerRef.current?.focus() } }
    place()
    document.addEventListener('pointerdown', outside)
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    document.addEventListener('routehq-row-menu', close)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', close); document.removeEventListener('routehq-row-menu', close); document.removeEventListener('keydown', escape) }
  }, [open, actions.length])
  return <div className="table-actions row-action-group">{primary}{actions.length > 0 && <div className="row-action-menu-wrap"><button ref={triggerRef} type="button" className="row-action-trigger" aria-label="More row actions" aria-haspopup="menu" aria-expanded={open} onClick={() => { if (!open) document.dispatchEvent(new Event("routehq-row-menu")); setOpen(!open) }}><MoreHorizontal size={16}/></button>{open && createPortal(<div ref={menuRef} className="row-action-menu" role="menu" style={{position:'fixed', top:position.top, left:position.left, right:'auto', bottom:'auto', zIndex:1000, maxHeight:'calc(100vh - 16px)', overflowY:'auto'}}>{actions.map((action) => { const Icon = action.icon || (action.label.startsWith('Convert') ? UserRoundCheck : action.label.startsWith('Edit') ? Pencil : action.label.startsWith('Delete') ? Trash2 : action.label.startsWith('Generate document') ? FileText : action.label.startsWith('Reverse') ? RotateCcw : action.label.startsWith('Export') ? Download : null); return <button key={action.label} type="button" role="menuitem" className={action.danger ? 'row-action-danger' : ''} onClick={() => { setOpen(false); action.onClick() }}>{Icon && <Icon size={15} strokeWidth={1.8} aria-hidden="true"/>}{action.label}</button> })}</div>, document.body)}</div>}</div>
}
function confirmRecordDelete(type: DeletableRecordType, id: string, label: string, remove: (type: DeletableRecordType, ids: string[]) => Promise<void>) {
  if (!window.confirm(`Delete ${label}? This record will be removed from this agency after the undo period.`)) return
  void remove(type, [id]).catch((error) => window.alert(error instanceof Error ? error.message : 'The record could not be deleted.'))
}
function shiftDate(dateValue: string, days: number) {
  const [year, month, day] = dateValue.split('-').map(Number)
  const date = new Date(year, month - 1, day, 12)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function safeDateTime(value: string | null | undefined) {
  if (typeof value !== 'string' || !value.trim()) return 'Date unavailable'
  const parsed = new Date(value)
  if (!Number.isFinite(parsed.getTime())) return 'Date unavailable'
  return parsed.toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' })
}

function FollowUpScheduler({ leadId, followUp, onSchedule, compact = false }: { leadId: string; followUp?: string; onSchedule: (leadId: string, date: string) => void; compact?: boolean }) {
  const [open, setOpen] = useState(false)
  const [customDate, setCustomDate] = useState('')
  const today = todayDate()
  const tomorrow = shiftDate(today, 1)
  let nextWorkingDay = tomorrow
  while ([0, 6].includes(new Date(`${nextWorkingDay}T12:00:00`).getDay())) nextWorkingDay = shiftDate(nextWorkingDay, 1)
  const weekday = new Date(`${today}T12:00:00`).getDay()
  const nextWeek = shiftDate(today, ((8 - weekday) % 7) || 7)
  const save = (date: string) => { onSchedule(leadId, date); setOpen(false); setCustomDate('') }
  return <div className="followup-scheduler">
    <button type="button" className={`followup-scheduler-trigger ${compact ? 'followup-scheduler-trigger-compact' : ''}`} aria-label={compact ? 'Follow-up options' : 'Schedule follow-up'} aria-expanded={open} onClick={() => setOpen(value => !value)}>{compact ? <CalendarDays size={16}/> : <><CalendarDays size={14}/><span>{followUp ? shortDate(followUp) : 'Schedule follow-up'}</span><MoreHorizontal size={14}/></>}</button>
    {open && <div className="followup-scheduler-menu" role="menu">
      <button type="button" role="menuitem" onClick={() => save(tomorrow)}>Schedule for Tomorrow</button>
      <button type="button" role="menuitem" onClick={() => save(nextWorkingDay)}>Reschedule to the Next Working Day</button>
      <button type="button" role="menuitem" onClick={() => save(nextWeek)}>Schedule for Next Week</button>
      <div className="followup-custom-date"><label>Choose Custom Date</label><input type="date" min={today} value={customDate} onChange={event => setCustomDate(event.target.value)}/><button type="button" disabled={!customDate || customDate < today} onClick={() => save(customDate)}>Save date</button></div>
    </div>}
  </div>
}

function FollowUpCell({ leadId, followUp, onSchedule }: { leadId: string; followUp?: string; onSchedule: (leadId: string, date: string) => void }) {
  const overdue = Boolean(followUp && followUp < todayDate())
  return <div className="followup-cell">
    <div className="followup-cell-top">
      {followUp ? <span className="followup-date-chip"><CalendarDays size={13}/>{shortDate(followUp)}</span> : <span className="followup-date-empty">Not scheduled</span>}
      <FollowUpScheduler leadId={leadId} followUp={followUp} onSchedule={onSchedule} compact/>
    </div>
    {followUp && <span className={overdue ? 'followup-status is-overdue' : 'followup-status'}>{overdue ? 'Overdue' : 'Next follow-up'}</span>}
  </div>
}

function SelectAllCheckbox() {
  const selection = useContext(SelectionContext)
  if (!selection || !selection.ids.length) return null
  return <input aria-label="Select all matching records" type="checkbox" checked={selection.ids.every((id) => selection.selected.includes(id))} ref={(element) => { if (element) element.indeterminate = selection.selected.length > 0 && !selection.ids.every((id) => selection.selected.includes(id)) }} onChange={selection.toggleAll} />
}

function exportRecords<T extends SelectableRecord>(records: T[], filename: string) {
  if (!records.length) return
  const columns = Array.from(new Set(records.flatMap((record) => Object.keys(record as Record<string, unknown>).filter((key) => key !== 'id'))))
  const quote = (value: unknown) => {
    const raw = String(value ?? '')
    // Neutralize spreadsheet formulas before users open exported records.
    const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(raw) ? "'" + raw : raw
    return `"${safe.replace(/"/g, '""')}"`
  }
  const csv = [columns.map(quote).join(','), ...records.map((record) => columns.map((key) => quote((record as Record<string, unknown>)[key])).join(','))].join('\r\n')
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url)
}

function exportVisibleTable() {
  const table = document.querySelector('.page table')
  if (!table) return
  const csv = Array.from(table.querySelectorAll('tr')).map((row) =>
    Array.from(row.querySelectorAll('th, td')).map((cell) => {
      const value = (cell.textContent || '').replace(/\s+/g, ' ').trim()
      const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? "'" + value : value
      return '"' + safe.replace(/"/g, '""') + '"'
    }).join(',')
  ).join('\r\n')
  const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'routehq-records.csv'
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function Toolbar({ query, setQuery, filter, setFilter, options, onExport, onImport, selectionActions }: { query: string; setQuery: (value: string) => void; filter: string; setFilter: (value: string) => void; options: string[]; onExport: () => void; onImport?: () => void; selectionActions?: React.ReactNode }) {
  return <><div className="toolbar"><div className="table-search"><Search size={17} /><Input aria-label="Search records" placeholder="Search records…" value={query} onChange={(event) => setQuery(event.target.value)} /></div><div className="filter-select"><Filter size={16} /><Select aria-label="Filter records" value={filter} onChange={(event) => setFilter(event.target.value)}><option value="">All statuses</option>{options.map((option) => <option key={option}>{option}</option>)}</Select></div><Button variant="secondary" onClick={onExport} aria-label="Export CSV"><Download size={16} /> Export</Button>{onImport && <Button variant="secondary" onClick={onImport} aria-label="Import spreadsheet"><Upload size={16}/> Import</Button>}</div>{selectionActions}</>
}

function Module({ title, description, actionLabel, actionType, secondaryAction, children, detailsPanel, options = [], query, setQuery, filter, setFilter, recordType, importKinds, records = [] }: { title: string; description: string; actionLabel: string; actionType?: QuickActionType; secondaryAction?: React.ReactNode; children: React.ReactNode; detailsPanel?: React.ReactNode; options?: string[]; query: string; setQuery: (v: string) => void; filter: string; setFilter: (v: string) => void; recordType?: DeletableRecordType; importKinds?: ('booking'|'payment'|'supplier-cost'|'supplier-payment'|'product')[]; records?: SelectableRecord[] }) {
  const { mode, setAction, deleteRecords } = useAppStore()
  const initialKind = recordType && ['lead','customer','package'].includes(recordType) ? recordType as 'lead'|'customer'|'package' : importKinds?.[0] || 'booking'
  const [importOpen,setImportOpen] = useState(() => new URLSearchParams(window.location.search).get('import') === '1')
  const [selectedImportKind,setSelectedImportKind] = useState<'lead'|'customer'|'package'|'booking'|'payment'|'supplier-cost'|'supplier-payment'|'product'>(initialKind)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const ids = records.map((record) => record.id)
  const selectedRecords = records.filter((record) => selectedIds.includes(record.id))
  const activeSelectedIds = selectedRecords.map((record) => record.id)
  const selection: SelectionContextValue = { ids, selected: selectedIds, toggle: (id) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]), toggleAll: () => setSelectedIds((current) => ids.every((id) => current.includes(id)) ? current.filter((id) => !ids.includes(id)) : Array.from(new Set([...current, ...ids]))) }
  const removeSelected = async () => {
    if (!recordType || !activeSelectedIds.length) return
    try { await deleteRecords(recordType, activeSelectedIds); setSelectedIds((current) => current.filter((id) => !activeSelectedIds.includes(id))) }
    catch (error) { window.alert(error instanceof Error ? error.message : 'The selected records could not be deleted.') }
  }
  const selectionActions = recordType && activeSelectedIds.length ? <div className="toolbar selection-toolbar"><span>{activeSelectedIds.length} selected</span><Button variant="secondary" disabled={!activeSelectedIds.length} onClick={() => exportRecords(selectedRecords, `routehq-selected-${recordType}.csv`)}><Download size={15} /> Export selected</Button><Button variant="danger" disabled={!activeSelectedIds.length} onClick={() => void removeSelected()}><Trash2 size={15} /> Delete selected</Button></div> : null
  const supportedKinds = [...(recordType && ['lead','customer','package'].includes(recordType) ? [recordType as 'lead'|'customer'|'package'] : []), ...(importKinds || [])]
  const importLabel = (kind: string) => kind==='supplier-cost'?'Import costs':kind==='supplier-payment'?'Import supplier payments':kind==='payment'?'Import payments':kind==='booking'?'Import bookings':kind==='package'?'Import packages':kind==='customer'?'Import customers':kind==='lead'?'Import leads':kind==='product'?'Import products':'Import'
  const importActions = supportedKinds.length>1 ? supportedKinds.map(kind=><Button key={kind} variant="secondary" onClick={()=>{setSelectedImportKind(kind);setImportOpen(true)}}><Upload size={15}/>{importLabel(kind)}</Button>) : supportedKinds.length===1 ? <Button variant="secondary" onClick={()=>{setSelectedImportKind(supportedKinds[0]);setImportOpen(true)}}><Upload size={15}/>{importLabel(supportedKinds[0])}</Button> : null
  return <div className="page"><PageHeader title={title} description={description} action={<div className="page-header-actions">{secondaryAction}{importActions}{actionLabel ? <Button onClick={() => actionType && setAction(actionType)} disabled={!actionType}><Plus size={17} /> {actionLabel}</Button> : null}</div>} /><Toolbar query={query} setQuery={setQuery} filter={filter} setFilter={setFilter} options={options} onExport={() => recordType ? exportRecords(records, `routehq-${recordType}.csv`) : exportVisibleTable()} selectionActions={selectionActions} /><SelectionContext.Provider value={selection}><div className={`module-workspace ${detailsPanel ? 'module-workspace-open' : ''}`}><div className="module-table-area">{children}<div className="table-footer"><span>{mode === 'demo' ? 'Showing sample records' : 'Showing agency records'}</span><span>{mode === 'demo' ? 'Changes are session-only' : 'Live database records'}</span></div></div>{detailsPanel}</div></SelectionContext.Provider>{importOpen && <ImportRecords kind={selectedImportKind} onClose={() => setImportOpen(false)}/>}</div>
}

const useFilter = () => {
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('search') || '')
  const [filter, setFilter] = useState('')
  return { query, setQuery, filter, setFilter }
}

type LeadFollowUpNote = { id: string; lead_id: string; activity_type: string; note: string; occurred_at: string; is_demo?: boolean }

function LeadFollowUpNotes({ leadId, mode, open, onToggle, notes, onAdd, onEdit }: { leadId: string; mode: 'live' | 'demo'; open: boolean; onToggle: () => void; notes: LeadFollowUpNote[]; onAdd: (leadId: string, note: string) => Promise<void>; onEdit: (id: string, note: string) => Promise<void> }) {
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState('')
  const leadNotes = notes.filter((item) => item.lead_id === leadId).sort((a, b) => b.occurred_at.localeCompare(a.occurred_at))
  const submit = async () => {
    if (!draft.trim() || saving) return
    setSaving(true)
    try {
      if (editingId) await onEdit(editingId, draft.trim())
      else await onAdd(leadId, draft.trim())
      setDraft(''); setEditingId(null); onToggle(); setActionError('')
    } catch (error) { setActionError(error instanceof Error ? error.message : 'Could not save this follow-up note.') }
    finally { setSaving(false) }
  }
  return <div className="lead-followup-cell">
    <button className="lead-followup-trigger" aria-expanded={open} onClick={() => { onToggle(); setEditingId(null); setDraft(''); setActionError('') }}>
      <span>{leadNotes.length ? `${leadNotes.length} ${leadNotes.length === 1 ? 'note' : 'notes'}` : 'No notes yet'}</span>
      <strong>{open ? 'Close' : leadNotes.length ? 'View / add' : '+ Add note'}</strong>
    </button>
    {open && <div className="lead-followup-panel">{actionError && <p className="lead-followup-error" role="alert">{actionError}</p>}
      {leadNotes.map((item) => <div className="lead-followup-item" key={item.id}>
        <div className="lead-followup-item-meta"><time>{safeDateTime(item.occurred_at)}</time><button onClick={() => { setEditingId(item.id); setDraft(item.note) }}>Edit</button></div>
        {editingId === item.id ? <div className="lead-followup-editor"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={4000} aria-label="Edit follow-up note" /><div><button disabled={saving || !draft.trim()} onClick={() => void submit()}>{saving ? 'Saving…' : 'Save note'}</button><button onClick={() => { setEditingId(null); setDraft('') }}>Cancel</button></div></div> : <p>{item.note}</p>}
      </div>)}
      {!editingId && <div className="lead-followup-editor"><textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={3} maxLength={4000} placeholder="What happened, what did the customer say, and what is the next step?" aria-label="New follow-up note" /><div><button disabled={saving || !draft.trim()} onClick={() => void submit()}>{saving ? 'Saving…' : 'Save follow-up note'}</button></div></div>}
    </div>}
  </div>
}

export function LeadsPage() {
  const navigate = useNavigate()
  const controls = useFilter()
  const { mode, leads, customers, setAction, setEditing, setInlineEditOpen, convertLead, deleteRecords, updateLeadFollowUp } = useAppStore()
  const [followUpNotes, setFollowUpNotes] = useState<LeadFollowUpNote[]>([])
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const selectedLead = leads.find((item) => item.id === selectedLeadId)
  const [openLeadNoteId, setOpenLeadNoteId] = useState<string | null>(null)
  const [notesError, setNotesError] = useState('')
  useEffect(() => {
    let active = true
    if (mode === 'demo') { setFollowUpNotes([]); return () => { active = false } }
    if (!supabase) { setNotesError('Follow-up notes are unavailable because the database is not configured.'); return () => { active = false } }
    const loadActivities = async () => {
      try {
        const { data: context, error: contextError } = await supabase!.rpc('get_my_agency_context')
        if (contextError) throw contextError
        const agency = Array.isArray(context) ? context[0] : context
        if (!agency?.agency_id) throw new Error('This account is not linked to an active agency workspace.')
        const { data, error } = await supabase!.from('lead_activities')
          .select('id, lead_id, activity_type, note:body, occurred_at')
          .eq('agency_id', agency.agency_id)
          .order('occurred_at', { ascending: false })
        if (error) throw error
        if (active) { setFollowUpNotes((data || []) as LeadFollowUpNote[]); setNotesError('') }
      } catch (error) {
        if (active) setNotesError(error instanceof Error ? error.message : 'Could not load follow-up notes.')
      }
    }
    void loadActivities()
    return () => { active = false }
  }, [mode])
  const addFollowUpNote = async (leadId: string, note: string) => {
    if (mode === 'demo') { setFollowUpNotes((items) => [{ id: crypto.randomUUID(), lead_id: leadId, activity_type: 'Follow-up', note, occurred_at: new Date().toISOString(), is_demo: true }, ...items]); return }
    if (!supabase) throw new Error('Database connection is unavailable.')
    const { data: context, error: contextError } = await supabase.rpc('get_my_agency_context')
    if (contextError) throw contextError
    const agency = Array.isArray(context) ? context[0] : context
    if (!agency?.agency_id) throw new Error('This account is not linked to an active agency workspace.')
    const { data, error } = await supabase.from('lead_activities')
      .insert({ agency_id: agency.agency_id, lead_id: leadId, activity_type: 'Follow-up', body: note })
      .select('id, lead_id, activity_type, note:body, occurred_at').single()
    if (error) { setNotesError(error.message); throw error }
    setFollowUpNotes((items) => [data as LeadFollowUpNote, ...items]); setNotesError('')
  }
  const editFollowUpNote = async (id: string, note: string) => {
    if (mode === 'demo') { setFollowUpNotes((items) => items.map((item) => item.id === id ? { ...item, note } : item)); return }
    if (!supabase) throw new Error('Database connection is unavailable.')
    const { data: context, error: contextError } = await supabase.rpc('get_my_agency_context')
    if (contextError) throw contextError
    const agency = Array.isArray(context) ? context[0] : context
    if (!agency?.agency_id) throw new Error('This account is not linked to an active agency workspace.')
    const { data, error } = await supabase.from('lead_activities')
      .update({ body: note }).eq('id', id).eq('agency_id', agency.agency_id)
      .select('id, lead_id, activity_type, note:body, occurred_at').single()
    if (error) { setNotesError(error.message); throw error }
    setFollowUpNotes((items) => items.map((item) => item.id === id ? data as LeadFollowUpNote : item)); setNotesError('')
  }
  const rows = leads.filter((item) => (!controls.filter || item.status === controls.filter) && `${item.reference} ${item.name} ${item.phone} ${item.email ?? ''} ${item.source} ${item.preferredDepartureDate ?? ''} ${item.departureLocation ?? ''} ${item.state ?? ''} ${item.travelTiming ?? ''} ${item.paymentPlan ?? ''} ${item.notes ?? ''}`.toLowerCase().includes(controls.query.toLowerCase())).sort((a, b) => (a.status === 'Lost' ? 2 : a.status === 'Nurture' ? 1 : 0) - (b.status === 'Lost' ? 2 : b.status === 'Nurture' ? 1 : 0))
  return <Module title="Leads" description="Manage enquiries, follow-ups and conversion into customers." actionLabel="Add lead" actionType="lead" recordType="lead" records={rows} options={['New', 'Contacted', 'Follow-up Required', 'Interested', 'Nurture', 'Not Interested', 'Converted', 'Lost']} {...controls} detailsPanel={selectedLead ? <RecordDetailsPanel type="lead" id={selectedLead.id} title={selectedLead.name} subtitle={selectedLead.reference} sections={[
    { title: 'Contact information', items: [{ label: 'Phone', value: selectedLead.phone }, { label: 'Email', value: selectedLead.email }, { label: 'Source', value: selectedLead.source }, { label: 'Campaign', value: selectedLead.campaign }] },
    { title: 'Enquiry details', items: [{ label: 'Service', value: selectedLead.service }, { label: 'Travel period', value: selectedLead.travelPeriod }, { label: 'Preferred departure', value: selectedLead.preferredDepartureDate ? shortDate(selectedLead.preferredDepartureDate) : undefined }, { label: 'Departure from', value: selectedLead.departureLocation }, { label: 'State', value: selectedLead.state }, { label: 'Travel timing', value: selectedLead.travelTiming }, { label: 'Payment preference', value: selectedLead.paymentPlan }, { label: 'Travellers', value: selectedLead.groupSize }] },
    { title: 'Follow-up', items: [{ label: 'Status', value: <Badge>{selectedLead.status}</Badge> }, { label: 'Next follow-up', value: selectedLead.followUp ? shortDate(selectedLead.followUp) : 'Not scheduled' }, { label: 'Received', value: shortDate(selectedLead.receivedAt) }], content: <div className="record-alert-actions"><span>{selectedLead.followUp && selectedLead.followUp < todayDate() ? 'This follow-up is overdue.' : selectedLead.followUp ? 'Keep the next contact date up to date.' : 'No follow-up is scheduled for this lead.'}</span><FollowUpScheduler leadId={selectedLead.id} followUp={selectedLead.followUp} onSchedule={updateLeadFollowUp}/></div> },
    { title: 'Notes', content: <div className="record-notes">{selectedLead.notes || 'No enquiry notes recorded.'}</div> },
    { title: `Follow-up history · ${followUpNotes.filter((item) => item.lead_id === selectedLead.id).length}`, content: <LeadFollowUpNotes leadId={selectedLead.id} mode={mode} open={true} onToggle={() => undefined} notes={followUpNotes} onAdd={addFollowUpNote} onEdit={editFollowUpNote} /> },
  ]} onClose={() => setSelectedLeadId(null)} /> : null}>
    {notesError && <div className="notes-error" role="alert">{notesError}</div>}
    <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Lead</th><th>Status</th><th>Next follow-up</th><th>Actions</th></tr></thead><tbody>{rows.map((lead) => <tr key={lead.id}><td><RecordCheckbox id={lead.id} /></td><td><IdentityCell name={lead.name} email={lead.phone} secondary={lead.reference}/></td><td><Badge>{lead.status}</Badge></td><td><FollowUpCell leadId={lead.id} followUp={lead.followUp} onSchedule={updateLeadFollowUp}/></td><td><RowActions primary={<ViewRecordButton label={`View ${lead.name}`} onClick={() => setSelectedLeadId(lead.id)}/>} actions={[...(lead.status !== 'Converted' && lead.status !== 'Lost' ? [{ label: 'Convert to customer', icon: UserRoundCheck, onClick: () => convertLead(lead.id) }] : []), { label: 'Generate document', icon: FileText, onClick: () => navigate(`/documents?type=lead&id=${encodeURIComponent(lead.id)}`) }, { label: 'Edit', icon: Pencil, onClick: () => { setSelectedLeadId(lead.id); setEditing({ type: 'lead', id: lead.id }); setAction('lead'); setInlineEditOpen(false) } }, { label: 'Delete', icon: Trash2, danger: true, onClick: () => confirmRecordDelete('lead', lead.id, `lead ${lead.name}`, deleteRecords) }]}/></td></tr>)}</tbody></table>{!rows.length && <EmptyState title="No leads found" text="Adjust the search or filter, or add a new enquiry." />}</TableShell>
  </Module>
}

export function CustomersPage() {
  const navigate = useNavigate()
  const controls = useFilter()
  const { customers, bookings, payments, travellers, setAction, setEditing, setInlineEditOpen, deleteRecords } = useAppStore()
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null)
  const selectedCustomer = customers.find((item) => item.id === selectedCustomerId)
  const customerBookings = bookings.filter((item) => item.customerId === selectedCustomerId)
  const bookingIds = new Set(customerBookings.map((item) => item.id))
  const customerTravellers = travellers.filter((item) => bookingIds.has(item.bookingId))
  const customerPayments = payments.filter((item) => item.customerId === selectedCustomerId)
  const rows = customers.filter((item) => (!controls.filter || (controls.filter === 'Historical' ? item.historical : !item.historical)) && `${item.reference} ${item.name} ${item.phone} ${item.email}`.toLowerCase().includes(controls.query.toLowerCase()))
  return <Module title="Customer records" description="Permanent customer profiles and their complete relationship with this agency." actionLabel="Add customer" actionType="customer" recordType="customer" records={rows} options={['Current', 'Historical']} {...controls} detailsPanel={selectedCustomer ? <RecordDetailsPanel type="customer" id={selectedCustomer.id} title={selectedCustomer.name} subtitle={selectedCustomer.reference} sections={[
    { title: 'Contact information', items: [{ label: 'Phone', value: selectedCustomer.phone }, { label: 'Email', value: selectedCustomer.email }, { label: 'Nationality', value: selectedCustomer.nationality }, { label: 'City', value: selectedCustomer.city }, { label: 'Customer type', value: selectedCustomer.historical ? 'Historical' : 'Current' }] },
    { title: `Bookings · ${customerBookings.length}`, content: customerBookings.length ? <div className="record-related-list">{customerBookings.map((booking) => <div key={booking.id}><strong>{booking.reference}</strong><span>{booking.packageName} · {booking.status}</span><span>{shortDate(booking.departureDate)} to {shortDate(booking.returnDate)}</span><b>Outstanding {money(bookingBalance(booking, payments))}</b></div>)}</div> : <p className="record-empty">No bookings recorded for this customer.</p> },
    { title: `Travellers · ${customerTravellers.length}`, content: customerTravellers.length ? <div className="record-related-list">{customerTravellers.map((traveller) => <div key={traveller.id}><strong>{traveller.name}</strong><span>{traveller.group || 'Individual'} · {traveller.status}</span><span>{traveller.documentsComplete ? 'Documents complete' : 'Documents pending'}</span></div>)}</div> : <p className="record-empty">No travellers recorded for this customer.</p> },
    { title: `Payments · ${customerPayments.length}`, content: customerPayments.length ? <div className="record-related-list">{customerPayments.map((payment) => <div key={payment.id}><strong>{payment.reference}</strong><span>{shortDate(payment.date)} · {payment.purpose}</span><b>{money(payment.amount)} · {payment.status}</b></div>)}</div> : <p className="record-empty">No payments recorded for this customer.</p> },
  ]} onClose={() => setSelectedCustomerId(null)} /> : null}>
    <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Customer</th><th>Type</th><th>Bookings</th><th>Outstanding</th><th>Actions</th></tr></thead><tbody>{rows.map((customer) => {
      const customerBookings = bookings.filter((item) => item.customerId === customer.id)
      return <tr key={customer.id}><td><RecordCheckbox id={customer.id} /></td><td><IdentityCell name={customer.name} email={customer.phone || customer.email} secondary={customer.reference}/></td><td>{customer.historical ? <Badge>Historical</Badge> : 'Current'}</td><td>{customerBookings.length}</td><td><strong>{money(customerBookings.reduce((sum, booking) => sum + bookingBalance(booking, payments), 0))}</strong></td><td><RowActions primary={<ViewRecordButton label={`View ${customer.name}`} onClick={() => setSelectedCustomerId(customer.id)}/>} actions={[{ label: 'Generate document', icon: FileText, onClick: () => navigate(`/documents?type=customer&id=${encodeURIComponent(customer.id)}`) }, { label: 'Edit', icon: Pencil, onClick: () => { setSelectedCustomerId(customer.id); setEditing({ type: 'customer', id: customer.id }); setAction('customer'); setInlineEditOpen(false) } }, { label: 'Delete', icon: Trash2, danger: true, onClick: () => confirmRecordDelete('customer', customer.id, `customer ${customer.name}`, deleteRecords) }]}/></td></tr>
    })}</tbody></table>{!rows.length && <EmptyState title="No customers found" text="Adjust the search or filter, or add a customer." />}</TableShell>
  </Module>
}
export function PackagesPage() {
  const navigate = useNavigate()
  const controls = useFilter()
  const { packages, bookings, setAction, setEditing, setInlineEditOpen, deleteRecords } = useAppStore()
  const [selectedPackageId, setSelectedPackageId] = useState<string | null>(null)
  const [departureFilter, setDepartureFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('All')
  const [sortBy, setSortBy] = useState('soonest')
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(() => {
    try { return localStorage.getItem('routehq-packages-view') === 'list' ? 'list' : 'grid' } catch { return 'grid' }
  })
  useEffect(() => { try { localStorage.setItem('routehq-packages-view', viewMode) } catch { /* Preference storage is optional. */ } }, [viewMode])
  const selectedPackage = packages.find((item) => item.id === selectedPackageId)
  const departureLocations = Array.from(new Set(packages.map((item) => item.departureLocation?.trim()).filter((location): location is string => Boolean(location)))).sort((a, b) => a.localeCompare(b))
  const bookingCount = (packageId: string) => bookings.filter((booking) => booking.packageId === packageId && !['Cancelled', 'Enquiry'].includes(booking.status)).length
  const bookedPlaces = (packageId: string) => bookings.filter((booking) => booking.packageId === packageId && !['Cancelled', 'Enquiry'].includes(booking.status)).reduce((sum, booking) => sum + booking.partySize, 0)
  const rows = packages
    .filter((item) => (!controls.filter || item.status === controls.filter) && (!departureFilter || item.departureLocation === departureFilter) && (categoryFilter === 'All' || item.category.toLowerCase() === categoryFilter.toLowerCase()) && `${item.code} ${item.name} ${item.category} ${item.destination} ${item.departureLocation || ''} ${item.departureDate || ''} ${item.returnDate || ''} ${item.sourceAgent || ''}`.toLowerCase().includes(controls.query.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === 'price-low') return a.price - b.price
      if (sortBy === 'price-high') return b.price - a.price
      if (sortBy === 'most-booked') return bookingCount(b.id) - bookingCount(a.id)
      return (a.departureDate || '9999-12-31').localeCompare(b.departureDate || '9999-12-31')
    })
  const categoryOptions = ['All', 'Umrah', 'Hajj', 'Tours', 'General']
  const openBooking = (item: typeof packages[number]) => setAction('booking', { packageId: item.id, packageName: item.name, agreedPrice: String(item.price) })
  const rowActions = (item: typeof packages[number]) => <RowActions primary={<ViewRecordButton label={`View ${item.name}`} onClick={() => setSelectedPackageId(item.id)}/>} actions={[{ label: 'Generate document', icon: FileText, onClick: () => navigate(`/documents?type=package&id=${encodeURIComponent(item.id)}`) }, { label: 'Edit', onClick: () => { setSelectedPackageId(item.id); setEditing({ type: 'package', id: item.id }); setAction('package'); setInlineEditOpen(false) } }, { label: 'Delete', danger: true, onClick: () => confirmRecordDelete('package', item.id, `package ${item.name}`, deleteRecords) }]}/>
  return <Module title="Packages" description="Your agency's travel catalogue, pricing and departure availability." actionLabel="New package" actionType="package" recordType="package" records={rows} options={['Active', 'Draft', 'Fully Booked', 'Unavailable', 'Archived']} {...controls} detailsPanel={selectedPackage ? <RecordDetailsPanel type="package" id={selectedPackage.id} title={selectedPackage.name} subtitle={selectedPackage.code} sections={[
    { title: 'Package overview', items: [{ label: 'Category', value: selectedPackage.category }, { label: 'Destination', value: selectedPackage.destination }, { label: 'Duration', value: selectedPackage.duration }, { label: 'Status', value: <Badge>{selectedPackage.status}</Badge> }] },
    { title: 'Travel dates', items: [{ label: 'Departure location', value: selectedPackage.departureLocation }, { label: 'Departure date', value: selectedPackage.departureDate ? shortDate(selectedPackage.departureDate) : 'Not set' }, { label: 'Return date', value: selectedPackage.returnDate ? shortDate(selectedPackage.returnDate) : 'Not set' }, { label: 'Source agent', value: selectedPackage.sourceAgent }] },
    { title: 'Pricing and availability', items: [{ label: 'Selling price', value: money(selectedPackage.price), emphasis: true }, { label: 'Estimated cost', value: selectedPackage.estimatedCost == null ? 'Not set' : money(selectedPackage.estimatedCost) }, { label: 'Available places', value: selectedPackage.availability == null ? 'No capacity limit' : selectedPackage.availability }, { label: 'Active bookings', value: bookingCount(selectedPackage.id) }, { label: 'Travellers booked', value: bookedPlaces(selectedPackage.id) }] },
    { title: `Departures · ${(selectedPackage.departures || []).length}`, content: selectedPackage.departures?.length ? <div className="record-related-list">{selectedPackage.departures.map(departure => <div key={departure.id}><strong>{departure.name}</strong><span>{shortDate(departure.departureDate)} to {shortDate(departure.returnDate)} · {departure.departureLocation || 'Location not set'}</span><span>{departure.capacity == null ? 'No separate capacity' : `${departure.capacity} places`} · {departure.price == null ? 'Base package price' : money(departure.price)} · {departure.status || 'Open'}</span></div>)}</div> : <p className="record-empty">No separate departures configured.</p> },
    { title: `Package add-ons · ${(selectedPackage.options || []).length}`, content: selectedPackage.options?.length ? <div className="record-related-list">{selectedPackage.options.map(option => <div key={option.id}><strong>{option.name}</strong><span>{option.description || 'No description'}</span><span>{money(option.price)}{option.required ? ' · Required' : ' · Optional'} · ID: {option.id}</span></div>)}</div> : <p className="record-empty">No package add-ons configured.</p> },
    { title: 'Package notes', content: <div className="record-notes">{selectedPackage.notes || 'No package notes recorded.'}</div> },
    { title: 'Bookings using this package', content: bookings.filter(booking => booking.packageId === selectedPackage.id).length ? <div className="record-related-list">{bookings.filter(booking => booking.packageId === selectedPackage.id).map(booking => <button type="button" className="package-related-booking" key={booking.id} onClick={() => navigate(`/bookings?booking=${encodeURIComponent(booking.id)}`)}><strong>{booking.packageName}</strong><span>{booking.reference} · {booking.status}</span><b>{shortDate(booking.departureDate)}</b></button>)}</div> : <p className="record-empty">No bookings have been made for this package.</p> },
  ]} onClose={() => setSelectedPackageId(null)} /> : null}>
    <div className="package-store-toolbar">
      <div className="package-category-chips" aria-label="Filter packages by category">
        {categoryOptions.map(category => <button type="button" key={category} className={categoryFilter === category ? 'active' : ''} aria-pressed={categoryFilter === category} onClick={() => setCategoryFilter(category)}>{category}</button>)}
      </div>
      <div className="package-store-controls">
        <div className="filter-select"><MapPin size={16}/><Select aria-label="Filter by departure city" value={departureFilter} onChange={event => setDepartureFilter(event.target.value)}><option value="">All departure cities</option>{departureLocations.map(location => <option key={location} value={location}>{location}</option>)}</Select></div>
        <Select aria-label="Sort packages" value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="soonest">Soonest departure</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="most-booked">Most booked</option></Select>
        <div className="package-view-switch" role="group" aria-label="Package display">
          <button type="button" aria-label="Grid view" aria-pressed={viewMode === 'grid'} className={viewMode === 'grid' ? 'active' : ''} onClick={() => setViewMode('grid')}><Grid2X2 size={16}/></button>
          <button type="button" aria-label="List view" aria-pressed={viewMode === 'list'} className={viewMode === 'list' ? 'active' : ''} onClick={() => setViewMode('list')}><List size={16}/></button>
        </div>
      </div>
    </div>
    {!rows.length ? <EmptyState title="No packages found" text="Adjust the search or filters, or create a new travel package."/> : viewMode === 'grid' ? <div className="package-store-grid">
      {rows.map(item => {
        const unavailable = item.status !== 'Active' || (item.availability !== null && item.availability <= 0)
        const booked = bookedPlaces(item.id)
        return <article className={`package-store-card${item.status === 'Draft' || item.status === 'Archived' ? ' is-inactive' : ''}`} key={item.id}>
          <div className={`package-store-cover category-${item.category.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>
            <span className="package-cover-category">{item.category}</span>
            <span className="package-cover-destination">{item.departureLocation || 'Departure city pending'} · {item.duration}</span>
            {item.availability !== null && <span className="package-cover-seats">{item.availability > 0 ? `${item.availability} places left` : 'Sold out'}</span>}
          </div>
          <div className="package-store-body">
            <div className="package-store-heading"><h3>{item.name}</h3><span>{item.code}</span></div>
            <p className="package-store-destination">{item.destination || 'Destination not set'}</p>
            <div className="package-store-meta"><span><CalendarDays size={14}/>{item.departureDate ? (item.returnDate ? `${shortDate(item.departureDate)} to ${shortDate(item.returnDate)}` : shortDate(item.departureDate)) : 'Dates not set'}</span><span><Clock3 size={14}/>{item.duration}</span></div>
            <div className="package-store-stats"><span><Users size={14}/>{bookingCount(item.id)} bookings · {booked} travellers</span><Badge>{item.status}</Badge></div>
            <div className="package-store-price"><span>From</span><strong>{money(item.price)}</strong><small>per person</small></div>
            <div className="package-store-actions"><Button disabled={unavailable} onClick={() => openBooking(item)}>Book now</Button><Button variant="secondary" onClick={() => setSelectedPackageId(item.id)}>Details</Button></div>
            <div className="package-store-more">{rowActions(item)}</div>
          </div>
        </article>
      })}
    </div> : <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Package</th><th>Departure</th><th>Price</th><th>Availability / status</th><th>Actions</th></tr></thead><tbody>{rows.map(item => <tr key={item.id}><td><RecordCheckbox id={item.id}/></td><td><button type="button" className="booking-name-link" onClick={() => setSelectedPackageId(item.id)}><strong>{item.name}</strong><span className="cell-sub">{item.code} · {item.category}</span></button></td><td>{item.departureLocation || 'Not specified'}<span className="cell-sub">{item.departureDate ? (item.returnDate ? `${shortDate(item.departureDate)} to ${shortDate(item.returnDate)}` : shortDate(item.departureDate)) : 'Dates not set'}</span></td><td><strong>{money(item.price)}</strong></td><td>{item.status === 'Fully Booked' || item.status === 'Unavailable' || item.status === 'Archived' ? <Badge>{item.status}</Badge> : <span>{item.availability == null ? 'No capacity limit' : `${item.availability} places`} · {item.status}</span>}</td><td>{rowActions(item)}</td></tr>)}</tbody></table></TableShell>}
    <p className="info-note"><Info size={16}/> Booking prices are saved as snapshots. Changing a package never rewrites an existing booking. Booking and traveller counts exclude cancelled and enquiry records.</p>
  </Module>
}

type BookingProductRow = { id: string; product_id: string | null; product_name: string; category: string; supplier: string | null; quantity: number; unit_price_minor: number; line_total_minor: number }
type CatalogueProduct = { id: string; name: string; category: string; supplier: string | null; price_minor: number; status: string }

function BookingProductsPanel({ bookingId }: { bookingId: string }) {
  const [items, setItems] = useState<BookingProductRow[]>([])
  const [catalogue, setCatalogue] = useState<CatalogueProduct[]>([])
  const [selected, setSelected] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    if (!supabase) throw new Error('Database connection unavailable.')
    const [itemResult, productResult] = await Promise.all([
      supabase.from('booking_products').select('id,product_id,product_name,category,supplier,quantity,unit_price_minor,line_total_minor').eq('booking_id', bookingId).order('created_at'),
      supabase.from('agency_products').select('id,name,category,supplier,price_minor,status').eq('status','Active').order('name'),
    ])
    if (itemResult.error) throw itemResult.error
    if (productResult.error) throw productResult.error
    setItems((itemResult.data || []) as BookingProductRow[])
    setCatalogue((productResult.data || []) as CatalogueProduct[])
  }
  useEffect(() => { let active = true; void load().catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load booking products.') }).finally(() => { if (active) setLoading(false) }); return () => { active = false } }, [bookingId])
  const add = async () => {
    if (!supabase || busy) return
    const product = catalogue.find(p => p.id === selected)
    const count = Number(quantity)
    if (!product || !Number.isInteger(count) || count < 1 || count > 10000) { setError('Choose a product and enter a valid quantity.'); return }
    setBusy(true); setError('')
    try {
      const { data: context, error: contextError } = await supabase.rpc('get_my_agency_context')
      if (contextError) throw contextError
      const agency = Array.isArray(context) ? context[0] : context
      if (!agency?.agency_id) throw new Error('Agency workspace not found.')
      const { error: addError } = await supabase.from('booking_products').insert({ agency_id: agency.agency_id, booking_id: bookingId, product_id: product.id, product_name: product.name, category: product.category, supplier: product.supplier, quantity: count, unit_price_minor: product.price_minor })
      if (addError) throw addError
      await load()
      setSelected(''); setQuantity('1')
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not add product.') } finally { setBusy(false) }
  }
  const remove = async (item: BookingProductRow) => {
    if (!supabase || busy) return
    setBusy(true); setError('')
    try {
      const { error: deleteError } = await supabase.from('booking_products').delete().eq('id', item.id)
      if (deleteError) throw deleteError
      await load()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not remove product.') } finally { setBusy(false) }
  }
  return <section className="booking-products">
    <div className="booking-products-heading"><div><strong>Additional products</strong><span>Attach catalogue items to this booking. Totals update automatically.</span></div><span>{money(items.reduce((sum, item) => sum + item.line_total_minor, 0) / 100)}</span></div>
    {loading ? <p>Loading products…</p> : items.length ? <div className="booking-products-list">{items.map(item => <div className="booking-product-row" key={item.id}><div><strong>{item.product_name}</strong><span>{item.category} · Qty {item.quantity} · {money(item.unit_price_minor / 100)} each</span></div><b>{money(item.line_total_minor / 100)}</b><button type="button" aria-label={'Remove ' + item.product_name} title="Remove product" disabled={busy} onClick={() => void remove(item)}><Trash2 size={15}/></button></div>)}</div> : <p className="booking-products-empty">No additional products attached.</p>}
    {catalogue.length ? <div className="booking-products-add"><Select aria-label="Choose catalogue product" value={selected} onChange={e => setSelected(e.target.value)}><option value="">Choose a product…</option>{catalogue.map(p => <option key={p.id} value={p.id}>{p.name} · {money(p.price_minor / 100)}</option>)}</Select><Input aria-label="Product quantity" type="number" min="1" max="10000" step="1" value={quantity} onChange={e => setQuantity(e.target.value)}/><Button disabled={busy || !selected} onClick={() => void add()}><Plus size={15}/> Add</Button></div> : <p className="booking-products-empty">No active products in your catalogue. Add one in Products first.</p>}
    {error && <p className="booking-products-error" role="alert">{error}</p>}
  </section>
}

export function BookingsPage() {
  const navigate = useNavigate()
  const controls = useFilter()
  const [bookingParams, setBookingParams] = useSearchParams()
  const { bookings, customers, travellers, payments, packages, setAction, setEditing, setInlineEditOpen, deleteRecords, updateRecord } = useAppStore()
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(() => bookingParams.get('booking'))
  useEffect(() => { setSelectedBookingId(bookingParams.get('booking')) }, [bookingParams])
  const openBooking = (id: string) => {
    setSelectedBookingId(id)
    setBookingParams(current => { const next = new URLSearchParams(current); next.set('booking', id); return next }, { replace: true })
  }
  const closeBooking = () => {
    setSelectedBookingId(null)
    setBookingParams(current => { const next = new URLSearchParams(current); next.delete('booking'); return next }, { replace: true })
  }
  const selectedBooking = bookings.find((item) => item.id === selectedBookingId)
  const bookingTravellers = travellers.filter((item) => item.bookingId === selectedBookingId)
  const bookingPayments = payments.filter((item) => item.bookingId === selectedBookingId)
  const bookingStages: Booking['status'][] = ['Draft', 'Enquiry', 'Pending Confirmation', 'Confirmed', 'In Preparation', 'Ready for Travel', 'Travelling', 'Completed']
  const currentStage = selectedBooking ? bookingStages.indexOf(selectedBooking.status) : -1
  const nextStage = currentStage >= 0 && currentStage < bookingStages.length - 1 ? bookingStages[currentStage + 1] : null
  const advanceBooking = () => {
    if (!selectedBooking || !nextStage) return
    const travel = selectedBooking.travelDetails || {}
    updateRecord('booking', selectedBooking.id, {
      packageName: selectedBooking.packageName,
      agreedPrice: String(selectedBooking.agreedPrice),
      partySize: String(selectedBooking.partySize),
      departureDate: selectedBooking.departureDate,
      returnDate: selectedBooking.returnDate,
      status: nextStage,
      airline: travel.airline || '',
      flightNumber: travel.flightNumber || '',
      pnr: travel.pnr || '',
      departureAirport: travel.departureAirport || '',
      arrivalAirport: travel.arrivalAirport || '',
      departureTime: travel.departureTime || '',
      arrivalTime: travel.arrivalTime || '',
      terminal: travel.terminal || '',
      ticketNumber: travel.ticketNumber || '',
      accommodation: travel.accommodation || '',
      additionalServices: travel.additionalServices || '',
      instructions: travel.instructions || '',
    })
  }
  const rows = bookings.filter((item) => (!controls.filter || item.status === controls.filter) && `${item.reference} ${item.packageName} ${customers.find((c) => c.id === item.customerId)?.name}`.toLowerCase().includes(controls.query.toLowerCase()))
  return <Module title="Bookings" description="Commercial travel arrangements connecting customers, travellers and payments." actionLabel="Create booking" actionType="booking" recordType="booking" importKinds={["booking"]} records={rows} options={['Draft', 'Enquiry', 'Pending Confirmation', 'Confirmed', 'In Preparation', 'Ready for Travel', 'Travelling', 'Completed', 'Cancelled']} {...controls} detailsPanel={selectedBooking ? <RecordDetailsPanel type="booking" id={selectedBooking.id} title={selectedBooking.packageName || selectedBooking.reference} subtitle={selectedBooking.reference} sections={[
    { title: 'Booking overview', items: [{ label: 'Customer', value: customers.find((item) => item.id === selectedBooking.customerId)?.name || 'Customer unavailable' }, { label: 'Status', value: <Badge>{selectedBooking.status}</Badge> }, { label: 'Booking date', value: shortDate(selectedBooking.bookingDate) }, { label: 'Supplier', value: selectedBooking.supplier }] },
    { title: 'Travel dates', items: [{ label: 'Departure', value: shortDate(selectedBooking.departureDate) }, { label: 'Return', value: shortDate(selectedBooking.returnDate) }, { label: 'Travellers', value: selectedBooking.partySize }] },
    { title: 'Package selections', items: [{ label: 'Selected departure', value: packages.find(item => item.id === selectedBooking.packageId)?.departures?.find(departure => departure.id === selectedBooking.departureId)?.name || 'Standard / custom dates' }, { label: 'Selected add-ons', value: (packages.find(item => item.id === selectedBooking.packageId)?.options || []).filter(option => selectedBooking.selectedOptionIds?.includes(option.id)).map(option => `${option.name} (${money(option.price)})`).join(', ') || 'None' }] },
    { title: 'Booking progress', content: <div className="booking-progress-workflow"><div className="booking-progress-track">{bookingStages.map((stage, index) => <div className={`booking-progress-step${index < currentStage ? ' is-done' : index === currentStage ? ' is-current' : ''}`} key={stage}><span>{index < currentStage ? '✓' : index + 1}</span><small>{stage}</small></div>)}</div><div className="booking-next-action"><div><strong>{selectedBooking.status === 'Cancelled' ? 'Booking cancelled' : nextStage ? `Next: ${nextStage}` : 'Journey completed'}</strong><span>{selectedBooking.status === 'Cancelled' ? 'This booking no longer reserves package places.' : nextStage ? 'Advance the booking when this operational milestone is complete.' : 'All booking milestones have been completed.'}</span></div>{nextStage && <Button onClick={advanceBooking}>Mark {nextStage}</Button>}</div></div> },
    { title: 'Pricing breakdown', items: [{ label: 'Base price per traveller', value: selectedBooking.pricingSnapshot ? money(selectedBooking.pricingSnapshot.basePricePerTraveller) : 'Historical price' }, { label: 'Add-ons per traveller', value: selectedBooking.pricingSnapshot ? money(selectedBooking.pricingSnapshot.addOnsPerTraveller) : 'Not captured' }, { label: 'Calculated total', value: selectedBooking.pricingSnapshot ? money(selectedBooking.pricingSnapshot.calculatedTotal) : 'Not captured' }, { label: 'Agreed booking total', value: money(selectedBooking.agreedPrice), emphasis: true }, ...(selectedBooking.pricingSnapshot?.manualOverride ? [{ label: 'Pricing adjustment', value: money(selectedBooking.pricingSnapshot.agreedTotal - selectedBooking.pricingSnapshot.calculatedTotal) }] : [])] },
    { title: 'Financial summary', items: [{ label: 'Confirmed payments', value: money(confirmedPaid(selectedBooking.id, payments)) }, { label: 'Outstanding balance', value: money(bookingBalance(selectedBooking, payments)), emphasis: true }] },
    { title: `Travelling party · ${bookingTravellers.length} / ${selectedBooking.partySize}`, content: <><div className="record-related-list">{bookingTravellers.map((traveller) => <div key={traveller.id}><strong>{traveller.name}</strong><span>{traveller.group || 'Individual'} · {traveller.status}</span><span>{traveller.documentsComplete ? 'Documents complete' : 'Documents need attention'}</span></div>)}</div>{bookingTravellers.length !== selectedBooking.partySize && <p className="record-empty">The traveller list does not currently match the booking party size. Edit the booking to reconcile it.</p>}<Button variant="secondary" onClick={() => setAction('traveller', { bookingId: selectedBooking.id, customerId: selectedBooking.customerId })}><Plus size={14}/> Add traveller</Button></> },
    { title: 'Additional products', content: <BookingProductsPanel bookingId={selectedBooking.id}/> },
    { title: `Payment history · ${bookingPayments.length}`, content: bookingPayments.length ? <div className="record-related-list">{bookingPayments.map((payment) => <div key={payment.id}><strong>{payment.reference}</strong><span>{shortDate(payment.date)} · {payment.purpose}</span><b>{money(payment.amount)} · {payment.status}</b></div>)}</div> : <p className="record-empty">No payments are linked to this booking.</p> },
  ]} onClose={closeBooking} /> : null}>
    <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Booking</th><th>Customer</th><th>Departure</th><th className="num">Balance</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map((booking) => <tr key={booking.id}><td><RecordCheckbox id={booking.id} /></td><td><button type="button" className="booking-name-link" onClick={() => openBooking(booking.id)}><strong>{booking.packageName || booking.reference}</strong><span className="cell-sub">{booking.reference}</span></button></td><td>{customers.find((item) => item.id === booking.customerId)?.name || 'Customer unavailable'}</td><td>{shortDate(booking.departureDate)}<span className="cell-sub">to {shortDate(booking.returnDate)}</span></td><td className="num"><strong>{money(bookingBalance(booking, payments))}</strong></td><td><Badge>{booking.status}</Badge></td><td><RowActions primary={<ViewRecordButton label={`View booking ${booking.reference}`} onClick={() => openBooking(booking.id)}/>} actions={[{ label: 'Generate document', icon: FileText, onClick: () => navigate(`/documents?type=booking&id=${encodeURIComponent(booking.id)}`) }, { label: 'Edit', icon: Pencil, onClick: () => { setSelectedBookingId(booking.id); setEditing({ type: 'booking', id: booking.id }); setAction('booking'); setInlineEditOpen(false) } }, { label: 'Delete', icon: Trash2, danger: true, onClick: () => confirmRecordDelete('booking', booking.id, `booking ${booking.reference}`, deleteRecords) }]}/></td></tr>)}</tbody></table>{!rows.length && <EmptyState title="No bookings found" text="Adjust the search or filters, or create a booking."/>}</TableShell>
  </Module>
}

function RecordDocuments({ ownerType, ownerId }: { ownerType: 'traveller' | 'payment'; ownerId: string }) {
  const { documents, addUploadedDocument, travellers, payments } = useAppStore()
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<{ url: string; mime: string; name: string } | null>(null)
  const attached = documents.filter(item => item.relatedType === (ownerType === 'traveller' ? 'Traveller' : 'Payment') && item.relatedId === ownerId)
  const upload = async (file?: File) => {
    if (!file || !supabase) return
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
    if (!allowed.includes(file.type)) { setError('Use a PDF, JPG, PNG or WebP file.'); return }
    if (file.size > 25 * 1024 * 1024) { setError('Maximum file size is 25 MB.'); return }
    setUploading(true); setError('')
    let storagePath = ''
    try {
      const { data: context, error: contextError } = await supabase.rpc('get_my_agency_context')
      if (contextError) throw contextError
      const agency = Array.isArray(context) ? context[0] : context
      if (!agency?.agency_id) throw new Error('This account is not linked to an active agency workspace.')
      const { data: userData, error: userError } = await supabase.auth.getUser()
      if (userError) throw userError
      const safeName = file.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-100)
      const folder = ownerType === 'traveller' ? 'travellers' : 'payments'
      storagePath = agency.agency_id + '/' + folder + '/' + ownerId + '/' + crypto.randomUUID() + '-' + safeName
      const { error: storageError } = await supabase.storage.from('routehq-documents').upload(storagePath, file, { contentType: file.type, upsert: false })
      if (storageError) throw storageError
      const record = { agency_id: agency.agency_id, document_type: ownerType === 'traveller' ? 'Travel document' : 'Payment receipt', file_name: file.name, storage_path: storagePath, mime_type: file.type, file_size_bytes: file.size, uploaded_by: userData.user?.id || null, traveller_id: ownerType === 'traveller' ? ownerId : null, payment_id: ownerType === 'payment' ? ownerId : null, customer_id: null, booking_id: null, ocr_status: 'not_configured', ocr_result: {} }
      const { data: savedDocument, error: insertError } = await supabase.from('documents').insert(record).select('id').single()
      if (insertError) throw insertError
      const relatedReference = ownerType === 'traveller' ? travellers.find(item => item.id === ownerId)?.name || '' : payments.find(item => item.id === ownerId)?.reference || ''
      addUploadedDocument({ id: savedDocument.id, name: file.name, category: record.document_type, relatedType: ownerType === 'traveller' ? 'Traveller' : 'Payment', relatedReference, url: storagePath, mimeType: file.type, fileSizeBytes: file.size, relatedId: ownerId, recordedAt: new Date().toISOString().slice(0, 10), status: 'Needs Review' })
    } catch (reason) {
      if (storagePath) await supabase.storage.from('routehq-documents').remove([storagePath])
      setError(reason instanceof Error ? reason.message : 'The file could not be attached.')
    } finally { setUploading(false) }
  }
  const openFile = async (item: typeof attached[number]) => {
    if (!supabase || !item.url) return
    const { data, error: linkError } = await supabase.storage.from('routehq-documents').createSignedUrl(item.url, 600)
    if (linkError) { setError(linkError.message); return }
    setPreview({ url: data.signedUrl, mime: item.mimeType || '', name: item.name })
  }
  return <div className='record-documents'>
    <div className='record-document-list'>{attached.length ? attached.map(item => <button type='button' className='record-document-link' key={item.id} onClick={() => void openFile(item)} title={item.name}><Eye size={13}/><span>{item.name}</span></button>) : <span className='cell-sub'>No files attached</span>}</div>
    <label className='record-document-upload' title='Attach a document'>{uploading ? <LoaderCircle size={14}/> : <Upload size={14}/>}<span>{uploading ? 'Uploading' : 'Attach'}</span><input type='file' accept='.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp' disabled={uploading} onChange={event => { void upload(event.target.files?.[0]); event.currentTarget.value = '' }}/></label>
    {error && <span className='record-document-message record-document-error'>{error}</span>}
    {preview && <Modal title={preview.name} description='Private document preview' onClose={() => setPreview(null)}><div className='record-document-preview'>{preview.mime.startsWith('image/') ? <img src={preview.url} alt={preview.name}/> : preview.mime === 'application/pdf' ? <iframe src={preview.url} title={preview.name}/> : <p>Preview is not available for this file type.</p>}</div><div className='form-actions'><a className='button button-secondary' href={preview.url} target='_blank' rel='noreferrer'>Open in new tab <ExternalLink size={14}/></a><Button onClick={() => setPreview(null)}>Close</Button></div></Modal>}
  </div>
}

export function TravellersPage() {
  const controls = useFilter()
  const navigate = useNavigate()
  const { travellers, bookings, customers, documents, packages, setAction, setEditing, setInlineEditOpen, deleteRecords, updateRecord } = useAppStore()
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null)
  const [selectedTravellerId, setSelectedTravellerId] = useState<string | null>(null)
  const groupRows = useMemo(() => {
    const groups = new Map<string, { key: string; bookingId: string; group: string; travellers: typeof travellers }>()
    for (const traveller of travellers) {
      const groupName = traveller.group?.trim() || 'Individual travellers'
      const key = `${traveller.bookingId}::${groupName}`
      const existing = groups.get(key)
      if (existing) existing.travellers.push(traveller)
      else groups.set(key, { key, bookingId: traveller.bookingId, group: groupName, travellers: [traveller] })
    }
    return Array.from(groups.values())
  }, [travellers])
  const rows = travellers.filter((item) => {
    const booking = bookings.find((entry) => entry.id === item.bookingId)
    return (!controls.filter || item.status === controls.filter) && `${item.name} ${item.group || ''} ${booking?.reference || ''} ${booking?.packageName || ''}`.toLowerCase().includes(controls.query.toLowerCase())
  })
  const selected = groupRows.find((group) => group.key === selectedGroup)
  const selectedBooking = bookings.find((booking) => booking.id === selected?.bookingId)
  const groupOwner = customers.find((customer) => customer.id === selectedBooking?.customerId)
  const selectedTraveller = travellers.find((traveller) => traveller.id === selectedTravellerId)
  const travellerBooking = bookings.find((booking) => booking.id === selectedTraveller?.bookingId)
  const travellerCustomer = customers.find((customer) => customer.id === selectedTraveller?.customerId)
  return <Module title="Travellers & operations" description="Track each traveller separately, while managing family and group readiness by booking." actionLabel="Add traveller" actionType="traveller" recordType="traveller" records={rows} options={['Not Started', 'Documents Pending', 'Documents Complete', 'Ready for Travel', 'Departed', 'Abroad', 'Returned']} {...controls} detailsPanel={selectedTraveller ? <RecordDetailsPanel type="traveller" id={selectedTraveller.id} title={selectedTraveller.name} subtitle={selectedTraveller.group || 'Individual traveller'} sections={[
    { title: 'Traveller information', items: [{ label: 'Nationality', value: selectedTraveller.nationality }, { label: 'Customer profile', value: travellerCustomer ? `${travellerCustomer.name} · ${travellerCustomer.reference}` : 'No linked customer profile' }, { label: 'Group', value: selectedTraveller.group || 'Individual' }, { label: 'Travel status', value: <Badge>{selectedTraveller.status}</Badge> }, { label: 'Document readiness', value: <Badge>{selectedTraveller.documentsComplete ? 'Complete' : 'Needs attention'}</Badge> }, { label: 'Passport expiry', value: selectedTraveller.passportExpiry ? shortDate(selectedTraveller.passportExpiry) : 'Not recorded' }] },
    { title: 'Booking', items: [{ label: 'Booking reference', value: travellerBooking ? <button type="button" className="table-link" onClick={() => navigate(`/bookings?booking=${encodeURIComponent(travellerBooking.id)}`)}>{travellerBooking.reference}</button> : 'Booking unavailable' }, { label: 'Customer / booking owner', value: customers.find((customer) => customer.id === travellerBooking?.customerId)?.name }, { label: 'Package', value: travellerBooking?.packageName }, { label: 'Departure', value: travellerBooking ? shortDate(travellerBooking.departureDate) : undefined }, { label: 'Expected return', value: travellerBooking ? shortDate(travellerBooking.returnDate) : undefined }, { label: 'Assigned departure', value: packages.find(item => item.id === travellerBooking?.packageId)?.departures?.find(departure => departure.id === selectedTraveller.departureId)?.name || 'Not assigned' }, { label: 'Selected add-ons', value: (packages.find(item => item.id === travellerBooking?.packageId)?.options || []).filter(option => selectedTraveller.selectedOptionIds?.includes(option.id)).map(option => option.name).join(', ') || 'None' }] },
    { title: 'Documents', content: <div className="record-document-links"><div className="traveller-document-actions"><RecordDocuments ownerType="traveller" ownerId={selectedTraveller.id}/><Button variant="secondary" onClick={() => { setAction('document', { relatedType: 'Traveller', relatedReference: selectedTraveller.name, relatedId: selectedTraveller.id, name: `${selectedTraveller.name} document` }); setEditing(null); setInlineEditOpen(true) }}>Add / attach document</Button></div>{!selectedTraveller.documentsComplete && documents.some(item => item.relatedType === 'Traveller' && item.relatedId === selectedTraveller.id) && <div className="traveller-document-review"><p>Review the attached files, then confirm that this traveller's required documents are complete.</p><Button variant="secondary" onClick={() => { documents.filter(item => item.relatedType === 'Traveller' && item.relatedId === selectedTraveller.id).forEach(item => updateRecord('document', item.id, { name: item.name, category: item.category, relatedType: item.relatedType, relatedReference: item.relatedReference, url: item.url, status: 'Valid' })); updateRecord('traveller', selectedTraveller.id, { name: selectedTraveller.name, customerId: selectedTraveller.customerId || '', nationality: selectedTraveller.nationality, group: selectedTraveller.group || '', passportExpiry: selectedTraveller.passportExpiry || '', status: selectedTraveller.status === 'Documents Pending' ? 'Documents Complete' : selectedTraveller.status, documentsComplete: 'true' }) }}>Mark documents complete</Button></div>}</div> },
  ]} onClose={() => setSelectedTravellerId(null)} /> : selected ? <RecordDetailsPanel title={selected.group} subtitle={`${selected.travellers.length} traveller(s) · ${selectedBooking?.reference || 'Booking unavailable'}`} initials={selected.group === 'Individual travellers' ? 'IT' : undefined} sections={[
    { title: 'Group overview', items: [{ label: 'Booking owner', value: groupOwner?.name || 'Customer unavailable' }, { label: 'Package', value: selectedBooking?.packageName }, { label: 'Departure', value: selectedBooking ? shortDate(selectedBooking.departureDate) : undefined }, { label: 'Expected return', value: selectedBooking ? shortDate(selectedBooking.returnDate) : undefined }, { label: 'Members', value: selected.travellers.length }] },
    { title: 'Operational readiness', items: [{ label: 'Documents complete', value: `${selected.travellers.filter((item) => item.documentsComplete).length} / ${selected.travellers.length}` }, { label: 'Ready / travelling / returned', value: `${selected.travellers.filter((item) => ['Ready for Travel', 'Departed', 'Abroad', 'Returned'].includes(item.status)).length} / ${selected.travellers.length}` }] },
    { title: 'Travellers', content: <div className="record-related-list">{selected.travellers.map((traveller) => <div key={traveller.id}><strong>{traveller.name}</strong><span>{traveller.nationality} · {traveller.status}</span>{traveller.documentsComplete ? <span>Documents complete</span> : <button type="button" className="traveller-attention-inline" onClick={() => { setSelectedGroup(null); setSelectedTravellerId(traveller.id) }}>Documents need attention · Review</button>}<Button variant="secondary" onClick={() => { setSelectedGroup(null); setSelectedTravellerId(traveller.id) }}><Eye size={13}/> View traveller</Button></div>)}</div> },
  ]} onClose={() => setSelectedGroup(null)} /> : null}>
    <div className="traveller-metrics" aria-label="Traveller overview">
      <div className="traveller-metric"><span className="traveller-metric-label">Travellers shown</span><strong>{rows.length}</strong><span className="traveller-metric-caption">Matching your current search</span></div>
      <div className="traveller-metric"><span className="traveller-metric-label">Ready for travel</span><strong>{rows.filter((item) => ['Ready for Travel', 'Departed', 'Abroad', 'Returned'].includes(item.status)).length}</strong><span className="traveller-metric-caption">Ready, travelling or returned</span></div>
      <div className="traveller-metric"><span className="traveller-metric-label">Documents complete</span><strong>{rows.filter((item) => item.documentsComplete).length}</strong><span className="traveller-metric-caption">Document checks completed</span></div>
      <div className="traveller-metric traveller-metric-attention"><span className="traveller-metric-label">Needs attention</span><strong>{rows.filter((item) => !item.documentsComplete || item.status === 'Documents Pending').length}</strong><span className="traveller-metric-caption">Missing documents or pending status</span></div>
    </div>
    <div className="traveller-section-heading"><h2>Travelling groups</h2><span className="section-info" title="Groups are organised by their group name within each booking. Travellers without a group name appear as Individual travellers."><Info size={15}/></span></div>
    <TableShell><table><thead><tr><th>Group</th><th>Booking</th><th>Members</th><th>Readiness</th><th>Actions</th></tr></thead><tbody>{groupRows.filter((group) => group.travellers.some((traveller) => rows.some((row) => row.id === traveller.id))).map((group) => {
      const booking = bookings.find((item) => item.id === group.bookingId)
      const ready = group.travellers.filter((item) => ['Ready for Travel', 'Departed', 'Abroad', 'Returned'].includes(item.status)).length
      const docs = group.travellers.filter((item) => item.documentsComplete).length
      const needsAttention = docs < group.travellers.length || ready < group.travellers.length
      return <tr key={group.key}><td><strong>{group.group}</strong></td><td>{booking ? <button type="button" className="booking-name-link" onClick={() => navigate(`/bookings?booking=${encodeURIComponent(booking.id)}`)}><strong>{booking.packageName || booking.reference}</strong><span className="cell-sub">{booking.reference}</span></button> : 'Booking unavailable'}</td><td>{group.travellers.length}</td><td>{needsAttention ? <button type="button" className="traveller-attention-inline" onClick={() => setSelectedGroup(group.key)}>{`${docs}/${group.travellers.length} documents · ${ready}/${group.travellers.length} ready`}</button> : <Badge>Ready</Badge>}</td><td><ViewRecordButton label={`View ${group.group}`} onClick={() => setSelectedGroup(group.key)}/></td></tr>
    })}</tbody></table></TableShell>
    <div className="traveller-section-heading"><h2>Individual traveller records</h2><span className="section-info" title="Each traveller has an individual record. Document readiness is tracked separately from their current travel status."><Info size={15}/></span></div>
    <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Traveller</th><th>Booking</th><th>Documents</th><th>Travel status</th><th>Actions</th></tr></thead><tbody>{rows.map((traveller) => {
      const booking = bookings.find((item) => item.id === traveller.bookingId)
      return <tr key={traveller.id}><td><RecordCheckbox id={traveller.id}/></td><td><IdentityCell name={traveller.name} secondary={traveller.group || 'Individual traveller'}/></td><td>{booking ? <button type="button" className="booking-name-link" onClick={() => navigate(`/bookings?booking=${encodeURIComponent(booking.id)}`)}><strong>{booking.packageName || booking.reference}</strong><span className="cell-sub">{booking.reference}</span></button> : 'Booking unavailable'}</td><td>{traveller.documentsComplete ? <Badge>Complete</Badge> : <button type="button" className="traveller-attention-action" onClick={() => setSelectedTravellerId(traveller.id)} aria-label={`Review documents for ${traveller.name}`}>Needs attention <span>Review / attach</span></button>}</td><td><Badge>{traveller.status}</Badge></td><td><RowActions primary={<ViewRecordButton label={`View ${traveller.name}`} onClick={() => setSelectedTravellerId(traveller.id)}/>} actions={[{ label: 'Edit', onClick: () => { setSelectedTravellerId(traveller.id); setEditing({ type: 'traveller', id: traveller.id }); setAction('traveller'); setInlineEditOpen(false) } }, { label: 'Delete', danger: true, onClick: () => confirmRecordDelete('traveller', traveller.id, `traveller ${traveller.name}`, deleteRecords) }]}/></td></tr>
    })}</tbody></table>{!rows.length && <EmptyState title="No travellers found" text="Adjust the search or filter, or add a traveller to an existing booking."/>}</TableShell>
    <div className="traveller-security-note"><Info size={16}/><span>Passport numbers are intentionally excluded from tables and global search. Access sensitive travel documents only through approved, access-controlled storage.</span></div>
  </Module>
}

export function PaymentsPage() {
  const controls = useFilter()
  const { payments, bookings, customers, setAction, setEditing, setInlineEditOpen, reversePayment } = useAppStore()
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null)
  const selectedPayment = payments.find((item) => item.id === selectedPaymentId)
  const paymentBooking = bookings.find((item) => item.id === selectedPayment?.bookingId)
  const paymentCustomer = customers.find((item) => item.id === selectedPayment?.customerId)
  const rows = payments.filter((item) => (!controls.filter || item.status === controls.filter) && `${item.reference} ${item.transactionReference} ${item.purpose} ${customers.find((c) => c.id === item.customerId)?.name}`.toLowerCase().includes(controls.query.toLowerCase()))
  const total = payments.filter((item) => item.status === 'Confirmed').reduce((sum, item) => sum + item.amount, 0)
  const balance = bookings.reduce((sum, booking) => sum + bookingBalance(booking, payments), 0)
  const paymentReport = rows.map((item) => ({ id: item.id, reference: item.reference, date: item.date, customer: customers.find((customer) => customer.id === item.customerId)?.name || 'Customer unavailable', amount: item.amount, purpose: item.purpose, method: item.method, status: item.status, transactionReference: item.transactionReference || '', booking: bookings.find((booking) => booking.id === item.bookingId)?.reference || '' }))
  return <Module title="Payments & balances" description="Customer money received, transaction status and calculated booking balances." actionLabel="Record payment" actionType="payment" importKinds={["payment"]} secondaryAction={<Button variant="secondary" onClick={() => exportRecords(paymentReport, 'routehq-payment-report.csv')}><Download size={16}/> Export payment report</Button>} options={['Confirmed', 'Pending', 'Reversed', 'Failed']} {...controls} detailsPanel={selectedPayment ? <RecordDetailsPanel type="payment" id={selectedPayment.id} tertiaryAction={<button type="button" className="inline-flex items-center gap-2 px-3 py-2 text-sm" onClick={() => exportRecords(paymentReport.filter(r => r.id === selectedPayment.id), `payment-${selectedPayment.reference}.csv`)}><Download size={15}/> Download payment report</button>} title={selectedPayment.reference} subtitle={paymentCustomer?.name || 'Customer unavailable'} sections={[
    { title: 'Payment details', items: [{ label: 'Amount', value: money(selectedPayment.amount), emphasis: true }, { label: 'Date received', value: shortDate(selectedPayment.date) }, { label: 'Purpose', value: selectedPayment.purpose }, { label: 'Method', value: selectedPayment.method }, { label: 'Status', value: <Badge>{selectedPayment.status}</Badge> }, { label: 'Transaction reference', value: selectedPayment.transactionReference }] },
    { title: 'Related records', items: [{ label: 'Customer', value: paymentCustomer ? `${paymentCustomer.name} · ${paymentCustomer.reference}` : undefined }, { label: 'Booking', value: paymentBooking ? `${paymentBooking.reference} · ${paymentBooking.packageName}` : 'Not linked to a booking' }, { label: 'Booking balance', value: paymentBooking ? money(bookingBalance(paymentBooking, payments)) : 'Not applicable' }] },
    { title: 'Reversal', items: [{ label: 'Reason', value: selectedPayment.reversalReason || 'Not reversed' }] },
    { title: 'Supporting documents', content: <RecordDocuments ownerType="payment" ownerId={selectedPayment.id}/> },
  ]} onClose={() => setSelectedPaymentId(null)} /> : null}>
    <div className="finance-summary"><div><span>Confirmed payments</span><strong>{money(total)}</strong></div><div><span>Total outstanding</span><strong>{money(balance)}</strong></div><div><span>Pending review</span><strong>{money(payments.filter((item) => item.status === 'Pending').reduce((sum, item) => sum + item.amount, 0))}</strong></div></div>
    <TableShell><table><thead><tr><th>Payment</th><th>Customer</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>{rows.map((item) => <tr key={item.id}><td><strong>{item.reference}</strong><span className="cell-sub">{shortDate(item.date)}</span></td><td><IdentityCell name={customers.find((customer) => customer.id === item.customerId)?.name || 'Customer unavailable'}/></td><td><strong>{money(item.amount)}</strong></td><td>{item.status === 'Pending' ? <Badge>Awaiting confirmation</Badge> : item.status === 'Failed' ? <Badge>Failed · Review</Badge> : item.status === 'Reversed' ? <Badge>Reversed</Badge> : <Badge>Confirmed</Badge>}</td><td><RowActions primary={<ViewRecordButton label={`View payment ${item.reference}`} onClick={() => setSelectedPaymentId(item.id)}/>} actions={[...(item.status === 'Pending' ? [{ label: 'Edit', icon: Pencil, onClick: () => { setSelectedPaymentId(item.id); setEditing({ type: 'payment', id: item.id }); setAction('payment'); setInlineEditOpen(false) } }] : []), ...(item.status === 'Confirmed' ? [{ label: 'Reverse payment', icon: RotateCcw, danger: true, onClick: () => { const reason = window.prompt('Enter the reason for reversing this payment.'); if (reason?.trim()) reversePayment(item.id, reason) } }] : [])]}/></td></tr>)}</tbody></table></TableShell><p className="info-note"><Info size={16} /> Only confirmed payments reduce balances. Reversed payments remain visible and do not reduce what the customer owes.</p></Module>
}

export function SuppliersPage() {
  const controls = useFilter()
  const { bookings, supplierCosts, supplierPayments, setAction, setEditing, setInlineEditOpen, voidSupplierPayment, deleteRecords } = useAppStore()
  const [selectedCostId, setSelectedCostId] = useState<string | null>(null)
  const selectedCost = supplierCosts.find((item) => item.id === selectedCostId)
  const selectedBooking = bookings.find((item) => item.id === selectedCost?.bookingId)
  const costPayments = supplierPayments.filter((payment) => payment.supplierCostId === selectedCostId)
  const rows = supplierCosts.filter((item) => (!controls.filter || item.status === controls.filter) && `${item.supplier} ${item.category} ${bookings.find((booking) => booking.id === item.bookingId)?.reference || ''}`.toLowerCase().includes(controls.query.toLowerCase()))
  const total = supplierCosts.reduce((sum, item) => sum + item.amount, 0)
  const paid = supplierCosts.reduce((sum, item) => sum + item.paid, 0)
  const outstanding = supplierCosts.reduce((sum, item) => sum + supplierOutstanding(item), 0)
  return <Module title="Supplier payments" description="Track supplier obligations, amounts paid and remaining balances against each booking." actionLabel="Add supplier cost" actionType="supplier-cost" recordType="supplier-cost" importKinds={["supplier-cost","supplier-payment"]} records={rows} options={['Unpaid', 'Partially Paid', 'Paid', 'Overdue']} {...controls} detailsPanel={selectedCost ? <RecordDetailsPanel type="supplier-cost" id={selectedCost.id} tertiaryAction={<button type="button" className="inline-flex items-center gap-2 px-3 py-2 text-sm" onClick={() => exportRecords([{...selectedCost, paymentHistory: JSON.stringify(costPayments)}], `supplier-${selectedCost.id}.csv`)}><Download size={15}/> Download supplier report</button>} title={selectedCost.supplier} subtitle={selectedCost.category} sections={[
    { title: 'Supplier obligation', items: [{ label: 'Booking', value: selectedBooking?.reference }, { label: 'Description', value: selectedCost.category }, { label: 'Due date', value: shortDate(selectedCost.dueDate) }, { label: 'Status', value: <Badge>{supplierOutstanding(selectedCost) > 0 && selectedCost.dueDate < todayDate() ? 'Overdue' : selectedCost.status}</Badge> }] },
    { title: 'Financial summary', items: [{ label: 'Total cost', value: money(selectedCost.amount), emphasis: true }, { label: 'Paid', value: money(selectedCost.paid) }, { label: 'Outstanding', value: money(supplierOutstanding(selectedCost)), emphasis: true }] },
    { title: `Payment history · ${costPayments.length}`, content: costPayments.length ? <div className="record-related-list">{costPayments.map((payment) => <div key={payment.id}><strong>{money(payment.amount)}</strong><span>{shortDate(payment.date)} · {payment.method}</span><span>{payment.reference || 'No reference'} · {payment.status || 'Confirmed'}</span>{payment.voidReason && <span>Void reason: {payment.voidReason}</span>}</div>)}</div> : <p className="record-empty">No supplier payments recorded.</p> },
  ]} onClose={() => setSelectedCostId(null)} /> : null}>
    <div className="finance-summary"><div><span>Total supplier costs</span><strong>{money(total)}</strong></div><div><span>Paid to suppliers</span><strong>{money(paid)}</strong></div><div><span>Outstanding obligations</span><strong>{money(outstanding)}</strong></div></div>
    <TableShell><table><thead><tr><th><SelectAllCheckbox /></th><th>Supplier</th><th>Booking</th><th>Outstanding</th><th>Due / status</th><th>Actions</th></tr></thead><tbody>{rows.map((item) => <tr key={item.id}><td><RecordCheckbox id={item.id}/></td><td><strong>{item.supplier}</strong><span className="cell-sub">{item.category}</span></td><td>{bookings.find((booking) => booking.id === item.bookingId)?.reference || 'Booking unavailable'}</td><td><strong>{money(supplierOutstanding(item))}</strong></td><td>{supplierOutstanding(item) > 0 && item.dueDate < todayDate() ? <span className="record-overdue-alert">Overdue · {shortDate(item.dueDate)}</span> : supplierOutstanding(item) > 0 ? `Due ${shortDate(item.dueDate)}` : <Badge>Paid</Badge>}</td><td><RowActions primary={<ViewRecordButton label={`View supplier cost for ${item.supplier}`} onClick={() => setSelectedCostId(item.id)}/>} actions={[{ label: 'Edit', onClick: () => { setSelectedCostId(item.id); setEditing({ type: 'supplier-cost', id: item.id }); setAction('supplier-cost'); setInlineEditOpen(false) } }, ...(supplierOutstanding(item) > 0 ? [{ label: 'Record payment', onClick: () => { setEditing(null); setAction('supplier-payment', { supplierCostId: item.id }) } }] : []), { label: 'Delete', danger: true, onClick: () => confirmRecordDelete('supplier-cost', item.id, `supplier cost for ${item.supplier}`, deleteRecords) }]}/></td></tr>)}</tbody></table>{!rows.length && <EmptyState title="No supplier costs found" text="Add a supplier cost or adjust your search and filters." />}</TableShell>
    <div className="traveller-section-heading"><h2>Supplier payment history</h2><span className="section-info" title="Every supplier disbursement is recorded separately. Voiding an incorrect or failed payment record restores the outstanding supplier balance while keeping the audit history."><Info size={15}/></span></div>
    <TableShell><table><thead><tr><th>Date</th><th>Supplier cost</th><th>Amount</th><th>Method</th><th>Reference</th><th>Status</th><th>Void reason</th><th>Actions</th></tr></thead><tbody>{supplierPayments.map((payment) => { const cost = supplierCosts.find((item) => item.id === payment.supplierCostId); return <tr key={payment.id}><td>{shortDate(payment.date)}</td><td>{cost ? `${cost.supplier} · ${cost.category}` : 'Supplier cost unavailable'}</td><td><strong>{money(payment.amount)}</strong></td><td>{payment.method}</td><td>{payment.reference || '—'}</td><td>{payment.status || 'Confirmed'}</td><td>{payment.voidReason || '—'}</td><td>{payment.status !== 'Voided' && <Button variant="danger" onClick={() => { const reason = window.prompt('Why should this payment record be voided? This does not reverse money at the bank.'); if (reason?.trim()) voidSupplierPayment(payment.id, reason) }}>Void record</Button>}</td></tr> })}</tbody></table>{!supplierPayments.length && <EmptyState title="No supplier payments recorded" text="Payments you record against supplier costs will appear here." />}</TableShell>
    <p className="info-note"><Info size={16} /> Supplier payments are separate transactions. Each payment updates the related cost's paid and outstanding totals.</p>
  </Module>
}

export function SettingsPage() {
  const { mode } = useAppStore()
  const { theme, setTheme } = useTheme()
  const [agency, setAgency] = useState<{id:string;name:string;isOwner:boolean}|null>(null)
  const [request, setRequest] = useState<{id:string;status:string;reason:string;requested_at:string;review_notes:string|null}|null>(null)
  const [reason, setReason] = useState('')
  const [loadingDeletion, setLoadingDeletion] = useState(true)
  const [submittingDeletion, setSubmittingDeletion] = useState(false)
  const [deletionError, setDeletionError] = useState('')
  const [deletionNotice, setDeletionNotice] = useState('')

  const loadDeletionStatus = async () => {
    if (!supabase || mode !== 'live') { setLoadingDeletion(false); return }
    setLoadingDeletion(true); setDeletionError('')
    try {
      const { data: context, error: contextError } = await supabase.rpc('get_my_agency_context')
      if (contextError) throw contextError
      const current = Array.isArray(context) ? context[0] : context
      if (!current?.agency_id) throw new Error('The active agency workspace could not be verified.')
      setAgency({ id: current.agency_id, name: current.agency_name, isOwner: Boolean(current.is_owner) })
      const { data, error } = await supabase.from('agency_deletion_requests')
        .select('id,status,reason,requested_at,review_notes')
        .eq('agency_id', current.agency_id)
        .order('requested_at', { ascending: false })
        .limit(1)
      if (error) throw error
      setRequest((data?.[0] as typeof request) || null)
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : 'Could not load deletion request status.')
    } finally { setLoadingDeletion(false) }
  }

  useEffect(() => { void loadDeletionStatus() }, [mode])

  const submitDeletionRequest = async () => {
    if (!supabase || !agency?.isOwner) return
    setSubmittingDeletion(true); setDeletionError(''); setDeletionNotice('')
    try {
      const { error } = await supabase.rpc('request_agency_deletion', { _reason: reason.trim() })
      if (error) throw error
      setDeletionNotice('Your request has been submitted. Your workspace remains active until RouteHQ reviews and completes it.')
      setReason('')
      await loadDeletionStatus()
    } catch (error) {
      setDeletionError(error instanceof Error ? error.message : 'Could not submit the deletion request.')
    } finally { setSubmittingDeletion(false) }
  }

  const requestOpen = request && ['pending','approved','processing'].includes(request.status)
  return <div className="page"><PageHeader title="Settings" description="Manage your workspace preferences and application configuration." /><div className="settings-grid">
    <section className="settings-section theme-settings"><h2>Appearance</h2><p>Choose how RouteHQ looks on this device. Your preference is saved automatically.</p>
      <div className="theme-options" role="group" aria-label="Colour theme">
        <button type="button" className={`theme-option ${theme === 'light' ? 'selected' : ''}`} aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><span className="theme-preview theme-preview-light"><Sun size={20} /></span><span><strong>Light mode</strong><small>Bright surfaces for daytime use</small></span>{theme === 'light' && <span className="theme-selected">Selected</span>}</button>
        <button type="button" className={`theme-option ${theme === 'dark' ? 'selected' : ''}`} aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><span className="theme-preview theme-preview-dark"><Moon size={20} /></span><span><strong>Night mode</strong><small>Graphite surfaces with restrained orange highlights</small></span>{theme === 'dark' && <span className="theme-selected">Selected</span>}</button>
      </div>
    </section>
    <section className="settings-section"><h2>Workspace identity</h2><p>Your workspace identity and operating defaults.</p><dl><div><dt>Product</dt><dd>RouteHQ</dd></div><div><dt>Workspace</dt><dd>{agency?.name || 'Loading workspace…'}</dd></div><div><dt>Default currency</dt><dd>Nigerian Naira (NGN)</dd></div><div><dt>Time zone</dt><dd>Africa/Lagos</dd></div></dl></section>
    <section className="settings-section"><h2>Integration status</h2><p>External services are not represented as connected until configured.</p><div className="integration-list"><div><span><strong>Supabase</strong><small>Database and authentication</small></span><Badge>{mode === 'live' ? 'Connected' : 'Demo mode'}</Badge></div><div><span><strong>Google Drive</strong><small>Document links only</small></span><Badge>Not configured</Badge></div><div><span><strong>Website lead capture</strong><small>Agency website connection settings will be available here in a later update.</small></span><Badge>Coming later</Badge></div><div><span><strong>Meta Ads</strong><small>Attribution and lead integration</small></span><Badge>Not configured</Badge></div></div></section>
    <section className="settings-section"><h2>Account and access</h2><p>Access is verified against your active agency membership and database permissions.</p><dl><div><dt>Current profile</dt><dd>{mode === 'live' ? 'Authorised account' : 'Guest user'}</dd></div><div><dt>Access</dt><dd>{mode === 'live' ? 'Connected workspace' : 'Sample records only'}</dd></div><div><dt>Agency isolation</dt><dd>Enforced by database row-level security</dd></div></dl></section>
    <section className="settings-section"><h2>Workspace mode</h2><p>{mode === 'live' ? 'This session is connected to the configured database. Changes are saved to that workspace.' : 'This guest workspace uses bundled sample records. Changes are temporary and are not sent to a live database.'}</p><div className="code-line">{mode === 'live' ? 'CONNECTED WORKSPACE' : 'DEMO MODE'}</div></section>
    <section className="settings-section settings-danger-zone"><h2>Request workspace deletion</h2><p>Deleting an agency is not immediate. An agency owner must submit a request, and RouteHQ must review and approve it before a platform administrator can remove the workspace.</p>
      {loadingDeletion ? <p>Checking deletion request status…</p> : mode !== 'live' ? <p>Deletion requests are available only in a live agency workspace.</p> : !agency?.isOwner ? <p>Only the agency owner can request workspace deletion. Contact your agency owner if this is necessary.</p> : <>
        {request && <div className="deletion-request-status"><div><strong>Latest request</strong><Badge>{request.status}</Badge></div><p>Submitted {new Date(request.requested_at).toLocaleString()}</p>{request.reason && <p>{request.reason}</p>}{request.review_notes && <p>Review note: {request.review_notes}</p>}</div>}
        {requestOpen ? <p>Your request is {request.status}. Your workspace remains available while it is being reviewed. No agency data has been deleted.</p> : <><label className="settings-field-label" htmlFor="agency-deletion-reason">Reason for deletion (optional)</label><textarea id="agency-deletion-reason" rows={3} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Tell us why you are requesting deletion."/><Button variant="danger" disabled={submittingDeletion} onClick={() => void submitDeletionRequest()}>{submittingDeletion ? 'Submitting request…' : 'Submit deletion request'}</Button></>}
      </>}
      {deletionNotice && <p className="settings-success" role="status">{deletionNotice}</p>}
      {deletionError && <p className="settings-error" role="alert">{deletionError}</p>}
    </section>
  </div></div>
}

export function NotFoundPage() {
  return <div className="page"><EmptyState title="Page not found" text="The address does not match a Headquarters module." /></div>
}
