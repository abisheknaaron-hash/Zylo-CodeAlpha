const guest=()=>{try{return JSON.parse(localStorage.zcart)||{}}catch{return {}}};
const saveGuest=c=>localStorage.zcart=JSON.stringify(c);
async function mergeCart(){const items=Object.entries(guest());for(const [productId,quantity] of items)await api('/cart','POST',{productId,quantity});delete localStorage.zcart}
const memberCart=pages.cart;
pages.cart=async()=>{if(me())return memberCart();
  const c=guest(),items=(await Promise.all(Object.keys(c).map(i=>api('/products/'+i).catch(()=>null)))).filter(Boolean);
  if(!items.length)return '<h2>Your cart is empty</h2><a class="cta" href="#/shop">Browse products</a>';
  const total=items.reduce((t,p)=>t+p.price*c[p.id],0);
  return `<div class="page-intro"><span class="eyebrow">Saved in this browser</span><h1>Your bag</h1><p>Sign in or create an account to place your Cash on Delivery order.</p></div><section class="cart-layout"><div class="cart-items">${items.map(p=>`<article class="cart-item"><img src="${esc(p.image||'/img/zylo-fallback.svg')}" alt=""><div class="cart-item-copy"><h2><a href="#/product/${p.id}">${esc(p.name)}</a></h2><p>₹${esc(p.price)} each</p><label>Quantity <input class="cart-quantity" type="number" min="1" max="10" value="${esc(c[p.id])}" data-gqty="${esc(p.id)}" aria-label="Quantity for ${esc(p.name)}"></label></div><button class="button secondary" data-gremove="${esc(p.id)}">Remove</button></article>`).join('')}</div><aside class="cart-summary"><h2>Order summary</h2><div class="summary-line"><span>Items</span><span>₹${total}</span></div><div class="summary-line"><span>Delivery</span><span>₹${shipFor(total)}</span></div><div class="summary-line total"><strong>Total</strong><strong>₹${total+shipFor(total)}</strong></div><a class="button" href="#/login">Continue to checkout</a></aside></section>`};
view.addEventListener('click',e=>{const d=e.target.dataset,add=d.add||d.buy;if(me()||!(add||d.gremove))return;e.stopImmediatePropagation();
  const c=guest();if(add){c[add]=Math.min(10,Math.max(1,parseInt(d.buy&&$('#qty')?.value)||1));saveGuest(c);if(d.go){location.hash='#/cart';return}}else delete c[d.gremove];
  saveGuest(c);act(async()=>{if(add)say('Added to cart')})},true);
view.addEventListener('change',e=>{const i=e.target.dataset.gqty;if(!i)return;const c=guest();c[i]=Math.min(10,Math.max(1,parseInt(e.target.value)||1));saveGuest(c);act(async()=>{})});
