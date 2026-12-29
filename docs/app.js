"use strict";
const KEY="waypoint.v1", COLORS=["blue","red","green","purple","orange"], DAY=864e5;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid=()=>Math.random().toString(36).slice(2,10);
const num=d=>Math.round(Date.parse(d+"T00:00:00Z")/DAY);
const iso=n=>new Date(n*DAY).toISOString().slice(0,10);
const today=()=>{const d=new Date();return iso(Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY))};
const fmt=(d,o={month:"short",day:"numeric"})=>new Date(d+"T00:00:00Z").toLocaleDateString("en-US",{...o,timeZone:"UTC"});
const full=d=>fmt(d,{month:"short",day:"numeric",year:"numeric"});
const plural=(n,w)=>`${n} ${w}${n===1?"":"s"}`;

/* ---------- templates ---------- */
const SAT_DATES=[["2027-03-06","2027-02-19"],["2027-05-01","2027-04-16"],["2027-06-05","2027-05-21"]];
const nextSat=()=>SAT_DATES.find(([d])=>num(d)-num(today())>=21)?.[0]||iso(num(today())+90);
function satMilestones(start,end){
  const a=num(start),span=Math.max(1,num(end)-a),at=f=>iso(a+Math.round(span*f));
  const reg=SAT_DATES.find(([d])=>d===end)?.[1];
  const m=(title,f,tasks,note="")=>({id:uid(),title,date:at(f),note,done:false,tasks:tasks.map(t=>({id:uid(),done:false,due:"",...(typeof t==="string"?{title:t}:t)}))});
  return [
    m("Baseline and setup",.08,["Take a full-length practice test in Bluebook","Write down both section scores","Set a target score","Block out weekly study times",reg&&reg>=start?`Register for the test (deadline ${fmt(reg)})`:"Register for the test"],"Find out where you are starting from."),
    m("Reading and Writing",.28,["Review grammar and punctuation rules","Practice vocabulary-in-context questions","Practice main idea and evidence questions","Keep a log of every missed question"],"Khan Academy has free official practice."),
    m("Math foundations",.46,["Review linear equations and systems","Review quadratics and functions","Practice ratios, percents and data questions","Learn the built-in graphing calculator"]),
    m("Midpoint practice test",.58,["Take a timed full-length test","Review every wrong or guessed answer","Pick the three weakest topics"]),
    m("Drill weak spots",.76,["Practice weak topic 1","Practice weak topic 2","Practice weak topic 3","Redo questions from the missed-question log"]),
    m("Final rehearsal",.91,["Take a test at the real start time","Review pacing for each module","Do a light review of notes"]),
    m("Test day",1,["Complete exam setup in Bluebook and get the admission ticket","Charge the device and pack the charger","Pack photo ID, pencils and a snack","Get a full night of sleep"])
  ];
}
function makeGoal(o){
  return {id:uid(),name:o.name,start:o.start,end:o.end,color:o.color||"blue",metric:o.metric||"",target:o.target??"",log:[],
    habits:o.template==="sat"?[{id:uid(),title:"Daily SAT question",days:[]}]:[],
    milestones:o.template==="sat"?satMilestones(o.start,o.end):[]};
}
function seed(){
  const g=makeGoal({name:"SAT prep",start:today(),end:nextSat(),template:"sat",metric:"Practice score",target:1400});
  return {updatedAt:0,cur:g.id,goals:[g]};
}

/* ---------- storage ---------- */
const valid=s=>s&&Array.isArray(s.goals)&&s.goals.every(g=>g.id&&g.start&&g.end&&Array.isArray(g.milestones)&&Array.isArray(g.log)&&(g.habits===undefined||Array.isArray(g.habits)&&g.habits.every(h=>h.id&&Array.isArray(h.days)))&&g.milestones.every(m=>m.id&&m.date&&Array.isArray(m.tasks)));
const empty=()=>({updatedAt:0,cur:null,goals:[]});
const cloud=window.cloud;
let state=cloud.loadPlan()||empty(), sync=cloud.status(), incoming=null, shown=JSON.stringify(state), mixed=false;
function local(){try{cloud.savePlan(state)}catch(e){toast("Couldn't save on this device.")}shown=JSON.stringify(state)}
function save(){
  state.updatedAt=Date.now();mixed=!!incoming;
  if(incoming){state=cloud.merge(JSON.parse(shown),state,incoming);incoming=null} /* someone else's change arrived mid-edit: keep both */
  local();render();
}

