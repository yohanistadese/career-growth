import {kinds, platforms, statuses, targets, workspace} from './public/progress.js';
export {platforms, statuses};
export const defaults = () => workspace({});
const fail=(message)=>{throw new Error(message)};
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const str=(v,n=500)=>typeof v==='string'&&v.length<=n;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const optDate=v=>v===''||date(v);
const id=v=>str(v,80)&&/^[a-zA-Z0-9_-]+$/.test(v);
const amount=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=10000000;
const unique=a=>new Set(a).size===a.length;
const validTasks = tasks => Array.isArray(tasks) && tasks.length >= 1 && tasks.length <= 30 &&
 tasks.every(t => object(t) && id(t.id) && str(t.label,200) && t.label.trim()) && unique(tasks.map(t => t.id));
export function validate(s){
 if (!object(s)) fail('Invalid workspace');
 if (s.updates !== undefined) {
  if (!Array.isArray(s.updates) || s.updates.length > 10000) fail('Invalid updates');
  for (const entry of s.updates) {
   if (!object(entry) || !id(entry.id) || !date(entry.date) || !str(entry.time,5)
      || !/^([01]\d|2[0-3]):[0-5]\d$/.test(entry.time) || !kinds.includes(entry.kind)
      || !str(entry.job,403) || !str(entry.message,2000) || !entry.message.trim()) fail('Invalid update');
  }
  if (!unique(s.updates.map(entry => entry.id))) fail('Duplicate update');
  if (!('settings' in s || 'days' in s || 'applications' in s)) return s;
 }
 // Preserve validation for workspaces and backups from the previous dashboard.
 if(!object(s.settings)||!object(s.days)||!Array.isArray(s.applications))fail('Invalid workspace');
 const x=s.settings;
 if(!amount(x.currentIncome)||!amount(x.targetIncome)||x.targetIncome<=0||!date(x.startDate)||!Number.isInteger(x.duration)||x.duration<1||x.duration>365)fail('Invalid settings');
 const validTargets = values => object(values) && Object.keys(targets).every(key =>
   Number.isInteger(values[key]) && values[key]>=0 && values[key]<=1000);
 if (x.targets !== undefined && !validTargets(x.targets)) fail('Invalid daily targets');
 if (x.plan !== undefined) {
   const p = x.plan;
   if (!object(p) || !Array.isArray(p.names) || p.names.length!==3 ||
       !p.names.every(name=>str(name,80) && name.trim()) || !validTasks(p.prep) ||
       !Number.isInteger(p.outreachEnd) || p.outreachEnd<=p.prep.length || p.outreachEnd>=Math.max(3,x.duration) ||
       !validTasks(p.finalTasks) || !validTargets(p.finalTargets)) fail('Invalid career plan');
 }
 if(!validTasks(x.tasks))fail('Invalid tasks');
 if(Object.keys(s.days).length>3000)fail('Too many daily records');
 for(const [key,day] of Object.entries(s.days)){
  if(!date(key)||!object(day)||(day.tasks !== undefined && !validTasks(day.tasks))||!object(day.checks)||Object.keys(day.checks).length>300||!Object.entries(day.checks).every(([k,v])=>id(k)&&typeof v==='boolean')||!str(day.notes,10000))fail('Invalid daily record');
 }
 if(s.applications.length>5000||!unique(s.applications.map(a=>a?.id)))fail('Invalid applications');
 for(const a of s.applications){
  if(!object(a)||!id(a.id)||!str(a.company,200)||!a.company.trim()||!str(a.position,200)||!a.position.trim()||!platforms.includes(a.platform)||!statuses.includes(a.status)||!str(a.contact,300)||!str(a.url,2000)||!str(a.notes,10000)||!amount(a.salary)||!optDate(a.followup)||!optDate(a.interview)||!date(a.created)||!Array.isArray(a.history)||a.history.length<1||a.history.length>1000)fail('Invalid application');
  if(a.url){try{if(!['http:','https:'].includes(new URL(a.url).protocol))fail('Invalid URL')}catch{fail('Invalid URL')}}
  if(!a.history.every(e=>object(e)&&date(e.date)&&(statuses.includes(e.status)||e.status==='Follow-up')&&str(e.note,500)))fail('Invalid activity');
  if(a.history.filter(e=>statuses.includes(e.status)).at(-1)?.status!==a.status)fail('Invalid current status');
 }
 return s;
}
