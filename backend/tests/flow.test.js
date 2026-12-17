const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const flowPgliteDir=fs.mkdtempSync(path.join(os.tmpdir(),'zylo-flow-pglite-'));
Object.assign(process.env,{DATABASE_URL:'',PGLITE_DIR:flowPgliteDir,JWT_SECRET:'t'.repeat(40),ADMIN_EMAIL:'admin@test.local',ADMIN_PASSWORD:'test-only-password'});
test.after(async()=>{
  const db=require('../db');
  await db.close();
  const tempRoot=fs.realpathSync(os.tmpdir()),target=fs.realpathSync(flowPgliteDir);
  if(path.dirname(target)!==tempRoot||!path.basename(target).startsWith('zylo-flow-pglite-'))throw Error('Refusing to remove a path outside this test\'s temporary PGlite directory.');
  fs.rmSync(target,{recursive:true,force:true});
});
test('customer order and admin update',async()=>{
  await require('../seed')();
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  try{
    const health=await call('/health');
    assert.equal(health.status,200);
    assert.equal(health.data.database,'connected');
    const reg={name:'A',email:'a@test.local',phone:'9999999999',password:'password123',confirm:'password123'};
    const t=(await call('/auth/register','POST',reg)).data.token;
    assert.equal((await call('/auth/register','POST',reg)).status,409);
    assert.equal((await call('/cart','POST',{productId:999999,quantity:1},t)).status,404);
    const [p]=(await call('/products?search=earbuds')).data;
    assert.equal((await call('/cart','POST',{productId:p.id,quantity:2},t)).status,200);
    assert.equal((await call('/cart','GET',null,t)).data[0].image,p.image);
    const body={requestKey:'k1',fullName:'A',email:reg.email,phone:reg.phone,address:'1 St',city:'C',state:'S',pin:'600001'};
    const o=(await call('/orders','POST',body,t)).data;
    assert.equal(o.payment_method,'COD');
    assert.equal(o.payment_status,'PENDING');
    assert.equal(o.total,p.price*2+(p.price*2>=999?0:79));
    assert.equal((await call('/orders','POST',body,t)).data.id,o.id);
    assert.equal((await call('/products?search=earbuds')).data[0].stock,p.stock-2);
    assert.equal((await call('/admin/orders','GET',null,t)).status,403);
    const a=(await call('/auth/login','POST',{email:'admin@test.local',password:'test-only-password'})).data.token;
    const confirmed=(await call(`/admin/orders/${o.id}/status`,'PUT',{status:'Confirmed'},a)).data;
    assert.equal(confirmed.status,'Confirmed');
    assert.equal(confirmed.payment_status,'PENDING');
    assert.equal((await call('/admin/orders','GET',null,a)).data[0].payment_status,'PENDING');
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('details, wishlist, reviews, tracking and cancel',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  try{
    const login=async(email,password)=>(await call('/auth/login','POST',{email,password})).data.token;
    const t=await login('a@test.local','password123'),a=await login('admin@test.local','test-only-password');
    const pid=(await call('/products?search=earbuds')).data[0].id,stock=async()=>(await call('/products/'+pid)).data.stock;
    await call('/wishlist','POST',{productId:pid},t);
    assert.equal((await call('/wishlist','POST',{productId:pid},t)).data.length,1);
    assert.equal((await call('/wishlist','GET',null,t)).data[0].image,(await call('/products/'+pid)).data.image);
    assert.equal((await call('/wishlist/'+pid,'DELETE',null,t)).data.length,0);
    const review={rating:4,comment:'Good'};
    const first=(await call('/orders','GET',null,t)).data[0].id;
    for(const status of ['Processing','Shipped','Out for Delivery','Delivered'])await call(`/admin/orders/${first}/status`,'PUT',{status},a);
    assert.equal((await call('/orders/'+first,'GET',null,t)).data.payment_status,'PENDING');
    assert.equal((await call(`/products/${pid}/reviews`,'POST',review,t)).status,200);
    assert.equal((await call(`/products/${pid}/reviews`,'POST',review,t)).status,409);
    assert.equal((await call(`/orders/${first}/cancel`,'POST',{},t)).status,409);
    const before=await stock();
    await call('/cart','POST',{productId:pid,quantity:1},t);
    const o=(await call('/orders','POST',{requestKey:'k2',fullName:'A',email:'a@test.local',phone:'9',address:'1',city:'C',state:'S',pin:'600001'},t)).data;
    assert.equal((await call('/orders/'+o.id,'GET',null,a)).status,404);
    assert.equal((await call(`/orders/${o.id}/cancel`,'POST',{},t)).status,200);
    assert.equal(await stock(),before);
    const cancelled=(await call('/orders/'+o.id,'GET',null,t)).data;
    assert.equal(cancelled.history.length,2);
    assert.equal(cancelled.payment_status,'PENDING');
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('admin dashboard and product management',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  try{
    const login=async(email,password)=>(await call('/auth/login','POST',{email,password})).data.token;
    const a=await login('admin@test.local','test-only-password'),t=await login('a@test.local','password123');
    assert.ok((await call('/admin/products','GET',null,a)).data.filter(p=>p.id<=30).every(p=>p.image));
    const item={name:'Test Item',brand:'B',description:'D',price:100,original_price:120,stock:2,category_id:'1'};
    assert.equal((await call('/products','POST',item,t)).status,403);
    assert.equal((await call('/products','POST',{...item,price:-1},a)).status,400);
    const p=(await call('/products','POST',item,a)).data;
    assert.equal((await call('/products/'+p.id,'PUT',{...item,stock:9},a)).data.stock,9);
    assert.equal((await call('/admin/dashboard','GET',null,a)).data.cards.products,31);
    assert.equal((await call('/products/'+p.id,'DELETE',null,a)).status,200);
    assert.equal((await call('/products/'+p.id)).status,404);
    assert.equal((await call('/categories','POST',{name:'Books'},a)).status,200);
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('image upload and newsletter',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`,fs=require('fs');let url;
  try{
    const a=(await (await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@test.local',password:'test-only-password'})})).json()).data.token;
    const up=body=>fetch(base+'/products/1/image',{method:'POST',headers:{'Content-Type':'image/png',Authorization:'Bearer '+a},body});
    assert.equal((await up('not an image')).status,400);
    const r=await up(Buffer.from([137,80,78,71,13,10,26,10]));assert.equal(r.status,200);url=(await r.json()).data.url;
    assert.equal((await (await fetch(base+'/products/1')).json()).data.image,url);
    for(let i=0;i<2;i++)assert.equal((await fetch(base+'/newsletter',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"email":"n@test.local"}'})).status,200);
  }finally{await new Promise(resolve=>srv.close(resolve));if(url)fs.unlinkSync(require('path').join(__dirname,'../../frontend',url))}
});
test('profile, password, addresses, contact',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  try{
    const login=async(email,password)=>(await call('/auth/login','POST',{email,password})).data?.token;
    const t=await login('a@test.local','password123'),a=await login('admin@test.local','test-only-password');
    assert.equal((await call('/profile','PUT',{name:'New',phone:'8'},t)).data.name,'New');
    assert.equal((await call('/profile/password','PUT',{current:'wrong',password:'newpassword1'},t)).status,400);
    await call('/profile/password','PUT',{current:'password123',password:'newpassword1'},t);
    assert.ok(await login('a@test.local','newpassword1'));
    const address={fullName:'A',email:'a@test.local',phone:'9',address:'1',city:'C',state:'S',pin:'600001'};
    const [saved]=(await call('/addresses','POST',address,t)).data;
    assert.equal((await call('/addresses/'+saved.id,'DELETE',null,a)).status,404);
    assert.equal((await call('/addresses/'+saved.id,'DELETE',null,t)).data.length,0);
    assert.equal((await call('/contact','POST',{name:'A',email:'a@test.local',subject:'Hi',message:'Hello'})).status,200);
    assert.equal((await call('/admin/messages','GET',null,a)).data.length,1);
    assert.equal((await call('/admin/messages','GET',null,t)).status,403);
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('shop filters and order search',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  try{
    const get=async(u,t)=>(await (await fetch(base+u,{headers:{Authorization:'Bearer '+t}})).json()).data;
    const list=await get('/products?min=500&max=2000&stock=1&brand=Aster');
    assert.ok(list.length&&list.every(p=>p.price>=500&&p.price<=2000&&p.stock>0&&p.brand==='Aster'));
    assert.equal((await get('/products?discount=90')).length,0);
    const a=(await (await fetch(base+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@test.local',password:'test-only-password'})})).json()).data.token;
    const [o]=await get('/admin/orders',a);
    assert.equal((await get('/admin/orders?search='+o.order_number,a)).length,1);
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('categories, review removal, reports',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  try{
    const a=(await call('/auth/login','POST',{email:'admin@test.local',password:'test-only-password'})).data.token;
    const c=(await call('/categories','POST',{name:'Temp'},a)).data;
    assert.equal((await call('/categories/'+c.id,'PUT',{name:'sports'},a)).status,409);
    assert.equal((await call('/categories/'+c.id,'DELETE',null,a)).status,200);
    assert.equal((await call('/categories/1','DELETE',null,a)).status,409);
    const [r]=(await call('/admin/reviews','GET',null,a)).data;
    assert.equal((await call('/admin/reviews/'+r.id,'DELETE',null,a)).status,200);
    assert.ok((await call('/admin/reports','GET',null,a)).data.sales.length);
    assert.equal((await call('/admin/reports?from=2026-02-31','GET',null,a)).status,400);
    assert.equal((await call('/admin/reports')).status,401);
  }finally{await new Promise(resolve=>srv.close(resolve))}
});
test('settings, password reset, images',async()=>{
  const srv=require('../server').listen(0),base=`http://localhost:${srv.address().port}/api`;
  const call=async(u,method='GET',body,token)=>{const r=await fetch(base+u,{method,headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:body&&JSON.stringify(body)});return {status:r.status,...await r.json()}};
  const log=console.log;let link='';console.log=m=>link=String(m);
  try{
    await require('../seed')();
    assert.ok((await call('/products')).data.every(p=>p.image));
    const a=(await call('/auth/login','POST',{email:'admin@test.local',password:'test-only-password'})).data.token;
    assert.equal((await call('/admin/settings','PUT',{free_from:500,fee:50},a)).status,200);
    await call('/auth/forgot','POST',{email:'a@test.local'});
    const body={token:link.split('/reset/')[1],password:'resetpass123'};
    assert.equal((await call('/auth/reset','POST',body)).status,200);
    assert.equal((await call('/auth/reset','POST',body)).status,400);
  }finally{console.log=log;await new Promise(resolve=>srv.close(resolve))}
});