/* ---------- Google Drive ---------- */
function syncLabel(){
  const t=sync.at?new Date(sync.at).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"}):"";
  return {signedOut:"Sign in with Google",expired:"Sign in again",pick:"Open shared plan",syncing:"Syncing…",synced:"Synced "+t,waiting:"Saved on this device",offline:"Offline, saved on this device",error:"Sync problem"}[sync.state];
}
const syncButton=()=>`<button class="btn syncbtn ${["expired","error","pick"].includes(sync.state)?"warn":""}" data-a="sync" data-f="sync">${syncLabel()}</button>`;
function paintSync(){const b=$('[data-a="sync"]');if(!b)return;const f=document.activeElement===b;b.outerHTML=syncButton();if(f)$('[data-a="sync"]').focus({preventScroll:true})}
function signIn(){const r=cloud.signIn();if(r.error)toast(r.error)}
function sharedDialog(){
  const d=$("#dlg"),lost=cloud.lostAccess(),own=!lost&&cloud.unsynced();
  d.innerHTML=`<h2 id="dlgt">Open the shared plan</h2>${lost?`<p class="err">This Google account can't open the plan. It may have been removed or shared with a different address.</p>`:""}<p>Use the Google account the plan was shared with, then choose “Waypoint plan.json”. You only do this once.</p>${own?`<p>This device already has a plan that isn't in Google Drive. A backup of it will download first, then the shared plan replaces it here.</p>`:""}<div class="dl"><button type="button" class="btn" data-x="no">Not now</button><button type="button" class="btn main" data-x="go">${own?"Back up and continue":"Continue with Google"}</button></div>`;
  d.querySelector('[data-x="no"]').onclick=()=>{d.close();if(!lost)cloud.dismissInvite()};
  d.querySelector('[data-x="go"]').onclick=()=>{
    if(own)exportData();
    setTimeout(()=>{const r=cloud.openShared(own);if(r.error){d.close();toast(r.error)}},own?1000:0);
  };
  d.showModal();
}
function syncMenu(){
  if(sync.state==="pick"){sharedDialog();return}
  if(sync.state==="signedOut"||sync.state==="expired"){signIn();return}
  const d=$("#dlg"),link=cloud.inviteLink();
  d.innerHTML=`<h2 id="dlgt">Google Drive</h2><p>${sync.email?"Signed in as "+esc(sync.email):"Signed in"}</p>${sync.state==="error"?`<p class="err">${esc(sync.message)}</p>`:""}${link?`<form><label>Share this plan with (Google account email)<input name="email" type="email" required autocomplete="off" placeholder="parent@gmail.com"></label><p class="meta" data-x="who"></p><p class="err" role="alert"></p><div class="acts" style="margin:0 0 18px"><button class="btn">Share</button><button type="button" class="btn" data-x="copy">Copy link</button></div></form>`:""}<div class="dl"><button type="button" class="btn danger" data-x="out">Sign out</button><button type="button" class="btn" data-x="no">Close</button><button type="button" class="btn main" data-x="now">Sync now</button></div>`;
  d.querySelector('[data-x="no"]').onclick=()=>d.close();
  d.querySelector('[data-x="now"]').onclick=()=>{d.close();cloud.syncNow()};
  d.querySelector('[data-x="out"]').onclick=()=>{d.close();cloud.signOut()};
  const f=d.querySelector("form");
  if(f){
    const who=f.querySelector('[data-x="who"]'),err=f.querySelector(".err"),btn=f.querySelector("button");
    const list=()=>cloud.people().then(p=>{who.textContent=p.length?"Shared with "+p.join(", "):"They can see and edit every goal in this plan."},()=>{});
    list();
    f.onsubmit=async e=>{
      e.preventDefault();const to=f.email.value.trim();btn.disabled=true;err.textContent="";
      try{await cloud.share(to);f.reset();await list();toast("Shared. Google will email a link to "+to+".")}
      catch(x){err.textContent=x.message||"Sign in again, then share."}
      btn.disabled=false;
    };
    f.querySelector('[data-x="copy"]').onclick=e=>{const b=e.target;Promise.resolve().then(()=>navigator.clipboard.writeText(link)).then(()=>{b.textContent="Copied"},()=>{err.textContent=link})};
  }
  d.showModal();
}
/* a plan arriving from Drive waits until any open dialog or drag finishes */
function applyIncoming(){
  if(!incoming||$("#dlg").open||dragging)return;
  state=incoming;incoming=null;shown=JSON.stringify(state);
  if(!goal()?.milestones.some(m=>m.id===openId))openFor=null;
  if(undoFn){$("#toast").hidden=true;undoFn=null}
  render();
}
$("#dlg").addEventListener("close",()=>setTimeout(applyIncoming,0));

/* ---------- derived ---------- */
const goal=()=>state.goals.find(g=>g.id===state.cur)||state.goals[0];
const sorted=g=>[...g.milestones].sort((a,b)=>a.date.localeCompare(b.date));
const isDone=m=>m.tasks.length?m.tasks.every(t=>t.done):m.done;
const frac=m=>m.tasks.length?m.tasks.filter(t=>t.done).length/m.tasks.length:+m.done;
const lateTasks=m=>m.tasks.filter(t=>!t.done&&(t.due||m.date)<today()).length;
const isLate=m=>!isDone(m)&&(m.date<today()||lateTasks(m)>0);

