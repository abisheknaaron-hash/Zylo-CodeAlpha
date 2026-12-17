const express=require('express'),helmet=require('helmet'),rate=require('express-rate-limit'),bcrypt=require('bcryptjs'),jwt=require('jsonwebtoken'),path=require('path'),crypto=require('crypto'),db=require('./db');
const SECRET=process.env.JWT_SECRET;
if(!SECRET||SECRET.length<32)throw Error('Set JWT_SECRET (32+ characters) in backend/.env');
const productionStorefront=process.env.NODE_ENV==='production';
const app=express();
const production=process.env.NODE_ENV==='production';
const proxyHops=process.env.TRUST_PROXY===undefined?0:Number(process.env.TRUST_PROXY);
if(!Number.isInteger(proxyHops)||proxyHops<0)throw Error('TRUST_PROXY must be a non-negative integer');
app.set('trust proxy',proxyHops);
const configuredOrigins=(process.env.FRONTEND_ORIGIN||'').split(',').map(value=>value.trim()).filter(Boolean).map(value=>{
  let url;
  try{url=new URL(value)}catch{throw Error('FRONTEND_ORIGIN must contain valid origins')}
  if(!['http:','https:'].includes(url.protocol)||url.origin!==value.replace(/\/$/,''))throw Error('FRONTEND_ORIGIN must contain origins only');
  if(production&&url.protocol!=='https:')throw Error('FRONTEND_ORIGIN must use HTTPS in production');
  return url.origin;
});
if(production&&!configuredOrigins.length)throw Error('FRONTEND_ORIGIN is required in production');
if(production&&!process.env.DATABASE_URL)throw Error('DATABASE_URL is required in production');
const allowedOrigins=new Set(configuredOrigins.length?configuredOrigins: [
  'http://localhost:3000','http://127.0.0.1:3000','http://localhost:5500','http://127.0.0.1:5500'
]);
app.use((q,s,n)=>{
  const origin=q.get('Origin');
  if(!origin)return n();
  if(!allowedOrigins.has(origin)){
    if(q.path.startsWith('/api/'))return s.status(403).json({success:false,message:'Origin not allowed'});
    return n();
  }
  s.set('Access-Control-Allow-Origin',origin);
  s.vary('Origin');
  if(q.method==='OPTIONS'){
    s.set('Access-Control-Allow-Methods','GET,POST,PUT,DELETE,OPTIONS');
    s.set('Access-Control-Allow-Headers','Authorization,Content-Type');
    return s.sendStatus(204);
  }
  n();
});
app.use(helmet({contentSecurityPolicy:{directives:{
  imgSrc:["'self'",'https:','data:',...(process.env.SUPABASE_URL?[process.env.SUPABASE_URL]:[])],
  connectSrc:["'self'",...configuredOrigins]
}}}),express.json({limit:'20kb'}),express.static(path.join(__dirname,'../frontend')));
const h=f=>(q,s,n)=>Promise.resolve().then(()=>f(q,s)).then(d=>s.json({success:true,data:d})).catch(n);
const fail=(status,message)=>{throw Object.assign(Error(message),{status})};
const id=v=>productionStorefront
  ? (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(v||''))?String(v):fail(400,'Invalid id'))
  : (/^\d{1,9}$/.test(v)?+v:fail(400,'Invalid id'));
const str=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=200?v.trim():fail(400,`Enter a valid ${n}`);
const auth=role=>(q,s,n)=>{try{q.user=jwt.verify((q.headers.authorization||'').slice(7),SECRET)}catch{return s.status(401).json({success:false,message:'Please log in'})}
  if(role&&q.user.role!==role)return s.status(403).json({success:false,message:'Not allowed'});n()};
const session=u=>({token:jwt.sign({id:u.id,role:u.role},SECRET,{expiresIn:'1d'}),user:{name:u.name,email:u.email,role:u.role}});
app.use('/api/auth',rate({windowMs:15*60e3,limit:50}));
app.post('/api/auth/register',h(async q=>{const b=q.body,name=str(b.name,'name'),email=str(b.email,'email').toLowerCase(),phone=str(b.phone,'phone');
  if(!/^\S+@\S+\.\S+$/.test(email))fail(400,'Enter a valid email');
  if(typeof b.password!=='string'||b.password.length<8||b.password!==b.confirm)fail(400,'Passwords must match and have 8+ characters');
  const [u]=await db.query('insert into users(name,email,phone,password_hash) values($1,$2,$3,$4) on conflict(email) do nothing returning *',[name,email,phone,await bcrypt.hash(b.password,12)]);
  return u?session(u):fail(409,'Email already registered')}));
