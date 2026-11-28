import http from 'node:http';
import {createHmac} from 'node:crypto';
import {readFile,stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPortal} from './lib/portal.mjs';
import {pages,units} from './app/content.mjs';
import {renderCabinetHeader} from './app/layout.mjs';
const root=resolve(fileURLToPath(new URL('./dist/',import.meta.url)));
const port=Number(process.env.PORT||3000);
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.avif':'image/avif','.webp':'image/webp','.pdf':'application/pdf','.svg':'image/svg+xml'};
const routes=['',...Object.keys(pages),...units.map(u=>`units/${u.id}`)];
const htmlNames=new Set([...routes,...['en','de'].flatMap(lang=>routes.map(slug=>[lang,slug].filter(Boolean).join('/')))]);
// Discover bot username from the server-only token; never expose credentials.
const env={...process.env};
async function telegramCall(method,body){
 const response=await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
 const result=await response.json();if(!response.ok||!result.ok)throw new Error('Telegram configuration failed');return result.result;
}
let autoWebhook=false;
if(env.TELEGRAM_BOT_TOKEN){
 try{
  const publicUrl=new URL(env.FIB_PUBLIC_URL||'');if(publicUrl.protocol!=='https:')throw new Error('HTTPS required');
  const bot=await telegramCall('getMe',{});if(!bot.username)throw new Error('Bot username missing');
  env.TELEGRAM_BOT_USERNAME=bot.username;
  env.TELEGRAM_WEBHOOK_SECRET=env.TELEGRAM_WEBHOOK_SECRET||createHmac('sha256',env.TELEGRAM_BOT_TOKEN).update('fib-olymp-webhook:'+publicUrl.origin).digest('hex');
  if(!/^[A-Za-z0-9_-]{16,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET))throw new Error('Invalid webhook secret');
  await telegramCall('setWebhook',{url:publicUrl.origin+'/api/telegram/webhook',secret_token:env.TELEGRAM_WEBHOOK_SECRET,allowed_updates:['message']});
  autoWebhook=true;
 }catch{delete env.TELEGRAM_BOT_USERNAME;delete env.TELEGRAM_WEBHOOK_SECRET;console.warn('Telegram setup unsuccessful; check server environment and retry deployment.');}
}
const recruitment=await createPortal(env);
const server=http.createServer(async(req,res)=>{
 let url;
 try{url=new URL(req.url,'http://localhost');decodeURIComponent(url.pathname);}catch{res.writeHead(400);res.end('Bad Request');return;}
 if(/^\/(?:en\/|de\/)?staff\/?$/.test(url.pathname)){res.writeHead(302,{Location:'/cabinet/','Cache-Control':'no-store'});res.end();return;}
 if(/^\/(?:en\/|de\/)?login\/?$/.test(url.pathname)&&['GET','HEAD'].includes(req.method)&&url.searchParams.get('recovery')!=='1'){const p=await recruitment.current(req,res);if(p){res.writeHead(302,{Location:'/cabinet/','Cache-Control':'no-store'});res.end();return;}}
 if(/^\/cabinet\/?$/.test(url.pathname)&&['GET','HEAD'].includes(req.method)){const profile=await recruitment.current(req,res);if(!profile){res.writeHead(302,{Location:'/login/','Cache-Control':'no-store'});res.end();return;}if(profile.rank===12&&url.searchParams.get('live')!=='1'){res.writeHead(302,{Location:'/cabinet/workspace/','Cache-Control':'no-store'});res.end();return;}}
 if(/^\/cabinet\/workspace\/?$/.test(url.pathname)){
  const headers={'Cache-Control':'no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'};
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,headers);res.end();return;}
  const p=await recruitment.current(req,res);
  if(!p){res.writeHead(302,{...headers,Location:'/cabinet/'});res.end();return;}
  if(p.rank!==12){res.writeHead(403,{...headers,'Content-Type':'text/plain; charset=utf-8'});res.end('Доступ обмежено');return;}
  try{const account=String(p.id).replace(/[^a-zA-Z0-9_-]/g,'');if(!account)throw Error('Missing account');const html=(await readFile(new URL('./director-workspace.html',import.meta.url),'utf8')).replace('__FIB_ACCOUNT__',account).replace('<!--FIB_PUBLIC_HEADER-->',renderCabinetHeader());res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8'});res.end(req.method==='HEAD'?undefined:html);}catch{res.writeHead(500,headers);res.end('Помилка завантаження');}return;
 }
 if(url.pathname.startsWith('/api/')){await recruitment.handle(req,res,url);return;}
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return;}
 const pathname=decodeURIComponent(url.pathname);
 const target=resolve(root,'.'+pathname);
 if(target!==root&&!target.startsWith(root+sep)){res.writeHead(403);res.end('Forbidden');return;}
 const pageName=pathname.replace(/^\/+|\/+$/g,'');
 const file=htmlNames.has(pageName)?resolve(root,pageName,'index.html'):target;
 try{
  const fileName=(await stat(file)).isDirectory()?resolve(file,'index.html'):file;
  const body=await readFile(fileName);const ext=extname(fileName);
  res.writeHead(200,{'Content-Type':types[ext]||'application/octet-stream','Cache-Control':ext==='.html'?'no-store, max-age=0, must-revalidate':'public, max-age=3600','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer'});
  res.end(req.method==='HEAD'?undefined:body);
 }catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Сторінку не знайдено');}
});
server.listen(port,'0.0.0.0',()=>{console.log(`FIB Olymp ${recruitment.config.accepting?'recruitment enabled':'recruitment disabled'} at http://localhost:${port}`);if(autoWebhook)console.log('Telegram webhook configured');});
