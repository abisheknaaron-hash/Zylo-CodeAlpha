const addressFields=[['fullName','Full name','full_name'],['email','Email','email'],['phone','Phone','phone'],['address','Address','address'],['city','City','city'],['state','State','state'],['pin','PIN code','pin']];
const boxed=(n,l,v='',t='text')=>`<label>${l}<br><input name="${n}" type="${t}" value="${esc(v)}" required></label>`;
pages.profile=async aid=>{const [u,list]=await Promise.all([api('/profile'),api('/addresses')]),a=list.find(x=>x.id==aid)||{};
  return `<h2>My profile</h2><p>${esc(u.email)} <button data-out>Log out</button></p><form class="stack" data-send="/profile" data-method="PUT">${boxed('name','Full name',u.name)}${boxed('phone','Phone',u.phone||'')}<button>Save profile</button></form>
  <h3>Change password</h3><form class="stack" data-send="/profile/password" data-method="PUT">${boxed('current','Current password','','password')}${boxed('password','New password','','password')}<button>Change password</button></form>
  <h3>My addresses</h3>${list.map(x=>`<div class="row">${addressFields.map(f=>esc(x[f[2]])).join(', ')} <a href="#/profile/${x.id}">Edit</a> <button data-unsave="${x.id}">Delete</button></div>`).join('')||'<p>No saved addresses.</p>'}
  <h3>${a.id?'Edit':'Add'} address</h3><form class="stack" data-send="/addresses${a.id?'/'+a.id:''}" data-method="${a.id?'PUT':'POST'}">${addressFields.map(f=>boxed(f[0],f[1],a[f[2]])).join('')}<button>Save address</button></form>`};
pages.contact=async()=>`<h2>Contact us</h2><form class="stack" data-send="/contact" data-method="POST">${boxed('name','Name')}${boxed('email','Email','','email')}${boxed('subject','Subject')}<label>Message<br><textarea name="message" rows="5" maxlength="2000" required></textarea></label><button>Send message</button></form>`;
const text=(title,body)=>async()=>`<h2>${title}</h2>${body}`;
pages.about=text('About ZYLO','<p>ZYLO is a demonstration online store for electronics, fashion, accessories, home, sports and lifestyle products. Shop Smarter. Live Better.</p>');
pages.faq=text('Frequently asked questions','<h3>How do I pay?</h3><p>Cash on Delivery.</p><h3>What does delivery cost?</h3><p><span>Shown in your cart before you order.</span></p><h3>Can I cancel?</h3><p>Yes, from My orders, before the order is shipped.</p><h3>Who can post a review?</h3><p>Customers whose order for that product was delivered.</p>');
pages.privacy=text('Privacy policy (draft)','<p>We store your account details, addresses, orders, reviews, wishlist, cart, contact messages and newsletter email to run the store. Passwords are stored as hashes. Your browser keeps a login token until you log out.</p>');
pages.terms=text('Terms and conditions (draft)','<p>This is a demonstration project. Listed products are samples. Prices and stock are confirmed when an order is placed. Payment is Cash on Delivery.</p>');
const cartPage=pages.cart;
pages.cart=async()=>{let html=await cartPage();const [a]=await api('/addresses');if(a)addressFields.forEach(f=>html=html.replace(`name="${f[0]}"`,()=>`name="${f[0]}" value="${esc(a[f[2]])}"`));return html};
const dash=pages.admin;
pages.admin=async()=>{const [html,m]=await Promise.all([dash(),api('/admin/messages')]);return html+'<h3>Contact messages</h3>'+(m.map(x=>`<div class="row"><b>${esc(x.subject)}</b>, ${esc(x.name)} (${esc(x.email)})<br>${esc(x.message)}</div>`).join('')||'<p>No messages.</p>')};
view.addEventListener('submit',e=>{const d=e.target.dataset;if(!d.send)return;e.preventDefault();e.stopImmediatePropagation();
  act(async()=>{await api(d.send,d.method,Object.fromEntries(new FormData(e.target)));if(d.send.startsWith('/addresses'))location.hash='#/profile';if(d.send==='/contact')e.target.reset();say(d.send==='/contact'?'Message saved':'Saved')})},true);
view.addEventListener('click',e=>{const a=e.target.dataset.unsave;if(!a)return;if(e.target.textContent!=='Confirm delete')return e.target.textContent='Confirm delete';act(()=>api('/addresses/'+a,'DELETE'))});
