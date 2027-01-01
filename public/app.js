import {dropdown} from './dropdown.js';
import {priority, preserveHistory, kinds, statuses, platforms, targets, timeline, workspace, today, shift, schedule, checklist, statistics} from './progress.js';

const $ = selector => document.querySelector(selector);
const dialog = $('dialog');
const form = $('dialog form');
const editor = $('#editor');
const filter = $('#filter');
const search = $('#search');
const feed = $('#feed');
const suggestions = dropdown(form.elements.job);
const grouped = types => types.map(type=>({
  label:type,value:type,group:['Note','Networking','Learning','Practice','Project','Other','Task','Daily note'].includes(type) ? 'Activities' : 'Job search'
})).sort((a,b)=>a.group.localeCompare(b.group));
const kindPicker = dropdown($('#kind-picker'),grouped(kinds),'Note',form.elements.kind);
const typePicker = dropdown(filter);
const statusOptions = statuses.map((value,i)=>({value,label:value,group:i<6?'Open':'Closed'}));
const statusPicker = dropdown($('#status'),[{label:'All statuses',value:''},...statusOptions]);
dropdown($('#period'),[{label:'Selected day',value:'day'},{label:'Last 7 days',value:'week'},{label:'All time',value:'all'}]);
const money = value => '$' + value.toLocaleString('en-US');
const fmt = (date,options={month:'short',day:'numeric'}) =>
  new Date(date+'T12:00:00').toLocaleDateString('en-US',options);
const pages = {daily:'Daily activity',timeline:'Timeline',jobs:'Jobs',settings:'Settings'};
let state, revision, editing, entries, busy = false;
let selected = today();
let page = 'daily';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text,action) {
  const node = element('button',text);
  node.type = 'button';
  node.onclick = action;
  return node;
}
function row(...children) {
  const node = element('div',undefined,'row');
  node.append(...children);
  return node;
}
function choose(date) {
  if (!date || busy || date < $('#date').min || date > $('#date').max) return;
  selected = date;
  if (page !== 'daily') location.hash = 'daily';
  else render();
}
function render() {
  if (!state) return;
  const key = location.hash.slice(1);
  page = Object.hasOwn(pages,key) ? key : 'daily';
  $('h1').textContent = pages[page];
  $('#add').hidden = page === 'settings';
  for (const name of Object.keys(pages)) {
    $(name === 'jobs' ? '#jobs-page' : '#'+name).hidden = name !== page;
    $('nav a[href="#'+name+'"]').setAttribute('aria-current', name === page ? 'page' : 'false');
  }
  entries = timeline(state);
  const jobs = new Set(entries.map(entry => entry.job).filter(Boolean));
  suggestions.update([...jobs]);
  if (page === 'daily') renderDay();
  if (page === 'timeline') {
    const type = filter.value;
    const types = new Set([...kinds,...entries.map(entry => entry.kind)]);
    typePicker.update([{label:'All updates',value:''},...grouped([...types])],type);
    renderTimeline();
  }
  if (page === 'jobs') renderJobs();
  if (page === 'settings') renderSettings();
}
function renderTimeline() {
  const q = search.value.trim().toLowerCase();
  renderFeed(feed,entries.filter(e => (!filter.value || e.kind === filter.value) &&
    [e.job,e.kind,e.message,e.date].join(' ').toLowerCase().includes(q)));
}
function renderFeed(container,items) {
  container.replaceChildren();
  let date;
  for (const entry of items) {
    if (container === feed && date !== entry.date) {
      date = entry.date;
      const link = button(fmt(date,{weekday:'short',month:'short',day:'numeric',year:'numeric'}),()=>choose(date));
      link.className = 'day-link';
      container.append(link);
    }
    const card = element('article');
    const head = row(element('span',entry.kind,'tag'));
    if (entry.time) head.append(element('time',entry.time));
    if (entry.source === 'update') head.append(button('Edit',()=>openUpdate(entry)));
    else if (entry.app) head.append(button('Open job',()=>openJob(entry.app)));
    else head.append(button('View day',()=>choose(entry.date)));
    card.append(head);
    if (entry.job) card.append(element('strong',entry.job));
    if (entry.message) card.append(element('p',entry.message));
    container.append(card);
  }
  if (!items.length) container.append(element('p',container === feed ? 'No matching activity.' :
    'No activity logged. Add an update or record a job to get started.','empty'));
}

