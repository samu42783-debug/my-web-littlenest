// LittleNest - zero-framework Node server. Only optional dependency: nodemailer (for emails).
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const E=process.env, PORT=+E.PORT||3000, ADMIN_PASS=E.ADMIN_PASS||'littlenest123';
const SHIP=+E.SHIPPING||200, FREE=+E.FREE_SHIPPING_ABOVE||5000, ADMIN_EMAIL=E.ADMIN_EMAIL||'';
const PUB=path.join(__dirname,'public'), UP=path.join(__dirname,'uploads'), DBF=path.join(__dirname,'data','db.json');
fs.mkdirSync(path.dirname(DBF),{recursive:true}); fs.mkdirSync(UP,{recursive:true});
const seed=()=>[
 ['Fluffy Bear Romper','Rompers',1710,2100,'🐻',{'0-3M':5,'3-6M':5,'6-9M':4},'Soft fleece romper with tiny bear ears on the hood.'],
 ['Sunny Daisy Frock','Frocks',1850,0,'🌼',{'1-2Y':4,'2-3Y':4,'3-4Y':3},'Cotton frock with a twirly skirt and a sweet collar.'],
 ['Cozy Nest Gift Set (3 pcs)','Gift Sets',1440,0,'🎁',{'0-3M':6,'3-6M':6},'Bodysuit, cap and booties, packed ready to gift.'],
 ['Little Star Pajama Set','Sleepwear',1295,1595,'⭐',{'1-2Y':5,'2-3Y':5,'3-4Y':5},'Breathable cotton pajamas for sleepy little stars.'],
 ['Cloud Hoodie','Winter',1950,0,'☁️',{'1-2Y':3,'2-3Y':3,'3-4Y':3},'Warm and fluffy hoodie in dreamy cloud white.'],
 ['Bow & Booties Set','Accessories',795,995,'🎀',{'0-3M':8,'3-6M':8,'6-9M':8},'Hand-picked bow headband with matching booties.']
].map((a,i)=>({id:'p'+(i+1),name:a[0],cat:a[1],price:a[2],old:a[3],emoji:a[4],image:'',sizes:a[5],desc:a[6],active:true}));
let db; try{db=JSON.parse(fs.readFileSync(DBF,'utf8'))}catch{db={products:seed(),orders:[],customers:{},seq:1000};save()}
function save(){fs.writeFileSync(DBF+'.tmp',JSON.stringify(db));fs.renameSync(DBF+'.tmp',DBF)}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rs=n=>'Rs. '+Number(n).toLocaleString('en-PK');
// ---- email
let mailer=null;
try{if(E.SMTP_HOST)mailer=require('nodemailer').createTransport({host:E.SMTP_HOST,port:+E.SMTP_PORT||587,secure:E.SMTP_SECURE==='true',auth:{user:E.SMTP_USER,pass:E.SMTP_PASS}})}catch{console.log('nodemailer not installed: run npm install')}
const mail=(to,subject,html)=>{if(!to)return;if(!mailer)return console.log('[email not sent - SMTP not set]',to,'|',subject);
 mailer.sendMail({from:E.MAIL_FROM||E.SMTP_USER,to,subject,html}).catch(e=>console.log('email error:',e.message))};
