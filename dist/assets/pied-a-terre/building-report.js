(() => {
  const api = 'https://api.nychousingdata.com';
  function sourcePageWithUtm(path) {
    const u = (new URLSearchParams(location.search).get('utm_source') || '').toLowerCase();
    return /^[a-z0-9_-]{1,32}$/.test(u) ? path + '?utm_source=' + u : path;
  }
  const form = document.getElementById('building-report');
  const search = form.elements.street, building = form.elements.property;
  const status = document.getElementById('report-status'), submit = form.querySelector('button');
  const link = document.getElementById('building-download');
  const count = document.getElementById('choice-count');
  let catalog = [], widget, ready = false;
  function clearResult() {
    link.hidden = true;
    link.removeAttribute('href');
    if (ready) status.textContent = '';
  }
  const choices = document.getElementById('choices');
  let matches = [], active = -1;
  const clean = s => s.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g,'$1').replace(/[^a-z0-9]+/g,' ').trim();
  function close() {
    active=-1;
    choices.hidden=true;
    search.setAttribute('aria-expanded','false');
    search.removeAttribute('aria-activedescendant');
  }
  function select(row) {
    close();
    building.value=row[0];
    search.value=row[1];
    search.setCustomValidity('');
    count.textContent='Selected: '+row[1];
  }
  function filter() {
    close();
    clearResult();
    building.value='';
    search.setCustomValidity('');
    const q=clean(search.value);
    if(!q){count.textContent='Start typing and choose your building.';return;}
    const terms=q.split(' ');
    const rows=catalog.filter(([,label,aliases])=>{
      const key=clean(label+' '+aliases);
      return terms.every(t=>key.includes(t));
    });
    const exact=rows.find(r=>r[1]===search.value);
    if(exact){select(exact);return;}
    matches=rows.slice(0,8);
    choices.replaceChildren();
    count.textContent=rows.length>8?'Showing 8 of '+rows.length+' matches. Keep typing to narrow the list.':
      rows.length?'Choose a building from the list.':'No match. Try a shorter street name.';
    if(!rows.length)return;
    matches.forEach((row,i)=>{
      const option=document.createElement('li');
      option.id='building-choice-'+i;
      option.setAttribute('role','option');
      option.textContent=row[1];
      option.addEventListener('mousedown',e=>e.preventDefault());
      option.addEventListener('click',()=>select(row));
      choices.append(option);
    });
    choices.hidden=false;
    search.setAttribute('aria-expanded','true');
  }
  search.addEventListener('input',filter);
  search.addEventListener('focus',()=>{if(!building.value)filter()});
  search.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();close();return;}
    if(e.key==='Enter'&&!choices.hidden){
      e.preventDefault();
      if(active>=0||matches.length===1)select(matches[Math.max(0,active)]);
      return;
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return;
    if(choices.hidden)filter();
    if(choices.hidden)return;
    e.preventDefault();
    active=e.key==='ArrowDown'?(active+1)%matches.length:(active<=0?matches.length:active)-1;
    Array.from(choices.children).forEach((li,i)=>li.setAttribute('aria-selected',String(i===active)));
    const li=choices.children[active];
    search.setAttribute('aria-activedescendant',li.id);
    li.scrollIntoView({block:'nearest'});
  });
  document.addEventListener('pointerdown',e=>{if(e.target!==search&&!choices.contains(e.target))close()});
  form.addEventListener('focusin',e=>{if(e.target!==search)close()});
  form.elements.email.addEventListener('input',clearResult);
  function preselect() {
    clearResult();
    const row=catalog.find(r=>r[3]===location.hash.slice(1));
    if(row)select(row);
    else filter();
  }
  addEventListener('hashchange',preselect);
  async function load(url) {
    const response = await fetch(url,{credentials:'omit'});
    if (!response.ok) throw Error();
    return response.json();
  }
  Promise.all([load('./directory.json'),load(api+'/health')]).then(([rows,health])=>{
    catalog=rows;
    preselect();
    if (!health.building_reports) throw Error();
    function enable(){ ready=true; submit.disabled=false; status.textContent=''; }
    if (!health.turnstile_site_key) return enable();
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.onload=()=>{
      widget=window.turnstile.render('#building-check',{sitekey:health.turnstile_site_key, size:'flexible',theme:'auto'});
      enable();
    };
    script.onerror=()=>{status.textContent='The security check could not load. Reload the page to try again.';};
    document.head.appendChild(script);
  }).catch(()=>{status.textContent='Reports are temporarily unavailable. Please reload or use the building directory below.';});
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if (!ready || submit.disabled) return;
    if (!building.value) {
      search.focus();
      search.setCustomValidity('Choose a matching building from the list.');
      search.reportValidity();
      return;
    }
    clearResult();
    const token = widget != null ? window.turnstile.getResponse(widget) : undefined;
    if(widget != null && !token){status.textContent='Please complete the security check first.';return;}
    const body = JSON.stringify({bbl:building.value,email:form.elements.email.value.trim(),
      consent_deadline_emails:Boolean(form.elements.consent&&form.elements.consent.checked),
      source_page:sourcePageWithUtm('/pied-a-terre/for-buildings/'),turnstile_token:token});
    const fields=[search,building,form.elements.email,submit];
    fields.forEach(f=>f.disabled=true);
    status.textContent='Preparing your link…';
    try {
      const res=await fetch(api+'/v1/report/free',{method:'POST',headers:{'Content-Type':'application/json'},body,credentials:'omit',signal:AbortSignal.timeout(30000)});
      if (!res.ok) {
        status.textContent=({403:'Please complete the security check again.',422:'Check your building and use a permanent email address.',429:'Request limit reached. Please try again later.'})[res.status] || 'Unable to prepare the report. Try again later.';
        return;
      }
      const result=await res.json(), url=new URL(result.download_url);
      if(url.origin!==api || url.pathname!=='/v1/report/building/'+building.value+'.pdf') throw Error();
      link.href=url.href;
      link.hidden=false;
      status.textContent=(result.emailed?'Your report is ready. Check your inbox or open it below.':result.email_queued?'Email delivery is delayed. Open the report below.':'Email delivery is unavailable. Open the report below.')+' This link expires in '+Math.round(result.expires_in_seconds/60)+' minutes.';
      link.focus();
    } catch { status.textContent='Please check your connection and try again.'; }
    finally {
      fields.forEach(f=>f.disabled=false);
      if(widget!=null) window.turnstile.reset(widget);
    }
  });
})();
