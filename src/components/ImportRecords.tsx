import { useState } from 'react'
import { Upload, X } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
type Kind = 'lead' | 'customer' | 'package'
const fields: Record<Kind, string[]> = {
 lead: ['name','phone','email','service','status','source','followUp','city','groupSize','travelPeriod','preferredDepartureDate','departureLocation','state'],
 customer: ['name','phone','email','nationality','city'],
 package: ['code','name','category','destination','duration','price','estimatedCost','availability','status','departureLocation','departureDate','returnDate','sourceAgent','notes']
}
const required: Record<Kind,string[]> = {lead:['name','phone','service'],customer:['name','phone'],package:['code','name','category','destination','duration','price']}
const letters=(i:number)=>{let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
const monthNumbers:Record<string,string>={jan:'01',january:'01',feb:'02',february:'02',mar:'03',march:'03',apr:'04',april:'04',may:'05',jun:'06',june:'06',jul:'07',july:'07',aug:'08',august:'08',sep:'09',sept:'09',september:'09',oct:'10',october:'10',nov:'11',november:'11',dec:'12',december:'12'}
const parseDateISO=(value:string,defaultYear?:string)=>{
 const raw=value.trim().replace(/\s*\([^)]*\)\s*$/,'').trim();if(!raw)return ''
 let year='',month='',day=''
 const iso=raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
 const dayMonth=raw.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?[,]?(?:\s+(\d{4}))?$/)
 const monthDay=raw.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})[,]?(?:\s+(\d{4}))?$/)
 const numeric=raw.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/)
 if(iso){year=iso[1];month=iso[2];day=iso[3]}
 else if(dayMonth){year=dayMonth[3]||defaultYear||'';month=monthNumbers[dayMonth[2].toLowerCase()]||'';day=dayMonth[1]}
 else if(monthDay){year=monthDay[3]||defaultYear||'';month=monthNumbers[monthDay[1].toLowerCase()]||'';day=monthDay[2]}
 else if(numeric){year=numeric[3];month=numeric[2];day=numeric[1]}
 if(!year||!month||!day)return ''
 const date=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)))
 if(date.getUTCFullYear()!==Number(year)||date.getUTCMonth()+1!==Number(month)||date.getUTCDate()!==Number(day))return ''
 return year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0')
}
const parsePackageDateRange=(departure:string,returning:string)=>{
 const raw=departure.trim().replace(/\s*\([^)]*\)\s*$/,'').trim()
 if(!raw)return {departure:'',returning:parseDateISO(returning)}
 const split=raw.match(/^(.+?)\s+(?:–|—|\bto\b)\s+(.+)$/i)
 if(split){const end=parseDateISO(split[2]);return {departure:parseDateISO(split[1],end?end.slice(0,4):undefined),returning:parseDateISO(returning)||end}}
 const options=raw.split(/\s*\/\s*/)
 const last=options.length>1?parseDateISO(options[options.length-1]):''
 return {departure:parseDateISO(options[0],last?last.slice(0,4):undefined)||parseDateISO(raw),returning:parseDateISO(returning)}
}
export function ImportRecords({kind,onClose}:{kind:Kind;onClose:()=>void}) {
 const {addRecord}=useAppStore()
 const [rows,setRows]=useState<string[][]>([]),[map,setMap]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[name,setName]=useState(''),[step,setStep]=useState<'file'|'map'|'review'>('file'),[showErrorDetails,setShowErrorDetails]=useState(false),[excludedFields,setExcludedFields]=useState<string[]>([])
 const load=async(file?:File)=>{
  if(!file)return;setBusy(true);setError('')
  try{
   if(!/\.(csv|xlsx|xls)$/i.test(file.name))throw Error('Choose a CSV or Excel file.')
   const url='https://esm.sh/xlsx@0.18.5';const XLSX=await import(/* @vite-ignore */ url)
   const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false})
   const data=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:'',raw:false}) as unknown[][]
   const clean=data.map(r=>r.map(v=>String(v??''))).filter(r=>r.some(v=>v.trim()))
   if(clean.length<2)throw Error('The first sheet must have a header row and at least one data row.')
   const mapping:Record<string,string>={};fields[kind].forEach(f=>{const i=clean[0].findIndex(h=>h.toLowerCase().replace(/[^a-z0-9]/g,'')===f.toLowerCase());mapping[f]=i<0?'':String(i)})
   setRows(clean);setMap(mapping);setName(file.name);setStep('map')
  }catch(e){setError(e instanceof Error?e.message:'Could not read spreadsheet.')}finally{setBusy(false)}
 }
 const mapped=rows.slice(1).map(row=>{const record=Object.fromEntries(fields[kind].map(f=>[f,map[f]!==''&&map[f]!==undefined?(row[Number(map[f])]||'').trim():'']));if(kind==='package'){const dates=parsePackageDateRange(record.departureDate,record.returnDate);record.departureDate=dates.departure;record.returnDate=dates.returning}return record})
 const invalid=mapped.map((row,i)=>({i,reason:required[kind].filter(f=>!row[f]).join(', ')})).filter(x=>x.reason)
 const numericIssueFields=kind==='package'?['price','availability','estimatedCost'].filter(f=>mapped.some(r=>r[f]!==''&&(!Number.isFinite(Number(r[f]))||(f==='price'&&Number(r[f])<0)))):kind==='lead'&&mapped.some(r=>r.groupSize!==''&&(!Number.isInteger(Number(r.groupSize))||Number(r.groupSize)<1))?['groupSize']:[]
 const numeric=numericIssueFields.some(f=>!excludedFields.includes(f))
 const invalidDates=kind==='package'?mapped.flatMap((r,i)=>{const out:{i:number;field:string;value:string;returnValue:string;reason:string}[]=[];const value=String(rows[i+1]?.[Number(map.departureDate)]||'');const returnValue=String(rows[i+1]?.[Number(map.returnDate)]||'');if(value.trim()&&!r.departureDate)out.push({i,field:'departureDate',value,returnValue,reason:'Departure date could not be read'});if(returnValue.trim()&&!r.returnDate)out.push({i,field:'returnDate',value,returnValue,reason:'Return date could not be read'});if(r.departureDate&&r.returnDate&&r.returnDate<=r.departureDate)out.push({i,field:'returnDate',value,returnValue,reason:'Return date must be after departure'});return out}).filter(x=>!excludedFields.includes(x.field)):[]
 const issueFields=[...new Set([...invalid.flatMap(x=>required[kind].filter(f=>!mapped[x.i][f])),...numericIssueFields,...(kind==='package'?mapped.flatMap((r,i)=>{const out:string[]=[];if(String(rows[i+1]?.[Number(map.departureDate)]||'').trim()&&!r.departureDate)out.push('departureDate');if(String(rows[i+1]?.[Number(map.returnDate)]||'').trim()&&!r.returnDate)out.push('returnDate');if(r.departureDate&&r.returnDate&&r.returnDate<=r.departureDate)out.push('returnDate');return out}):[])])]
 const canSkip=(field:string)=>!required[kind].includes(field)
 const review=()=>{if(required[kind].some(f=>map[f]===''||map[f]===undefined)){setError('Map every required field first.');return}const used=Object.values(map).filter(Boolean);if(new Set(used).size!==used.length){setError('Each source column can only be mapped once.');return}setError('');setStep('review')}
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-label="Import records"><div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-[var(--color-surface)] p-6 shadow-xl" style={{background:'var(--color-surface, white)',color:'var(--color-text, inherit)'}}>
 <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Import {kind} records</h2><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
 {step==='file'?<label className="mt-5 flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed p-10" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void load(e.dataTransfer.files[0])}}><Upload/><span>{busy?'Reading file…':'Drop a CSV or Excel file, or browse'}</span><input type="file" accept=".csv,.xlsx,.xls" hidden onChange={e=>void load(e.target.files?.[0])}/></label>:<>
 <p className="my-3 text-sm">{name} · {rows.length-1} rows · first sheet</p>
 {step==='map'?<><p className="mb-3 text-sm">Match each RouteHQ field to a column. The first row is treated as headers.</p><div className="space-y-2">{fields[kind].map(f=><label key={f} className="flex items-center justify-between gap-3"><span>{f}{required[kind].includes(f)?' *':''}{kind==='package'&&f==='departureDate'?' (or combined date range)':''}</span><select className="max-w-[65%] rounded-lg border p-2" value={map[f]??''} onChange={e=>setMap(m=>({...m,[f]:e.target.value}))}><option value="">Skip column</option>{rows[0]?.map((h,i)=><option key={i} value={String(i)}>{letters(i)} · {h||'Unnamed'}</option>)}</select></label>)}</div><button className="mt-4 rounded-lg bg-orange-600 px-4 py-2 text-white" onClick={review}>Review rows</button></>:<>
 <p className="my-3 text-sm">Review before saving. Problem columns are highlighted. Skip an optional column to leave it out of this import while keeping the other columns.</p>{excludedFields.length>0&&<p className="mb-3 rounded-lg bg-amber-500/10 p-2 text-sm">Skipping {excludedFields.length} column(s): {excludedFields.join(', ')}. All other columns will still be imported.</p>}
 {numeric&&<p>Invalid numeric values. Correct the spreadsheet and re-upload.</p>}
 <div className="max-h-64 overflow-auto"><table><thead><tr><th className="p-2 text-left">Row</th>{fields[kind].filter(f=>map[f]!==''&&map[f]!==undefined).map(f=><th key={f} className={'min-w-32 p-2 text-left align-top '+(issueFields.includes(f)?'bg-red-500/10 text-red-600':'')}><div>{f}</div>{issueFields.includes(f)&&<div className="mt-1 text-xs font-normal">Needs attention</div>}{issueFields.includes(f)&&canSkip(f)&&<label className="mt-2 flex items-center gap-1.5 text-xs font-medium"><input type="checkbox" checked={excludedFields.includes(f)} onChange={e=>setExcludedFields(current=>e.target.checked?[...current,f]:current.filter(x=>x!==f))}/> Skip column</label>}{issueFields.includes(f)&&!canSkip(f)&&<div className="mt-2 text-xs font-medium">Required field</div>}</th>)}</tr></thead><tbody>{mapped.slice(0,100).map((r,i)=><tr key={i}><td>{i+2}</td>{fields[kind].filter(f=>map[f]!==''&&map[f]!==undefined).map(f=><td key={f}>{r[f]}</td>)}</tr>)}</tbody></table></div>
 {(invalid.length>0||invalidDates.length>0||numeric)&&<div className="mt-4 rounded-xl border border-red-500/25 bg-red-500/5 p-3"><div className="flex items-start justify-between gap-3"><div><p className="font-medium text-red-600">Import needs attention</p><p className="mt-1 text-sm opacity-75">{invalid.length+invalidDates.length+(numeric?1:0)} issue(s) found. Review the affected rows before importing.</p></div><button type="button" className="shrink-0 rounded-lg border px-3 py-2 text-sm" onClick={()=>setShowErrorDetails(true)}>View errors</button></div></div>}
 <div className="mt-4 flex gap-3"><button onClick={()=>setStep('map')}>Back</button><button disabled={!!invalid.length||numeric||!!invalidDates.length||busy} className="rounded-lg bg-orange-600 px-4 py-2 text-white disabled:opacity-40" onClick={()=>{mapped.forEach(row=>{const clean=Object.fromEntries(fields[kind].filter(f=>!excludedFields.includes(f)).map(f=>[f,row[f]]));addRecord(kind,clean)});onClose()}}>Import {mapped.length} records</button></div>
 </>}
 <button className="mt-3 text-sm underline" onClick={()=>{setStep('file');setError('')}}>Choose another file</button></>}
 {showErrorDetails&&<div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-labelledby="import-error-title"><div className="max-h-[80vh] w-full max-w-lg overflow-hidden rounded-2xl border shadow-2xl" style={{background:'var(--color-surface, white)',color:'var(--color-text, inherit)'}}><div className="flex items-start justify-between border-b p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-red-600">Import validation</p><h3 id="import-error-title" className="mt-1 text-lg font-semibold">Some rows need attention</h3><p className="mt-1 text-sm opacity-70">{invalid.length+invalidDates.length+(numeric?1:0)} issue(s) found.</p></div><button type="button" aria-label="Close error details" onClick={()=>setShowErrorDetails(false)}><X size={18}/></button></div><div className="max-h-[55vh] space-y-3 overflow-y-auto p-5"><div className="rounded-xl bg-red-500/5 p-3"><p className="text-sm font-medium">Date formats supported</p><p className="mt-1 text-sm opacity-75">Date ranges such as “10 Nov – 24 Nov 2026” are read as departure and return dates. For slash-separated departure options, the first date is used.</p></div>{numeric&&<details open className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Invalid number values</summary><p className="mt-2 text-sm opacity-75">Affected columns: {numericIssueFields.filter(f=>!excludedFields.includes(f)).join(', ')}. These must contain valid numbers, and prices cannot be negative.</p><p className="mt-2 text-sm"><span className="font-medium">Suggested fix:</span> Remove currency symbols and words from numeric cells. Enter a value such as 250000 instead of ₦250,000 or “250k”. Use 0 where a numeric field is intentionally empty.</p></details>}{invalid.map(x=><details key={'required-'+x.i} className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Row {x.i+2}: missing required information</summary><p className="mt-2 text-sm opacity-75">Fill in: {x.reason}.</p><p className="mt-2 text-sm"><span className="font-medium">Suggested fix:</span> Check the column mapping above and map each missing field to the correct spreadsheet column. If the spreadsheet does not contain that information, add it before importing.</p></details>)}{invalidDates.map(x=><details key={'date-'+x.i} className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Row {x.i+2}: {x.reason} ({x.field})</summary><p className="mt-2 break-words text-sm opacity-75">Departure: “{x.value}”{x.returnValue?' · Return: “'+x.returnValue+'”':''}</p><p className="mt-1 text-sm opacity-75">Use a date such as 13 Feb 2027, a range such as 10 Nov – 24 Nov 2026, or slash-separated departure options.</p><p className="mt-2 text-sm"><span className="font-medium">Suggested fix:</span> Edit this cell to use one of those formats. For a travel period, put both dates in the same cell separated by a dash, or map separate departure and return columns. For multiple departure options separated by slashes, the first date will be used.</p></details>)}</div><div className="flex justify-end border-t p-4"><button type="button" className="rounded-lg bg-orange-600 px-4 py-2 text-white" onClick={()=>setShowErrorDetails(false)}>Close</button></div></div></div>}{error&&<p role="alert" className="mt-3 text-red-600">{error}</p>}</div></div>
}
