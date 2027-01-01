export const statuses = ['Saved','Contacted','Applied','Responded','Interview','Offer','Accepted','Rejected','Withdrawn'];
export const platforms = ['LinkedIn','Upwork','Wellfound','Direct email','Company website','Remote OK','Other'];
export const kinds = ['Note','Applied','Reply','Interview','Follow-up','Offer','Accepted','Rejected','Withdrawn',
  'Contacted','Networking','Learning','Practice','Project','Other'];

export const today = () => new Date().toLocaleDateString('sv-SE', {timeZone:'Africa/Addis_Ababa'});
export const shift = (date, days) => new Date(Date.parse(date) + days*86400000).toISOString().slice(0,10);

export const targets = {Applied:13, Contacted:5, 'Follow-up':2};
function defaultPlan(settings) {
  const prep = [
    'Review career goals and identify skill gaps',
    'Update CV and resume',
    'Improve LinkedIn profile',
    'Improve Upwork and other professional profiles',
    'Build and improve portfolio',
    'Prepare three strong project case studies',
    'Prepare for interviews and identify target companies'
  ].map((label,i)=>({id:'prep-'+(i+1),label}));
  return {
    names:['Preparation','Applications & outreach','Interviews & negotiation'],
    prep:prep.slice(0,Math.max(1,settings.duration-2)),
    outreachEnd:Math.max(2,Math.min(30,settings.duration-1)),
    finalTasks:[
      {id:'interviews',label:'Prepare for and attend interviews'},
      {id:'followups',label:'Follow up on open applications'},
      {id:'continue',label:'Continue applications and company outreach'},
      {id:'negotiate',label:'Review offers and negotiate terms'}
    ],
    finalTargets:{...(settings.targets ?? targets)}
  };
}

export function workspace(data) {
  const state = {
    days: {}, applications: [], updates: [],
    settings: {
      targets:{...targets}, currentIncome:1200, targetIncome:3000, startDate:today(), duration:60,
      tasks:[
        {id:'linkedin',label:'Apply to 5 LinkedIn jobs'},
        {id:'outreach',label:'Contact 5 founders or CTOs'},
        {id:'upwork',label:'Submit 3 Upwork proposals'},
        {id:'remote',label:'Apply to 5 other remote jobs'},
        {id:'practice',label:'Practice interviews for 30 minutes'}
      ]
    },
    ...data
  };
  if (!state.settings.plan) {
    // Older records used the same recurring checklist on every day.
    const cutoff = today();
    state.days = Object.fromEntries(Object.entries(state.days).map(([date,day])=>{
      const recorded = date < cutoff || Object.values(day.checks).some(Boolean);
      return [date,recorded ? {...day,tasks:day.tasks ?? state.settings.tasks} : day];
    }));
    state.settings = {...state.settings,plan:defaultPlan(state.settings)};
  }
  return state;
}

export function priority(settings,date) {
  const day = Math.round((Date.parse(date)-Date.parse(settings.startDate))/86400000)+1;
  const {plan,duration} = settings;
  if (!plan || day < 1 || day > duration) {
    return {day,phase:-1,name:day<1?'Before the plan':'Plan ended',tasks:settings.tasks,goals:{}};
  }
  const phase = day <= plan.prep.length ? 0 : day <= plan.outreachEnd ? 1 : 2;
  const tasks = phase===0 ? [plan.prep[day-1]] : phase===1 ? settings.tasks : plan.finalTasks;
  const goals = phase===0 ? {} : phase===1 ? (settings.targets ?? targets) : plan.finalTargets;
  return {day,phase,name:plan.names[phase],tasks,goals};
}

export function preserveHistory(state,cutoff=today()) {
  for (const [date,record] of Object.entries(state.days)) {
    if (date < cutoff || Object.values(record.checks).some(Boolean)) {
      record.tasks ??= priority(state.settings,date).tasks;
    }
  }
}

export function checklist(state,date) {
  const day = state.days[date];
  const planned = priority(state.settings,date);
  // A saved outreach checklist is history, never a preparation assignment.
  const saved = day?.tasks;
  const samePriority = saved?.length === 1 && saved[0].id === planned.tasks[0].id;
  const tasks = planned.phase === 0 && !samePriority ? planned.tasks : saved ?? planned.tasks;
  const done = tasks.filter(task => day?.checks[task.id] === true);
  return {tasks, done};
}

export function schedule(state) {
  return state.applications
    .filter(app => !['Accepted','Rejected','Withdrawn'].includes(app.status))
    .flatMap(app => [
      {app,date:app.followup,kind:'Follow-up'},
      {app,date:app.interview,kind:'Interview'}
    ]).filter(item => item.date).sort((a,b) => a.date.localeCompare(b.date));
}

export function timeline(state) {
  const entries = [...(state.updates ?? [])].reverse().map(entry => ({...entry,source:'update'}));
  for (const app of state.applications ?? []) {
    const job = app.company + ' · ' + app.position;
    for (const event of [...app.history].reverse()) {
      entries.push({
        date:event.date, job, kind:event.status === 'Responded' ? 'Reply' : event.status,
        message:event.note, app, source:'job'
      });
    }
    const details = [app.notes, app.contact, app.url].filter(Boolean);
    if (details.length) entries.push({date:app.history.at(-1).date, job, kind:'Job details',
      message:details.join('\n'), app, source:'details'});
  }
  for (const [date,day] of Object.entries(state.days ?? {})) {
    if (day.notes.trim()) entries.push({date,kind:'Daily note',job:'',message:day.notes,source:'note'});
    const completed = new Map(checklist(state,date).done.map(task=>[task.id,task]));
    for (const task of day.tasks ?? []) {
      if (day.checks[task.id] === true) completed.set(task.id,task);
    }
    for (const task of completed.values()) {
      entries.push({date,kind:'Task',job:'',message:task.label,source:'task'});
    }
  }
  return entries.sort((a,b) => b.date.localeCompare(a.date) || (b.time || '').localeCompare(a.time || ''));
}

// A standalone update counts once. A tracked job counts once per stage, except repeated follow-ups.
export function statistics(entries, date, period) {
  const start = period === 'week' ? shift(date,-6) : date;
  const events = entries.filter(e => period === 'all' || (e.date >= start && e.date <= date));
  const counts = {};
  for (const kind of ['Applied','Contacted','Reply','Interview','Follow-up','Offer']) {
    const matches = events.filter(e => e.kind === kind);
    counts[kind] = new Set(matches.map(e => e.source === 'job' && kind !== 'Follow-up' ? e.app.id : e)).size;
  }
  return counts;
}
