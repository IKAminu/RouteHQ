import { useNavigate } from 'react-router'
import type { ReactNode } from 'react'
import { Pencil, X, FileText } from 'lucide-react'
import { QuickActionModal } from '@/components/QuickActionModal'
import { useAppStore } from '@/hooks/useAppStore'
import type { QuickActionType } from '@/types'

export type RecordDetailItem = { label: string; value: ReactNode; emphasis?: boolean }
export type RecordDetailSection = { title: string; items?: RecordDetailItem[]; content?: ReactNode }

export function RecordDetailsPanel({ type, id, title, subtitle, initials, sections, children, tertiaryAction, onClose }: {
  type?: QuickActionType
  id?: string
  title: string
  subtitle?: string
  initials?: string
  sections: RecordDetailSection[]
  children?: ReactNode
  tertiaryAction?: ReactNode
  onClose: () => void
}) {
  const navigate = useNavigate()
  const documentType = type === 'customer' || type === 'lead' || type === 'booking' || type === 'package' ? type : type === 'payment' ? 'receipt' : null
  const { setAction, setEditing, inlineEditOpen, setInlineEditOpen } = useAppStore()
  const canEdit = Boolean(type && id)
  const startEdit = () => {
    if (!type || !id) return
    setEditing({ type, id })
    setAction(type)
    // Package editing uses the wider, viewport-managed dialog instead of the narrow details drawer.
    setInlineEditOpen(type !== 'package')
  }
  return <aside className={`record-details-panel ${inlineEditOpen && canEdit ? 'record-details-editing' : ''}`} aria-label={`${title} details`}>
    <header className="record-details-header">
      <div className="record-details-heading">
        {type !== "booking" && type !== "package" && <span className="record-details-avatar" aria-hidden="true">{initials || title.trim().slice(0, 2).toUpperCase()}</span>}
        <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
      </div>
      <div className="record-details-controls">
        {canEdit && !inlineEditOpen && <button type="button" aria-label="Edit record" title="Edit record" style={{border:0,background:"transparent",padding:6,cursor:"pointer",color:"inherit"}} onClick={startEdit}><Pencil size={16}/></button>}
        <button type="button" className="record-details-close" style={{border:0,background:"transparent",boxShadow:"none"}} aria-label="Close record details" onClick={() => { setInlineEditOpen(false); setAction(null); setEditing(null); onClose() }}><X size={17}/></button>
      </div>
    </header>
    <div className={`record-details-content ${canEdit && inlineEditOpen ? 'record-details-content-editing' : ''}`}>{canEdit && inlineEditOpen ? <QuickActionModal inline /> : <div className="record-details-body">
      {sections.map((section) => <section className="record-details-section" key={section.title}>
        <h3>{section.title}</h3>
        {section.items && <dl className="record-details-grid">{section.items.map((item) => <div key={item.label} className={item.emphasis ? 'record-detail-emphasis' : ''}><dt>{item.label}</dt><dd>{item.value || 'Not recorded'}</dd></div>)}</dl>}
        {section.content}
      </section>)}
      {children}
      {tertiaryAction}
      {documentType && id && <button type="button" className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--color-muted)] hover:bg-neutral-500/10" onClick={() => navigate(`/documents?type=${documentType}&id=${encodeURIComponent(id)}`)}><FileText size={15}/> Generate document</button>}
    </div>}</div>
  </aside>
}
