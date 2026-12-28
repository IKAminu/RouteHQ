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
 const raw=value.trim().replace(/\\s*\\([^)]*\\)\\s*$/,'').trim();if(!raw)return ''
 let year='',month='',day=''
 const iso=raw.match(/^(\\d{4})-(\\d{1,2})-(\\d{1,2})$/)
 const dayMonth=raw.match(/^(\\d{1,2})\\s+([A-Za-z]{3,9})\\.?[,]?(?:\\s+(\\d{4}))?$/)
 const monthDay=raw.match(/^([A-Za-z]{3,9})\\.?\\s+(\\d{1,2})[,]?(?:\\s+(\\d{4}))?$/)
 const numeric=raw.match(/^(\\d{1,2})[\\/.-](\\d{1,2})[\\/.-](\\d{4})$/)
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
 const raw=departure.trim().replace(/\\s*\\([^)]*\\)\\s*$/,'').trim()
 if(!raw)return {departure:'',returning:parseDateISO(returning)}
 const split=raw.match(/^(.+?)\\s+(?:–|—|\\bto\\b)\\s+(.+)$/i)
 if(split){const end=parseDateISO(split[2]);return {departure:parseDateISO(split[1],end?end.slice(0,4):undefined),returning:parseDateISO(returning)||end}}
 const options=raw.split(/\\s*\\/\\s*/)
 const last=options.length>1?parseDateISO(options[options.length-1]):''
 return {departure:parseDateISO(options[0],last?last.slice(0,4):undefined)||parseDateISO(raw),returning:parseDateISO(returning)}
}
export function ImportRecords({kind,onClose}:{kind:Kind;onClose:()=>void}) {
 const {addRecord}=useAppStore()
 const [rows,setRows]=useState<string[][]>([]),[map,setMap]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[name,setName]=useState(''),[step,setStep]=useState<'file'|'map'|'review'>('file')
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
 const numeric=kind==='package'?mapped.some(r=>!Number.isFinite(Number(r.price))||Number(r.price)<0|| (r.availability!==''&&!Number.isFinite(Number(r.availability)))||(r.estimatedCost!==''&&!Number.isFinite(Number(r.estimatedCost)))):kind==='lead'?mapped.some(r=>r.groupSize!==''&&(!Number.isInteger(Number(r.groupSize))||Number(r.groupSize)<1)):false
 const invalidDates=kind==='package'?mapped.map((r,i)=>({i,value:rows[i+1]?.[Number(map.departureDate)]||'',returnValue:rows[i+1]?.[Number(map.returnDate)]||''})).filter(x=>{const r=mapped[x.i];return (String(x.value).trim()&&!r.departureDate)||(String(x.returnValue).trim()&&!r.returnDate)||(!!r.departureDate&&!!r.returnDate&&r.returnDate<=r.departureDate)}):[]
 const review=()=>{if(required[kind].some(f=>map[f]===''||map[f]===undefined)){setError('Map every required field first.');return}const used=Object.values(map).filter(Boolean);if(new Set(used).size!==used.length){setError('Each source column can only be mapped once.');return}setError('');setStep('review')}
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-label="Import records"><div className="max-h-[90vh] w-full max-w-2xl overflow-auto rounded-2xl bg-[var(--color-surface)] p-6 shadow-xl" style={{background:'var(--color-surface, white)',color:'var(--color-text, inherit)'}}>
 <div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Import {kind} records</h2><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
 {step==='file'?<label className="mt-5 flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed p-10" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void load(e.dataTransfer.files[0])}}><Upload/><span>{busy?'Reading file…':'Drop a CSV or Excel file, or browse'}</span><input type="file" accept=".csv,.xlsx,.xls" hidden onChange={e=>void load(e.target.files?.[0])}/></label>:<>
 <p className="my-3 text-sm">{name} · {rows.length-1} rows · first sheet</p>
 {step==='map'?<><p className="mb-3 text-sm">Match each RouteHQ field to a column. The first row is treated as headers.</p><div className="space-y-2">{fields[kind].map(f=><label key={f} className="flex items-center justify-between gap-3"><span>{f}{required[kind].includes(f)?' *':''}{kind==='package'&&f==='departureDate'?' (or combined date range)':''}</span><select className="max-w-[65%] rounded-lg border p-2" value={map[f]??''} onChange={e=>setMap(m=>({...m,[f]:e.target.value}))}><option value="">Skip column</option>{rows[0]?.map((h,i)=><option key={i} value={String(i)}>{letters(i)} · {h||'Unnamed'}</option>)}</select></label>)}</div><button className="mt-4 rounded-lg bg-orange-600 px-4 py-2 text-white" onClick={review}>Review rows</button></>:<>
 <p className="my-3 text-sm">Review before saving. {invalid.length ? invalid.length+' rows have missing required values.': 'All required values are present.'}</p>
 {numeric&&<p>Invalid numeric values. Correct the spreadsheet and re-upload.</p>}
 <div className="max-h-64 overflow-auto"><table><thead><tr><th>Row</th>{fields[kind].filter(f=>map[f]!==''&&map[f]!==undefined).map(f=><th key={f}>{f}</th>)}</tr></thead><tbody>{mapped.slice(0,100).map((r,i)=><tr key={i}><td>{i+2}</td>{fields[kind].filter(f=>map[f]!==''&&map[f]!==undefined).map(f=><td key={f}>{r[f]}</td>)}</tr>)}</tbody></table></div>
 {invalid.slice(0,10).map(x=><p key={x.i} className="text-red-600">Row {x.i+2}: missing {x.reason}</p>)}{invalidDates.slice(0,10).map(x=><p key={x.i} className="text-red-600">Row {x.i+2}: “{x.value}” is not a valid date or date range. Use YYYY-MM-DD or 13 Feb 2027 – 14 Mar 2027. Map a separate return-date column to Return date.</p>)}
 <div className="mt-4 flex gap-3"><button onClick={()=>setStep('map')}>Back</button><button disabled={!!invalid.length||numeric||!!invalidDates.length||busy} className="rounded-lg bg-orange-600 px-4 py-2 text-white disabled:opacity-40" onClick={()=>{mapped.forEach(row=>addRecord(kind,row));onClose()}}>Import {mapped.length} records</button></div>
 </>}
 <button className="mt-3 text-sm underline" onClick={()=>{setStep('file');setError('')}}>Choose another file</button></>}
 {error&&<p role="alert" className="mt-3 text-red-600">{error}</p>}</div></div>
}
