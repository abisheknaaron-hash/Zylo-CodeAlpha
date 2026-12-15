const express=require('express'),fs=require('fs'),path=require('path'),crypto=require('crypto');
module.exports=(app,{h,fail,auth,id,db,str})=>{
  const kinds={'image/jpeg':['jpg',b=>b[0]===255&&b[1]===216],'image/png':['png',b=>b.subarray(1,4).toString()==='PNG'],'image/webp':['webp',b=>b.subarray(8,12).toString()==='WEBP']};
  app.post('/api/products/:id/image',auth('admin'),express.raw({type:Object.keys(kinds),limit:'2mb'}),h(async q=>{
    const pid=id(q.params.id),type=q.headers['content-type'],k=kinds[type];
    if(!k||!Buffer.isBuffer(q.body)||!k[1](q.body))fail(400,'Upload a JPG, PNG or WebP under 2 MB');
    if(!(await db.query('select 1 from products where id=$1',[pid])).length)fail(404,'Product not found');
    const name=crypto.randomUUID()+'.'+k[0],{SUPABASE_URL:base,SUPABASE_SERVICE_KEY:key}=process.env;let url='/uploads/'+name;
    if(process.env.NODE_ENV==='production'&&(!base||!key))fail(503,'Configure Supabase Storage before uploading product images.');
    if(base&&key){const r=await fetch(`${base}/storage/v1/object/product-images/${name}`,{method:'POST',headers:{Authorization:'Bearer '+key,apikey:key,'Content-Type':type},body:q.body});
      if(!r.ok)fail(502,'Image storage rejected the upload');url=`${base}/storage/v1/object/public/product-images/${name}`;}
    else{const dir=path.join(__dirname,'../frontend/uploads');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(path.join(dir,name),q.body);}
    await db.query('insert into product_images(product_id,url) values($1,$2)',[pid,url]);return {url}}));
  app.post('/api/newsletter',h(async q=>{const email=str(q.body.email,'email').toLowerCase();if(!/^\S+@\S+\.\S+$/.test(email))fail(400,'Enter a valid email');
    await db.query('insert into newsletter_subscribers(email) values($1) on conflict do nothing',[email]);return true}));
};
