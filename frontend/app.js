const $=s=>document.querySelector(s),view=$('#view');
const year=$('#year');if(year)year.textContent=new Date().getFullYear();
const apiUrl=path=>`${String(globalThis.ZYLO_API_BASE_URL||'').replace(/\/+$/,'')}/api${path}`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const me=()=>JSON.parse(localStorage.zylo||'null'),say=t=>$('#msg').textContent=t;
let cats,filter={search:'',category:'',sort:'',page:1},key=crypto.randomUUID(),renderGeneration=0;
async function api(url,method='GET',body){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
  let r;
  try{r=await fetch(apiUrl(url),{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+(me()?.token||'')},body:body&&JSON.stringify(body),signal:controller.signal})}
  catch(e){if(e.name==='AbortError')throw Error('The store API did not respond within 15 seconds. Please retry.');
    throw Error('The store API could not be reached. Check the connection or API origin, then retry.')}
  finally{clearTimeout(timeout)}
  const j=await r.json().catch(()=>({}));
  if(r.status===401&&me()){delete localStorage.zylo;location.hash='#/login'}
  if(!r.ok||!j.success)throw Error(`The store API returned HTTP ${r.status}${j.message?`: ${j.message}`:''}.`);
  return j.data
}
const field=(n,l,t='text')=>`<input name="${n}" type="${t}" placeholder="${l}" aria-label="${l}" required>`;
const pages={
 async ''(){
  cats??=await api('/categories');
  const list=await api('/products?'+new URLSearchParams(filter));
  const opt=(v,l,c)=>`<option value="${esc(v)}" ${v==c?'selected':''}>${l}</option>`;
  return `<div class="page-intro"><div class="breadcrumbs"><a href="#/">Home</a> / Shop</div><span class="eyebrow">The full collection</span><h1>Shop all</h1><p>Discover useful, everyday pieces across the current ZYLO catalogue.</p></div>
  <form id="find" class="shop-toolbar">
    <label class="sr-only" for="shop-search">Search products</label><input id="shop-search" name="search" type="search" placeholder="Search products" value="${esc(filter.search)}">
    <select name="category" aria-label="Filter by category">${opt('','All categories',filter.category)}${cats.map(c=>opt(c.id,esc(c.name),filter.category)).join('')}</select>
    <select name="sort" aria-label="Sort products">${[['','Featured'],['low','Price: low to high'],['high','Price: high to low'],['new','Newest']].map(a=>opt(...a,filter.sort)).join('')}</select>
    <button class="button" type="submit">Search</button>
  </form>
  <p class="product-count">Showing ${list.length} product${list.length===1?'':'s'} on this page</p>
  <div class="grid">${list.map(card).join('')||'<div class="empty-state"><h2>No products found</h2><p>Try adjusting your search or filters.</p></div>'}</div>
  <div class="pagination"><button class="button secondary" data-page="-1" ${filter.page>1?'':'disabled'}>Previous</button><button class="button secondary" data-page="1" ${list.length<12?'disabled':''}>Next</button></div>`},
 async login(tab='login'){return me()?`<section class="auth-shell"><div class="auth-panel"><a class="auth-brand" href="#/">ZYLO</a><p>Signed in as ${esc(me().user.email)}</p><button class="button secondary" type="button" data-out>Log out</button></div></section>`:`<section class="auth-shell"><div class="auth-panel">
  <a class="auth-brand" href="#/">ZYLO</a><span class="eyebrow">Your account</span>
  <div class="auth-tabs" role="tablist" aria-label="Account access">
    <button class="auth-tab" type="button" role="tab" id="login-tab" aria-controls="login-panel" aria-selected="${tab === 'login'}" ${tab === 'login' ? '' : 'tabindex="-1"'} data-auth-tab="login">Login</button>
    <button class="auth-tab" type="button" role="tab" id="register-tab" aria-controls="register-panel" aria-selected="${tab === 'register'}" ${tab === 'register' ? '' : 'tabindex="-1"'} data-auth-tab="register">Create account</button>
  </div>
  <section id="login-panel" role="tabpanel" aria-labelledby="login-tab" ${tab === 'login' ? '' : 'hidden'}>
    <h1>Login to your account</h1>
    <form class="stack" id="login">
      <label>Email address<input name="email" type="email" autocomplete="email" placeholder="Email address" required></label>
      <label>Password<input id="login-password" name="password" type="password" autocomplete="current-password" placeholder="Password" required></label>
      <button class="password-toggle" type="button" data-password-toggle="login-password" aria-controls="login-password" aria-pressed="false">Show password</button>
      <a class="auth-forgot" href="#/forgot">Forgot password?</a>
      <button class="button" type="submit">Login</button>
    </form>
  </section>
  <section id="register-panel" role="tabpanel" aria-labelledby="register-tab" ${tab === 'register' ? '' : 'hidden'}>
    <h1>Create your account</h1>
    <form class="stack" id="register">
      <label>Full name<input name="name" type="text" autocomplete="name" placeholder="Full name" required></label>
      <label>Email address<input name="email" type="email" autocomplete="email" placeholder="Email address" required></label>
      <label>Phone number<input name="phone" type="tel" autocomplete="tel" placeholder="Phone number" required></label>
      <label>Password<input id="register-password" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="Password (8+ characters)" required></label>
      <label>Confirm password<input id="register-confirm" name="confirm" type="password" autocomplete="new-password" minlength="8" placeholder="Confirm password" required></label>
      <button class="button" type="submit">Create account</button>
    </form>
  </section>
  </div></section>`},
 async cart(){const c=await api('/cart');if(!c.length)return '<section class="empty-state"><span class="eyebrow">Your bag</span><h1>Your cart is empty</h1><p>Find something useful for your everyday.</p><a class="button" href="#/shop">Browse products</a></section>';
  const total=c.reduce((t,i)=>t+i.price*i.quantity,0),saved=c.reduce((t,i)=>t+(i.original_price-i.price)*i.quantity,0),ship=shipFor(total);
  return `<div class="page-intro"><div class="breadcrumbs"><a href="#/">Home</a> / Bag</div><span class="eyebrow">Almost yours</span><h1>Your bag</h1></div><section class="cart-layout"><div class="cart-items">${c.map(i=>`<article class="cart-item"><img src="${esc(i.image||'/img/zylo-fallback.svg')}" alt="${esc(i.name)}"><div class="cart-item-copy"><h2>${esc(i.name)}</h2><p>₹${esc(i.price)} each</p><label>Quantity <input class="cart-quantity" type="number" min="1" max="10" value="${esc(i.quantity)}" data-qty="${esc(i.product_id)}" aria-label="Quantity for ${esc(i.name)}"></label></div><button class="button secondary" type="button" data-remove="${esc(i.id)}">Remove</button></article>`).join('')}</div><aside class="cart-summary"><h2>Order summary</h2><div class="summary-line"><span>Subtotal</span><span>₹${total+saved}</span></div><div class="summary-line"><span>Discount</span><span>−₹${saved}</span></div><div class="summary-line"><span>Delivery</span><span>₹${ship}</span></div><div class="summary-line total"><strong>Total</strong><strong>₹${total+ship}</strong></div><p>Cash on Delivery</p></aside></section><section class="checkout-section"><span class="eyebrow">Delivery</span><h2>Where should we send it?</h2><form class="stack" id="checkout">${[['fullName','Full name'],['email','Email','email'],['phone','Phone','tel'],['address','Address'],['city','City'],['state','State'],['pin','PIN code']].map(a=>field(...a)).join('')}<p>Payment method: Cash on Delivery. No online payment will be collected.</p><button class="button">Place order</button></form></section>`},
 async orders(){const o=await api('/orders');return '<div class="page-intro"><span class="eyebrow">Your account</span><h1>My orders</h1><p>Review your purchases and follow their status.</p></div>'+(o.map(x=>`<article class="order-card"><a href="#/order/${x.id}"><strong>${esc(x.order_number)}</strong></a><span>${new Date(x.created_at).toLocaleDateString()}</span><span>₹${esc(x.total)}</span><span class="order-status">${esc(x.status)}</span><span>COD payment: ${esc(x.payment_status||'PENDING')}</span></article>`).join('')||'<p>No orders yet.</p>')},
 async admin(){const o=await api('/admin/orders');return '<h2>Manage orders</h2>'+(o.map(x=>`<div class="row"><b>${x.order_number}</b> ${esc(x.full_name)}, ${esc(x.city)}, ${esc(x.phone)}, ₹${x.total}<br><select data-status="${x.id}"><option>${x.status}</option>${['Confirmed','Processing','Shipped','Out for Delivery','Delivered','Cancelled'].map(s=>`<option>${s}</option>`).join('')}</select></div>`).join('')||'<p>No orders yet.</p>')}
};
pages.register=async()=>pages.login('register');
pages.shop=pages[''];
async function render(){
  const generation=++renderGeneration;
  const u=me();
  $('#adm').hidden=u?.user.role!=='admin';
  $('#acct').textContent=u?'Account':'Log in';
  const [route,queryString='']=location.hash.slice(2).split('?');
  const query=new URLSearchParams(queryString);
  const page=route||'';
  if(page==='shop'){
    const next={search:'',category:'',sort:'',page:1};
    for(const k of ['search','category','sort','brand','min','max','rating','discount','stock'])
      if(query.has(k))next[k]=query.get(k);
    const p=parseInt(query.get('page'),10);
    if(p>0)next.page=p;
    filter=next;
  }
  let destination=page;
  if(['profile','adminsettings','orders','order','admin','adminproducts','adminorders','adminreports','wishlist'].includes(page.split('/')[0])&&!u)destination='login';
  view.setAttribute('aria-busy','true');
  view.innerHTML='<p class="loading-state" role="status">Loading…</p>';
  try{
    const [name,arg]=destination.split('/');
    const content=await (pages[name]||(async()=>'<section class="error-state"><h2>Page not found</h2><a href="#/">Return home</a></section>'))(arg);
    if(generation!==renderGeneration)return;
    view.innerHTML=content;
    view.setAttribute('aria-busy','false');
    const count=$('#count');
    const wishCount=$('#wish-count');
    if(u){
      const [cartResult,wishlistResult]=await Promise.allSettled([api('/cart'),api('/wishlist')]);
      if(generation!==renderGeneration)return;
      count.textContent=cartResult.status==='fulfilled'?(cartResult.value.length||'0'):'';
      if(wishCount)wishCount.textContent=wishlistResult.status==='fulfilled'?(wishlistResult.value.length||'0'):'';
    }else{
      count.textContent=Object.keys(typeof guest==='function'?guest():{}).length||'0';
      if(wishCount)wishCount.textContent='0';
    }
    if(generation!==renderGeneration)return;
    const activeNav=document.querySelectorAll('.primary-nav a');
    activeNav.forEach(a=>a.classList.toggle('is-current',a.getAttribute('href')===`#/${page}`));
    document.querySelectorAll('.admin-tabs a').forEach(a=>{
      const target=a.getAttribute('href').slice(2);
      if(page===target||page.startsWith(target+'/'))a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    });
    const notice=sessionStorage.getItem('zylo.cartMergeNotice');
    if(notice){sessionStorage.removeItem('zylo.cartMergeNotice');say(notice)}
  }catch(e){
    if(generation!==renderGeneration)return;
    view.setAttribute('aria-busy','false');
    const titles={shop:'Shop all',categories:'Categories',product:'Product details',wishlist:'Wishlist',cart:'Your bag',orders:'My orders',profile:'My account',register:'Create account',admin:'Admin dashboard'};
    const title=titles[destination.split('/')[0]]||'This section';
    view.innerHTML=`<section class="error-state" role="alert"><span class="eyebrow">Live store data unavailable</span><h1>${esc(title)} is temporarily unavailable.</h1><p>${esc(e.message)} No product prices or inventory have been substituted.</p><button class="button" type="button" data-retry>Try again</button><a class="button secondary" href="#/">Return to home</a></section>`;
    say(e.message);
  }
}
const act=async f=>{say('');try{await f();await render()}catch(e){say(e.message)}};
view.addEventListener('submit',e=>{e.preventDefault();const id=e.target.id,d=Object.fromEntries(new FormData(e.target)),btn=e.submitter||e.target.querySelector('button:not([type]),button[type="submit"]');if(btn)btn.disabled=true;
  act(async()=>{if(id==='find'){filter={...d,page:1};location.hash='#/shop?'+new URLSearchParams(filter)}else if(id==='checkout'){const o=await api('/orders','POST',{...d,requestKey:key});key=crypto.randomUUID();location.hash='#/order/'+o.id}else{localStorage.zylo=JSON.stringify(await api('/auth/'+id,'POST',d));try{await mergeCart()}catch(error){if(!me())throw error;sessionStorage.setItem('zylo.cartMergeNotice',`Signed in, but the saved cart could not be fully transferred. It remains saved here; sign out and retry later. ${error.message}`)}location.hash='#/'}}).finally(()=>{if(btn)btn.disabled=false})});