function renderStats() {
  const period = $('#period').value;
  const counts = statistics(entries,selected,period);
  const {phase,goals} = priority(state.settings,selected);
  const preparing = period==='day' && phase===0;
  $('#prep').hidden = !preparing;
  $('#stats').hidden = preparing;
  $('#stats-title').textContent = preparing ? 'Preparation progress' : 'Job search';
  if (preparing) {
    const s = state.settings;
    const dates = s.plan.prep.map((task,i)=>shift(s.startDate,i));
    let completed = 0;
    $('#prep').replaceChildren(...dates.map((date,i)=>{
      const {done,tasks} = checklist(state,date);
      const complete = done.length===tasks.length;
      if (complete) completed++;
      const day = button((complete?'✓ ':'')+'Day '+(i+1),()=>choose(date));
      day.classList.toggle('complete',complete);
      day.setAttribute('aria-pressed',date===selected);
      day.title=tasks.map(task=>task.label).join(' · ');
      return day;
    }));
    $('#summary').textContent = completed+' of '+dates.length+' days complete · '+Math.round(completed/dates.length*100)+'%';
    return;
  }
  const names = ['Applied','Outreach','Replies','Interviews','Follow-ups','Offers'];
  $('#stats').replaceChildren(...Object.entries(counts).map(([kind,count],i)=>{
    const tile = element('div');
    tile.append(element('small',names[i]),element('strong',count));
    if (period === 'day' && goals[kind]) tile.append(element('small',' / '+goals[kind]));
    return tile;
  }));
  const days = Object.keys(state.days).filter(date => period === 'all' ||
    (date <= selected && date >= (period === 'day' ? selected : shift(selected,-6))));
  const completed = days.filter(date=>{
    const {done,tasks} = checklist(state,date);
    return done.length === tasks.length;
  }).length;
  const pending = schedule(state).filter(item=>item.date<=selected && item.kind==='Follow-up').length;
  const summary = $('#summary');
  if (period === 'day') {
    summary.textContent = pending ? 'Follow-ups due through '+fmt(selected)+': '+pending : 'No pending follow-ups through '+fmt(selected)+'.';
  } else if (period === 'week') {
    summary.textContent = fmt(shift(selected,-6))+' – '+fmt(selected)+' · All tasks completed on '+completed+' of 7 days';
  } else {
    const applied = state.applications.filter(app=>app.history.some(event=>event.status==='Applied'));
    const replies = applied.filter(app=>app.history.some(event=>event.status==='Responded'));
    summary.textContent = completed+' days with all tasks complete';
    if (applied.length) summary.textContent += ' · Recorded reply rate for tracked applications: '+
      Math.round(100*replies.length/applied.length)+'% ('+replies.length+'/'+applied.length+')';
  }
}
function renderDay() {
  const s = state.settings;
  const {day:elapsed,name} = priority(s,selected);
  const dayLabel = elapsed < 1 ? 'Starts '+fmt(s.startDate) : elapsed > s.duration ? 'Plan ended' : 'Day '+elapsed+' of '+s.duration;
  const goal = element('div');
  goal.append(element('small','Monthly income'),row(element('b',money(s.currentIncome)),element('span','→'),element('b',money(s.targetIncome))));
  const track = element('div');
  const bar = element('progress');
  bar.max = s.targetIncome;
  bar.value = s.currentIncome;
  bar.setAttribute('aria-label','Income goal');
  track.append(row(element('strong',dayLabel),element('span',s.currentIncome >= s.targetIncome ? 'Goal reached' :
    money(s.targetIncome-s.currentIncome)+' to go')),bar,element('small',name));
  $('#hero').replaceChildren(goal,track);
  $('#date').value = selected;
  $('#day-title').textContent = fmt(selected,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
  const first = shift(selected,-((new Date(selected).getUTCDay()+6)%7));
  const active = new Set(entries.map(e=>e.date));
  $('#week').replaceChildren(...Array.from({length:7},(_,i)=>{
    const date = shift(first,i);
    const day = button('',()=>choose(date));
    day.append(element('small',fmt(date,{weekday:'short'})),element('b',Number(date.slice(-2))));
    day.setAttribute('aria-pressed',date===selected);
    if (active.has(date)) day.className = 'active';
    return day;
  }));
  renderStats();
  const {tasks,done} = checklist(state,selected);
  $('#completion').value = done.length/tasks.length;
  $('#total').textContent = done.length+'/'+tasks.length+' · '+Math.round(100*done.length/tasks.length)+'%';
  $('#tasks').replaceChildren(...tasks.map(task=>{
    const label = element('label');
    const check = element('input');
    check.type = 'checkbox';
    check.checked = done.includes(task);
    check.onchange = async () => {
      const next = structuredClone(state);
      const day = next.days[selected] ??= {checks:{},notes:''};
      day.checks[task.id] = check.checked;
      if (!await save(next,'Task updated.')) check.checked = !check.checked;
    };
    label.append(check,element('span',task.label));
    return label;
  }));
  $('#notes').textContent = state.days[selected]?.notes || 'Record a takeaway or the next step for this day.';
  const agenda = schedule(state).filter(item=>item.date === selected || (selected === today() && item.date < selected && item.kind==='Follow-up'));
  $('#agenda').hidden = !agenda.length;
  renderSchedule($('#agenda'),agenda,'Scheduled');
  renderFeed($('#day-feed'),entries.filter(e=>e.date===selected && ['job','update'].includes(e.source)));
}
$('#date').onchange = event => choose(event.target.value);
$('#today').onclick = () => choose(today());
$('#prev').onclick = () => choose(shift(selected,-1));
$('#next').onclick = () => choose(shift(selected,1));
$('#period').onchange = renderStats;
window.onhashchange = render;

function renderSchedule(container,items,title) {
  container.replaceChildren(element('h2',title));
  for (const {date,kind,app} of items) {
    const item = button('',()=>openJob(app));
    item.className = 'record';
    item.append(row(element('strong',kind),element('small',fmt(date)+(date<today()?' · Past due':''))),
      element('small',app.company+' · '+app.position));
    container.append(item);
  }
  if (!items.length) container.append(element('p','Add an interview or follow-up date to a job.','empty'));
}
function renderJobs() {
  const q = $('#job-search').value.trim().toLowerCase();
  const status = $('#status').value;
  const apps = state.applications.filter(a=>(!status || status===a.status) &&
    [a.company,a.position,a.platform,a.contact].join(' ').toLowerCase().includes(q));
  apps.sort((a,b)=>b.history.at(-1).date.localeCompare(a.history.at(-1).date));
  $('#applications').replaceChildren(...apps.map(app=>{
    const item = button('',()=>openJob(app));
    item.className = 'record';
    item.append(row(element('strong',app.company),element('span',app.status,'tag')),
      element('div',app.position),element('small',[app.platform,app.salary ? money(app.salary)+'/mo' : '',fmt(app.history.at(-1).date)].filter(Boolean).join(' · ')));
    return item;
  }));
  if (!apps.length) $('#applications').append(element('p','No matching jobs. Use New job to track an opportunity.','empty'));
  renderSchedule($('#schedule'),schedule(state),'Interviews & follow-ups');
}

$('#job-search').oninput = $('#status').onchange = renderJobs;
$('#new-job').onclick = $('#daily-job').onclick = () => openJob();

function field(label,name,value='',type='text',attrs={}) {
  const wrapper = element('label',label);
  if (Array.isArray(type)) {
    const control = element('button',undefined,'picker');
    control.type='button';
    control.setAttribute('aria-label',label);
    const input = element('input');
    Object.assign(input,{type:'hidden',name});
    dropdown(control,type===statuses ? statusOptions : type,value,input);
    wrapper.append(control,input);
    return wrapper;
  }
  const node = element(type === 'textarea' ? 'textarea' : 'input');
  if (type !== 'textarea') node.type = type;
  Object.assign(node,{name,value,...attrs});
  wrapper.append(node);
  return wrapper;
}
function edit(title,fields,submit,remove) {
  $('#editor-title').textContent = title;
  $('#fields').replaceChildren(...fields);
  $('#editor [role=alert]').textContent = '';
  $('#remove').hidden = !remove;
  $('#remove').onclick = remove ?? null;
  $('#editor form').onsubmit = event=>{
    event.preventDefault();
    submit(Object.fromEntries(new FormData(event.target)));
  };
  editor.showModal();
}
$('#dismiss').onclick = ()=>editor.close();
editor.oncancel = event=>{ if (busy) event.preventDefault(); };
$('#note').onclick = () => {
  const date = selected;
  edit('Daily notes · '+fmt(date),[field('Notes','notes',state.days[date]?.notes,'textarea',{maxLength:10000})],({notes})=>{
    const next = structuredClone(state);
    const day = next.days[date] ??= {checks:{},notes:''};
    day.notes = notes.trim();
    save(next,'Notes saved.');
  });
};
function openJob(app) {
  const date = page==='daily' ? selected : today();
  const required = {required:true,maxLength:200,pattern:'.*\\S.*'};
  const fields = [
    row(field('Company','company',app?.company,'text',required),field('Role','position',app?.position,'text',required)),
    row(field('Platform','platform',app?.platform ?? 'LinkedIn',platforms),
        field('Status','status',app?.status ?? 'Applied',statuses)),
    row(field('Activity date','date',date,'date',{required:true}),
        field('Monthly pay (USD)','salary',app?.salary || '','number',{min:0,max:10000000,step:'any'})),
    field('Activity message','note','','text',{maxLength:500,placeholder:'Optional note for this date'}),
    row(field('Next follow-up','followup',app?.followup,'date'),field('Interview date','interview',app?.interview,'date')),
    field('Contact','contact',app?.contact,'text',{maxLength:300}),
    field('Job link','url',app?.url,'url',{maxLength:2000}),
    field('Company & job notes','notes',app?.notes,'textarea',{maxLength:10000})
  ];
  if (app) {
    const log = field('Log a follow-up on the activity date','log','','checkbox');
    log.className = 'check';
    fields.splice(4,0,log);
    fields.push(element('h3','Status history'));
    for (const event of [...app.history].reverse()) {
      fields.push(element('p',[event.date,event.status,event.note].filter(Boolean).join(' · ')));
    }
  }
  edit(app?'Edit job':'New job',fields,async ({date,note,log,...data})=>{
    const history = [...(app?.history ?? [])];
    note = note.trim();
    if (app?.status !== data.status || (note && log === undefined)) {
      history.push({date,status:data.status,note:log === undefined ? note : ''});
    }
    if (log !== undefined) {
      history.push({date,status:'Follow-up',note});
      if (data.followup === app.followup && data.followup <= date) data.followup = '';
    }
    history.sort((a,b)=>a.date.localeCompare(b.date));
    const job = {...app,...data,id:app?.id ?? crypto.randomUUID(),history,created:app?.created ?? date,
      status:history.findLast(event=>event.status!=='Follow-up').status,
      company:data.company.trim(),position:data.position.trim(),salary:Number(data.salary)};
    const applications = state.applications.filter(a=>a.id!==job.id);
    applications.unshift(job);
    if (await save({...state,applications},'Job saved.')) {
      if (page==='daily') choose(date);
      if (page==='jobs') {
        $('#job-search').value = '';
        statusPicker.set('');
        renderJobs();
      }
    }
  },app ? ()=>{
    if (confirm('Delete this job and its entire history?')) {
      save({...state,applications:state.applications.filter(a=>a.id!==app.id)},'Job deleted.');
    }
  } : null);
}

function renderSettings() {
  const s = state.settings;
  const plan = s.plan;
  const settings = element('form');
  const goals = element('section',undefined,'panel');
  const number = (label,name,value,min=0,max=10000000) => field(label,name,value,'number',{required:true,min,max});
  goals.append(element('h2','Income goal'),
    row(number('Current USD / month','currentIncome',s.currentIncome),number('Target USD / month','targetIncome',s.targetIncome,1)),
    row(field('Start date','startDate',s.startDate,'date',{required:true}),number('Days','duration',Math.max(3,s.duration),3,365)),
    element('h3','Phase schedule'),
    number('Last day of applications & outreach','outreachEnd',plan.outreachEnd,2,364),
    element('small','Each preparation task takes one day. The next two phases share the remaining days.'),
    element('small','Past records and checklists already in progress keep their tasks. Set a daily target to zero to hide it.'));
  const lists = [];
  const panels = [goals];
  const ranges = [];
  function rangesChanged() {
    const end = Number(settings.elements.outreachEnd.value);
    const duration = Number(settings.elements.duration.value);
    const prep = lists[0].children.length;
    settings.elements.outreachEnd.min = prep+1;
    settings.elements.outreachEnd.max = duration-1;
    ranges[0].textContent = 'Days 1–'+prep;
    ranges[1].textContent = 'Days '+(prep+1)+'–'+end;
    ranges[2].textContent = 'Days '+(end+1)+'–'+duration;
  }
  for (const [i,tasks] of [plan.prep,s.tasks,plan.finalTasks].entries()) {
    const panel = element('section',undefined,'panel');
    const list = element('div',undefined,'task-list');
    lists.push(list);
    const range = element('h2');
    ranges.push(range);
    function addTask({id=crypto.randomUUID(),label=''}={}) {
      if (list.children.length>=30) return;
      const input = element('input');
      Object.assign(input,{required:true,maxLength:200,value:label,placeholder:'Task name',pattern:'.*\\S.*'});
      input.dataset.id=id;
      input.setAttribute('aria-label',i?'Daily task':'Preparation task');
      const remove = button('×',()=>{
        if (list.children.length>1) {
          item.remove();
          rangesChanged();
        }
      });
      remove.setAttribute('aria-label','Remove task');
      const item = row(input,remove);
      if (!i) item.prepend(element('small'));
      list.append(item);
      if (!label) input.focus();
    }
    tasks.forEach(addTask);
    panel.append(range,field('Phase name','phase'+i,plan.names[i],'text',{required:true,maxLength:80,pattern:'.*\\S.*'}));
    if (i) {
      const daily = i===1 ? s.targets ?? targets : plan.finalTargets;
      const fields = Object.keys(targets).map(key=>number(key==='Contacted'?'Outreach':key,'goal'+i+key,daily[key],0,1000));
      panel.append(element('h3','Daily targets'),row(...fields));
    }
    panel.append(row(element('h3',i?'Daily tasks':'Daily priorities'),button(i?'＋ Add task':'＋ Add day',()=>{
      addTask();
      rangesChanged();
    })),list);
    panels.push(panel);
  }
  const columns = element('div',undefined,'columns');
  columns.append(...panels);
  settings.append(columns,element('button','Save settings','primary'));
  settings.oninput=rangesChanged;
  rangesChanged();
  settings.onsubmit = event=>{
    event.preventDefault();
    const values = new FormData(settings);
    const next = structuredClone(state);
    preserveHistory(next);
    const updated = next.settings;
    const taskList = i=>Array.from(lists[i].querySelectorAll('input'),input=>({id:input.dataset.id,label:input.value.trim()}));
    const daily = i=>Object.fromEntries(Object.keys(targets).map(key=>[key,Number(values.get('goal'+i+key))]));
    updated.startDate = values.get('startDate');
    for (const key of ['currentIncome','targetIncome','duration']) updated[key] = Number(values.get(key));
    updated.tasks = taskList(1);
    updated.targets = daily(1);
    updated.plan = {
      names:[0,1,2].map(i=>values.get('phase'+i).trim()),
      prep:taskList(0),outreachEnd:Number(values.get('outreachEnd')),
      finalTasks:taskList(2),finalTargets:daily(2)
    };
    save(next,'Settings saved.');
  };
  $('#settings').replaceChildren(settings);
}

function openUpdate(entry) {
  if (busy) return;
  editing = entry?.id;
  const now = new Date();
  const zone = {timeZone: 'Africa/Addis_Ababa'};
  const values = entry ?? {
    date: page === 'daily' ? selected : today(),
    time: now.toLocaleTimeString('en-GB', {...zone, hour: '2-digit', minute: '2-digit'}),
    kind: 'Note', job: '', message: ''
  };
  for (const field of ['date','time','kind','job','message']) form.elements[field].value = values[field];
  kindPicker.set(values.kind);
  $('#title').textContent = editing ? 'Edit update' : 'Add update';
  $('#delete').hidden = !editing;
  $('[role=alert]').textContent = '';
  dialog.showModal();
}

async function save(next, message) {
  if (busy) return;
  busy = true;
  const controls = document.querySelectorAll('button,input,textarea');
  controls.forEach(control => control.disabled = true);
  try {
    const response = await fetch('/api/workspace', {
      method: 'PUT', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({revision, state: next})
    });
    if (response.status === 401) throw Error('Session ended. Sign in again in a new tab, then retry this save.');
    const data = await response.json();
    if (!response.ok) throw Error(data.error || 'Could not save changes.');
    state = workspace(next);
    revision = data.revision;
    dialog.close();
    editor.close();
    search.value = '';
    typePicker.set('');
    render();
    $('#notice').textContent = message;
    clearTimeout(save.timer);
    save.timer = setTimeout(()=>$('#notice').textContent='',2500);
    return true;
  } catch (error) {
    clearTimeout(save.timer);
    $(document.querySelector('dialog[open]') ? 'dialog[open] [role=alert]' : '#notice').textContent = error.message;
  } finally {
    controls.forEach(control => control.disabled = false);
    busy = false;
  }
}


$('#add').onclick = () => openUpdate();
$('#cancel').onclick = () => dialog.close();
dialog.oncancel = event => { if (busy) event.preventDefault(); };
form.onsubmit = async event => {
  event.preventDefault();
  const entry = Object.fromEntries(new FormData(form));
  entry.message = entry.message.trim();
  entry.job = entry.job.trim();
  if (!entry.message) {
    $('[role=alert]').textContent = 'Enter a message.';
    return;
  }
  entry.id = editing ?? crypto.randomUUID();
  const updates = (state.updates ?? []).filter(item => item.id !== editing);
  updates.push(entry);
  if (await save({...state, updates}, 'Update saved.') && page==='daily') choose(entry.date);
};
$('#delete').onclick = () => {
  if (confirm('Delete this update?')) {
    save({...state, updates: state.updates.filter(item => item.id !== editing)}, 'Update deleted.');
  }
};
search.oninput = filter.onchange = renderTimeline;
$('#export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(state,null,2)], {type:'application/json'}));
  link.download = 'career-growth-' + Date.now() + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};
$('#import').onclick = () => $('#file').click();
$('#file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    if (confirm('Replace all current data with this backup?')) await save(backup, 'Backup restored.');
  } catch {
    $('#notice').textContent = 'Could not read this backup.';
  }
};

