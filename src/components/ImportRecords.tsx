import { useMemo, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { supabase } from '@/lib/supabase'

type Kind = 'lead' | 'customer' | 'package' | 'product' | 'booking' | 'payment' | 'supplier-cost' | 'supplier-payment'
type Field = { key:string; label:string; required?:boolean }
const schemas:Record<Kind,Field[]> = {
 lead:[{key:'name',label:'Full name',required:true},{key:'phone',label:'Phone',required:true},{key:'email',label:'Email'},{key:'service',label:'Service',required:true},{key:'status',label:'Status'},{key:'source',label:'Source'},{key:'followUp',label:'Follow-up date'},{key:'city',label:'City'},{key:'groupSize',label:'Group size'},{key:'travelPeriod',label:'Travel period'},{key:'preferredDepartureDate',label:'Preferred departure'},{key:'departureLocation',label:'Departure location'},{key:'state',label:'State'}],
 customer:[{key:'name',label:'Full name',required:true},{key:'phone',label:'Phone',required:true},{key:'email',label:'Email'},{key:'nationality',label:'Nationality'},{key:'city',label:'City'}],
 product:[{key:'name',label:'Product name',required:true},{key:'category',label:'Product type',required:true},{key:'supplier',label:'Supplier'},{key:'cost',label:'Cost'},{key:'price',label:'Selling price',required:true},{key:'status',label:'Status'},{key:'notes',label:'Notes'}],
 package:[{key:'code',label:'Package code',required:true},{key:'name',label:'Package name',required:true},{key:'category',label:'Category',required:true},{key:'destination',label:'Destination',required:true},{key:'duration',label:'Duration',required:true},{key:'price',label:'Selling price',required:true},{key:'estimatedCost',label:'Estimated cost'},{key:'availability',label:'Available places'},{key:'status',label:'Status'},{key:'departureLocation',label:'Departure location'},{key:'departureDate',label:'Departure date'},{key:'returnDate',label:'Return date'},{key:'sourceAgent',label:'Supplier'},{key:'notes',label:'Notes'}],
 booking:[{key:'reference',label:'Booking reference'},{key:'customer',label:'Customer name or reference',required:true},{key:'package',label:'Package name or code'},{key:'agreedPrice',label:'Agreed price',required:true},{key:'partySize',label:'Number of travellers',required:true},{key:'bookingDate',label:'Booking date'},{key:'departureDate',label:'Departure date',required:true},{key:'returnDate',label:'Return date',required:true},{key:'status',label:'Booking status'},{key:'supplier',label:'Supplier'},{key:'historical',label:'Historical record (true/false)'},{key:'travellerNames',label:'Traveller names (separate with semicolons)'},{key:'travellerNationalities',label:'Traveller nationalities (same order, optional)'},{key:'travellerPassportExpiry',label:'Traveller passport expiry dates (same order, optional)'}],
 payment:[{key:'reference',label:'Payment reference'},{key:'customer',label:'Customer name or reference',required:true},{key:'booking',label:'Booking reference'},{key:'package',label:'Package name or code'},{key:'purpose',label:'Payment purpose'},{key:'amount',label:'Amount received',required:true},{key:'date',label:'Date received',required:true},{key:'method',label:'Payment method'},{key:'status',label:'Payment status'},{key:'transactionReference',label:'Transaction reference'},{key:'historical',label:'Historical record (true/false)'}],
 'supplier-cost':[{key:'booking',label:'Booking reference'},{key:'supplier',label:'Supplier name',required:true},{key:'category',label:'Cost description',required:true},{key:'amount',label:'Total supplier cost',required:true},{key:'dueDate',label:'Due date',required:true}],
 'supplier-payment':[{key:'supplier',label:'Supplier name',required:true},{key:'category',label:'Supplier cost description',required:true},{key:'amount',label:'Amount paid',required:true},{key:'date',label:'Date paid',required:true},{key:'method',label:'Payment method'},{key:'reference',label:'Payment reference'}]
}
const issueSuggestion=(issue:string)=>{
 if(issue.startsWith('Missing '))return 'Check the column mapping and fill in this required value in the source spreadsheet.'
 if(issue.startsWith('Invalid number:'))return 'Use a plain number greater than zero where required. Remove currency symbols, commas or other text.'
 if(issue.startsWith('Invalid date:'))return 'Use a valid date such as 2026-11-10 or 10 Nov 2026. Check that the day exists in that month.'
 if(issue.startsWith('Unknown product type:'))return 'Use one of the supported product types: Visa, Ticket, Hotel, Transport or Custom.'
 if(issue.startsWith('Unknown status:')||issue.startsWith('Unknown payment status')||issue.startsWith('Unknown booking status'))return 'Replace this with a status supported by RouteHQ, or leave it blank to use the default status.'
 if(issue.startsWith('Unknown payment method:'))return 'Use Bank Transfer, Cash, POS or Other.'
 if(issue.startsWith('Customer not found:'))return 'Check the customer name or reference. The customer must already exist in this agency.'
 if(issue.startsWith('Booking not found:'))return 'Check the booking reference. Import or create the booking first, or leave this optional reference blank.'
 if(issue.startsWith('Package not found:'))return 'Check the package name or code. The package must already exist in this agency.'
 if(issue.includes('does not belong to this customer'))return 'Check that the booking and customer references belong to the same customer.'
 if(issue.includes('Return date must be after departure'))return 'Correct the dates so the return date is later than the departure date.'
 if(issue.includes('Traveller names count'))return 'Make the number of traveller names match the number of travellers, or correct the party size.'
 if(issue.includes('exceed the booking balance'))return 'Reduce the imported payment amount or check for payments already recorded against this booking.'
 if(issue.includes('exceed the supplier cost balance'))return 'Reduce the payment amount or review payments already recorded against this supplier cost.'
 if(issue.includes('exceed available package places'))return 'Reduce the number of travellers or increase the package availability before importing.'
 if(issue.startsWith('Supplier cost not found'))return 'Check the supplier and cost description. The matching supplier cost must exist before importing its payment.'
 return 'Review the row values and references, correct the source spreadsheet, then upload it again.'
}
const dateKeys=['date','bookingDate','departureDate','returnDate','dueDate','followUp','preferredDepartureDate']
const date=(v:string)=>{
 const s=v.trim();if(!s)return ''
 let year='',month='',day=''
 const iso=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:T.*)?$/)
 const numeric=s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/)
 const dayMonth=s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?[,]?\s+(\d{4})$/)
 const monthDay=s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})[,]?\s+(\d{4})$/)
 const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
 if(iso){year=iso[1];month=iso[2];day=iso[3]}
 else if(numeric){day=numeric[1];month=numeric[2];year=numeric[3]}
 else if(dayMonth){day=dayMonth[1];month=String(months.indexOf(dayMonth[2].slice(0,3).toLowerCase())+1);year=dayMonth[3]}
 else if(monthDay){month=String(months.indexOf(monthDay[1].slice(0,3).toLowerCase())+1);day=monthDay[2];year=monthDay[3]}
 if(!year||!month||!day||Number(month)<1||Number(month)>12)return ''
 const parsed=new Date(Date.UTC(Number(year),Number(month)-1,Number(day)))
 if(parsed.getUTCFullYear()!==Number(year)||parsed.getUTCMonth()+1!==Number(month)||parsed.getUTCDate()!==Number(day))return ''
 return year+'-'+month.padStart(2,'0')+'-'+day.padStart(2,'0')
}
const parseFlexibleDate=(value:string,year?:string)=>{
 const raw=value.trim().replace(/\s*\([^)]*\)\s*$/,'').trim();if(!raw)return ''
 const direct=date(raw);if(direct)return direct
 if(!year)return ''
 const dayMonth=raw.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?$/)
 const monthDay=raw.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})$/)
 if(dayMonth)return date(dayMonth[1]+' '+dayMonth[2]+' '+year)
 if(monthDay)return date(monthDay[1]+' '+monthDay[2]+' '+year)
 return ''
}
const parsePackageDateRange=(value:string)=>{
 const cleaned=value.trim().replace(/\s*\([^)]*\)\s*$/,'').trim()
 if(!cleaned)return null
 const split=cleaned.match(/^(.+?)\s+(?:–|—|\bto\b|-)\s+(.+)$/i)
 if(split){
  const end=parseFlexibleDate(split[2]);if(!end)return null
  let start=parseFlexibleDate(split[1],end.slice(0,4));if(!start)return null
  if(start>=end&&Number(start.slice(5,7))>Number(end.slice(5,7)))start=parseFlexibleDate(split[1],String(Number(end.slice(0,4))-1))
  if(!start||start>=end)return null
  return {departureDate:start,returnDate:end}
 }
 const options=cleaned.split(/\s*\/\s*/)
 if(options.length>1){
  const last=parseFlexibleDate(options[options.length-1])
  const departure=parseFlexibleDate(options[0],last?last.slice(0,4):undefined)||parseFlexibleDate(options[0])
  return departure?{departureDate:departure,returnDate:''}:null
 }
 return null
}
const norm=(v:string)=>v.trim().toLowerCase()
const letters=(i:number)=>{let s='';for(i++;i>0;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
export function ImportRecords({kind,onClose}:{kind:Kind;onClose:()=>void}) {
 const {addRecord,importRecords,customers,bookings,packages,supplierCosts,payments}=useAppStore()
 const fields=schemas[kind], required=fields.filter(f=>f.required).map(f=>f.key)
 const [rows,setRows]=useState<string[][]>([]),[mapping,setMapping]=useState<Record<string,string>>({}),[error,setError]=useState(''),[busy,setBusy]=useState(false),[filename,setFilename]=useState(''),[step,setStep]=useState<'file'|'map'|'review'>('file'),[skipProblematic,setSkipProblematic]=useState(false)
 const load=async(file?:File)=>{if(!file)return;setBusy(true);setError('');try{if(!/\.(csv|xlsx|xls)$/i.test(file.name))throw Error('Choose a CSV or Excel file.');const XLSX=await import(/* @vite-ignore */ 'https://esm.sh/xlsx@0.18.5');const wb=XLSX.read(await file.arrayBuffer(),{type:'array',cellDates:false});const data=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:'',raw:false}) as unknown[][];const clean=data.map(r=>r.map(v=>String(v??''))).filter(r=>r.some(v=>v.trim()));if(clean.length<2)throw Error('The first sheet must contain a header and at least one data row.');const m:Record<string,string>={};fields.forEach(f=>{const i=clean[0].findIndex(h=>norm(String(h)).replace(/[^a-z0-9]/g,'')===f.key.toLowerCase().replace(/[^a-z0-9]/g,''));m[f.key]=i<0?'':String(i)});setRows(clean);setMapping(m);setFilename(file.name);setStep('map')}catch(e){setError(e instanceof Error?e.message:'Could not read spreadsheet.')}finally{setBusy(false)}}
 const raw=rows.slice(1).map(row=>Object.fromEntries(fields.map(f=>[f.key,mapping[f.key]!==''&&mapping[f.key]!==undefined?(row[Number(mapping[f.key])]||'').trim():''])))
 const resolve=<T extends {id:string;reference?:string;name?:string;code?:string}>(list:T[],value:string):T|undefined=>{const q=norm(value);return list.find(x=>norm(x.reference||'')===q||norm(x.code||'')===q||norm(x.name||'')===q)}
 const prepared=useMemo(()=>raw.map((r,i)=>{const out:{values:Record<string,string>;issues:string[]}={values:{...r},issues:[]};const v=out.values
  required.forEach(k=>{if(!v[k]?.trim())out.issues.push('Missing '+(fields.find(f=>f.key===k)?.label||k))})
  const numKeys=kind==='booking'?['agreedPrice','partySize']:kind==='payment'||kind==='supplier-cost'||kind==='supplier-payment'?['amount']:kind==='product'?['cost','price']:kind==='package'?['price','estimatedCost','availability']:kind==='lead'?['groupSize']:[]
  numKeys.forEach(k=>{if(v[k]!==''&&(!Number.isFinite(Number(v[k]))||Number(v[k])<0||(k==='partySize'||k==='groupSize')&&!Number.isInteger(Number(v[k]))||['agreedPrice','amount','price'].includes(k)&&Number(v[k])<=0))out.issues.push('Invalid number: '+k)})
  if(kind==='package'&&v.departureDate){const range=parsePackageDateRange(v.departureDate);if(range){v.departureDate=range.departureDate;if(!v.returnDate)v.returnDate=range.returnDate}}
  dateKeys.filter(k=>fields.some(f=>f.key===k)).forEach(k=>{if(v[k]){const parsed=date(v[k]);if(!parsed)out.issues.push('Invalid date: '+k);else v[k]=parsed}})
  const enums:Record<string,string[]>={status:kind==='product'?['Active','Archived']:kind==='booking'?['Enquiry','Pending Confirmation','Confirmed','In Preparation','Ready for Travel','Travelling','Completed','Cancelled']:kind==='payment'?['Pending','Confirmed','Reversed','Failed']:kind==='package'?['Draft','Active','Fully Booked','Unavailable','Archived']:kind==='lead'?['New','Contacted','Follow-up Required','Interested','Nurture','Converted','Not Interested','Lost']:[]}
  if(kind==='product'&&v.category){const category=['Visa','Ticket','Hotel','Transport','Custom'].find(x=>norm(x)===norm(v.category));if(!category)out.issues.push('Unknown product type: '+v.category);else v.category=category}
  if(v.status){const match=enums.status.find(x=>norm(x)===norm(v.status));if(enums.status.length&&!match)out.issues.push('Unknown status: '+v.status);else if(match)v.status=match}
  if(v.method){const match=['Bank Transfer','Cash','POS','Other'].find(x=>norm(x)===norm(v.method)||norm(x).replace(/ /g,'_')===norm(v.method));if(!match)out.issues.push('Unknown payment method: '+v.method);else v.method=match}
  if(kind==='booking'&&!v.status)v.status='Pending Confirmation'
  if(kind==='payment'&&!v.status)v.status='Confirmed'
  if((kind==='payment'||kind==='supplier-payment')&&!v.method)v.method='Other'
  if(kind==='booking'||kind==='payment'){
   const customer=resolve(customers,v.customer);if(!customer)out.issues.push('Customer not found: '+v.customer);else v.customerId=customer.id
   if(kind==='booking'){if(v.returnDate&&v.departureDate&&v.returnDate<=v.departureDate)out.issues.push('Return date must be after departure');const names=(v.travellerNames||'').split(/[;,|]+/).map(x=>x.trim()).filter(Boolean);if(names.length&&names.length!==Number(v.partySize||1))out.issues.push('Traveller names count must match number of travellers');const p=resolve(packages,v.package);if(v.package&&!p)out.issues.push('Package not found: '+v.package);if(p)v.packageId=p.id;if(v.returnDate&&v.departureDate&&v.returnDate<=v.departureDate)out.issues.push('Return date must be after departure')}
   else {const b=resolve(bookings,v.booking);if(v.booking&&!b)out.issues.push('Booking not found: '+v.booking);if(b){if(customer&&b.customerId!==customer.id)out.issues.push('Booking does not belong to this customer');else v.bookingId=b.id}const p=resolve(packages,v.package);if(v.package&&!p)out.issues.push('Package not found: '+v.package);if(p)v.packageId=p.id}
  }
  if(kind==='supplier-cost'){const b=resolve(bookings,v.booking);if(v.booking&&!b)out.issues.push('Booking not found: '+v.booking);if(b)v.bookingId=b.id}
  if(kind==='supplier-payment'){const c=supplierCosts.find(x=>norm(x.supplier)===norm(v.supplier)&&norm(x.category)===norm(v.category));if(!c)out.issues.push('Supplier cost not found for '+v.supplier+' · '+v.category);else v.supplierCostId=c.id}
  if(kind==='payment'&&v.status&&!['Pending','Confirmed','Reversed','Failed'].map(norm).includes(norm(v.status)))out.issues.push('Unknown payment status')
  if(kind==='booking'&&v.status&&!['Enquiry','Pending Confirmation','Confirmed','In Preparation','Ready for Travel','Travelling','Completed','Cancelled'].map(norm).includes(norm(v.status)))out.issues.push('Unknown booking status')
  
  return out}),[rows,mapping,customers,bookings,packages,supplierCosts,kind])
 const cumulativeIssues=useMemo(()=>{const issues=new Map<number,string[]>();const add=(i:number,message:string)=>issues.set(i,[...(issues.get(i)||[]),message]);const paymentTotals=new Map<string,number>();const supplierTotals=new Map<string,number>();const bookingReservations=new Map<string,number>();prepared.forEach((item,i)=>{const v=item.values;if(item.issues.length)return;if(kind==='payment'&&v.bookingId&&norm(v.status||'Confirmed')==='confirmed'){const current=paymentTotals.get(v.bookingId)||0;const existing=payments.filter(p=>p.bookingId===v.bookingId&&p.status==='Confirmed').reduce((sum,p)=>sum+p.amount,0);const next=current+Number(v.amount);const booking=bookings.find(b=>b.id===v.bookingId);if(booking&&existing+next>booking.agreedPrice)add(i,'Imported confirmed payments exceed the booking balance');paymentTotals.set(v.bookingId,next)}if(kind==='supplier-payment'&&v.supplierCostId){const current=supplierTotals.get(v.supplierCostId)||0;const cost=supplierCosts.find(x=>x.id===v.supplierCostId);const existing=supplierCosts.find(x=>x.id===v.supplierCostId)?.paid||0;const next=current+Number(v.amount);if(cost&&existing+next>cost.amount)add(i,'Imported payments exceed the supplier cost balance');supplierTotals.set(v.supplierCostId,next)}if(kind==='booking'&&v.packageId){const current=bookingReservations.get(v.packageId)||0;const next=current+Number(v.partySize||1);const pkg=packages.find(p=>p.id===v.packageId);if(pkg&&pkg.availability!==null&&next>pkg.availability)add(i,'Imported bookings exceed available package places');bookingReservations.set(v.packageId,next)}});return issues},[prepared,kind,payments,bookings,supplierCosts,packages])
 const valid=prepared.filter((x,i)=>!x.issues.length&&!(cumulativeIssues.get(i)?.length))
 const invalid=prepared.map((x,i)=>({...x,issues:[...x.issues,...(cumulativeIssues.get(i)||[])],i})).filter(x=>x.issues.length)
 const review=()=>{if(required.some(k=>mapping[k]===''||mapping[k]===undefined)){setError('Map every required field first.');return}const used=Object.values(mapping).filter(Boolean);if(new Set(used).size!==used.length){setError('Each source column can only be mapped once.');return}setError('');setStep('review')}
 const canImport=invalid.length===0||skipProblematic
 const submit=async()=>{if(!canImport)return;const vals=valid.map(x=>x.values);try{if(['booking','payment','supplier-cost','supplier-payment'].includes(kind))importRecords(kind as 'booking'|'payment'|'supplier-cost'|'supplier-payment',vals);else if(kind==='product'){const {data,error}=await supabase!.rpc('get_my_agency_context');const ctx=Array.isArray(data)?data[0]:data;if(error||!ctx?.agency_id)throw error||new Error('Agency workspace not found');const payload=vals.map(v=>({agency_id:ctx.agency_id,name:v.name.trim(),category:v.category,supplier:v.supplier||null,cost_minor:Math.round(Number(v.cost||0)*100),price_minor:Math.round(Number(v.price)*100),status:v.status||'Active',notes:v.notes||null}));const {error:saveError}=await supabase!.from('agency_products').insert(payload);if(saveError)throw saveError}else vals.forEach(v=>addRecord(kind as 'lead'|'customer'|'package',v));onClose()}catch(e){setError(e instanceof Error?e.message:'Could not import records')}}
 return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" role="dialog" aria-modal="true" aria-label="Import records"><div className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-2xl bg-[var(--color-surface)] p-6 shadow-xl" style={{background:'var(--color-surface, white)',color:'var(--color-text, inherit)'}}><div className="flex items-center justify-between"><div><h2 className="text-xl font-semibold">Import {kind==='supplier-cost'?'supplier costs':kind==='supplier-payment'?'supplier payments':kind==='product'?'products':kind+' records'}</h2><p className="mt-1 text-sm opacity-70">Import historical or current records from a CSV or Excel spreadsheet.</p></div><button aria-label="Close" onClick={onClose}><X size={18}/></button></div>
 {step==='file'?<label className="mt-5 flex cursor-pointer flex-col items-center gap-3 rounded-xl border border-dashed p-10" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void load(e.dataTransfer.files[0])}}><Upload/><span>{busy?'Reading file…':'Drop a CSV or Excel file, or browse'}</span><input type="file" accept=".csv,.xlsx,.xls" hidden onChange={e=>void load(e.target.files?.[0])}/></label>:<><p className="my-3 text-sm">{filename} · {rows.length-1} rows · first sheet</p>
 {step==='map'?<><p className="mb-3 text-sm">Match spreadsheet columns to RouteHQ fields. Required fields are marked with an asterisk. Customer, booking and package references must match records already in this agency.</p><div className="grid gap-2 sm:grid-cols-2">{fields.map(f=><label key={f.key} className="flex items-center justify-between gap-3"><span className="text-sm">{f.label}{f.required?' *':''}</span><select className="max-w-[62%] rounded-lg border p-2" value={mapping[f.key]??''} onChange={e=>setMapping(m=>({...m,[f.key]:e.target.value}))}><option value="">Skip column</option>{rows[0]?.map((h,i)=><option key={i} value={String(i)}>{letters(i)} · {h||'Unnamed'}</option>)}</select></label>)}</div><button className="mt-4 rounded-lg bg-orange-600 px-4 py-2 text-white" onClick={review}>Review import</button></>:<>
 <div className="my-3 flex flex-wrap gap-3 text-sm"><span className="rounded-lg bg-emerald-500/10 px-3 py-2">{valid.length} rows ready</span><span className={`rounded-lg px-3 py-2 ${invalid.length?'bg-red-500/10':'bg-emerald-500/10'}`}>{invalid.length} rows need attention</span></div>
 {invalid.length>0&&<div className="mb-3 rounded-xl border border-red-500/30 p-3"><p className="font-medium">Review the issues before importing</p><p className="mt-1 text-sm opacity-75">Problematic rows are not selected for import automatically. Review each issue and its suggested fix below. Correct the spreadsheet and upload it again, or explicitly choose to skip the problematic rows.</p><label className="mt-3 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-orange-600" checked={skipProblematic} onChange={e=>setSkipProblematic(e.target.checked)}/><span><strong>Skip all {invalid.length} problematic rows</strong><span className="block opacity-70">Only the {valid.length} rows without issues will be imported.</span></span></label></div>}
 <div className="max-h-[48vh] overflow-auto rounded-lg border"><table className="w-full text-sm"><thead><tr><th className="p-2 text-left">Row</th><th className="p-2 text-left">Review and suggested fix</th>{fields.map(f=><th className="p-2 text-left" key={f.key}>{f.label}</th>)}</tr></thead><tbody>{prepared.slice(0,150).map((x,i)=>{const issues=[...x.issues,...(cumulativeIssues.get(i)||[])];return <tr key={i} className={issues.length?'bg-red-500/5':''}><td className="p-2 align-top">{i+2}</td><td className="min-w-64 p-2 align-top">{issues.length?<div className="space-y-2">{issues.map((issue,j)=><div key={j}><p className="font-medium text-red-600">{issue}</p><p className="mt-1 text-xs opacity-75">Suggested fix: {issueSuggestion(issue)}</p></div>)}</div>:<span className="text-emerald-600">Ready to import</span>}</td>{fields.map(f=><td className="p-2 align-top" key={f.key}>{x.values[f.key]}</td>)}</tr>})}</tbody></table></div>
 {prepared.length>150&&<p className="mt-2 text-xs opacity-65">Showing the first 150 of {prepared.length} rows. All rows are still included in validation.</p>}
 <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><button onClick={()=>setStep('map')}>Back to column mapping</button><div className="flex items-center gap-3"><button disabled={!valid.length||busy||!canImport} className="rounded-lg bg-orange-600 px-4 py-2 text-white disabled:opacity-40" onClick={submit}>Import {valid.length} {valid.length===1?'row':'rows'}</button></div></div>
 {invalid.length>0&&!skipProblematic&&<p className="mt-2 text-right text-xs opacity-70">To import the valid rows now, select “Skip all problematic rows” above. Otherwise, correct the spreadsheet and upload it again.</p>}
 </>}</>}
 {error&&<p role="alert" className="mt-3 text-red-600">{error}</p>}</div></div>
}