const table=o=>`<table style="border-collapse:collapse;width:100%;font-family:Arial">${o.items.map(i=>`<tr><td style="padding:6px;border-bottom:1px solid #eee">${esc(i.name)} (${esc(i.size)}) x ${i.qty}</td><td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${rs(i.price*i.qty)}</td></tr>`).join('')}
<tr><td style="padding:6px">Delivery</td><td style="padding:6px;text-align:right">${o.shipping?rs(o.shipping):'Free'}</td></tr>
<tr><td style="padding:6px"><b>Total (Cash on Delivery)</b></td><td style="padding:6px;text-align:right"><b>${rs(o.total)}</b></td></tr></table>`;
const shell=(t,b)=>`<div style="max-width:560px;margin:auto;font-family:Arial;color:#4a3a2a;border:3px solid #9E7BAE;border-radius:18px;padding:22px;background:#FEF9EC"><h2 style="color:#9E7BAE;margin:0 0 10px">Little<span style="color:#e8a92c">Nest</span> 🧸</h2><h3>${t}</h3>${b}</div>`;
// ---- auth + live feed
const sessions=new Map(), clients=new Set();
const ok=(a,b)=>{const x=crypto.createHash('sha256').update(a).digest(),y=crypto.createHash('sha256').update(b).digest();return crypto.timingSafeEqual(x,y)};
const authed=req=>{const m=/ln_admin=([a-f0-9]+)/.exec(req.headers.cookie||'');const t=m&&sessions.get(m[1]);return t&&t>Date.now()};
const push=(ev,data)=>clients.forEach(r=>r.write(`event: ${ev}\ndata: ${JSON.stringify(data)}\n\n`));
setInterval(()=>clients.forEach(r=>r.write(': ping\n\n')),25000);
// ---- helpers
const json=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj))};
const body=req=>new Promise((ok,no)=>{let b='',n=0;req.on('data',c=>{n+=c.length;if(n>8e6){req.destroy();no()}b+=c});req.on('end',()=>{try{ok(b?JSON.parse(b):{})}catch{no()}})});
const clean=(s,n=200)=>String(s??'').trim().slice(0,n);
const pub=p=>({id:p.id,name:p.name,cat:p.cat,price:p.price,old:p.old,emoji:p.emoji,image:p.image,sizes:p.sizes,desc:p.desc});
const stockOf=p=>Object.values(p.sizes).reduce((a,b)=>a+b,0);
function placeOrder(d){
 const c={name:clean(d.name,80),phone:clean(d.phone,20),email:clean(d.email,120),city:clean(d.city,60),address:clean(d.address,300),note:clean(d.note,300)};
 if(!c.name||!/^[0-9+\-\s]{10,16}$/.test(c.phone)||!c.city||!c.address)return{err:'Please fill in name, a valid phone, city and address.'};
 if(c.email&&!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email))return{err:'That email address looks wrong.'};
 if(!Array.isArray(d.items)||!d.items.length||d.items.length>30)return{err:'Your cart is empty.'};
 const items=[];
 for(const it of d.items){const p=db.products.find(x=>x.id===it.id&&x.active),q=Math.floor(+it.qty);
  if(!p||!(q>0)||!(it.size in p.sizes))return{err:'An item in your cart is no longer available.'};
  if(p.sizes[it.size]<q)return{err:`Only ${p.sizes[it.size]} left of ${p.name} (${it.size}).`};
  items.push({id:p.id,name:p.name,size:it.size,qty:q,price:p.price})}
 items.forEach(i=>db.products.find(p=>p.id===i.id).sizes[i.size]-=i.qty);
 const subtotal=items.reduce((a,i)=>a+i.price*i.qty,0), shipping=subtotal>=FREE?0:SHIP;
 const o={no:'LN-'+(++db.seq),date:new Date().toISOString(),status:'pending',payment:'COD',customer:c,items,subtotal,shipping,total:subtotal+shipping};
 db.orders.unshift(o);
 const k=c.phone.replace(/\D/g,''), cu=db.customers[k]||(db.customers[k]={orders:0,spent:0,first:o.date});
 Object.assign(cu,{name:c.name,phone:c.phone,email:c.email||cu.email||'',city:c.city,address:c.address,last:o.date});cu.orders++;cu.spent+=o.total;
 save();push('order',o);
 if(c.email)mail(c.email,`Your LittleNest order ${o.no} is placed`,shell('Thank you, '+esc(c.name)+'! 💛',`<p>We got your order <b>${o.no}</b>. Pay cash when it arrives.</p>${table(o)}<p>Delivering to: ${esc(c.address)}, ${esc(c.city)}</p>`));
 if(ADMIN_EMAIL)mail(ADMIN_EMAIL,`New order ${o.no} - ${rs(o.total)}`,shell('New order '+o.no,`<p>${esc(c.name)} - ${esc(c.phone)}<br>${esc(c.address)}, ${esc(c.city)}</p>${table(o)}`));
 return{no:o.no,total:o.total};
}
const MSG={confirmed:'has been confirmed and is being packed',shipped:'is on its way to you',delivered:'was delivered. We hope your little one loves it!',cancelled:'was cancelled'};
function setStatus(o,s){
 if(s==='cancelled'&&o.status!=='cancelled')o.items.forEach(i=>{const p=db.products.find(x=>x.id===i.id);if(p&&i.size in p.sizes)p.sizes[i.size]+=i.qty});
 o.status=s; if(MSG[s]&&o.customer.email)mail(o.customer.email,`LittleNest order ${o.no} update`,shell('Order update',`<p>Your order <b>${o.no}</b> ${MSG[s]}.</p>`));
}
const MIME={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
function serve(res,base,rel){
 const f=path.normalize(path.join(base,rel)); if(!f.startsWith(base)||!fs.existsSync(f)||!fs.statSync(f).isFile()){res.writeHead(404);return res.end('Not found')}
 res.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream','Cache-Control':base===UP?'public,max-age=86400':'no-cache'});fs.createReadStream(f).pipe(res)}
const attempts={};
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://x'),p=u.pathname,m=req.method;
 try{
 if(p==='/api/shop')return json(res,200,{products:db.products.filter(x=>x.active).map(pub),ship:SHIP,free:FREE});
 if(p==='/api/orders'&&m==='POST'){const r=placeOrder(await body(req));return json(res,r.err?400:200,r)}
 if(p==='/api/track'){const o=db.orders.find(x=>x.no===u.searchParams.get('no')&&x.customer.phone.replace(/\D/g,'')===(u.searchParams.get('phone')||'').replace(/\D/g,''));
  return o?json(res,200,{no:o.no,status:o.status,total:o.total,date:o.date}):json(res,404,{err:'No order found with those details.'})}
 if(p==='/api/admin/login'&&m==='POST'){const ip=req.socket.remoteAddress,a=attempts[ip]||(attempts[ip]={n:0,t:Date.now()});
  if(Date.now()-a.t>9e5){a.n=0;a.t=Date.now()} if(a.n>=8)return json(res,429,{err:'Too many tries. Wait 15 minutes.'});
  const d=await body(req); if(!ok(String(d.password||''),ADMIN_PASS)){a.n++;return json(res,401,{err:'Wrong password.'})}
  const t=crypto.randomBytes(24).toString('hex');sessions.set(t,Date.now()+864e5);
  res.setHeader('Set-Cookie',`ln_admin=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`);return json(res,200,{ok:1})}
 if(p.startsWith('/api/admin/')){
  if(!authed(req))return json(res,401,{err:'Login required'});
  if(p==='/api/admin/stream'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache',Connection:'keep-alive'});res.write('retry: 3000\n\n');clients.add(res);return req.on('close',()=>clients.delete(res))}
  if(p==='/api/admin/data')return json(res,200,{orders:db.orders,products:db.products,customers:Object.values(db.customers).sort((a,b)=>b.last.localeCompare(a.last))});
  if(p==='/api/admin/logout'){sessions.delete(/ln_admin=([a-f0-9]+)/.exec(req.headers.cookie)[1]);return json(res,200,{ok:1})}
  if(p==='/api/admin/order'&&m==='POST'){const d=await body(req),o=db.orders.find(x=>x.no===d.no);
   if(!o||!['pending','confirmed','shipped','delivered','cancelled'].includes(d.status))return json(res,400,{err:'Bad request'});setStatus(o,d.status);save();return json(res,200,{ok:1})}
  if(p==='/api/admin/product'&&m==='POST'){const d=await body(req),sizes={};
   Object.entries(d.sizes||{}).slice(0,20).forEach(([k,v])=>{const n=Math.max(0,Math.floor(+v)||0);if(clean(k,12))sizes[clean(k,12)]=n});
   const v={name:clean(d.name,100),cat:clean(d.cat,40)||'General',price:Math.max(0,+d.price||0),old:Math.max(0,+d.old||0),emoji:clean(d.emoji,4)||'🧸',image:/^\/uploads\/[\w.-]+$/.test(d.image||'')?d.image:'',sizes,desc:clean(d.desc,400),active:d.active!==false};
   if(!v.name||!v.price||!Object.keys(sizes).length)return json(res,400,{err:'Name, price and at least one size are needed.'});
   const ex=d.id&&db.products.find(x=>x.id===d.id); if(ex)Object.assign(ex,v);else db.products.push({id:'p'+Date.now().toString(36),...v});save();return json(res,200,{ok:1})}
  if(p==='/api/admin/product/delete'&&m==='POST'){const d=await body(req);db.products=db.products.filter(x=>x.id!==d.id);save();return json(res,200,{ok:1})}
  if(p==='/api/admin/upload'&&m==='POST'){const d=await body(req),mm=/^data:image\/(png|jpeg|webp);base64,(.+)$/.exec(d.data||'');
   if(!mm)return json(res,400,{err:'Use a PNG, JPG or WEBP image.'});const n=crypto.randomBytes(8).toString('hex')+'.'+(mm[1]==='jpeg'?'jpg':mm[1]);
   fs.writeFileSync(path.join(UP,n),Buffer.from(mm[2],'base64'));return json(res,200,{url:'/uploads/'+n})}
  return json(res,404,{err:'Not found'})}
 if(p.startsWith('/uploads/'))return serve(res,UP,p.slice(9));
 if(p==='/admin')return serve(res,PUB,'admin.html');
 return serve(res,PUB,p==='/'?'index.html':p.slice(1));
 }catch(e){json(res,400,{err:'Bad request'})}
}).listen(PORT,()=>console.log(`LittleNest running on http://localhost:${PORT}  (admin: /admin)`+(E.ADMIN_PASS?'':'\n!! Default admin password in use. Set ADMIN_PASS before going live.')));
