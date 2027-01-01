import {timeline} from '../public/progress.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('Local API persists data and prevents stale writes',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'career-growth-'));
 const port=18432;
 const password='test-only + & #';
 let server=spawn(process.execPath,['server.mjs','--local'],{env:{...process.env,RENDER:'false',APP_PASSWORD:password,PORT:String(port),LOCAL_DATA_FILE:join(dir,'state.json')},stdio:['ignore','pipe','pipe']});
 const url='http://127.0.0.1:'+port;
 let cookie;
 const workspace=(options={})=>fetch(url+'/api/workspace',{...options,headers:{...options.headers,cookie}});
 const login=async value=>{
  const result=await fetch(url+'/login',{method:'POST',body:new URLSearchParams({password:value}),redirect:'manual'});
  if(result.ok || result.status===303) cookie=result.headers.get('set-cookie').split(';')[0];
  return result.status;
 };
 const wait=()=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Server not ready')),5000);server.stdout.once('data',()=>{clearTimeout(timer);resolve()});server.once('error',reject)});
 const stop=()=>new Promise(resolve=>{server.once('exit',resolve);server.kill()});
 try{
  await wait();
  let r=await fetch(url);assert.equal(r.status,200);assert.match(await r.text(),/Career Growth/);
  assert.equal((await fetch(url+'/api/workspace')).status,401);
  assert.equal((await fetch(url+'/api/workspace',{method:'PUT'})).status,401);
  assert.equal((await fetch(url+'/health')).status,200);
  assert.equal((await fetch(url+'/.env')).status,401);
  assert.equal((await fetch(url+'/login',{method:'POST',headers:{origin:'https://example.org'}})).status,403);
  assert.equal(await login('incorrect'),401);
  assert.equal(await login(password),303);
  let {state,revision}=await (await workspace()).json();
  assert.deepEqual(state.updates,[]);
  assert.equal(state.settings.duration,60);
  assert.equal(state.settings.currentIncome,1200);
  assert.equal(state.settings.targetIncome,3000);
  const date='2027-01-01';
  const entry={id:'reply',date,time:'15:30',job:'Example',kind:'Reply',message:'Recruiter replied'};
  state.updates.push(entry);
  const put=(state,rev=revision)=>workspace({method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:rev,state})});
  for(const invalid of [{date:'2027-02-30'},{time:'24:01'},{message:' '},{kind:'Unknown'}]){
   assert.equal((await put({updates:[{...entry,...invalid}]})).status,400);
  }
  assert.equal((await put(state)).status,200);
  revision++;
  state.settings={startDate:date,currentIncome:0,targetIncome:1,duration:60,tasks:[{id:'linkedin',label:'Apply'}]};
  state.days={};
  state.applications=[];
  state.days[date]={checks:{linkedin:true},notes:'Test note'};
  state.applications.push({id:'test-app',company:'Example',position:'Engineer',platform:'LinkedIn',status:'Applied',url:'https://example.com',contact:'',salary:3000,followup:'',interview:'',notes:'',created:date,history:[{status:'Applied',date,note:''}]});
  assert.equal((await put(state)).status,200);
  assert.equal((await put(state)).status,409);
  const saved=await (await workspace()).json();
  assert.equal(saved.state.days[date].checks.linkedin,true);
  assert.equal(saved.state.settings.plan.prep[0].label,'Review career goals and identify skill gaps');
  assert.equal(saved.state.applications[0].company,'Example');
  saved.state.applications[0].url='javascript:alert(1)';
  assert.equal((await put(saved.state,saved.revision)).status,400);
  await stop();
  server=spawn(process.execPath,['server.mjs','--local'],{env:{...process.env,RENDER:'false',APP_PASSWORD:password,PORT:String(port),LOCAL_DATA_FILE:join(dir,'state.json')},stdio:['ignore','pipe','pipe']});
  await wait();
  assert.equal((await workspace()).status,401);
  assert.equal(await login(password),303);
  let again=await (await workspace()).json();
  assert.deepEqual(again.state.updates,[entry]);
  assert.deepEqual(timeline(again.state).map(e=>e.kind),['Reply','Applied','Job details','Daily note','Task']);
  assert.equal(again.state.days[date].notes,'Test note');
  assert.equal(again.state.applications[0].status,'Applied');
  await fetch(url+'/logout',{method:'POST',headers:{cookie},redirect:'manual'});
  assert.equal((await workspace()).status,401);
  for (let i=0;i<10;i++) assert.equal(await login('bad'),401);
  assert.equal(await login(password),429);
 }finally{if(server.exitCode===null)await stop();await rm(dir,{recursive:true,force:true})}
});
