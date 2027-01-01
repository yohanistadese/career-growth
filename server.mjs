import {randomBytes, createHash, timingSafeEqual} from 'node:crypto';
import http from 'node:http';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaults,validate} from './model.mjs';
import {workspace} from './public/progress.js';

const root=dirname(fileURLToPath(import.meta.url));
const local=process.argv.includes('--local');
const hosted = process.env.RENDER === 'true';
const hostname = process.env.RENDER_EXTERNAL_HOSTNAME;
if (hosted && (local || !hostname || (process.env.APP_PASSWORD?.trim().length ?? 0) < 16)) {
 console.error('Render requires MongoDB, a service hostname and APP_PASSWORD of at least 16 characters.');
 process.exit(1);
}
const port=Number(process.env.PORT||3000);
const localPath=process.env.LOCAL_DATA_FILE||resolve(root,'data/workspace.json');
if (!process.env.APP_PASSWORD?.trim()) {
 console.error('Set APP_PASSWORD in .env before starting Career Growth.');
 process.exit(1);
}
const digest = value => createHash('sha256').update(value).digest();
const password = digest(process.env.APP_PASSWORD);
const sessions = new Map();
const lifetime = 12 * 60 * 60;
const cookie = hosted ? '__Host-career_session' : 'career_session_' + port;
let attempts = 0, windowEnd = 0;

