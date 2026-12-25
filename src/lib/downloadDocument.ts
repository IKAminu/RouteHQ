// Browser-side A4 PDF export. Each page is rendered at print resolution.
export async function downloadDocument(html:string, filename:string) {
 const frame=document.createElement('iframe');
 frame.style.cssText='position:fixed;left:-10000px;top:0;width:794px;height:1123px;border:0';
 document.body.appendChild(frame);
 try {
  await new Promise<void>((resolve,reject)=>{frame.onload=()=>resolve();frame.onerror=()=>reject(new Error('Could not prepare document'));frame.srcdoc=html});
  const doc=frame.contentDocument; if(!doc) throw new Error('Document unavailable');
  await doc.fonts.ready;
  await Promise.all(Array.from(doc.images).map(img=>img.decode().catch(()=>{})));
  const canvasUrl='https://esm.sh/html2canvas@1.4.1';
  const {default:html2canvas}=await import(/* @vite-ignore */ canvasUrl);
  doc.querySelectorAll('.footer,.print').forEach(el=>el.remove());
  const style=doc.createElement('style');style.textContent='body{margin:0!important;padding:24px!important;max-width:none!important;box-shadow:none!important;width:794px!important}';doc.head.appendChild(style);
  const canvas=await html2canvas(doc.body,{scale:2,useCORS:true,backgroundColor:'#ffffff',windowWidth:794});
  const pdfUrl='https://esm.sh/jspdf@3.0.3';
  const {jsPDF}=await import(/* @vite-ignore */ pdfUrl);
  const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4'});
  const pageHeight=297, margin=12, footer=15, width=210-2*margin, usable=pageHeight-margin-footer;
  const scale=canvas.width/width, slice=Math.floor(usable*scale);
  const agency=doc.querySelector('.head .agency-name')?.textContent || 'Agency';
  const count=Math.max(1,Math.ceil(canvas.height/slice));
  for(let i=0;i<count;i++){
   if(i) pdf.addPage();
   const part=document.createElement('canvas');part.width=canvas.width;part.height=Math.min(slice,canvas.height-i*slice);
   const ctx=part.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');
   ctx.fillStyle='#fff';ctx.fillRect(0,0,part.width,part.height);
   ctx.drawImage(canvas,0,i*slice,canvas.width,part.height,0,0,part.width,part.height);
   pdf.addImage(part.toDataURL('image/jpeg',0.96),'JPEG',margin,margin,width,part.height/scale);
   pdf.setDrawColor(210);pdf.line(margin,282,198,282);pdf.setFont('helvetica','normal');pdf.setFontSize(8);pdf.setTextColor(90);
   pdf.text(agency.slice(0,45),margin,288);pdf.text('Created by RouteHQ  |  '+(i+1)+' / '+count,198,288,{align:'right'});
  }
  pdf.save(filename.replace(/[^a-zA-Z0-9_-]/g,'_')+'.pdf');
 } finally {frame.remove()}
}
