let range={from:'',to:''};
pages.adminreports=async()=>{const [r,reviewResult,c]=await Promise.all([api('/admin/reports?'+new URLSearchParams(range)),api('/admin/reviews').then(reviews=>({reviews})).catch(error=>({error})),api('/categories')]);
  const total=r.sales.reduce((t,x)=>t+x.value,0);
  return tabs+`<h2>Sales report</h2><form data-range><label>From <input type="date" name="from" value="${range.from}"></label><label>To <input type="date" name="to" value="${range.to}"></label><button>Show</button></form><p><b>Delivered revenue: ₹${total}</b></p>${bars(r.sales)}<h3>Orders by status</h3>${bars(r.statuses)}<h3>Product performance</h3>${r.products.map(p=>`<div class="row">${esc(p.name)}: ${p.units} sold, ₹${p.amount}</div>`).join('')||'<p>No delivered sales in this period.</p>'}
  <h2>Reviews</h2>${reviewResult.error?`<p class="service-notice" role="status">Review management is unavailable with the current store database. ${esc(reviewResult.error.message||'')}</p>`:reviewResult.reviews.map(x=>`<div class="row">${esc(x.product)}, ${x.rating}/5 by ${esc(x.name)}<br>${esc(x.comment)} <button data-unreview="${x.id}">Remove</button></div>`).join('')||'<p>No reviews yet.</p>'}
  <h2>Categories</h2>${c.map(x=>`<form class="row" data-rename="${x.id}"><input name="name" value="${esc(x.name)}" aria-label="Category name" required><button>Rename</button><button type="button" data-uncat="${x.id}">Delete</button></form>`).join('')}`};
view.addEventListener('submit',e=>{const d=e.target.dataset;if(d.range===undefined&&!d.rename)return;e.preventDefault();e.stopImmediatePropagation();
  const body=Object.fromEntries(new FormData(e.target));
  act(async()=>{if(d.rename){await api('/categories/'+d.rename,'PUT',body);cats=undefined;say('Category renamed')}else range=body})},true);
view.addEventListener('click',e=>{const d=e.target.dataset;if(!d.unreview&&!d.uncat)return;
  if(e.target.textContent!=='Confirm')return e.target.textContent='Confirm';
  act(async()=>{await api(d.unreview?'/admin/reviews/'+d.unreview:'/categories/'+d.uncat,'DELETE');cats=undefined})});
