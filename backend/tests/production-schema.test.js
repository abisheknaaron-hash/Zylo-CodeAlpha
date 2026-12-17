const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const express=require('express');
const jwt=require('jsonwebtoken');
const {PGlite}=require('@electric-sql/pglite');
const registerProductionRoutes=require('../production-storefront');

const secret='isolated-production-schema-test-secret-1234567890';
const customerId='a1000000-0000-4000-8000-000000000001';
const adminId='a1000000-0000-4000-8000-000000000002';
const categoryId='b1000000-0000-4000-8000-000000000001';
const firstProductId='c1000000-0000-4000-8000-000000000001';
const secondProductId='c1000000-0000-4000-8000-000000000002';

test('verified UUID production schema supports catalog, cart, COD orders, and admin routes',async t=>{
  const database=new PGlite();
  await database.exec(fs.readFileSync(path.join(__dirname,'fixtures/production-schema.sql'),'utf8'));
  await database.query(`insert into users(id,name,email,password_hash,role) values
    ($1,'Test Customer','customer@isolated.test','unused','customer'),
    ($2,'Test Admin','admin@isolated.test','unused','admin')`,[customerId,adminId]);
  await database.query(`insert into categories(id,name,slug,description,image_url) values
    ($1,'Electronics','electronics','Devices','https://images.example.test/electronics.jpg')`,[categoryId]);
  await database.query(`insert into products(id,category_id,name,slug,description,price,image_url,stock,is_featured) values
    ($1,$3,'Wireless Speaker','wireless-speaker','Portable audio',12.50,'https://images.example.test/speaker.jpg',5,true),
    ($2,$3,'Desk Lamp','desk-lamp','Warm desk lighting',30.00,'https://images.example.test/lamp.jpg',3,false)`,[firstProductId,secondProductId,categoryId]);

  const db={
    query:async(sql,params)=> (await database.query(sql,params)).rows,
    tx:fn=>database.transaction(tx=>fn(async(sql,params)=>(await tx.query(sql,params)).rows))
  };
  const app=express();app.use(express.json());
  const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
  const h=fn=>(req,res,next)=>Promise.resolve().then(()=>fn(req,res)).then(data=>res.json({success:true,data})).catch(next);
  const id=value=>/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||''))?String(value):fail(400,'Invalid id');
  const str=(value,label)=>typeof value==='string'&&value.trim()&&value.length<=200?value.trim():fail(400,`Enter a valid ${label}`);
  const auth=role=>(req,res,next)=>{
    try{req.user=jwt.verify((req.headers.authorization||'').slice(7),secret)}catch{return res.status(401).json({success:false,message:'Please log in'})}
    if(role&&req.user.role!==role)return res.status(403).json({success:false,message:'Not allowed'});next();
  };
  registerProductionRoutes(app,{h,fail,auth,id,db,str});
  app.use((error,req,res,next)=>res.status(error.status||500).json({success:false,message:error.message}));
  const server=app.listen(0);await new Promise(resolve=>server.once('listening',resolve));
  t.after(async()=>{await new Promise(resolve=>server.close(resolve));await database.close()});
  const base=`http://127.0.0.1:${server.address().port}/api`;
  const token=(sub,role='customer')=>jwt.sign({id:sub,role},secret,{expiresIn:'1h'});
  const call=async(url,method='GET',body,authToken)=>{
    const response=await fetch(base+url,{method,headers:{'Content-Type':'application/json',...(authToken?{Authorization:`Bearer ${authToken}`}:{})},body:body===undefined?undefined:JSON.stringify(body)});
    return {status:response.status,...await response.json()};
  };
  const customer=token(customerId),admin=token(adminId,'admin');

  const categories=await call('/categories');
  assert.equal(categories.status,200);assert.equal(categories.data[0].id,categoryId);
  assert.equal((await call('/capabilities')).status,200);
  assert.deepEqual((await call('/brands')).data,[]);
  assert.equal((await call('/settings')).status,200);
  const list=await call('/products?search=wireless&category='+categoryId+'&min=10&max=20&stock=1');
  assert.equal(list.status,200);assert.equal(list.data.length,1);
  assert.equal(list.data[0].id,firstProductId);assert.equal(list.data[0].image,'https://images.example.test/speaker.jpg');
  assert.equal(list.data[0].brand,'');assert.equal(Number(list.data[0].original_price),12.5);assert.equal(Number(list.data[0].rating),0);
  assert.equal((await call('/products/not-a-uuid')).status,400);
  const detail=await call('/products/'+firstProductId);
  assert.equal(detail.status,200);assert.equal(detail.data.category,'Electronics');assert.equal(detail.data.reviews_supported,false);
  assert.equal(detail.data.images[0].url,'https://images.example.test/speaker.jpg');
  assert.equal((await call('/products?rating=4')).status,503);
  assert.equal((await call('/products?sort=rated')).status,503);
  assert.equal((await call('/cart')).status,401);

  const added=await call('/cart','POST',{productId:firstProductId,quantity:2},customer);
  assert.equal(added.status,200);assert.equal(added.data[0].quantity,2);
  const checkout={requestKey:'isolated-order-key-1',fullName:'Test Recipient',email:'customer@isolated.test',phone:'5550101',address:'1 Test Street',city:'Test City',state:'Test State',pin:'600001'};
  const placed=await call('/orders','POST',checkout,customer);
  assert.equal(placed.status,200);assert.equal(placed.data.status,'Pending');assert.equal(placed.data.payment_method,'COD');assert.equal(placed.data.payment_status,'PENDING');
  assert.equal(placed.data.subtotal,'25.00');assert.equal(placed.data.total,104);
  const [stockAfterOrder]=await db.query('select stock from products where id=$1',[firstProductId]);assert.equal(stockAfterOrder.stock,3);
  const duplicate=await call('/orders','POST',checkout,customer);assert.equal(duplicate.data.id,placed.data.id);
  const detailOrder=await call('/orders/'+placed.data.id,'GET',undefined,customer);
  assert.equal(detailOrder.status,200);assert.equal(detailOrder.data.items[0].name,'Wireless Speaker');assert.equal(detailOrder.data.history[0].status,'Pending');
  assert.equal((await call('/orders/'+placed.data.id,'GET',undefined,token(secondProductId))).status,404);

  assert.equal((await call('/admin/orders')).status,401);
  assert.equal((await call('/admin/orders','GET',undefined,customer)).status,403);
  assert.equal((await call('/admin/orders','GET',undefined,admin)).data[0].status,'Pending');
  for(const status of ['Confirmed','Processing','Shipped','Delivered']){
    assert.equal((await call(`/admin/orders/${placed.data.id}/status`,'PUT',{status},admin)).status,200);
  }
  const [delivered]=await db.query('select payment_status,status from orders where id=$1',[placed.data.id]);
  assert.equal(delivered.status,'DELIVERED');assert.equal(delivered.payment_status,'PENDING');
  const dashboard=await call('/admin/dashboard','GET',undefined,admin);assert.equal(dashboard.status,200);assert.equal(dashboard.data.cards.delivered,1);
  assert.equal((await call('/admin/reports','GET',undefined,admin)).status,200);

  await call('/cart','POST',{productId:secondProductId,quantity:1},customer);
  const cancelOrder=await call('/orders','POST',{...checkout,requestKey:'isolated-order-key-2'},customer);
  assert.equal(cancelOrder.status,200);
  assert.equal((await call(`/orders/${cancelOrder.data.id}/cancel`,'POST',{},customer)).status,200);
  const [restored]=await db.query('select stock from products where id=$1',[secondProductId]);assert.equal(restored.stock,3);
  assert.equal((await call('/addresses','GET',undefined,customer)).status,503);

  const created=await call('/products','POST',{name:'Admin Sample',category_id:categoryId,price:8.75,stock:4,imageUrl:'/img/admin-sample.webp'},admin);
  assert.equal(created.status,200);assert.equal(created.data.image,'/img/admin-sample.webp');
  const deactivated=await call('/products/'+created.data.id,'DELETE',undefined,admin);assert.equal(deactivated.status,200);
  assert.equal((await call('/products/'+created.data.id)).status,404);
});
