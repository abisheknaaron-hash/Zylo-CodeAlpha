const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const express = require('express');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const statusFromDb = { PLACED:'Pending', CONFIRMED:'Confirmed', PROCESSING:'Processing', SHIPPED:'Shipped', DELIVERED:'Delivered', CANCELLED:'Cancelled' };
const statusToDb = { Pending:'PLACED', Confirmed:'CONFIRMED', Processing:'PROCESSING', Shipped:'SHIPPED', Delivered:'DELIVERED', Cancelled:'CANCELLED' };
const money = cents => (cents / 100).toFixed(2);
const toCents = value => {
  const amount=Number(value);
  if(!Number.isFinite(amount)||amount<0||amount>1e9) return null;
  return Math.round(amount*100);
};

module.exports = (app,{h,fail,auth,db,str}) => {
  const uuid=v=>UUID.test(String(v??''))?String(v):fail(400,'Invalid id');
  const activeProductSelect=`p.id,p.category_id,p.name,p.slug,p.description,p.price,p.image_url image,p.stock,
    p.is_active,p.is_featured,p.created_at,p.updated_at,c.name category,
    ''::text brand,p.price original_price,0::numeric rating,0::int review_count`;
  const productRow=p=>({...p,image:p.image??p.image_url??null,brand:'',original_price:p.price,rating:0,review_count:0,featured:Boolean(p.is_featured),images:(p.image??p.image_url)?[{url:p.image??p.image_url}]:[]});
  const getProduct=async(run,pid,activeOnly=true)=>{
    const rows=await run(`select ${activeProductSelect} from products p left join categories c on c.id=p.category_id
      where p.id=$1 ${activeOnly?'and p.is_active=true':''}`,[pid]);
    return rows[0]&&productRow(rows[0]);
  };
  const getCart=(run,userId)=>run(`select ci.id,ci.quantity,p.id product_id,p.name,p.price,p.price original_price,
      p.stock,p.image_url image,''::text brand
    from cart_items ci join products p on p.id=ci.product_id
    where ci.user_id=$1 and p.is_active=true order by ci.created_at,ci.id`,[userId]);
  const unavailable=feature=>fail(503,`${feature} is not available with the current production database schema.`);
  app.get('/api/capabilities',h(()=>({
    brandFilter:false,ratings:false,discounts:false,reviews:false,wishlist:false,outForDeliveryStatus:false,
    savedAddresses:false,shippingSettings:false,contactMessages:false,newsletter:false,
    productImages:true,imageUpload:Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_KEY)
  })));
  app.get('/api/brands',h(()=>[]));
  app.get('/api/categories',h(()=>db.query(`select id,name,slug,description,image_url,is_active,created_at,updated_at
    from categories where is_active=true order by name`)));
  app.get('/api/products',h(async q=>{
    const query=String(q.query.search||'').trim();
    if(query.length>200)fail(400,'Search text is too long');
    const category=q.query.category?uuid(q.query.category):null;
    const numeric=(key,fallback)=>{
      if(q.query[key]===undefined||q.query[key]==='')return fallback;
      const n=Number(q.query[key]);return Number.isFinite(n)&&n>=0&&n<=1e9?n:fail(400,`Invalid ${key} filter`);
    };
    const min=numeric('min',0),max=numeric('max',1e9),page=Math.min(100000,Math.max(1,parseInt(q.query.page,10)||1));
    if(min>max)fail(400,'Minimum price cannot exceed maximum price');
    if(q.query.sort==='rated')unavailable('Rating sorting');
    if(q.query.brand)unavailable('Brand filtering');
    if(numeric('rating',0)>0)unavailable('Rating filtering');
    if(numeric('discount',0)>0)unavailable('Discount filtering');
    const order={low:'p.price asc,p.id',high:'p.price desc,p.id',new:'p.created_at desc,p.id',best:'coalesce((select sum(oi.quantity) from order_items oi where oi.product_id=p.id),0) desc,p.id'}[q.query.sort]||'p.is_featured desc,p.created_at desc,p.id';
    const rows=await db.query(`select ${activeProductSelect} from products p left join categories c on c.id=p.category_id
      where p.is_active=true and (p.category_id is null or c.is_active=true)
      and ($1='' or p.name ilike '%'||$1||'%' or coalesce(p.description,'') ilike '%'||$1||'%' or p.slug ilike '%'||$1||'%' or coalesce(c.name,'') ilike '%'||$1||'%')
      and ($2::uuid is null or p.category_id=$2) and p.price >= $3 and p.price <= $4
      and ($5::int=0 or p.stock>0)
      order by ${order} limit 12 offset $6`,[query,category,min,max,q.query.stock?1:0,(page-1)*12]);
    return rows.map(productRow);
  }));
  app.get('/api/products/:id',h(async q=>{
    const p=await getProduct(db.query,uuid(q.params.id));if(!p)fail(404,'Product not found');
    p.reviews=[];p.reviews_supported=false;p.wishlist_supported=false;
    p.related=(await db.query(`select ${activeProductSelect} from products p left join categories c on c.id=p.category_id
      where p.is_active=true and p.category_id is not distinct from $1 and p.id<>$2
      order by p.is_featured desc,p.created_at desc limit 4`,[p.category_id,p.id])).map(productRow);
    return p;
  }));
  app.get('/api/cart',auth(),h(q=>getCart(db.query,q.user.id)));
  app.post('/api/cart',auth(),h(async q=>{
    const productId=uuid(q.body.productId),quantity=q.body.quantity;
    if(!Number.isInteger(quantity)||quantity<1||quantity>10)fail(400,'Quantity must be 1 to 10');
    const product=await getProduct(db.query,productId);if(!product)fail(404,'Product not found');
    if(product.stock<quantity)fail(409,'Not enough stock');
    await db.query(`insert into cart_items(user_id,product_id,quantity) values($1,$2,$3)
      on conflict(user_id,product_id) do update set quantity=excluded.quantity,updated_at=now()`,[q.user.id,productId,quantity]);
    return getCart(db.query,q.user.id);
  }));
  app.delete('/api/cart/:itemId',auth(),h(async q=>{
    await db.query('delete from cart_items where id=$1 and user_id=$2',[uuid(q.params.itemId),q.user.id]);
    return getCart(db.query,q.user.id);
  }));

  const orderView=o=>({...o,total:Number(o.total_amount),shipping:Number(o.delivery_fee),full_name:o.recipient_name,address:o.address_line1,pin:o.postal_code,status:statusFromDb[o.status]||o.status});
  app.post('/api/orders',auth(),h(async q=>{
    const body=q.body,key=String(body.requestKey||'');
    if(!key||key.length>80)fail(400,'Enter a valid request key');
    const name=str(body.fullName,'full name'),email=str(body.email,'email').toLowerCase(),phone=str(body.phone,'phone'),address=str(body.address,'address'),city=str(body.city,'city'),state=str(body.state,'state'),pin=str(body.pin,'PIN code');
    if(!/^\S+@\S+\.\S+$/.test(email))fail(400,'Enter a valid email');
    if(!/^\d{6}$/.test(pin))fail(400,'PIN code must be 6 digits');
    return db.tx(async run=>{
      if(!(await run('select id from users where id=$1 and is_active=true for update',[q.user.id])).length)fail(401,'Please log in again');
      const [existing]=await run('select * from orders where user_id=$1 and idempotency_key=$2',[q.user.id,key]);
      if(existing)return orderView(existing);
      const items=await run(`select ci.id,ci.product_id,ci.quantity,p.name,p.price,p.stock,p.is_active
        from cart_items ci join products p on p.id=ci.product_id where ci.user_id=$1 order by ci.product_id for update of ci`,[q.user.id]);
      if(!items.length)fail(400,'Your cart is empty');
      let subtotalCents=0;
      for(const item of items){
        if(!item.is_active)fail(409,`${item.name} is no longer available`);
        const [changed]=await run('update products set stock=stock-$1,updated_at=now() where id=$2 and is_active=true and stock >= $1 returning price',[item.quantity,item.product_id]);
        if(!changed)fail(409,`Not enough stock for ${item.name}`);
        item.unitPriceCents=toCents(changed.price);
        if(item.unitPriceCents===null)fail(409,`Invalid price for ${item.name}`);
        subtotalCents+=item.unitPriceCents*item.quantity;
        await run('insert into inventory_adjustments(product_id,quantity_change,reason,actor_id) values($1,$2,$3,$4)',[item.product_id,-item.quantity,'Order placed',q.user.id]);
      }
      // Match the existing storefront's established 999/79 delivery policy; production has no settings table.
      const deliveryCents=subtotalCents>=99900?0:7900,totalCents=subtotalCents+deliveryCents;
      const orderNumber='ZY-'+crypto.randomUUID().replace(/-/g,'').slice(0,10).toUpperCase();
      const [order]=await run(`insert into orders(user_id,order_number,status,payment_method,payment_status,subtotal,delivery_fee,total_amount,
        recipient_name,phone,address_line1,city,state,postal_code,idempotency_key)
        values($1,$2,'PLACED','COD','PENDING',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
        [q.user.id,orderNumber,money(subtotalCents),money(deliveryCents),money(totalCents),name,phone,address,city,state,pin,key]);
      for(const item of items)await run(`insert into order_items(order_id,product_id,product_name,unit_price,quantity,line_total)
        values($1,$2,$3,$4,$5,$6)`,[order.id,item.product_id,item.name,money(item.unitPriceCents),item.quantity,money(item.unitPriceCents*item.quantity)]);
      await run("insert into order_status_history(order_id,old_status,new_status,changed_by,note) values($1,null,'PLACED',$2,'Order placed')",[order.id,q.user.id]);
      await run('delete from cart_items where user_id=$1',[q.user.id]);
      return orderView(order);
    });
  }));
  app.get('/api/orders',auth(),h(async q=>(await db.query('select * from orders where user_id=$1 order by created_at desc',[q.user.id])).map(orderView)));
  app.get('/api/orders/:id',auth(),h(async q=>{
    const [order]=await db.query('select * from orders where id=$1 and user_id=$2',[uuid(q.params.id),q.user.id]);if(!order)fail(404,'Order not found');
    const result=orderView(order);
    result.items=await db.query('select product_id,product_name name,unit_price price,quantity from order_items where order_id=$1 order by created_at',[order.id]);
    result.history=(await db.query('select new_status status,created_at from order_status_history where order_id=$1 order by created_at,id',[order.id])).map(row=>({...row,status:statusFromDb[row.status]||row.status}));
    return result;
  }));
  app.post('/api/orders/:id/cancel',auth(),h(q=>db.tx(async run=>{
    const oid=uuid(q.params.id),[order]=await run('select * from orders where id=$1 and user_id=$2 for update',[oid,q.user.id]);if(!order)fail(404,'Order not found');
    if(!['PLACED','CONFIRMED','PROCESSING'].includes(order.status))fail(409,'This order can no longer be cancelled');
    const items=await run('select product_id,quantity from order_items where order_id=$1',[oid]);
    for(const item of items){await run('update products set stock=stock+$1,updated_at=now() where id=$2',[item.quantity,item.product_id]);await run('insert into inventory_adjustments(product_id,quantity_change,reason,actor_id) values($1,$2,$3,$4)',[item.product_id,item.quantity,'Order cancelled',q.user.id]);}
    await run("update orders set status='CANCELLED',updated_at=now() where id=$1",[oid]);
    await run("insert into order_status_history(order_id,old_status,new_status,changed_by,note) values($1,$2,'CANCELLED',$3,'Cancelled by customer')",[oid,order.status,q.user.id]);return true;
  })));
  app.get('/api/admin/orders',auth('admin'),h(async q=>{
    const search=String(q.query.search||''),status=statusToDb[String(q.query.status||'')]||String(q.query.status||'').toUpperCase();
    const rows=await db.query(`select o.*,u.name customer_name,u.email,
      (select string_agg(oi.product_name||' × '||oi.quantity,', ' order by oi.created_at) from order_items oi where oi.order_id=o.id) items
      from orders o join users u on u.id=o.user_id where ($1='' or o.order_number ilike '%'||$1||'%' or o.recipient_name ilike '%'||$1||'%' or u.email ilike '%'||$1||'%')
      and ($2='' or o.status=$2) order by o.created_at desc`,[search,status]);
    return rows.map(orderView);
  }));
  app.put('/api/admin/orders/:id/status',auth('admin'),h(q=>db.tx(async run=>{
    const oid=uuid(q.params.id),next=statusToDb[String(q.body.status||'')]||'';
    const [order]=await run('select status from orders where id=$1 for update',[oid]);if(!order)fail(404,'Order not found');
    const flow=['PLACED','CONFIRMED','PROCESSING','SHIPPED','DELIVERED'];
    const index=flow.indexOf(order.status),nextIndex=flow.indexOf(next),canCancel=next==='CANCELLED'&&index>=0&&index<3;
    if(!canCancel&&!(index>=0&&nextIndex===index+1))fail(409,`Cannot move ${statusFromDb[order.status]||order.status} to ${q.body.status}`);
    if(canCancel){
      const items=await run('select product_id,quantity from order_items where order_id=$1',[oid]);
      for(const item of items){await run('update products set stock=stock+$1,updated_at=now() where id=$2',[item.quantity,item.product_id]);await run('insert into inventory_adjustments(product_id,quantity_change,reason,actor_id) values($1,$2,$3,$4)',[item.product_id,item.quantity,'Order cancelled by admin',q.user.id]);}
    }
    await run('insert into order_status_history(order_id,old_status,new_status,changed_by) values($1,$2,$3,$4)',[oid,order.status,next,q.user.id]);
    return orderView((await run('update orders set status=$1,updated_at=now() where id=$2 returning *',[next,oid]))[0]);
  })));

  app.get('/api/admin/dashboard',auth('admin'),h(async()=>{
    const [cards]=await db.query(`select (select coalesce(sum(total_amount),0)::numeric from orders where status='DELIVERED') revenue,
      (select count(*)::int from orders) orders,(select count(*)::int from products where is_active=true) products,
      (select count(*)::int from users where role='customer' and is_active=true) customers,
      (select count(*)::int from orders where status='PLACED') pending,(select count(*)::int from orders where status='DELIVERED') delivered`);
    return {cards,monthly:await db.query("select to_char(created_at,'YYYY-MM') label,sum(total_amount)::numeric value from orders where status='DELIVERED' group by 1 order by 1 desc limit 12"),
      top:await db.query("select product_name label,sum(quantity)::int value from order_items i join orders o on o.id=i.order_id where o.status<>'CANCELLED' group by product_name order by value desc limit 5"),
      low:await db.query('select id,name,stock from products where is_active=true and stock<=5 order by stock,name'),
      customers:await db.query("select u.name,u.email,count(o.id)::int orders from users u left join orders o on o.user_id=u.id where u.role='customer' and u.is_active=true group by u.id order by max(u.created_at) desc limit 50")};
  }));
  app.get('/api/admin/products',auth('admin'),h(async()=>{
    const rows=await db.query(`select ${activeProductSelect} from products p left join categories c on c.id=p.category_id order by p.created_at desc`);
    return rows.map(productRow);
  }));
  const productInput=b=>{
    const name=str(b.name,'product name'),price=toCents(b.price),stock=Number(b.stock),category=b.category_id||b.categoryId?uuid(b.category_id||b.categoryId):null;
    if(price===null||!Number.isInteger(stock)||stock<0||stock>1e7)fail(400,'Check product price and stock');
    const description=typeof b.description==='string'?b.description.trim():'';
    if(description.length>10000)fail(400,'Description is too long');
    const imageUrl=typeof (b.image_url??b.imageUrl)==='string'&&(b.image_url??b.imageUrl).trim()?(b.image_url??b.imageUrl).trim():null;
    if(imageUrl&&!(imageUrl.startsWith('/')||/^https:\/\//i.test(imageUrl)))fail(400,'Image URL must be a relative path or HTTPS URL');
    return {name,price,stock,category,description,imageUrl,featured:Boolean(b.is_featured??b.isFeatured),active:b.is_active??b.isActive??true};
  };
  const slugFor=(name,suffix)=>`${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,175)||'product'}-${suffix}`;
  app.post('/api/admin/products/batch',auth('admin'),h(async q=>{
    const body=q.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(Object.keys(body).sort())!==JSON.stringify(['expected_baseline','expected_product_count','products'])||
      body.expected_product_count!==4||!Array.isArray(body.expected_baseline)||body.expected_baseline.length!==4||!Array.isArray(body.products)||body.products.length<1||body.products.length>26)fail(400,'Provide the four-product baseline and between 1 and 26 products');
    const baselineFields=['category_id','description','id','image_url','is_active','is_featured','name','price','slug','stock'];
    for(const [index,item] of body.expected_baseline.entries()){
      if(!item||typeof item!=='object'||Array.isArray(item)||JSON.stringify(Object.keys(item).sort())!==JSON.stringify(baselineFields)||!UUID.test(String(item.id||'')))fail(400,`Baseline product ${index+1} is invalid`);
    }
    const proposedNames=new Set();
    const products=body.products.map((item,index)=>{
      const fields=['category_id','description','image_url','is_active','is_featured','name','price','stock'];
      if(!item||typeof item!=='object'||Array.isArray(item)||JSON.stringify(Object.keys(item).sort())!==JSON.stringify(fields))fail(400,`Product ${index+1} has invalid fields`);
      if(typeof item.name!=='string'||!item.name.trim()||item.name.length>200)fail(400,`Product ${index+1} has an invalid name`);
      const name=item.name.trim(),normalisedName=name.toLowerCase();
      if(proposedNames.has(normalisedName))fail(409,'The batch contains duplicate product names');
      proposedNames.add(normalisedName);
      if(typeof item.description!=='string'||!item.description.trim()||item.description.length>10000)fail(400,`Product ${index+1} has an invalid description`);
      if(typeof item.is_featured!=='boolean'||item.is_active!==true)fail(400,`Product ${index+1} has invalid publication flags`);
      if(typeof item.price!=='number'||!Number.isFinite(item.price)||typeof item.stock!=='number'||!Number.isInteger(item.stock))fail(400,`Product ${index+1} has invalid price or stock`);
      if(typeof item.image_url!=='string'||!item.image_url.trim()||(!item.image_url.startsWith('/img/')&&!/^https:\/\//i.test(item.image_url)))fail(400,`Product ${index+1} has an invalid image URL`);
      const product=productInput(item);
      if(!product.category||!product.imageUrl)fail(400,`Product ${index+1} requires a category and image`);
      if(!Number.isFinite(Number(item.price))||Number(item.price)<=0||product.price<=0)fail(400,`Product ${index+1} has an invalid price`);
      return {...product,name,normalisedName};
    });

    return db.tx(async run=>{
      // Serialize product writers while checking names, so concurrent batches cannot race the duplicate check.
      await run('lock table products in share row exclusive mode');
      const currentBaseline=await run(`select id,category_id,name,slug,description,price,image_url,stock,is_active,is_featured from products order by id`);
      const expectedBaseline=new Map(body.expected_baseline.map(item=>[item.id,item]));
      if(currentBaseline.length!==body.expected_product_count||expectedBaseline.size!==body.expected_product_count)fail(409,'The protected product baseline changed');
      for(const row of currentBaseline){
        const expected=expectedBaseline.get(row.id);
        const actual={id:String(row.id),category_id:row.category_id,name:row.name,slug:row.slug,description:row.description??null,
          price:Number(row.price).toFixed(2),image_url:row.image_url??null,stock:Number(row.stock),is_active:Boolean(row.is_active),is_featured:Boolean(row.is_featured)};
        const protectedRow=expected&&{id:String(expected.id),category_id:expected.category_id,name:expected.name,slug:expected.slug,description:expected.description??null,
          price:Number(expected.price).toFixed(2),image_url:expected.image_url??null,stock:Number(expected.stock),is_active:Boolean(expected.is_active),is_featured:Boolean(expected.is_featured)};
        if(!expected||JSON.stringify(actual)!==JSON.stringify(protectedRow))fail(409,'The protected product baseline changed');
      }
      const names=products.map(product=>product.normalisedName);
      const existing=await run('select lower(name) name from products where lower(name)=any($1::text[])',[names]);
      if(existing.length)fail(409,'A product name already exists');
      const categoryIds=[...new Set(products.map(product=>product.category))];
      const activeCategories=await run('select id from categories where id=any($1::uuid[]) and is_active=true',[categoryIds]);
      if(activeCategories.length!==categoryIds.length)fail(400,'A product category is missing or inactive');
      const inserted=[];
      for(const product of products){
        const [row]=await run(`insert into products(category_id,name,slug,description,price,image_url,stock,is_active,is_featured)
          values($1,$2,$3,$4,$5,$6,$7,true,$8) returning *`,[product.category,product.name,slugFor(product.name,crypto.randomUUID().slice(0,8)),product.description,money(product.price),product.imageUrl,product.stock,product.featured]);
        inserted.push(productRow({...row,category:null}));
      }
      return inserted;
    });
  }));
  app.post('/api/products',auth('admin'),h(async q=>{
    const p=productInput(q.body);
    if(p.category&&(await db.query('select 1 from categories where id=$1 and is_active=true',[p.category])).length===0)fail(400,'Choose a valid category');
    const [row]=await db.query(`insert into products(category_id,name,slug,description,price,image_url,stock,is_active,is_featured)
      values($1,$2,$3,$4,$5,$6,$7,true,$8) returning *`,[p.category,p.name,slugFor(p.name,crypto.randomUUID().slice(0,8)),p.description||null,money(p.price),p.imageUrl,p.stock,p.featured]);
    return productRow({...row,category:null});
  }));
  app.put('/api/products/:id',auth('admin'),h(async q=>{
    const pid=uuid(q.params.id),p=productInput(q.body);
    if(p.category&&(await db.query('select 1 from categories where id=$1 and is_active=true',[p.category])).length===0)fail(400,'Choose a valid category');
    const [row]=await db.query(`update products set category_id=$1,name=$2,description=$3,price=$4,image_url=$5,stock=$6,
      is_active=$7,is_featured=$8,updated_at=now() where id=$9 returning *`,[p.category,p.name,p.description||null,money(p.price),p.imageUrl,p.stock,p.active,p.featured,pid]);
    return row?productRow({...row,category:null}):fail(404,'Product not found');
  }));
  app.delete('/api/products/:id',auth('admin'),h(async q=>{
    const [row]=await db.query('update products set is_active=false,updated_at=now() where id=$1 returning id',[uuid(q.params.id)]);
    return row||fail(404,'Product not found');
  }));
  app.post('/api/categories',auth('admin'),h(async q=>{
    const name=str(q.body.name,'category name'),slug=slugFor(name,crypto.randomUUID().slice(0,8));
    return (await db.query('insert into categories(name,slug) values($1,$2) returning *',[name,slug]))[0];
  }));
  app.put('/api/categories/:id',auth('admin'),h(async q=>{
    const cid=uuid(q.params.id),name=str(q.body.name,'category name');
    const [row]=await db.query('update categories set name=$1,slug=$2,updated_at=now() where id=$3 returning *',[name,slugFor(name,cid.slice(0,8)),cid]);
    return row||fail(404,'Category not found');
  }));
  app.delete('/api/categories/:id',auth('admin'),h(async q=>{
    const [row]=await db.query('update categories set is_active=false,updated_at=now() where id=$1 returning id',[uuid(q.params.id)]);
    return row||fail(404,'Category not found');
  }));
  app.get('/api/admin/reports',auth('admin'),h(async q=>{
    const day=(v,d)=>!v?d:/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().startsWith(v)?v:fail(400,'Enter a valid date');
    const range=[day(q.query.from,'2000-01-01'),day(q.query.to,'2100-01-01')],where='o.created_at::date between $1 and $2';
    return {sales:await db.query(`select to_char(o.created_at,'YYYY-MM-DD') label,sum(o.total_amount)::numeric value from orders o where ${where} and o.status='DELIVERED' group by 1 order by 1`,range),
      products:await db.query(`select i.product_name name,sum(i.quantity)::int units,sum(i.line_total)::numeric amount from order_items i join orders o on o.id=i.order_id where ${where} and o.status='DELIVERED' group by i.product_name order by amount desc`,range),
      statuses:(await db.query(`select status label,count(*)::int value from orders o where ${where} group by status`,range)).map(row=>({...row,label:statusFromDb[row.label]||row.label}))};
  }));

  app.get('/api/profile',auth(),h(async q=>(await db.query('select name,email,phone from users where id=$1 and is_active=true',[q.user.id]))[0]||fail(404,'Account not found')));
  app.put('/api/profile',auth(),h(async q=>{
    await db.query('update users set name=$1,phone=$2,updated_at=now() where id=$3 and is_active=true',[str(q.body.name,'name'),q.body.phone==null?null:str(q.body.phone,'phone'),q.user.id]);
    return (await db.query('select name,email,phone from users where id=$1',[q.user.id]))[0];
  }));
  app.put('/api/profile/password',auth(),h(async q=>{
    const [user]=await db.query('select password_hash from users where id=$1 and is_active=true',[q.user.id]);
    if(!user||!await bcrypt.compare(String(q.body.current),user.password_hash))fail(400,'Current password is wrong');
    if(typeof q.body.password!=='string'||q.body.password.length<8)fail(400,'New password needs 8+ characters');
    await db.query('update users set password_hash=$1,updated_at=now() where id=$2',[await bcrypt.hash(q.body.password,12),q.user.id]);return true;
  }));
  app.get('/api/settings',h(()=>({free_from:999,fee:79,configurable:false})));
  app.get('/api/addresses',auth(),h(()=>unavailable('Saved addresses')));
  app.post('/api/addresses',auth(),h(()=>unavailable('Saved addresses')));
  app.put('/api/addresses/:id',auth(),h(()=>unavailable('Saved addresses')));
  app.delete('/api/addresses/:id',auth(),h(()=>unavailable('Saved addresses')));
  app.get('/api/wishlist',auth(),h(()=>unavailable('Wishlist')));
  app.post('/api/wishlist',auth(),h(()=>unavailable('Wishlist')));
  app.delete('/api/wishlist/:productId',auth(),h(()=>unavailable('Wishlist')));
  app.post('/api/products/:id/reviews',auth(),h(()=>unavailable('Product reviews')));
  app.get('/api/admin/reviews',auth('admin'),h(()=>unavailable('Review management')));
  app.delete('/api/admin/reviews/:id',auth('admin'),h(()=>unavailable('Review management')));
  app.put('/api/admin/settings',auth('admin'),h(()=>unavailable('Editable shipping settings')));
  app.get('/api/admin/messages',auth('admin'),h(()=>unavailable('Contact message inbox')));
  app.post('/api/contact',h(()=>unavailable('Contact message storage')));
  app.post('/api/newsletter',h(()=>unavailable('Newsletter subscriptions')));
  app.post('/api/auth/forgot',h(()=>unavailable('Password reset email')));
  app.post('/api/auth/reset',h(()=>unavailable('Password reset')));

  const kinds={'image/jpeg':['jpg',b=>b[0]===255&&b[1]===216],'image/png':['png',b=>b.subarray(1,4).toString()==='PNG'],'image/webp':['webp',b=>b.subarray(8,12).toString()==='WEBP']};
  app.post('/api/products/:id/image',auth('admin'),express.raw({type:Object.keys(kinds),limit:'2mb'}),h(async q=>{
    const pid=uuid(q.params.id),type=q.headers['content-type'],kind=kinds[type];
    if(!kind||!Buffer.isBuffer(q.body)||!kind[1](q.body))fail(400,'Upload a JPG, PNG or WebP under 2 MB');
    if(!process.env.SUPABASE_URL||!process.env.SUPABASE_SERVICE_KEY)unavailable('Product image upload');
    const name=crypto.randomUUID()+'.'+kind[0],key=process.env.SUPABASE_SERVICE_KEY;
    const response=await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/product-images/${name}`,{method:'POST',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':type},body:q.body});
    if(!response.ok)fail(502,'Image storage rejected the upload');
    const url=`${process.env.SUPABASE_URL}/storage/v1/object/public/product-images/${name}`;
    const [row]=await db.query('update products set image_url=$1,updated_at=now() where id=$2 returning id',[url,pid]);
    if(!row)fail(404,'Product not found');return {url};
  }));
};
