const $ = id => document.getElementById(id);
const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const paths={
  spark:'M10 3c1 7 2 8 8 9-6 1-7 2-8 9-1-7-2-8-8-9 6-1 7-2 8-9ZM19 2v6m-3-3h6',
  search:'M19 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0ZM16.5 16 22 21.5',
  user:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM15.5 9a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0ZM5.5 19.4C7 13 17 13 18.5 19.4',
  calendar:'M3 7c0-2 1-3 3-3h12q3 0 3 3v12q0 2-2 2H5q-2 0-2-2V7ZM7 2v4m10-4v4M3 10h18M7 14h.1m5 0h.1m5 0h.1M7 17h.1m5 0h.1',
  history:'M2.5 4v5h5M3 9a9.3 9.3 0 1 1 0 6m9-8v5l3 2',
  clock:'M21 13a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM10 1h4m-2 0v3m0 9 4-4m2-3 2-2',
  edit:'M17 14v5q0 2-2 2H5q-2 0-2-2V7q0-2 2-2h6m-3 8 10-10q1-1 2 0l1 1q1 1 0 2L11 16l-4 1 1-4Zm8-8 3 3',
  shuffle:'M3 6h2c6 0 7 12 13 12h3m-4-4 4 4-4 4M3 18h2c2 0 3-1 4.5-3m5-7C16 6 17 6 19 6h2m-4-4 4 4-4 4',
  cloud:'M7 19H6a5 5 0 0 1-1-10 7 7 0 0 1 13.5-1A5.6 5.6 0 0 1 19 19h-2M9 15l2 2 4-5',
  disk:'M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6',
  book:'M3 4q6-1 9 2 3-3 9-2v15q-5-1-9 2-4-3-9-2zM12 6v15',
  paper:'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M8 8h8M8 12h8M8 16h4',
  flag:'M5 21V4c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  archive:'M5 7v13h14V7M3 3h18v4H3zM9 11h6',
  arrow:'M5 12h14m-6-6 6 6-6 6',prev:'M19 12H5m6-6-6 6 6 6',right:'m9 6 6 6-6 6',
  down:'m6 9 6 6 6-6',ok:'m4 12 5 5L20 6',x:'M6 6l12 12M6 18 18 6',enter:'M20 5v10H4m5-5-5 5 5 5',
  import:'M4 16v4h16v-4M12 16V3M7 8l5-5 5 5',export:'M4 16v4h16v-4M12 3v13m-5-5 5 5 5-5',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'
};
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
const btn=(action,text,cls='btn',attr='')=>`<button class="${cls}" data-action="${action}" ${attr}>${text}</button>`;
function popup(title,html,buttons=''){
  const d=$('dialog');
  d.innerHTML=`<div class="between"><h2 id="dialog-title">${title}</h2>${btn('close',icon('x'),'quiet','aria-label="关闭"')}</div>${html}${buttons?`<div class="tools">${buttons}</div>`:''}`;
  if(!d.open)d.showModal();
}