/* ---------- daily habits ---------- */
const habits=g=>g.habits||[];
function streak(h){
  let d=num(today()),n=0;const set=new Set(h.days);
  if(!set.has(iso(d)))d--;
  while(set.has(iso(d))){n++;d--}
  return n;
}
function habitRow(h,date){
  const on=h.days.includes(date),id=esc(h.id),n=streak(h);
  const week=Array.from({length:7},(_,i)=>`<i class="${h.days.includes(iso(num(today())-6+i))?"on":""}"></i>`).join("");
  return `<div class="habit"><button class="chk ${on?"on":""}" role="checkbox" aria-checked="${on}" aria-label="${esc(h.title)}, ${fmt(date)}" data-a="habit" data-h="${id}" data-d="${date}" data-f="hb${id}">${on?"✓":""}</button><button class="name" data-a="edithabit" data-h="${id}" title="Edit habit">${esc(h.title)}</button><span class="week" aria-hidden="true">${week}</span><span class="streak">${n?n+"-day streak":"No streak yet"}</span></div>`;
}
function habitStrip(g){
  return `<div class="habits">${habits(g).map(h=>habitRow(h,today())).join("")}<button class="linkish" data-a="newhabit" data-f="nh">+ Add a daily habit</button></div>`;
}
function habitDialog(h){
  const g=goal(),isNew=!h;h=h||{title:""};
  dialog(isNew?"New daily habit":"Edit daily habit",field("What do you do each day?","title",h.title,"text",'required maxlength="60" placeholder="Daily SAT question"'),
    v=>{if(!v.title.trim())return "Name the habit.";if(isNew)(g.habits=g.habits||[]).push({id:uid(),title:v.title.trim(),days:[]});else h.title=v.title.trim()},
    isNew?null:()=>{const u=snapshotUndo("Habit deleted");g.habits=g.habits.filter(x=>x!==h);save();u()});
}

/* ---------- month view ---------- */
let view=location.hash==="#month"?"month":"route",month=null,day=null;
function setView(v){view=v;try{history.replaceState(null,"","#"+v)}catch(e){}render()}
addEventListener("hashchange",()=>{view=location.hash==="#month"?"month":"route";render()});
const dayTasks=(ms,d)=>ms.flatMap(m=>m.tasks.filter(t=>t.due===d).map(t=>({t,m})));
/* a day's work is every task due then, plus the daily habits for days inside the goal */
function dayStatus(g,ms,d){
  const work=ms.flatMap(m=>m.tasks.filter(t=>(t.due||m.date)===d).map(t=>t.done));
  ms.forEach(m=>{if(!m.tasks.length&&m.date===d)work.push(m.done)});
  if(d<=today()&&d>=g.start&&d<=g.end)habits(g).forEach(h=>work.push(h.days.includes(d)));
  const open=work.filter(x=>!x).length;
  return {open,state:!work.length?"":!open?"won":d<today()?"missed":""};
}
function calendar(g,ms){
  month=month||today().slice(0,7);
  day=day&&day.startsWith(month)?day:today().startsWith(month)?today():month+"-01";
  const first=num(month+"-01"),start=first-new Date(first*DAY).getUTCDay();
  const [y,mo]=month.split("-").map(Number),len=new Date(Date.UTC(y,mo,0)).getUTCDate();
  const cells=Math.ceil((first-start+len)/7)*7;
  let h=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=>`<span class="dow">${d}</span>`).join("");
  let won=0,missed=0;
  for(let i=0;i<cells;i++){
    const d=iso(start+i),mine=ms.filter(m=>m.date===d),ts=dayTasks(ms,d),hs=habits(g);
    const {state,open}=dayStatus(g,ms,d),inMonth=d.startsWith(month);
    if(inMonth&&state==="won")won++;
    if(inMonth&&state==="missed")missed++;
    const mark=state==="won"?`<span class="mark" aria-hidden="true">✓</span>`:state==="missed"?`<span class="mark" aria-hidden="true">✕<em> ${open} missed</em></span>`:"";
    const items=[...mine.map(m=>`<span class="pill ${isDone(m)?"on":""}">${esc(m.title)}</span>`),...ts.map(({t})=>`<span class="chip ${t.done?"on":""}">${esc(t.title)}</span>`)];
    h+=`<button class="day ${d.startsWith(month)?"":"out"} ${d===today()?"now":""} ${d===day?"sel":""} ${state}" data-a="day" data-d="${d}" data-f="d${d}" aria-pressed="${d===day}" aria-label="${fmt(d,{weekday:"long",month:"long",day:"numeric"})}, ${plural(mine.length,"milestone")}, ${plural(ts.length,"task")}${state==="won"?", all done":state==="missed"?`, ${open} missed`:""}"><span class="dn"><b>${+d.slice(8)}</b>${mark}</span>${items.slice(0,3).join("")}${items.length>3?`<small>+${items.length-3} more</small>`:""}</button>`;
  }
  return `<div class="cal"><div class="calbar"><h2>${fmt(month+"-01",{month:"long",year:"numeric"})}</h2><button class="btn" data-a="mon" data-n="-1" data-f="mp" aria-label="Previous month">‹</button><button class="btn" data-a="mon" data-n="0" data-f="mt">Today</button><button class="btn" data-a="mon" data-n="1" data-f="mn" aria-label="Next month">›</button></div><div class="grid">${h}</div><p class="key"><span><i class="won"></i>${plural(won,"day")} complete</span><span><i class="missed"></i>${plural(missed,"day")} with something missed</span></p></div>`;
}
function taskRow(m,t,from){
  return `<div class="task ${t.done?"on":""}"><button class="chk ${t.done?"on":""}" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)}" data-a="toggle" data-m="${esc(m.id)}" data-t="${esc(t.id)}" data-f="c${esc(t.id)}">${t.done?"✓":""}</button><button class="t" data-a="edittask" data-m="${esc(m.id)}" data-t="${esc(t.id)}" title="Edit task">${esc(t.title)}${from?`<span class="from">${esc(m.title)}</span>`:""}</button>${!from&&t.due?`<span class="due ${!t.done&&t.due<today()?"late":""}">${fmt(t.due)}</span>`:""}</div>`;
}
const targetFor=(ms,d)=>ms.find(m=>m.date>=d);
function dayPanel(g,ms){
  const mine=ms.filter(m=>m.date===day),extra=dayTasks(ms,day).filter(x=>x.m.date!==day),next=targetFor(ms,day);
  let h=`<section class="panel daypanel"><h2>${fmt(day,{weekday:"long",month:"long",day:"numeric"})}</h2>`;
  if(day<=today()&&habits(g).length)h+=habits(g).map(x=>habitRow(x,day)).join("");
  h+=mine.map(m=>`<h3>Milestone: ${esc(m.title)}</h3>${m.tasks.map(t=>taskRow(m,t)).join("")||`<p class="empty">No tasks yet.</p>`}`).join("");
  if(extra.length)h+=`<h3>Due this day</h3>${extra.map(x=>taskRow(x.m,x.t,true)).join("")}`;
  if(!mine.length&&next&&day>=g.start){
    const open=next.tasks.filter(t=>!t.done&&t.due!==day);
    h+=`<h3>Working toward ${esc(next.title)}, ${fmt(next.date)}</h3>${open.map(t=>taskRow(next,t)).join("")||`<p class="empty">Nothing left to do for it.</p>`}`;
  }else if(!mine.length&&!extra.length)h+=`<p class="empty">Nothing planned.</p>`;
  if(next)h+=`<form class="add" data-m="${esc(next.id)}" data-d="${day}"><input id="add-day" data-f="aday" placeholder="Add a task due ${fmt(day)}" aria-label="New task due ${fmt(day)}" maxlength="200" autocomplete="off"><button class="btn main">Add</button></form>`;
  return h+`</section>`;
}

