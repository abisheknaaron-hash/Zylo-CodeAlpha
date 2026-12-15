const crypto=require('crypto'),bcrypt=require('bcryptjs');
const hash=t=>crypto.createHash('sha256').update(String(t)).digest('hex');
module.exports=(app,{h,fail,auth,db,str})=>{
  app.get('/api/settings',h(async()=>(await db.query('select free_from,fee from settings where id=1'))[0]));
  app.put('/api/admin/settings',auth('admin'),h(async q=>{const a=+q.body.free_from,b=+q.body.fee;
    if(![a,b].every(n=>Number.isInteger(n)&&n>=0&&n<=1e6))fail(400,'Enter whole rupee amounts');
    await db.query('update settings set free_from=$1,fee=$2 where id=1',[a,b]);return true}));
  app.post('/api/auth/forgot',h(async q=>{
    if(process.env.NODE_ENV==='production')fail(503,'Password reset email is not configured.');
    const [u]=await db.query('select id from users where email=$1',[str(q.body.email,'email').toLowerCase()]);
    if(u&&process.env.NODE_ENV!=='production'){const t=crypto.randomBytes(32).toString('hex');
      await db.query("insert into password_resets values($1,$2,now()+interval '30 minutes')",[hash(t),u.id]);
      console.log(`Password reset link: http://localhost:${process.env.PORT||3000}/#/reset/${t}`);}
    return true}));
  app.post('/api/auth/reset',h(async q=>{const {token,password}=q.body;
    if(typeof password!=='string'||password.length<8)fail(400,'New password needs 8+ characters');
    const next=await bcrypt.hash(password,12);
    return db.tx(async run=>{const [r]=await run('delete from password_resets where token_hash=$1 and expires_at>now() returning user_id',[hash(token)]);
      if(!r)fail(400,'This reset link is invalid or expired');
      await run('update users set password_hash=$1 where id=$2',[next,r.user_id]);return true})}));
};
