(async () => {
  const panel = document.querySelector('#find-building');
  const input = panel.querySelector('input'), type = panel.querySelector('select');
  const list = panel.querySelector('ul'), more = panel.querySelector('button');
  const status = panel.querySelector('[role=status]');
  const tables = [...document.querySelectorAll('.story-table-wrap table')];
  const clean = s => s.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g,'$1').replace(/[^a-z0-9]+/g,' ').trim();
  let rows;
  try {
    const res = await fetch(new URL('../../pied-a-terre/buildings/search.json?v=22a',document.currentScript.src));
    if (!res.ok) return;
    const directory = await res.json();
    const local = new Set(tables.flatMap(t=>[...t.querySelectorAll('a')].map(a=>a.pathname)));
    rows = directory.filter(([path])=>path.startsWith('/pied-a-terre/building/') && (!tables.length || local.has(path)))
      .map(([path,label,alias,kind])=>({path,label,kind,key:clean(label+' '+alias)}));
    if (!rows.length || (tables.length && local.size!==rows.length)) return;
  } catch { return; }
  let matches, shown;
  function show() {
    const end = Math.min(shown+12,matches.length);
    for (;shown<end;shown++) {
      const row = matches[shown], li=document.createElement('li'), a=document.createElement('a');
      a.href=row.path;
      a.textContent=row.label;
      li.append(a); list.append(li);
    }
    more.hidden=shown>=matches.length;
    status.textContent=matches.length ? 'Showing '+shown+' of '+matches.length.toLocaleString('en-US')+' matches' : 'No matches here. Try a shorter street name or choose all buildings.';
  }
  function filterTables(q, selectedType) {
    const terms = q ? q.split(' ') : [];
    const byPath = new Map(rows.map(r => [r.path, r]));
    for (const t of tables) {
      let visible = 0;
      for (const tr of t.querySelectorAll('tbody tr')) {
        const a = tr.querySelector('a');
        const info = a ? byPath.get(a.pathname) : null;
        const okType = !selectedType || (info && info.kind === selectedType);
        const okText = !terms.length || (info && terms.every(term => info.key.includes(term)));
        const showRow = okType && okText;
        tr.hidden = !showRow;
        if (showRow) visible++;
      }
      const box = t.parentElement;
      const hint = box.previousElementSibling?.classList.contains('dir-hint') ? box.previousElementSibling : null;
      const heading = (hint ? hint.previousElementSibling : box.previousElementSibling);
      const hasMatches = visible > 0;
      box.hidden = !hasMatches && Boolean(q || selectedType);
      if (hint) hint.hidden = box.hidden || t.scrollHeight <= box.clientHeight;
      if (heading && /^H[23]$/.test(heading.tagName)) heading.hidden = box.hidden;
    }
  }
  function filter() {
    const q=clean(input.value);
    list.replaceChildren(); shown=0; more.hidden=true;
    filterTables(q, type.value);
    list.hidden=!q&&!type.value;
    if(list.hidden){status.textContent=rows.length.toLocaleString('en-US')+' buildings in this directory';return;}
    const terms=q.split(' ').filter(Boolean);
    matches=rows.filter(r=>(!type.value||type.value===r.kind)&&terms.every(t=>r.key.includes(t)));
    show();
  }
  input.addEventListener('input',filter);
  type.addEventListener('change',filter);
  more.addEventListener('click',()=>{const n=shown;show();list.children[n]?.firstChild.focus();});
  filter(); panel.hidden=false;
  for (const t of tables) {
    const box=t.parentElement;
    box.tabIndex=0;
    box.setAttribute('role','region');
    box.setAttribute('aria-label',box.previousElementSibling.previousElementSibling.textContent+' building list');
    if(t.scrollHeight>box.clientHeight){
      const hint=document.createElement('p');hint.className='dir-hint';
      hint.textContent='Scroll within the list for more buildings.';
      box.before(hint);
    }
  }
})();