// Refresh from MongoDB when returning to a tab, without replacing an active edit.
function canRefresh() {
  return !busy && page !== 'settings' && !dialog.open && !editor.open;
}
async function refreshWorkspace() {
  if (!canRefresh()) return;
  try {
    const response = await fetch('/api/workspace');
    if (response.status === 401) return location.reload();
    if (!response.ok) throw Error();
    const data = await response.json();
    if (canRefresh() && data.revision > revision) {
      state = workspace(data.state);
      revision = data.revision;
      render();
    }
  } catch {
    $('#notice').textContent = 'Could not refresh from MongoDB. Check your connection and reload.';
  }
}

window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

try {
  const response = await fetch('/api/workspace');
  if (response.status === 401) location.reload();
  const data = await response.json();
  if (!response.ok) throw Error(data.error);
  revision = data.revision;
  state = workspace(data.state);
  if (data.mode === 'mongodb') window.addEventListener('focus',refreshWorkspace);
  render();
  $('#storage').textContent = (data.mode === 'mongodb' ? 'MongoDB' : 'Local file') + ' · Addis Ababa time';
  $('#add').disabled = false;
  $('footer').hidden = false;
} catch (error) {
  $('#storage').textContent = 'Disconnected';
  $('#notice').textContent = 'Could not load updates. Check the server and reload. ' + error.message;
}
