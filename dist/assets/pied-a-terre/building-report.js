(() => {
  const api = 'https://api.nychousingdata.com';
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
  function filter(selected = '') {
    clearResult();
    const clean = s => s.toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g,'$1').replace(/[^a-z0-9]+/g,' ').trim();
    const terms = clean(search.value).split(' ');
    const rows = catalog.filter(([,label,aliases]) => {
      const field = clean(label+' '+aliases);
      return terms.every(t => field.includes(t));
    });
    building.replaceChildren(new Option(rows.length ? 'Select your building' : 'No matches', ''));
    rows.forEach(([key,label]) => building.add(new Option(label,key)));
    building.value = selected || (rows.length === 1 ? rows[0][0] : '');
    count.textContent = rows.length ? rows.length.toLocaleString('en-US')+' matching '+(rows.length===1?'building':'buildings') :
      'Try a shorter street name. This list covers buildings in our directory.';
  }
  search.addEventListener('input', () => filter());
  building.addEventListener('change', clearResult);
  form.elements.email.addEventListener('input',clearResult);
  function preselect() {
    const row = catalog.find(r=>r[3]===location.hash.slice(1));
    search.value = row ? row[1].split(',')[0] : '';
    filter(row ? row[0] : '');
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
    if (!ready || submit.disabled || !building.value) return;
    clearResult();
    const token = widget != null ? window.turnstile.getResponse(widget) : undefined;
    if(widget != null && !token){status.textContent='Please complete the security check first.';return;}
    const body = JSON.stringify({bbl:building.value,email:form.elements.email.value.trim(),
      source_page:'/pied-a-terre/for-buildings/',turnstile_token:token});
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
