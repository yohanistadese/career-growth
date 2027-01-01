import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,validate} from '../model.mjs';
import {priority,preserveHistory,shift,workspace,checklist,schedule,timeline,statistics} from '../public/progress.js';

test('Existing update-only backups and older job records are supported',()=>{
  const state = workspace(validate({updates:[]}));
  assert.equal(validate(state).settings.tasks.length,5);
  delete state.updates;
  delete state.settings.targets;
  assert.deepEqual(workspace(validate(state)).updates,[]);
  state.settings.targets={Applied:-1};
  assert.throws(()=>validate(state),/targets/);
});

test('Daily, rolling week and overall counts use actual dated events',()=>{
  const state = defaults();
  state.applications.push({id:'job',company:'Example',position:'Engineer',status:'Responded',
    followup:'2027-01-08',interview:'2027-01-09',history:[
    {date:'2026-12-31',status:'Applied'},{date:'2027-01-01',status:'Responded'},
    {date:'2027-01-07',status:'Responded'},{date:'2027-01-07',status:'Follow-up'},
    {date:'2027-01-07',status:'Follow-up'}]});
  state.updates.push({date:'2027-01-07',kind:'Contacted'},{date:'2027-01-08',kind:'Offer'});
  const entries=timeline(state);
  assert.deepEqual(statistics(entries,'2027-01-07','day'),{Applied:0,Contacted:1,Reply:1,Interview:0,'Follow-up':2,Offer:0});
  assert.equal(statistics(entries,'2027-01-06','week').Reply,1);
  assert.equal(statistics(entries,'2027-01-07','week').Applied,0);
  assert.equal(statistics(entries,'2027-01-07','all').Applied,1);
  assert.equal(statistics(entries,'2027-01-07','all').Reply,1);
  assert.equal(statistics(entries,'2027-01-07','all').Offer,1);
  assert.equal(schedule(state).length,2);
  state.applications[0].status='Rejected';
  assert.equal(schedule(state).length,0);
});

test('Previous checklists retain their tasks and checked items',()=>{
  const state=defaults();
  state.days['2026-12-31']={checks:{practice:true},notes:'Prepare',tasks:state.settings.tasks};
  state.settings.tasks=[{id:'new',label:'Apply'}];
  assert.equal(checklist(validate(state),'2026-12-31').done.length,1);
  assert.equal(checklist(state,'2027-01-01').done.length,0);
  assert.deepEqual(timeline(state).map(e=>e.kind),['Daily note','Task']);
});


test('The selected day controls preparation, outreach and interview priorities',()=>{
  const state=defaults();
  const s=state.settings;
  s.startDate='2027-01-01';
  const on=day=>priority(s,shift(s.startDate,day-1));
  assert.equal(on(0).phase,-1);
  for(let day=1;day<=7;day++){
    assert.equal(on(day).phase,0);
    assert.deepEqual(on(day).goals,{});
    assert.deepEqual(on(day).tasks,[s.plan.prep[day-1]]);
  }
  assert.equal(on(8).goals.Applied,13);
  assert.equal(on(30).phase,1);
  assert.equal(on(31).phase,2);
  assert.match(on(60).tasks.at(-1).label,/negotiate/);
  assert.equal(on(61).phase,-1);
  s.plan.outreachEnd=25;
  s.plan.finalTargets.Applied=3;
  assert.equal(on(26).goals.Applied,3);
  assert.equal(on(25).goals.Applied,13);
  assert.doesNotThrow(()=>validate(state));
  s.plan.outreachEnd=s.duration;
  assert.throws(()=>validate(state),/plan/);
  s.plan.outreachEnd=7;
  assert.throws(()=>validate(state),/plan/);
});

test('Settings preserve logged priorities across rescheduling and legacy upgrades',()=>{
  const state=defaults();
  const date=state.settings.startDate;
  state.days[date]={checks:{'prep-1':true},notes:'Keep this'};
  preserveHistory(state,date);
  state.settings.startDate=shift(date,-8);
  assert.equal(checklist(state,date).done[0].id,'prep-1');
  assert.equal(state.days[date].notes,'Keep this');
  delete state.settings.plan;
  state.days[date]={checks:{linkedin:true},notes:'Earlier work'};
  state.settings.startDate=date;
  const upgraded=workspace(validate(state));
  assert.equal(checklist(upgraded,date).done.length,0);
  assert.equal(checklist(upgraded,date).tasks[0].id,'prep-1');
  assert.ok(timeline(upgraded).some(event=>event.message==='Apply to 5 LinkedIn jobs'));
  assert.equal(timeline(upgraded)[0].message,'Earlier work');
  assert.equal(validate(upgraded).settings.plan.prep.length,7);
});

test('An unchecked legacy LinkedIn item cannot replace Day 1, even with a saved checklist',()=>{
  const state=defaults();
  const date='2027-01-01';
  state.settings.startDate=date;
  delete state.settings.plan;
  delete state.updates;
  state.days[date]={checks:{linkedin:false},notes:''};
  const upgraded=workspace(validate(state));
  const day=upgraded.days[date];
  const expected=[{id:'prep-1',label:'Review career goals and identify skill gaps'}];
  assert.deepEqual(checklist(upgraded,date),{tasks:expected,done:[]});
  day.tasks=upgraded.settings.tasks;
  assert.deepEqual(checklist(upgraded,date),{tasks:expected,done:[]});
  day.checks['prep-1']=true;
  const reloaded=workspace(validate(JSON.parse(JSON.stringify(upgraded))));
  assert.deepEqual(checklist(reloaded,date),{tasks:expected,done:expected});
  assert.deepEqual(timeline(reloaded).map(e=>e.message),[expected[0].label]);
});