/* ---------- render ---------- */
let openId=null,openFor=null,popId=null,undoFn=null,toastTimer=0;
function render(){
  const g=goal(),app=$("#app");
  const active=document.activeElement, focusKey=active?.dataset?.f, sx=$(".scroller")?.scrollLeft;
  const drafts={};app.querySelectorAll("input[data-f]").forEach(i=>drafts[i.dataset.f]=i.value);
  const tabs=`<div class="top"><span class="brand">Waypoint</span><nav class="tabs" aria-label="Goals">${state.goals.map(x=>`<button class="tab" data-a="pick" data-id="${esc(x.id)}" data-f="tab${esc(x.id)}" aria-current="${x===g}"><i style="background:var(--${COLORS.includes(x.color)?x.color:"blue"})"></i><span>${esc(x.name)}</span></button>`).join("")}<button class="tab new" data-a="newgoal">+ New goal</button></nav>${g?`<div class="views" role="group" aria-label="View">${[["route","Route"],["month","Month"]].map(([v,l])=>`<button data-a="view" data-v="${v}" data-f="v${v}" aria-pressed="${view===v}">${l}</button>`).join("")}</div>`:""}${syncButton()}</div>`;
  const foot=`<div class="foot"><p>Changes save on this device automatically and sync to Google Drive when you are signed in.</p><button class="btn" data-a="export">Download backup</button><button class="btn" data-a="import">Restore backup</button></div>`;
  if(!g){
    document.documentElement.style.removeProperty("--line");
    app.innerHTML=tabs+`<div class="board"><div class="head"><div><h1>Where are you headed?</h1><p class="sub">Name a goal, pick a date, then add the stops along the way.</p><button class="btn main" data-a="newgoal">Create a goal</button><p></p></div></div></div>`+foot;return;
  }
  state.cur=g.id;
  document.documentElement.style.setProperty("--line",`var(--${COLORS.includes(g.color)?g.color:"blue"})`);
  const ms=sorted(g), now=today(), left=num(g.end)-num(now);
  if(openFor!==g.id){openFor=g.id;openId=(ms.find(m=>!isDone(m))||ms[0])?.id}
  const all=ms.flatMap(m=>m.tasks), done=all.filter(t=>t.done).length;
  const late=ms.reduce((n,m)=>n+lateTasks(m)+(!m.tasks.length&&!m.done&&m.date<now?1:0),0);
  const head=`<div class="head"><div><h1>${esc(g.name)}</h1><p class="sub">${full(g.start)} to ${full(g.end)} <button class="btn" data-a="editgoal" data-f="eg" style="padding:2px 10px;margin-left:8px">Edit goal</button></p>
    <span class="status ${late?"late":""}">${late?plural(late,"item")+" overdue":all.length&&done===all.length?"Every task is done":"On track, nothing overdue"}</span></div>
    <div class="count"><div><b>${Math.abs(left)}</b><small>${left<0?"days past the date":left===1?"day to go":"days to go"}</small></div><div><b>${all.length?Math.round(done/all.length*100):0}%</b><small>${done} of ${plural(all.length,"task")}</small></div></div></div>`;

  const list=ms.map(m=>{
    const open=m.id===openId,n=m.tasks.filter(t=>t.done).length,late=isLate(m),id=esc(m.id);
    const tasks=m.tasks.map(t=>{const d=t.due||m.date;return `<div class="task ${t.done?"on":""}"><button class="chk ${t.done?"on":""}" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)}" data-a="toggle" data-m="${id}" data-t="${esc(t.id)}" data-f="c${esc(t.id)}">${t.done?"✓":""}</button><button class="t" data-a="edittask" data-m="${id}" data-t="${esc(t.id)}" title="Edit task">${esc(t.title)}</button>${t.due?`<span class="due ${!t.done&&d<now?"late":""}">${fmt(d)}</span>`:""}</div>`}).join("");
    return `<article class="ms ${open?"open":""}" id="ms-${id}"><button class="msh" data-a="open" data-m="${id}" data-f="h${id}" aria-expanded="${open}"><span class="date">${fmt(m.date,{month:"short"})}<b>${fmt(m.date,{day:"numeric"})}</b></span><span><strong>${esc(m.title)}</strong><span class="meta ${late?"late":""}">${isDone(m)?"Complete":late?"Overdue":m.date===now?"Due today":"In "+plural(num(m.date)-num(now),"day")}${m.tasks.length?` · ${n} of ${m.tasks.length} done`:""}</span><div class="meter"><i style="width:${frac(m)*100}%"></i></div></span><span class="chev"></span></button>
    ${open?`<div class="body">${m.note?`<p class="note">${esc(m.note)}</p>`:""}${tasks}<form class="add" data-m="${id}"><input id="add-${id}" data-f="a${id}" placeholder="Add a task" aria-label="New task for ${esc(m.title)}" maxlength="200" autocomplete="off"><button class="btn main">Add</button></form><div class="acts">${m.tasks.length?"":`<button class="btn" data-a="msdone" data-m="${id}">${m.done?"Mark as not done":"Mark as done"}</button>`}<button class="btn" data-a="editms" data-m="${id}">Edit milestone</button></div></div>`:""}</article>`}).join("");

  const next=ms.flatMap(m=>m.tasks.filter(t=>!t.done).map(t=>({t,m,d:t.due||m.date}))).sort((a,b)=>a.d.localeCompare(b.d)).slice(0,5);
  const up=`<section class="panel"><h2>Up next</h2>${next.map(({t,m,d})=>`<div class="task"><button class="chk" role="checkbox" aria-checked="false" aria-label="${esc(t.title)}" data-a="toggle" data-m="${esc(m.id)}" data-t="${esc(t.id)}" data-f="u${esc(t.id)}"></button><span class="t">${esc(t.title)}<span class="from">${esc(m.title)}</span></span><span class="due ${d<now?"late":""}">${d===now?"Today":fmt(d)}</span></div>`).join("")||`<p class="empty">No open tasks. Add one under any milestone.</p>`}</section>`;

  if(view==="month"){
    app.innerHTML=tabs+`<section class="board">${head}${calendar(g,ms)}</section>${dayPanel(g,ms)}`+foot;
  }else app.innerHTML=tabs+`<section class="board">${head}<div class="scroller"><div class="map" id="map"></div></div><p class="hint">${ms.length?"Select a station to see its tasks. Drag it to change its date.":"Add your first milestone to put a station on the line."}</p>${habitStrip(g)}</section>
  <div class="cols"><main><div class="bar"><h2>Milestones</h2><button class="btn main" data-a="newms" data-f="nm">+ Add milestone</button></div><div class="route">${list||`<div class="panel"><p class="empty">Break the goal into a few checkpoints, each with a date. Tasks go inside them.</p></div>`}</div></main><aside class="side">${up}${scorePanel(g)}</aside></div>`+foot;
  drawMap(sx);
  app.querySelectorAll("input[data-f]").forEach(i=>{if(drafts[i.dataset.f])i.value=drafts[i.dataset.f]});
  if(focusKey)app.querySelector(`[data-f="${CSS.escape(focusKey)}"]`)?.focus({preventScroll:true});
  popId=null;
}

