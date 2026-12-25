
export type Brand = {brand_primary?:string|null;brand_secondary?:string|null;brand_accent?:string|null}
const hex=(s:string|null|undefined,f:string)=>s && /^#[0-9a-f]{6}$/i.test(s)?s:f
export function brandColors(a:Brand){return {primary:hex(a.brand_primary,'#F97316'),secondary:hex(a.brand_secondary,'#111111'),accent:hex(a.brand_accent,'#FED7AA')}}
export function illustration(kind:'travel'|'invoice'|'receipt'){
 const common='<path d="M0 80 Q90 25 180 80 T360 80" fill="none" stroke="var(--accent)" stroke-width="18"/>'
 const art=kind==='travel'?'<g transform="translate(55 14) rotate(-8 35 30)"><rect width="50" height="65" rx="5" fill="var(--primary)"/><circle cx="25" cy="30" r="12" fill="none" stroke="var(--accent)" stroke-width="3"/><path d="M13 30h24M25 18v24" stroke="var(--accent)"/></g><path d="M125 20l35 9 35-14v52l-35 13-35-9z" fill="var(--accent)"/><path d="M160 29v51" stroke="var(--secondary)" opacity=".3"/><g transform="translate(235 22)"><rect width="60" height="50" rx="9" fill="var(--primary)"/><path d="M20 0v-10h20V0" fill="none" stroke="var(--secondary)" stroke-width="5"/></g>':kind==='invoice'?'<g fill="var(--accent)"><path d="M65 80V35l20-20 20 20v45zM125 80V25l20-20 20 20v55zM185 80V35l20-20 20 20v45zM245 80V25l20-20 20 20v55z"/></g>':'<g transform="translate(70 15) rotate(-8)"><rect width="85" height="52" rx="8" fill="var(--primary)"/><rect x="10" y="12" width="18" height="13" rx="3" fill="var(--accent)"/></g><g transform="translate(200 12) rotate(8)"><path d="M0 0h65v65l-8-5-8 5-8-5-8 5-8-5-8 5-8-5-9 5z" fill="var(--accent)"/><path d="M12 18h40M12 28h40M12 38h28" stroke="var(--primary)" stroke-width="3"/></g>'
 return '<svg class="illustration" viewBox="0 0 360 90" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+common+art+'</svg>'
}
