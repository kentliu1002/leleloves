// Static artwork from the approved iPad design. No assignment content enters these SVGs.
const symbols = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs>
<linearGradient id="pearl" x1="0" y1="0" x2="1" y2=".4"><stop stop-color="#b3d9ff"/><stop offset=".4" stop-color="#fff"/><stop offset=".7" stop-color="#ecf7ff"/><stop offset="1" stop-color="#90b2ff"/></linearGradient>
<linearGradient id="rose" x1=".2" y1="0" x2=".95" y2=".7"><stop stop-color="#ffb45d"/><stop offset=".43" stop-color="#ff7254"/><stop offset="1" stop-color="#e93960"/></linearGradient>
<linearGradient id="sun" x1="0" y1="0" x2=".5" y2=".95"><stop stop-color="#fffbb3"/><stop offset=".5" stop-color="#ffdb4f"/><stop offset="1" stop-color="#ff9d18"/></linearGradient>
<linearGradient id="aqua" x2=".8" y2="1"><stop stop-color="#b3fffd"/><stop offset=".5" stop-color="#56e3e4"/><stop offset="1" stop-color="#169fbf"/></linearGradient>
<linearGradient id="ocean" x2=".85" y2=".9"><stop stop-color="#5fa7ff"/><stop offset=".6" stop-color="#4a6bf0"/><stop offset="1" stop-color="#3239c3"/></linearGradient>
<linearGradient id="paper" x2="0" y2="1"><stop stop-color="#ffffee"/><stop offset="1" stop-color="#ffd992"/></linearGradient>
<path id="shine" d="M0-6Q.7-.8 6 0Q1 1 0 6Q-1 1-6 0Q-1-1 0-6" fill="currentColor"/>
<symbol id="rocket" viewBox="0 0 118 102">
<path d="M-14 83Q-5 45 46 58T109 34" fill="none" stroke="#6794eb" opacity=".65" stroke-width="1.5" stroke-linecap="round" stroke-dasharray="3 6"/>
<g color="#ffdd68"><use href="#shine" transform="translate(23 25) scale(1.4)"/><use href="#shine" transform="translate(99 65) scale(.95)"/></g>
<g color="#80f8ff"><use href="#shine" transform="translate(88 87) scale(.7)"/><circle cx="42" cy="12" r="1.7"/><circle cx="13" cy="44" r="1.9"/></g>
<g transform="rotate(42 58 50)">
<path d="M48 77 Q45 89 58 107 Q72 88 68 77" fill="url(#rose)"/><path d="M51 77 Q50 85 58 99Q66 86 65 77" fill="url(#sun)"/>
<path d="M42 47Q23 59 28 84L47 72M74 47Q93 59 88 84L69 72" fill="url(#rose)"/>
<path d="M44 68L48 80H68L72 68" fill="url(#ocean)"/><path d="M58 1Q26 28 44 72Q58 77 72 72Q90 28 58 1" fill="url(#pearl)"/>
<path d="M58 1Q47 10 43 24Q58 28 73 24Q69 10 58 1" fill="url(#rose)"/><path d="M55 10L50 18" stroke="#ffdfc1" stroke-linecap="round" stroke-width="3"/>
<circle cx="58" cy="43" r="12.8" fill="#fff"/><circle cx="58" cy="43" r="10.8" fill="#2a539f"/><circle cx="58" cy="43" r="8.1" fill="url(#aqua)"/><path d="M53 42Q54 38 58 38" stroke="white" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M58 60Q51 67 58 85Q65 67 58 60" fill="url(#rose)"/></g></symbol>
<symbol id="star" viewBox="0 0 48 48"><path d="M21 5Q24-1 27 5L32 15 44 17Q49 18 45 22L36 31 38 43Q39 47 34 45L24 39 13 45Q8 47 9 42L11 31 3 23Q-2 18 5 17L16 15Z" fill="url(#sun)" stroke="#ffca55" stroke-width="1.4"/><path d="M7 20L18 18 23 8" fill="none" stroke="#fffad2" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></symbol>
<symbol id="book" viewBox="0 0 64 64">
<path d="M3 14L31 18 60 14 61 52Q43 50 32 56Q21 50 3 52Z" fill="#f2734d" stroke="#ff865a" stroke-width="2.3" stroke-linejoin="round"/>
<path d="M6 12Q21 9 32 16V53Q21 46 6 48Z" fill="url(#paper)"/><path d="M58 12Q43 9 32 16V53Q43 46 58 48Z" fill="url(#pearl)"/>
<path d="M32 17V52M12 22Q19 21 26 25M12 29Q19 28 26 32M12 36Q19 35 23 37M38 25Q46 21 52 22M38 32Q45 28 52 29M38 39Q42 36 47 36" stroke="#b48452" stroke-linecap="round" stroke-width="2" fill="none" opacity=".78"/><path d="M44 11L51 10V26L48 23 44 26Z" fill="url(#rose)"/></symbol>
<symbol id="math" viewBox="0 0 64 64">
<g transform="rotate(-7 32 32)"><path fill-rule="evenodd" d="M5 53Q3 54 6 50L49 7Q53 4 53 9V54ZM25 45H44V26Z" fill="url(#sun)" stroke="#ffde78" stroke-width="2" stroke-linejoin="round"/><path d="M44 13l4 4M37 20l4 4M30 27l4 4M23 34l4 4M16 41l4 4" stroke="#b77921" stroke-width="2"/></g>
<g transform="rotate(-34 29 33)"><rect x="24" y="5" width="9" height="40" rx="2" fill="url(#aqua)"/><rect x="24" y="5" width="9" height="8" rx="2" fill="url(#rose)"/><path d="M24 44L28.5 55 33 44" fill="#ffebc9"/></g></symbol>
<symbol id="horn" viewBox="0 0 64 64">
<g transform="rotate(-16 32 32)"><path d="M16 34V53Q17 58 26 55L24 34" fill="url(#ocean)"/><rect x="6" y="20" width="23" height="21" rx="6" fill="url(#sun)"/><path d="M22 20Q38 17 46 8V52Q35 42 22 41Z" fill="url(#pearl)"/><ellipse cx="47" cy="30" rx="9" ry="23" fill="url(#rose)"/><ellipse cx="48" cy="30" rx="5.2" ry="17.5" fill="#9b3d40"/><path d="M44 24C52 23 52 37 44 36" fill="#ffd46c"/></g></symbol>
<symbol id="deck" viewBox="0 0 145 131"><g color="#ffd761"><use href="#shine" transform="translate(25 18) scale(1.45)"/><use href="#shine" transform="translate(120 100) scale(1.5)"/><use href="#shine" transform="translate(136 44)"/></g>
<g transform="rotate(-13 60 65)"><rect x="23" y="28" width="71" height="89" rx="11" fill="#3930b5"/><rect x="23" y="23" width="71" height="89" rx="11" fill="url(#aqua)"/><path d="M37 44H68M37 53H77" stroke="#e3f8ff" stroke-width="4" stroke-linecap="round"/></g>
<g transform="rotate(12 85 58)"><rect x="48" y="19" width="73" height="90" rx="11" fill="#e98b35"/><rect x="48" y="14" width="73" height="90" rx="11" fill="url(#paper)" stroke="#fff7de" stroke-width="2"/><path d="M95 14H108V35L101 30 95 35" fill="url(#rose)"/><text x="84.5" y="72" font-family="Arial Rounded MT Bold,Arial,sans-serif" font-size="36" font-weight="900" letter-spacing="-2" fill="#403794" text-anchor="middle">Aa</text><path d="M67 84H102" stroke-width="5" stroke-linecap="round" stroke="#eda553"/></g></symbol>
</defs></svg>`
const lines={
eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
printer:'<path d="M6 8V3h12v5M6 17H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M6 11h1m2 6.5h6"/>',
camera:'<path d="M3 7a1 1 0 0 1 1-1h3l2-3h6l2 3h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8Z"/><circle cx="12" cy="12.7" r="4"/>',
chev:'<path d="m9 6 6 6-6 6"/>',
timer:'<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
check:'<path d="M4 12.5 9.4 18 20 6"/>',
checkin:'<circle cx="12" cy="12" r="9.5"/><path d="m7.5 12 3.1 3.1 5.9-6"/>',
circle:'<circle cx="12" cy="12" r="9"/>',
pen:'<path d="M20 9 8 21l-5 1 1-5L16 5l4 4Zm-6-2 4 4M4 17l4 4M16 5l2-2a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3l-2 2"/>',
read:'<path d="M2 5Q7 3 12 6Q16 3 22 5v14Q17 17 12 20Q7 17 2 19V5Zm10 1v14"/>',
close:'<path d="M6 6l12 12M18 6 6 18"/>',
list:'<path d="M10 5h10M10 12h10M10 19h10M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2"/>',
copy:'<rect x="6" y="3" width="15" height="16" rx="2"/><path d="M3 7v12q0 3 3 3h11M10 8h7M10 12h5"/>',
calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7.5 3v4m9-4v4M3 11h18"/>',
refresh:'<path d="M21 10a9 9 0 0 0-15.6-4L3 9m0-6v6h6M3 14a9 9 0 0 0 15.6 4l2.4-3m0 6v-6h-6"/>',
speaker:'<path d="M3 10v4q0 1 2 1h3l10 4V5L8 9H5q-2 0-2 1M8 9v6l1 5H6l-1-5M21 10v4"/>'
}

export function TaskSymbols() {
  return <div aria-hidden dangerouslySetInnerHTML={{__html:symbols}}/>
}
export function art(name:string, className='art') {
  return <svg className={className} aria-hidden><use href={'#'+name}/></svg>
}
export function icon(name:keyof typeof lines,size=19) {
  return <svg width={size} height={size} aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.95} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{__html:lines[name]}}/>
}