/* station positions scale with real dates */
let geo;
function drawMap(scroll){
  const g=goal(),map=$("#map");if(!g||!map)return;
  const ms=sorted(g),box=map.parentElement;
  const a=Math.min(num(g.start),...ms.map(m=>num(m.date))), b=Math.max(num(g.end),a+1,...ms.map(m=>num(m.date)));
  const W=Math.max(box.clientWidth-12,ms.length*96+100,560),pad=76;
  const x=d=>pad+(num(d)-a)/(b-a)*(W-pad*2);
  geo={a,b,pad,W};
  map.style.width=W+"px";
  const now=today(),clamp=iso(Math.min(b,Math.max(a,num(now))));
  /* four label lanes: near above, near below, far above, far below */
  const lanes=[-1e9,-1e9,-1e9,-1e9],tops=[76,190,14,234];
  let h=`<div class="track" style="left:${pad-30}px;width:${W-pad*2+60}px"></div><div class="done" style="left:${pad-30}px;width:${x(clamp)-pad+30}px"></div>`;
  ms.forEach((m,i)=>{
    const px=x(m.date);
    let l=lanes.findIndex(e=>px-e>=140);
    if(l<0)l=lanes.indexOf(Math.min(...lanes));
    lanes[l]=px;
    const stem=[[116,12],[174,14],[54,74],[174,58]][l], filled=isDone(m), id=esc(m.id);
    h+=`<div class="stem" data-s="${id}" style="left:${px}px;top:${stem[0]}px;height:${stem[1]}px"></div>
    <div class="lab" data-l="${id}" style="left:${px}px;top:${tops[l]}px"><b>${esc(m.title)}</b><small>${fmt(m.date)}</small></div>
    <button class="stn ${filled?"full":isLate(m)?"late":""} ${m.id===openId?"sel":""} ${m.id===popId?"pop":""}" style="left:${px}px;--p:${frac(m)*100}%" data-m="${id}" data-f="s${id}" aria-label="${esc(m.title)}, ${full(m.date)}, ${Math.round(frac(m)*100)} percent done. Left and right arrows move the date."><span>${filled?"✓":i+1}</span></button>`;
  });
  if(num(now)>=a&&num(now)<=b)h+=`<div class="today" style="left:${x(now)}px"><span>Today</span></div>`;
  const step=Math.max(1,Math.ceil((b-a)/Math.max(3,Math.floor(W/130))));
  for(let d=a;d<=b;d+=step)h+=`<span class="tick" style="left:${x(iso(d))}px">${fmt(iso(d))}</span>`;
  map.innerHTML=h;
  box.scrollLeft=scroll??Math.max(0,x(clamp)-box.clientWidth/3);
}