view.addEventListener('click',e=>{const d=e.target.dataset;
  if(d.authTab){
    for(const tab of view.querySelectorAll('[data-auth-tab]')){
      const selected=tab.dataset.authTab===d.authTab;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex=selected?0:-1;
      document.getElementById(`${tab.dataset.authTab}-panel`).hidden=!selected;
    }
  }
  if(d.passwordToggle){
    const input=document.getElementById(d.passwordToggle),visible=input.type==='password';
    input.type=visible?'text':'password';
    e.target.textContent=visible?'Hide password':'Show password';
    e.target.setAttribute('aria-pressed',String(visible));
  }
  if(d.add){if(!me())return location.hash='#/login';act(async()=>{await api('/cart','POST',{productId:d.add,quantity:1});say('Added to cart')})}
  if(d.cat){const target='#/shop?category='+encodeURIComponent(d.cat);if(location.hash===target)render();else location.hash=target}
  if(d.remove)act(()=>api('/cart/'+d.remove,'DELETE'));
  if(d.page){filter.page=Math.max(1,(Number(filter.page)||1)+Number(d.page));const target='#/shop?'+new URLSearchParams(filter);if(location.hash===target)render();else location.hash=target}
  if('retry' in d)render();
  if('out' in d)act(()=>delete localStorage.zylo)});
