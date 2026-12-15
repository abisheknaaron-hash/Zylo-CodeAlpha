const bcrypt=require('bcryptjs'),db=require('./db');
const data={Electronics:['Wireless Earbuds','Smart Watch','Bluetooth Speaker','Power Bank','Mechanical Keyboard'],Fashion:['Cotton Tee','Denim Jacket','Linen Shirt','Chino Trousers','Hoodie'],Accessories:['Leather Wallet','Sunglasses','Canvas Backpack','Analog Watch','Travel Pouch'],'Home & Living':['Desk Lamp','Ceramic Mug Set','Throw Blanket','Wall Clock','Storage Basket'],Sports:['Yoga Mat','Football','Dumbbell Pair','Badminton Racket','Water Bottle'],Lifestyle:['Scented Candle','Hardcover Journal','Indoor Planter','Coffee Press','Umbrella']};
async function seed(){
  if(process.env.NODE_ENV==='production')throw Error('Sample seeding is disabled in production; run migrations and provision an admin separately.');
  await db.migrate();
  if(!(await db.query('select 1 from products limit 1')).length){
    let i=0;
    for(const [cat,names] of Object.entries(data)){
      const [c]=await db.query('insert into categories(name) values($1) returning id',[cat]);
      for(const n of names){i++;const price=299+(i*397)%4700;
        await db.query('insert into products(category_id,name,slug,brand,description,price,original_price,stock,featured) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[c.id,n,n.toLowerCase().replace(/\s+/g,'-'),['Zylo Basics','Northline','Aster'][i%3],`${n} for everyday use. Sample catalogue item.`,price,Math.round(price*1.25),i%11===0?0:3+i%20,i%4===0]);}
    }
  }
  await db.migrate();
  const img=require('path').join(__dirname,'../frontend/img');
  for(const p of await db.query('select id,slug from products p where not exists(select 1 from product_images where product_id=p.id)'))
    if(require('fs').existsSync(`${img}/${p.slug}.webp`))await db.query('insert into product_images(product_id,url) values($1,$2)',[p.id,`/img/${p.slug}.webp`]);
  const {ADMIN_EMAIL:e,ADMIN_PASSWORD:p}=process.env;
  if(e&&p){if(p.length<10)throw Error('ADMIN_PASSWORD needs 10+ characters');
    await db.query("insert into users(name,email,password_hash,role) values('Admin',$1,$2,'admin') on conflict(email) do nothing",[e.toLowerCase(),await bcrypt.hash(p,12)]);}
}
module.exports=seed;
if(require.main===module)seed().then(()=>{console.log('Database ready');process.exit()});