app.post('/api/auth/login',h(async q=>{const [u]=await db.query('select * from users where email=$1',[str(q.body.email,'email').toLowerCase()]);
  return u&&u.is_active!==false&&await bcrypt.compare(String(q.body.password),u.password_hash)?session(u):fail(401,'Wrong email or password')}));
if(productionStorefront){
  require('./production-storefront')(app,{h,fail,auth,id,db,str});
}else{
app.get('/api/brands',h(()=>db.query('select distinct brand from products order by brand')));
app.get('/api/categories',h(()=>db.query('select * from categories order by name')));
app.get('/api/products',h(async q=>{const {search='',category,sort}=q.query,page=Math.max(1,parseInt(q.query.page)||1);
  const num=(k,d)=>{const n=parseInt(q.query[k],10);return n>=0&&n<=1e9?n:d};
  const order={low:'p.price',high:'p.price desc',new:'p.created_at desc,p.id desc',rated:'p.rating desc,p.review_count desc,p.id',best:'(select coalesce(sum(quantity),0) from order_items where product_id=p.id) desc,p.id'}[sort]||'p.featured desc,p.id';
  return db.query(`select p.*,c.name category,(select url from product_images where product_id=p.id order by id desc limit 1) image from products p join categories c on c.id=p.category_id where ($1='' or p.name ilike '%'||$1||'%' or p.brand ilike '%'||$1||'%' or c.name ilike '%'||$1||'%') and ($2::int is null or c.id=$2) and ($4='' or p.brand=$4) and p.price>=$5 and p.price<=$6 and p.rating>=$7 and ($8::int=0 or p.stock>0) and 100-p.price*100.0/p.original_price>=$9 order by ${order} limit 12 offset $3`,[String(search),category?id(category):null,(page-1)*12,String(q.query.brand||''),num('min',0),num('max',1e9),num('rating',0),q.query.stock?1:0,num('discount',0)])}));
const cart=(run,user)=>run('select i.id,i.quantity,p.id product_id,p.name,p.price,p.original_price,p.stock,(select url from product_images where product_id=p.id order by id desc limit 1) image from cart_items i join carts c on c.id=i.cart_id join products p on p.id=i.product_id where c.user_id=$1 order by i.id',[user]);
app.get('/api/cart',auth(),h(q=>cart(db.query,q.user.id)));
const qty=v=>Number.isInteger(v)&&v>0&&v<=10?v:fail(400,'Quantity must be 1 to 10');
app.post('/api/cart',auth(),h(async q=>{const pid=id(q.body.productId),n=qty(q.body.quantity);
  const [p]=await db.query('select stock from products where id=$1',[pid]);if(!p)fail(404,'Product not found');if(p.stock<n)fail(409,'Not enough stock');
  const [c]=await db.query('insert into carts(user_id) values($1) on conflict(user_id) do update set updated_at=now() returning id',[q.user.id]);
  await db.query('insert into cart_items(cart_id,product_id,quantity) values($1,$2,$3) on conflict(cart_id,product_id) do update set quantity=$3',[c.id,pid,n]);
  return cart(db.query,q.user.id)}));
app.delete('/api/cart/:itemId',auth(),h(async q=>{await db.query('delete from cart_items where id=$1 and cart_id in(select id from carts where user_id=$2)',[id(q.params.itemId),q.user.id]);return cart(db.query,q.user.id)}));
app.post('/api/orders',auth(),h(async q=>{const b=q.body,key=str(b.requestKey,'request key');
  const f=['fullName','email','phone','address','city','state','pin'].map(k=>str(b[k],k));
  if(!/^\d{6}$/.test(f[6]))fail(400,'PIN code must be 6 digits');
  return db.tx(async run=>{
    await run('select id from users where id=$1 for update',[q.user.id]);
    const [old]=await run('select * from orders where user_id=$1 and request_key=$2',[q.user.id,key]);if(old)return old;
    const items=(await cart(run,q.user.id)).sort((a,b)=>a.product_id-b.product_id);if(!items.length)fail(400,'Your cart is empty');
    let sub=0,total=0;
    for(const i of items){const [p]=await run('update products set stock=stock-$1,updated_at=now() where id=$2 and stock>=$1 returning price,original_price',[i.quantity,i.product_id]);
      if(!p)fail(409,`Not enough stock for ${i.name}`);i.price=p.price;sub+=p.original_price*i.quantity;total+=p.price*i.quantity;}
    const [cfg]=await run('select * from settings where id=1'),ship=total>=cfg.free_from?0:cfg.fee;
    const [a]=await run('insert into addresses(user_id,full_name,email,phone,address,city,state,pin) values($1,$2,$3,$4,$5,$6,$7,$8) returning id',[q.user.id,...f]);
    const [o]=await run('insert into orders(order_number,user_id,address_id,request_key,subtotal,discount,shipping,total) values($1,$2,$3,$4,$5,$6,$7,$8) returning *',['ZY-'+crypto.randomBytes(5).toString('hex').toUpperCase(),q.user.id,a.id,key,sub,sub-total,ship,total+ship]);
    for(const i of items)await run('insert into order_items(order_id,product_id,name,price,quantity) values($1,$2,$3,$4,$5)',[o.id,i.product_id,i.name,i.price,i.quantity]);
    await run("insert into order_status_history(order_id,status) values($1,'Pending')",[o.id]);
    await run('delete from cart_items where cart_id in(select id from carts where user_id=$1)',[q.user.id]);
    return o})}));
app.get('/api/orders',auth(),h(q=>db.query('select * from orders where user_id=$1 order by id desc',[q.user.id])));
app.get('/api/admin/orders',auth('admin'),h(q=>db.query(`select o.*,a.full_name,a.phone,a.address,a.city,a.state,a.pin,(select string_agg(name||' × '||quantity,', ') from order_items where order_id=o.id) items from orders o join addresses a on a.id=o.address_id where ($1='' or o.order_number ilike '%'||$1||'%' or a.full_name ilike '%'||$1||'%') and ($2='' or o.status=$2) order by o.id desc`,[String(q.query.search||''),String(q.query.status||'')])));
const flow=['Pending','Confirmed','Processing','Shipped','Out for Delivery','Delivered'];
app.put('/api/admin/orders/:id/status',auth('admin'),h(async q=>db.tx(async run=>{const oid=id(q.params.id),next=q.body.status;
  const [o]=await run('select status from orders where id=$1 for update',[oid]);if(!o)fail(404,'Order not found');
  const at=flow.indexOf(o.status),ok=at>=0&&(flow.indexOf(next)===at+1||(next==='Cancelled'&&at<3));if(!ok)fail(409,`Cannot move ${o.status} to ${next}`);
  if(next==='Cancelled')await run('update products p set stock=p.stock+i.quantity from order_items i where i.order_id=$1 and p.id=i.product_id',[oid]);
  await run('insert into order_status_history(order_id,status) values($1,$2)',[oid,next]);
  return (await run('update orders set status=$1,updated_at=now() where id=$2 returning *',[next,oid]))[0]})));
require('./features')(app,{h,fail,auth,id,db,str});
require('./admin')(app,{h,fail,auth,id,db,str});
require('./media')(app,{h,fail,auth,id,db,str});
require('./account')(app,{h,fail,auth,id,db,str});
require('./manage')(app,{h,fail,auth,id,db,str});
require('./extras')(app,{h,fail,auth,id,db,str});
}
require('./admin-diagnostic').registerAdminDiagnostic(app,{db});
app.get('/api/health',async(q,s)=>{
  try{await db.query('select 1');s.json({success:true,data:{status:'ok',database:'connected'}})}
  catch(error){console.error('Health check database failure',error.code||'unknown');s.status(503).json({success:false,message:'Database unavailable'})}
});
app.use('/api',(q,s)=>s.status(404).json({success:false,message:'API route not found'}));
app.use((e,q,s,n)=>{
  if(s.headersSent)return n(e);
  const status=e.status||500;
  if(status>=500)console.error('Request failed',e.code||'unknown');
  s.status(status).json({success:false,message:status>=500?'Something went wrong':e.message});
});
module.exports=app;
if(require.main===module){
  const port=Number(process.env.PORT||3000);
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('PORT must be a valid TCP port');
  let server;
  const start=async()=>{
    if(!production)await db.migrate();
    server=app.listen(port,'0.0.0.0',()=>console.log(`ZYLO listening on port ${port}`));
  };
  const shutdown=signal=>{
    console.log(`Received ${signal}; shutting down`);
    const timeout=setTimeout(()=>process.exit(1),10000);
    timeout.unref();
    server.close(async()=>{
      try{await db.close();clearTimeout(timeout);process.exit(0)}
      catch(error){console.error('Shutdown failed',error.code||'unknown');process.exit(1)}
    });
  };
  start().catch(async error=>{
    console.error('ZYLO startup failed',error.code||'unknown');
    await db.close();
    process.exitCode=1;
  });
  process.on('SIGTERM',()=>shutdown('SIGTERM'));
  process.on('SIGINT',()=>shutdown('SIGINT'));
}