async function signInPage(res, failed = false) {
 const page = await readFile(resolve(root, 'public/login.html'), 'utf8');
 res.writeHead(failed ? 401 : 200, {'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
 res.end(page.replace('<!--error-->', failed ? 'Incorrect password. Try again.' : ''));
}

function redirect(res, token = '') {
 res.writeHead(303, {
  Location: '/', 'Cache-Control': 'no-store',
  'Set-Cookie': cookie + '=' + token + '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' + (token ? lifetime : 0) + (hosted ? '; Secure' : '')
 });
 res.end();
}

let client, collection, localState;
let queue=Promise.resolve();
if(local){
 try{localState=JSON.parse(await readFile(localPath,'utf8'));validate(localState.state)}
 catch(error){if(error.code!=='ENOENT')throw error;localState={revision:0,state:defaults()}}
}else{
 if(!process.env.MONGODB_URI){console.error('Set MONGODB_URI in .env, or run npm run local.');process.exit(1)}
 const {MongoClient}=await import('mongodb');
 try{
  client=new MongoClient(process.env.MONGODB_URI,{serverSelectionTimeoutMS:10000});
  await client.connect();
  collection=client.db(process.env.MONGODB_DB||'career_growth').collection('workspace');
  await collection.updateOne({_id:'personal'},{$setOnInsert:{revision:0,state:defaults()}},{upsert:true});
 }catch{console.error('MongoDB connection failed. Check Atlas network access, username, password and cluster.');await client?.close().catch(()=>{});process.exit(1)}
}
async function get(){
 if(local)return localState;
 const doc=await collection.findOne({_id:'personal'});
 return {revision:doc.revision,state:doc.state};
}
async function put(revision,state){
 if(local){
  const task=queue.then(async()=>{
   if(localState.revision!==revision)return false;
   const next={revision:revision+1,state};
   await mkdir(dirname(localPath),{recursive:true});
   await writeFile(localPath+'.tmp',JSON.stringify(next,null,2),{mode:0o600});
   await rename(localPath+'.tmp',localPath);
   localState=next;
   return true;
  });
  queue=task.catch(()=>{});
  return task;
 }
 const result=await collection.updateOne({_id:'personal',revision},{$set:{state},$inc:{revision:1}});
 return result.modifiedCount===1;
}
// Persist legacy plans once so every client uses the same start date and tasks.
async function upgradeWorkspace() {
 const {revision,state} = await get();
 if (state.settings?.plan && state.updates) return;
 const upgraded = validate(workspace(validate(state)));
 if (!await put(revision,upgraded)) {
  const latest = await get();
  if (!latest.state.settings?.plan) throw Error('Workspace changed during upgrade. Restart to retry.');
 }
}
await upgradeWorkspace();

const assets={'/dropdown.js':['dropdown.js','text/javascript; charset=utf-8'],'/progress.js':['progress.js','text/javascript; charset=utf-8'],'/':['index.html','text/html; charset=utf-8'],'/index.html':['index.html','text/html; charset=utf-8'],'/style.css':['style.css','text/css; charset=utf-8'],'/app.js':['app.js','text/javascript; charset=utf-8']};
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
 const host=req.headers.host;
 if (req.url === '/health' && req.method === 'GET') return json(res,200,{ok:true});
 const allowed = hosted ? [hostname] : ['localhost:'+port,'127.0.0.1:'+port,'[::1]:'+port];
 if (!allowed.includes(host)) return json(res,403,{error:'Invalid host'});
 if(req.headers.origin&&req.headers.origin!==(hosted?'https://':'http://')+host)return json(res,403,{error:'Invalid origin'});
 const path=req.url.split('?')[0];
 try{
  const token = req.headers.cookie?.split(/;\s*/).find(pair => pair.startsWith(cookie + '='))?.slice(cookie.length + 1);
  if (path === '/login' && req.method === 'POST') {
   if (Date.now() >= windowEnd) {
    attempts = 0;
    windowEnd = Date.now() + 60000;
   }
   if (attempts >= 10) return json(res,429,{error:'Too many sign-in attempts. Try again in one minute.'});
   attempts++;
   let body = '';
   req.setEncoding('utf8');
   for await (const chunk of req) {
    body += chunk;
    if (body.length > 8192) return json(res,413,{error:'Login request too large'});
   }
   const attempt = new URLSearchParams(body).get('password') ?? '';
   if (!timingSafeEqual(password, digest(attempt))) return await signInPage(res, true);
   attempts = 0;
   for (const [key, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(key);
   sessions.delete(token);
   const key = randomBytes(32).toString('hex');
   sessions.set(key, Date.now() + lifetime * 1000);
   return redirect(res, key);
  }
  if (path === '/logout' && req.method === 'POST') {
   sessions.delete(token);
   return redirect(res);
  }
  if (path !== '/style.css' && !(sessions.get(token) > Date.now())) {
   if (path === '/' || path === '/index.html') return await signInPage(res);
   return json(res,401,{error:'Sign in required.'});
  }
  if(path==='/api/workspace'&&req.method==='GET')return json(res,200,{...await get(),mode:local?'local':'mongodb'});
  if(path==='/api/workspace'&&req.method==='PUT'){
   if(!req.headers['content-type']?.startsWith('application/json'))return json(res,415,{error:'JSON required'});
   let chunks=[],size=0;
   for await(const chunk of req){size+=chunk.length;if(size>4*1024*1024)return json(res,413,{error:'Workspace too large'});chunks.push(chunk)}
   let body;
   try{body=JSON.parse(Buffer.concat(chunks));if(!Number.isSafeInteger(body.revision)||body.revision<0)throw Error('Invalid revision');body.state=validate(workspace(validate(body.state)))}
   catch(error){return json(res,400,{error:error.message})}
   if(!await put(body.revision,body.state))return json(res,409,{error:'Workspace changed in another tab. Reload and try again.'});
   return json(res,200,{revision:body.revision+1});
  }
  if(Object.hasOwn(assets,path)&&req.method==='GET'){const [name,type]=assets[path];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});return res.end(await readFile(resolve(root,'public',name)))}
  return json(res,404,{error:'Not found'});
 }catch{if(!res.headersSent)json(res,500,{error:'Unable to access workspace. Check your database connection.'});else res.end()}
});
server.listen(port,hosted?'0.0.0.0':'127.0.0.1',()=>console.log('Career Growth: '+(hosted?'https://'+hostname:'http://localhost:'+port)+' ('+(local?'local file':'MongoDB')+')'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{await client?.close();process.exit(0)}));