function scorePanel(g){
  if(!g.metric)return "";
  const log=[...g.log].sort((a,b)=>a.date.localeCompare(b.date)),target=g.target===""?null:+g.target;
  let chart=`<p class="empty">Log your first result to start the chart.</p>`;
  if(log.length){
    const vals=log.map(e=>+e.value).concat(target??[]);
    let lo=Math.min(...vals),hi=Math.max(...vals);const p=(hi-lo)*.15||Math.abs(hi)*.1||1;lo-=p;hi+=p;
    const x=i=>log.length===1?160:12+i*296/(log.length-1),y=v=>110-(v-lo)/(hi-lo)*100;
    const pts=log.map((e,i)=>`${x(i)},${y(+e.value)}`).join(" ");
    chart=`<svg viewBox="0 0 320 132" role="img" aria-label="${esc(g.metric)} over time">${target!==null?`<line x1="0" x2="320" y1="${y(target)}" y2="${y(target)}" stroke="var(--mute)" stroke-dasharray="5 5"/><text x="320" y="${y(target)-5}" text-anchor="end" font-size="11" font-weight="700" fill="var(--mute)">Target ${target}</text>`:""}<polyline points="${pts}" fill="none" stroke="var(--line)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>${log.map((e,i)=>`<circle cx="${x(i)}" cy="${y(+e.value)}" r="${i===log.length-1?7:4.5}" fill="var(--card)" stroke="var(--line)" stroke-width="3"/>`).join("")}<text x="${x(0)}" y="130" font-size="11" fill="var(--mute)" text-anchor="${log.length===1?"middle":"start"}">${fmt(log[0].date)}</text>${log.length>1?`<text x="308" y="130" font-size="11" fill="var(--mute)" text-anchor="end">${fmt(log.at(-1).date)}</text>`:""}</svg>`;
  }
  return `<section class="panel"><h2>${esc(g.metric)}</h2>${chart}<div class="scores">${log.slice(-6).map(e=>`<button data-a="editlog" data-id="${esc(e.id)}" title="Edit entry">${fmt(e.date)}: ${+e.value}</button>`).join("")}</div><div class="acts"><button class="btn" data-a="newlog" data-f="nl">+ Log a result</button></div></section>`;
}

/* ---------- toast and undo ---------- */
function toast(msg,undo){
  const t=$("#toast");undoFn=undo||null;
  t.innerHTML=`<span>${esc(msg)}</span>${undo?`<button data-a="undo">Undo</button>`:""}`;t.hidden=false;
  clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,6000);
}
function snapshotUndo(msg){
  const before=JSON.stringify(state);
  return ()=>{if(!mixed)toast(msg,()=>{state=JSON.parse(before);save()})};
}

