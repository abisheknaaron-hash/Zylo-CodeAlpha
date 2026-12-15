module.exports=(app,{h,fail,auth,id,db,str})=>{
  const admin=auth('admin');
  app.get('/api/admin/dashboard',admin,h(async()=>{
    const [cards]=await db.query(`select (select coalesce(sum(total),0)::int from orders where status='Delivered') revenue,(select count(*)::int from orders) orders,(select count(*)::int from products) products,(select count(*)::int from users where role='customer') customers,(select count(*)::int from orders where status='Pending') pending,(select count(*)::int from orders where status='Delivered') delivered`);
    return {cards,
      monthly:await db.query("select to_char(created_at,'YYYY-MM') label,sum(total)::int value from orders where status='Delivered' group by 1 order by 1 desc limit 12"),
      top:await db.query("select i.name label,sum(i.quantity)::int value from order_items i join orders o on o.id=i.order_id where o.status<>'Cancelled' group by 1 order by 2 desc limit 5"),
      low:await db.query('select id,name,stock from products where stock<=5 order by stock,name'),
      customers:await db.query("select u.name,u.email,count(o.id)::int orders from users u left join orders o on o.user_id=u.id where u.role='customer' group by u.id order by u.id desc limit 50")}}));
  app.get('/api/admin/products',admin,h(()=>db.query('select p.*,(select url from product_images where product_id=p.id order by id desc limit 1) image from products p order by p.id desc')));
  const read=b=>{const price=+b.price,original=+b.original_price,stock=+b.stock;
    if(![price,original,stock].every(n=>Number.isInteger(n)&&n<=1e7)||price<1||original<price||stock<0)fail(400,'Check price, original price and stock');
    return [id(b.category_id),str(b.name,'name'),str(b.brand,'brand'),str(b.description,'description'),price,original,stock]};
  const category=async v=>(await db.query('select 1 from categories where id=$1',[v])).length||fail(400,'Choose a valid category');
  app.post('/api/products',admin,h(async q=>{const v=read(q.body);await category(v[0]);
    const slug=v[1].toLowerCase().replace(/[^a-z0-9]+/g,'-');
    const [p]=await db.query('insert into products(category_id,name,brand,description,price,original_price,stock,slug) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(slug) do nothing returning *',[...v,slug]);
    return p||fail(409,'A product with this name already exists')}));
  app.put('/api/products/:id',admin,h(async q=>{const v=read(q.body);await category(v[0]);
    const [p]=await db.query('update products set category_id=$1,name=$2,brand=$3,description=$4,price=$5,original_price=$6,stock=$7,updated_at=now() where id=$8 returning *',[...v,id(q.params.id)]);
    return p||fail(404,'Product not found')}));
  app.delete('/api/products/:id',admin,h(async q=>(await db.query('delete from products where id=$1 returning id',[id(q.params.id)]))[0]||fail(404,'Product not found')));
  app.post('/api/categories',admin,h(async q=>(await db.query('insert into categories(name) values($1) on conflict(name) do nothing returning *',[str(q.body.name,'category name')]))[0]||fail(409,'Category already exists')));
};
