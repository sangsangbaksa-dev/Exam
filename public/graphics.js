const paths = {
 home:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 timer:'M9 2h6 M12 5a8 8 0 1 1 0 16 8 8 0 0 1 0-16z M12 9v4l3 2 M18 6l2-2',
 history:'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4',
 pulse:'M2 14h4l3-9 5 15 3-10 2 4h3',settings:'M3 7h5m4 0h9M3 17h10m4 0h4 M8 4v6h4V4z M13 14v6h4v-6z',
 calendar:'M4 5h16v16H4z M8 2v6m8-6v6M4 10h16', monitor:'M3 4h18v13H3z M8 21h8 M12 17v4',
 play:'M7 4l13 8-13 8z', pause:'M7 4h3v16H7z M14 4h3v16h-3z',check:'M4 12l5 5L20 6',
 volume:'M3 9h4l5-5v16l-5-5H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
 book:'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1z M12 6v14',
 math:'M4 5h16v14H4z M7 9h4m-2-2v4m4 3h4m-4 2h4',
 english:'M2 18l5-13 5 13 M4 14h6 M14 12q6-5 6 2v5m0-5q-7-1-6 3 0 3 6 0',
 historySubject:'M3 9l9-6 9 6z M5 19h14 M3 21h18 M6 11v6m6-6v6m6-6v6',
 inquiry:'M9 3h6m-5 0v6l-6 10q-1 2 2 2h12q3 0 2-2L14 9V3 M7 15h10',
 clock:'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18z M12 7v5l3 2',list:'M8 6h13M8 12h13M8 18h13 M3 6h1m-1 6h1m-1 6h1',
 chev:'m9 5 7 7-7 7',close:'M5 5l14 14M19 5 5 19', flag:'M5 21V3m0 1q4-3 8 0 3 2 7 0v9q-4 2-7 0-4-3-8 0',
 chart:'M3 20h18 M6 16v-5m6 5V4m6 12V8', target:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18z M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
 layers:'m2 8 10-5 10 5-10 5z M3 12l9 5 9-5M3 16l9 5 9-5', save:'M4 4h13l3 3v13H4z M8 4v6h8V4 M8 20v-6h8v6',
 edit:'m4 16 11-11 4 4L8 20l-5 1z M14 6l4 4',trash:'M3 6h18M8 6V3h8v3M6 6l1 15h10l1-15',
 sound:'M2 10v4m4-7v10m4-14v18m4-15v12m4-10v8m4-6v4', menu:'M3 6h18M3 12h18M3 18h18',
 moon:'M19 16A8 8 0 0 1 8 5a9 9 0 1 0 11 11z'
};
export function icon(name,size=20){return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>';}
export const subjectIcons={korean:'book',math:'math',english:'english',history:'historySubject',inquiry:'inquiry'};
export function clockArt(){
 const ticks=Array.from({length:60},(_,i)=>'<line x1="120" y1="25" x2="120" y2="'+(i%5===0?'37':'30')+'" stroke-width="'+(i%5===0?'3':'1')+'" transform="rotate('+i*6+' 120 120)"/>').join('');
 const numbers=Array.from({length:12},(_,i)=>{const a=(i+1)*Math.PI/6;return '<text x="'+(120+Math.sin(a)*71)+'" y="'+(121-Math.cos(a)*71)+'">'+(i+1)+'</text>';}).join('');
 return '<svg class="dial" viewBox="0 0 240 240" aria-hidden="true"><circle cx="120" cy="120" r="116" fill="#123d38" stroke="#83a298" stroke-width="1"/><circle cx="120" cy="120" r="110" fill="#e7e9dd" stroke="#0e2b28" stroke-width="5"/><circle cx="120" cy="120" r="102" fill="#f3f1e5" stroke="#b8c0af"/><g stroke="#253e35">'+ticks+'</g><g class="numerals">'+numbers+'</g><g stroke-linecap="round"><path data-hand="h" d="M120 124v-48" stroke="#17382e" stroke-width="7"/><path data-hand="m" d="M120 130v-78" stroke="#17382e" stroke-width="4"/><path data-hand="s" d="M120 137V36" stroke="#db643f" stroke-width="1.8"/></g><circle cx="120" cy="120" r="5" fill="#e77143"/><circle cx="120" cy="120" r="2" fill="#234c3d"/></svg>';
}
export function positionClock(root,start,elapsed=0){
 const [h,m]=start.split(':').map(Number),seconds=(h*60+m)*60+elapsed/1000;
 for(const [hand,angle] of [['h',seconds/120],['m',seconds/10],['s',seconds*6]]) root.querySelectorAll('[data-hand="'+hand+'"]').forEach(el=>el.setAttribute('transform','rotate('+angle%360+' 120 120)'));
}