/* ---------- dialogs ---------- */
function dialog(title,html,onSave,onDelete,saveLabel="Save"){
  const d=$("#dlg");
  d.innerHTML=`<form><h2 id="dlgt">${title}</h2>${html}<p class="err" role="alert"></p><div class="dl">${onDelete?`<button type="button" class="btn danger" data-x="del">Delete</button>`:""}<button type="button" class="btn" data-x="no">Cancel</button><button class="btn main">${saveLabel}</button></div></form>`;
  const f=d.querySelector("form");
  f.onsubmit=e=>{e.preventDefault();const err=onSave(Object.fromEntries(new FormData(f)),f);if(err)f.querySelector(".err").textContent=err;else{d.close();save()}};
  f.querySelector('[data-x="no"]').onclick=()=>d.close();
  if(onDelete)f.querySelector('[data-x="del"]').onclick=()=>{d.close();onDelete()};
  d.showModal();
  return f;
}
const field=(label,name,val,type="text",extra="")=>`<label>${label}<input id="f-${name}" name="${name}" type="${type}" value="${esc(val)}" ${extra}></label>`;
function goalDialog(g){
  const isNew=!g;
  g=g||{name:"",start:today(),end:iso(num(today())+90),color:COLORS[state.goals.length%5],metric:"",target:""};
  const f=dialog(isNew?"New goal":"Edit goal",
    (isNew?`<label>Start from<select id="f-template" name="template"><option value="">A blank timeline</option><option value="sat">SAT study plan</option></select></label>`:"")+
    field("Goal","name",g.name,"text",'required maxlength="80" placeholder="Run a half marathon"')+
    `<div class="two">${field("Start date","start",g.start,"date","required")}${field("Target date","end",g.end,"date","required")}</div>`+
    `<div class="two">${field("Number to track (optional)","metric",g.metric,"text",'maxlength="40" placeholder="Miles per week"')}${field("Target value","target",g.target,"number",'step="any"')}</div>`+
    `<div style="font-weight:700;font-size:13px">Line color</div><div class="sw">${COLORS.map(c=>`<input type="radio" name="color" value="${c}" aria-label="${c}" style="background:var(--${c})" ${c===g.color?"checked":""}>`).join("")}</div>`,
    v=>{
      if(!v.name.trim())return "Give the goal a name.";
      if(v.end<=v.start)return "The target date needs to be after the start date.";
      v.name=v.name.trim();v.metric=v.metric.trim();
      if(isNew){const n=makeGoal(v);state.goals.push(n);state.cur=n.id}
      else Object.assign(g,v);
    },
    isNew?null:()=>{const u=snapshotUndo("Goal deleted");state.goals=state.goals.filter(x=>x!==g);state.cur=state.goals[0]?.id;save();u()},
    isNew?"Create goal":"Save");
  const t=f.querySelector("#f-template");
  if(t)t.onchange=()=>{
    if(t.value!=="sat")return;
    f.querySelector("#f-name").value="SAT prep";f.querySelector("#f-end").value=nextSat();
    f.querySelector("#f-metric").value="Practice score";f.querySelector("#f-target").value=1400;
  };
}
function msDialog(m){
  const g=goal(),isNew=!m;
  m=m||{title:"",date:today()<g.end&&today()>g.start?iso(Math.round((num(today())+num(g.end))/2)):g.end,note:""};
  dialog(isNew?"New milestone":"Edit milestone",
    field("Milestone","title",m.title,"text",'required maxlength="80"')+field("Date","date",m.date,"date","required")+
    `<label>Notes (optional)<textarea id="f-note" name="note" rows="3" maxlength="600">${esc(m.note)}</textarea></label>`,
    v=>{
      if(!v.title.trim())return "Give the milestone a name.";
      v.title=v.title.trim();
      if(isNew){const n={id:uid(),done:false,tasks:[],...v};g.milestones.push(n);openId=n.id}
      else Object.assign(m,v);
    },
    isNew?null:()=>{const u=snapshotUndo("Milestone deleted");g.milestones=g.milestones.filter(x=>x!==m);save();u()});
}
function taskDialog(m,t){
  const g=goal();
  dialog("Edit task",
    field("Task","title",t.title,"text",'required maxlength="200"')+field("Due date (blank uses the milestone date)","due",t.due,"date")+
    `<label>Milestone<select id="f-ms" name="ms">${sorted(g).map(x=>`<option value="${esc(x.id)}" ${x===m?"selected":""}>${esc(x.title)}</option>`).join("")}</select></label>`,
    v=>{
      if(!v.title.trim())return "Describe the task.";
      t.title=v.title.trim();t.due=v.due;
      if(v.ms!==m.id){m.tasks=m.tasks.filter(x=>x!==t);g.milestones.find(x=>x.id===v.ms).tasks.push(t)}
    },
    ()=>{const u=snapshotUndo("Task deleted");m.tasks=m.tasks.filter(x=>x!==t);save();u()});
}
function logDialog(e){
  const g=goal(),isNew=!e;
  e=e||{date:today(),value:""};
  dialog(isNew?"Log a result":"Edit result",
    field(esc(g.metric),"value",e.value,"number",'required step="any"')+field("Date","date",e.date,"date","required"),
    v=>{v.value=+v.value;if(isNew)g.log.push({id:uid(),...v});else Object.assign(e,v)},
    isNew?null:()=>{const u=snapshotUndo("Result deleted");g.log=g.log.filter(x=>x!==e);save();u()});
}

/* ---------- backup ---------- */
function exportData(){
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(state,null,2)],{type:"application/json"}));a.download=`waypoint-backup-${today()}.json`;a.click();
}
$("#file").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  try{
    const s=JSON.parse(await file.text());if(!valid(s))throw 0;
    const u=snapshotUndo("Backup restored");state=s;openFor=null;save();u();
  }catch(err){toast("That file isn't a Waypoint backup.")}
};

