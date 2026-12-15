const fs=require('fs'),crypto=require('crypto'),path=require('path');
process.chdir(__dirname);
(async()=>{
  if(!fs.existsSync('.env')){const rl=require('readline/promises').createInterface(process.stdin,process.stdout);
    console.log('First run: create your admin account.');
    let e='',p='';while(!/^\S+@\S+\.\S+$/.test(e))e=(await rl.question('Admin email: ')).trim();
    while(p.length<10||/[\s#"'`]/.test(p))p=await rl.question('Admin password (10+ characters, no spaces, quotes or #): ');rl.close();
    fs.writeFileSync('.env',`JWT_SECRET=${crypto.randomBytes(32).toString('hex')}\nADMIN_EMAIL=${e}\nADMIN_PASSWORD=${p}\nPGLITE_DIR=./.data\n`);}
  require('dotenv').config();
  await require('./seed')();
  const port=process.env.PORT||3000;
  require('./server').listen(port,()=>console.log(`\nZYLO is running. Open http://localhost:${port}`));
})();