view.addEventListener('keydown',e=>{
  if(!e.target.matches('[role="tab"][data-auth-tab]')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();
  const tabs=[...view.querySelectorAll('[role="tab"][data-auth-tab]')],current=tabs.indexOf(e.target);
  const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(current+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
  tabs[next].click();
  tabs[next].focus();
});
view.addEventListener('change',e=>{const d=e.target.dataset,v=e.target.value;
  if(d.qty)act(()=>api('/cart','POST',{productId:d.qty,quantity:+v}));
  if(d.status)act(()=>api(`/admin/orders/${d.status}/status`,'PUT',{status:v}))});
document.querySelector('#header-search')?.addEventListener('submit',e=>{
  e.preventDefault();
  filter={search:new FormData(e.currentTarget).get('search')||'',category:'',sort:'',page:1};
  const query=new URLSearchParams(filter);
  const target='#/shop?'+query;
  if(location.hash===target)render();else location.hash=target;
});
document.querySelector('#menu-toggle')?.addEventListener('click',e=>{
  const nav=$('#primary-nav'),open=nav.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded',String(open));
  e.currentTarget.setAttribute('aria-label',open?'Close navigation':'Open navigation');
});
document.querySelector('#primary-nav')?.addEventListener('click',e=>{
  if(e.target.closest('a')){$('#primary-nav').classList.remove('open');$('#menu-toggle').setAttribute('aria-expanded','false')}
});
view.addEventListener('error',e=>{
  const image=e.target;
  if(image instanceof HTMLImageElement&&!image.dataset.fallbackApplied){
    image.dataset.fallbackApplied='true';
    image.src='/img/zylo-fallback.svg';
  }
},true);
addEventListener('hashchange',()=>{scrollTo({top:0,behavior:'instant'});say('');render().then(()=>scrollTo({top:0,behavior:'instant'}))});