/* ---------- events ---------- */
let dragged=false,dragging=false;
document.addEventListener("click",e=>{
  const s=e.target.closest(".stn");
  if(s){if(dragged){dragged=false;return}openId=s.dataset.m;render();document.getElementById("ms-"+openId)?.scrollIntoView({behavior:"smooth",block:"nearest"});return}
  const b=e.target.closest("[data-a]");if(!b)return;
  const g=goal(),m=g?.milestones.find(x=>x.id===b.dataset.m),t=m?.tasks.find(x=>x.id===b.dataset.t);
  const act={
    pick:()=>{state.cur=b.dataset.id;local();render()},
    sync:syncMenu,newgoal:()=>goalDialog(),editgoal:()=>goalDialog(g),
    newms:()=>msDialog(),editms:()=>msDialog(m),
    view:()=>setView(b.dataset.v),
    day:()=>{day=b.dataset.d;month=day.slice(0,7);render()},
    mon:()=>{const n=+b.dataset.n;if(!n){month=today().slice(0,7);day=today()}else{const [y,mo]=month.split("-").map(Number);month=iso(Date.UTC(y,mo-1+n,1)/DAY).slice(0,7);day=null}render()},
    habit:()=>{const h=g.habits.find(x=>x.id===b.dataset.h),d=b.dataset.d;h.days=h.days.includes(d)?h.days.filter(x=>x!==d):[...h.days,d];save()},
    newhabit:()=>habitDialog(),edithabit:()=>habitDialog(g.habits.find(x=>x.id===b.dataset.h)),
    open:()=>{openId=openId===m.id?null:m.id;render()},
    toggle:()=>{const was=isDone(m);t.done=!t.done;if(!was&&isDone(m)){popId=m.id;toast("Milestone complete: "+m.title)}save()},
    msdone:()=>{m.done=!m.done;if(m.done)popId=m.id;save()},
    edittask:()=>taskDialog(m,t),
    newlog:()=>logDialog(),editlog:()=>logDialog(g.log.find(x=>x.id===b.dataset.id)),
    export:exportData,import:()=>$("#file").click(),
    undo:()=>{$("#toast").hidden=true;undoFn?.()}
  }[b.dataset.a];
  act?.();
});
document.addEventListener("submit",e=>{
  if(!e.target.matches(".add"))return;
  e.preventDefault();
  const m=goal().milestones.find(x=>x.id===e.target.dataset.m),i=e.target.querySelector("input"),v=i.value.trim();
  if(!v){i.focus();return}
  m.tasks.push({id:uid(),title:v,due:e.target.dataset.d||"",done:false});i.value="";i.focus();save();
});

/* drag a station along the line */
document.addEventListener("pointerdown",e=>{
  const s=e.target.closest(".stn");if(!s||e.button)return;
  const m=goal().milestones.find(x=>x.id===s.dataset.m),map=$("#map"),startX=e.clientX;
  let date=m.date;dragged=false;dragging=true;s.setPointerCapture(e.pointerId);
  const lab=map.querySelector(`[data-l="${CSS.escape(m.id)}"]`),stem=map.querySelector(`[data-s="${CSS.escape(m.id)}"]`);
  const move=ev=>{
    if(!dragged&&Math.abs(ev.clientX-startX)<6)return;
    dragged=true;s.classList.add("drag");
    const {a,b,pad,W}=geo,px=Math.min(W-pad,Math.max(pad,ev.clientX-map.getBoundingClientRect().left));
    const d=Math.round(a+(px-pad)/(W-pad*2)*(b-a));date=iso(d);
    const snap=pad+(d-a)/(b-a)*(W-pad*2)+"px";
    s.style.left=lab.style.left=stem.style.left=snap;lab.querySelector("small").textContent=fmt(date);
  };
  const end=ev=>{
    s.removeEventListener("pointermove",move);s.removeEventListener("pointerup",end);s.removeEventListener("pointercancel",end);
    dragging=false;setTimeout(applyIncoming,0);
    if(!dragged)return;
    if(ev.type==="pointerup"&&date!==m.date){const u=snapshotUndo(`${m.title} moved to ${fmt(date)}`);m.date=date;save();u()}else render();
    setTimeout(()=>dragged=false,0);
  };
  s.addEventListener("pointermove",move);s.addEventListener("pointerup",end);s.addEventListener("pointercancel",end);
});
document.addEventListener("keydown",e=>{
  const s=e.target.closest?.(".stn");if(!s||!["ArrowLeft","ArrowRight"].includes(e.key))return;
  e.preventDefault();
  const m=goal().milestones.find(x=>x.id===s.dataset.m);
  m.date=iso(num(m.date)+(e.key==="ArrowLeft"?-1:1));save();
});
let rt;addEventListener("resize",()=>{clearTimeout(rt);rt=setTimeout(()=>drawMap($(".scroller")?.scrollLeft),150)});
/* put things back the way they were before a trip to Google */
const back=cloud.restored();
if(back){if(goal()?.id===back.openFor){openFor=back.openFor;openId=back.openId}month=back.month;day=back.day}
render();
if(back)scrollTo(0,back.y);
cloud.start({
  onPlan:p=>{incoming=p;applyIncoming()},
  onStatus:s=>{sync=s;paintSync()},
  busy:()=>$("#dlg").open||dragging||(undoFn&&!$("#toast").hidden)||[...document.querySelectorAll(".add input")].some(i=>i.value),
  getUi:()=>({openFor,openId,month,day,y:scrollY})
});
if(cloud.notice())toast(cloud.notice());
if(sync.state==="pick"&&!cloud.notice())sharedDialog();
document.fonts?.ready.then(()=>drawMap($(".scroller")?.scrollLeft));
