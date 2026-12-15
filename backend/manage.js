module.exports=(app,{h,fail,auth,id,db,str})=>{
  const admin=auth('admin');
  app.put('/api/categories/:id',admin,h(async q=>{const cid=id(q.params.id),name=str(q.body.name,'category name');
    if((await db.query('select 1 from categories where lower(name)=lower($1) and id<>$2',[name,cid])).length)fail(409,'Category already exists');
    return (await db.query('update categories set name=$1,updated_at=now() where id=$2 returning *',[name,cid]))[0]||fail(404,'Category not found')}));
  app.delete('/api/categories/:id',admin,h(async q=>{const cid=id(q.params.id);
    if((await db.query('select 1 from products where category_id=$1 limit 1',[cid])).length)fail(409,'Move or delete its products first');
    return (await db.query('delete from categories where id=$1 returning id',[cid]))[0]||fail(404,'Category not found')}));
  app.get('/api/admin/reviews',admin,h(()=>db.query('select r.id,r.rating,r.comment,u.name,p.name product from reviews r join users u on u.id=r.user_id join products p on p.id=r.product_id order by r.id desc limit 100')));
  app.delete('/api/admin/reviews/:id',admin,h(q=>db.tx(async run=>{const [r]=await run('delete from reviews where id=$1 returning product_id',[id(q.params.id)]);if(!r)fail(404,'Review not found');
    await run('update products set rating=(select coalesce(round(avg(rating),1),0) from reviews where product_id=$1),review_count=(select count(*) from reviews where product_id=$1) where id=$1',[r.product_id]);return true})));
  app.get('/api/admin/reports',admin,h(async q=>{const day=(v,d)=>!v?d:/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().startsWith(v)?v:fail(400,'Enter a valid date');
    const range=[day(q.query.from,'2000-01-01'),day(q.query.to,'2100-01-01')],where="o.created_at::date between $1 and $2";
    return {sales:await db.query(`select to_char(o.created_at,'YYYY-MM-DD') label,sum(o.total)::int value from orders o where ${where} and o.status='Delivered' group by 1 order by 1`,range),
      products:await db.query(`select i.name,sum(i.quantity)::int units,sum(i.price*i.quantity)::int amount from order_items i join orders o on o.id=i.order_id where ${where} and o.status='Delivered' group by 1 order by 3 desc`,range),
      statuses:await db.query(`select o.status label,count(*)::int value from orders o where ${where} group by 1`,range)}}));
};
