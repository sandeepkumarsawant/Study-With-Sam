// Planner, study tools, player extras, own-key AI and settings. Loaded after the main script.
'use strict';

/* ---------- saved items: kept on the device, synced when signed in ---------- */
const boxKey=()=>'studyroom_items_'+(data.name||'guest');
const readBox=(k=boxKey())=>{try{return JSON.parse(localStorage.getItem(k))||{}}catch(e){return{}}};
const writeBox=(b,k=boxKey())=>{try{localStorage.setItem(k,JSON.stringify(b))}catch(e){alert('Could not save: browser storage is full.')}};
const items=kind=>Object.values(readBox()).filter(i=>i.kind===kind&&!i.del).sort((a,b)=>a.u-b.u);
const newId=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
let pushTimer=0,itemBusy=false;
function put(kind,body,id){
  const b=readBox();id=id||newId();
  b[id]={id,kind,body,u:Date.now(),dirty:true};writeBox(b);later();redraw();return id;
}
function drop(id){
  const b=readBox();if(!b[id])return;
  b[id]={...b[id],body:{},del:true,u:Date.now(),dirty:true};writeBox(b);later();redraw();
}
const later=()=>{clearTimeout(pushTimer);pushTimer=setTimeout(syncItems,800)};
async function syncItems(){
  if(itemBusy||!data.name||!data.pass)return;
  itemBusy=true;
  const name=data.name;
  try{
    const dirty=Object.values(readBox()).filter(i=>i.dirty).slice(0,100);
    const j=await post('/api/tools',{action:'sync',changes:dirty});
    if(name!==data.name)return;
    const box=readBox(),shape=b=>JSON.stringify(Object.values(b).map(i=>[i.id,i.u,!!i.del]).sort()),before=shape(box);
    for(const d of dirty)if(box[d.id]&&box[d.id].u===d.u&&!j.skipped.includes(d.id))delete box[d.id].dirty;
    for(const s of j.items){const mine=box[s.id];if(!mine||s.u>mine.u)box[s.id]=s}
    // items made before signing in move into this account
    const guest=readBox('studyroom_items_guest');
    for(const i of Object.values(guest))if(!box[i.id])box[i.id]={...i,dirty:true};
    const changed=shape(box)!==before; // redraw only for real changes, so answers stay on screen
    writeBox(box);
    try{localStorage.removeItem('studyroom_items_guest')}catch(e){}
    if(changed&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))redraw();
    if(Object.values(box).some(i=>i.dirty&&!j.skipped.includes(i.id)))later();
  }catch(e){/* offline: tried again later */}
  finally{itemBusy=false}
}

/* ---------- small helpers ---------- */
const section=(title,...kids)=>el('section',{},...(title?[el('h2',{textContent:title})]:[]),...kids);
const note=t=>el('p',{className:'mute',textContent:t});
const input=(props)=>el('input',props);
const area=(props)=>el('textarea',props);
const select=(pairs,value,onchange)=>{const s=el('select',{className:'field',onchange},...pairs.map(([v,t])=>el('option',{value:v,textContent:t})));s.value=value;return s};
const button=(textContent,onclick,className='')=>el('button',{type:'button',textContent,onclick,className});
const form=(onsubmit,...kids)=>el('form',{onsubmit:e=>{e.preventDefault();onsubmit(e.target)}},...kids);
const list=(rows,empty)=>rows.length?el('ul',{},...rows):note(empty);
const clock=s=>{s=Math.max(0,Math.floor(s));const h=Math.floor(s/3600),m=Math.floor(s/60)%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(s%60).padStart(2,'0')};
const addDays=(iso,n)=>{const d=new Date(iso+'T12:00');d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const daysLeft=iso=>Math.round((new Date(iso+'T12:00')-new Date(isoDay()+'T12:00'))/864e5);
const nice=iso=>new Date(iso+'T12:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
const bars=pairs=>{const top=Math.max(1,...pairs.map(p=>p[1]));return el('div',{className:'bars'},...pairs.map(([label,v,title])=>{const i=el('i');i.style.height=Math.round(v/top*70)+'px';return el('div',{title:title||''},i,label)}))};
const check=(done,onchange,label)=>input({type:'checkbox',checked:done,ariaLabel:label,onchange});
const lineItem=(title,sub,done,...kids)=>el('li',{},...(done?[done]:[]),el('div',{className:'t'+(done?.checked?' struck':'')},title,...(sub?[el('div',{className:'mute',textContent:sub})]:[])),...kids);
const removeBtn=(id,what)=>button('✕',()=>{if(confirm('Delete this '+what+'?'))drop(id)});

/* ---------- planner ---------- */
let planTab='today',planDate=isoDay(),month=isoDay().slice(0,7);
const timerSection=$('clock').closest('section');
timerSection.append(note('Focus timer time is for you only. The leaderboard counts lecture watching.'));
const planBody=el('div');
$('planner').append(timerSection,el('div',{className:'row',id:'plantabs'}),planBody);
function taskSection(){
  const tasks=items('task').filter(t=>t.body.date===planDate).sort((a,b)=>(a.body.time||'99').localeCompare(b.body.time||'99'));
  const overdue=items('task').filter(t=>!t.body.done&&t.body.date<isoDay()&&planDate===isoDay());
  const row=t=>lineItem(t.body.title,[t.body.date!==planDate?nice(t.body.date):'',t.body.time||''].filter(Boolean).join(' · '),
    check(t.body.done,()=>put('task',{...t.body,done:!t.body.done},t.id),'Done'),removeBtn(t.id,'task'));
  return section(planDate===isoDay()?'Today\'s tasks':'Tasks on '+nice(planDate),
    form(f=>{const title=f.title.value.trim();if(!title)return;f.reset();put('task',{title,date:planDate,time:f.time.value||f.dataset.time||'',done:false})},
      input({name:'title',placeholder:'New task',maxLength:200,required:true}),el('div',{className:'row'},input({name:'time',type:'time',ariaLabel:'Time (optional)',style:'width:auto;margin:0'}),el('button',{className:'main',textContent:'Add task'}))),
    list(tasks.map(row),'No tasks for this day.'),
    ...(overdue.length?[el('h3',{textContent:'Pending from earlier'}),el('ul',{},...overdue.map(row))]:[]));
}
function calendar(){
  const [y,m]=month.split('-').map(Number),first=new Date(y,m-1,1),count=new Date(y,m,0).getDate();
  const busy=new Set([...items('task').filter(t=>!t.body.done),...items('exam'),...items('goal')].map(t=>t.body.date));
  const cells=['S','M','T','W','T','F','S'].map(d=>el('b',{textContent:d}));
  for(let i=0;i<first.getDay();i++)cells.push(el('span'));
  for(let d=1;d<=count;d++){
    const iso=month+'-'+String(d).padStart(2,'0');
    cells.push(button(String(d),()=>{planDate=iso;drawPlanner()},(iso===planDate?'main':'')+(busy.has(iso)?' has':'')));
  }
  const move=n=>()=>{const d=new Date(y,m-1+n,1);month=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');drawPlanner()};
  return section(first.toLocaleDateString('en',{month:'long',year:'numeric'}),el('div',{className:'row'},button('‹ Prev',move(-1)),button('Next ›',move(1))),el('div',{className:'cal'},...cells),note('Underlined days have a task, goal or exam.'));
}
const streakOf=days=>{let n=0,d=isoDay();if(!days[d])d=addDays(d,-1);while(days[d]){n++;d=addDays(d,-1)}return n};
function habits(){
  const week=[...Array(7).keys()].map(i=>addDays(isoDay(),i-6));
  return section('Habits',form(f=>{const name=f.habit.value.trim();if(!name)return;f.reset();put('habit',{name,days:{}})},
    input({name:'habit',placeholder:'New habit, e.g. Revise for 20 minutes',maxLength:100,required:true}),el('button',{className:'main',textContent:'Add habit'})),
    list(items('habit').map(h=>lineItem(h.body.name,'🔥 '+streakOf(h.body.days)+' day streak',null,removeBtn(h.id,'habit'),
      el('div',{className:'days'},...week.map(d=>button(new Date(d+'T12:00').toLocaleDateString('en',{weekday:'narrow'})+' '+Number(d.slice(8)),()=>{
        const days={...h.body.days};if(days[d])delete days[d];else days[d]=1;
        // keep about a year of ticks
        for(const k of Object.keys(days))if(k<addDays(isoDay(),-366))delete days[k];
        put('habit',{...h.body,days},h.id)},h.body.days[d]?'main':''))))),'No habits yet.'));
}
function targets(kind,title,label){
  const rows=items(kind).sort((a,b)=>a.body.date.localeCompare(b.body.date)).map(g=>{
    const n=daysLeft(g.body.date),sub=nice(g.body.date)+' · '+(g.body.done?'done':n>0?n+' days left':n===0?'today':-n+' days ago');
    return lineItem(g.body.title,sub,kind==='goal'?check(g.body.done,()=>put(kind,{...g.body,done:!g.body.done},g.id),'Done'):null,removeBtn(g.id,label));
  });
  return section(title,form(f=>{const t=f.what.value.trim(),date=f.date.value;if(!t||!date)return;f.reset();put(kind,{title:t,date,done:false})},
    input({name:'what',placeholder:kind==='exam'?'Exam name, e.g. Semester exam':'Goal, e.g. Finish Physics unit 2',maxLength:150,required:true}),
    input({name:'date',type:'date',required:true,ariaLabel:'Date'}),el('button',{className:'main',textContent:'Add '+label})),list(rows,'Nothing added yet.'));
}
function drawPlanner(){
  $('plantabs').replaceChildren(...[['today','Tasks'],['calendar','Calendar'],['habits','Habits'],['goals','Goals & exams']].map(([k,t])=>button(t,()=>{planTab=k;if(k==='today')planDate=isoDay();drawPlanner()},k===planTab?'main':'')));
  planBody.replaceChildren(...(planTab==='today'?[taskSection()]:planTab==='calendar'?[calendar(),taskSection()]:planTab==='habits'?[habits()]:[targets('exam','Exam targets','exam'),targets('goal','Goals','goal')]));
}

/* ---------- your own Gemini key (stays on this device) ---------- */
const aiKey=()=>'studyroom_gemini_'+(data.name||'guest');
const gem=()=>{try{return JSON.parse(localStorage.getItem(aiKey()))||{}}catch(e){return{}}};
const SYSTEM='You are a study helper for students. Explain clearly and briefly in the language the student uses, in plain text. Say when you are not sure. Keep content suitable for young people.';
async function gemini(contents,{json,key,model}={}){
  const g=gem();key=key||g.key;model=model||g.model||'gemini-3.5-flash-lite';
  if(!key)throw new Error('Add your Gemini API key first (Profile → Settings → AI configuration).');
  const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{method:'POST',
    headers:{'content-type':'application/json','x-goog-api-key':key},
    body:JSON.stringify({systemInstruction:{parts:[{text:SYSTEM}]},contents,...(json?{generationConfig:{responseMimeType:'application/json'}}:{})})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(r.status===429?'Your Gemini free limit is used up for now. Try later.':r.status===404?'Model not found. Check the model name in AI configuration.':r.status===400||r.status===401||r.status===403?'Google did not accept the request: '+(j.error?.message||'check your API key'):'AI error '+r.status);
  const text=(j.candidates?.[0]?.content?.parts||[]).filter(p=>!p.thought).map(p=>p.text||'').join('').trim();
  if(!text)throw new Error('No answer. Try asking in another way.');
  return text;
}
const ask=(text,opts)=>gemini([{role:'user',parts:[{text}]}],opts);
function keyForm(after){
  const g=gem(),say=note(g.key?'Key saved on this device (ends with '+g.key.slice(-4)+').':'No key saved.');
  const f=form(async f=>{
    const key=f.key.value.trim()||g.key,model=f.model.value.trim();
    if(!key){say.textContent='Paste your key.';return}
    say.textContent='Checking the key...';
    try{
      await ask('Reply with the word OK.',{key,model});
      localStorage.setItem(aiKey(),JSON.stringify({key,model}));f.key.value='';
      say.textContent='Key works and is saved on this device.';after?.();
    }catch(e){say.textContent=e.message}
  },
    input({name:'key',type:'password',placeholder:g.key?'Paste a new key to replace':'Paste your Gemini API key',autocomplete:'off',ariaLabel:'Gemini API key'}),
    input({name:'model',placeholder:'Model (empty = gemini-3.5-flash-lite)',value:g.model||'',ariaLabel:'Model'}),
    el('button',{className:'main',textContent:'Test and save'}),' ',
    button('Remove key',()=>{try{localStorage.removeItem(aiKey())}catch(e){}say.textContent='Key removed.';after?.()}));
  return el('div',{},note('Get a free key from Google AI Studio (aistudio.google.com/apikey). Google requires you to be 18 or older. The key stays on this device and goes only to Google; it is never sent to Study Room. Do not use this on a shared phone.'),f,say);
}
const needKey=()=>gem().key?[]:[section('Connect Gemini',keyForm(()=>drawTool()))];
function aiButton(label,work){
  const b=button(label,async()=>{
    const out=b.nextSibling;b.disabled=true;out.replaceChildren(note('Thinking...'));
    try{await work(out)}catch(e){out.replaceChildren(note(e.message))}
    b.disabled=false;
  },'main');
  return [b,el('div')];
}
const answerBox=(out,title,text)=>out.replaceChildren(el('p',{className:'answer',textContent:text}),
  button('Save to my notes',e=>{put('ainote',{title:title.slice(0,100),text:text.slice(0,9000)});e.target.textContent='Saved';e.target.disabled=true}));

/* ---------- study tools ---------- */
const TOOLS=[['coach','🧠','Study Coach'],['practice','📝','Practice'],['docs','📄','Ask a file'],['notes','🗒️','My notes'],['syllabus','✅','Syllabus'],['analytics','📊','Analytics'],['attendance','🎓','Attendance'],['rank','🎯','Rank estimate'],['help','❓','Help']];
let tool='';
function openTool(k){tool=k;show('tools');drawTool()}

function progressSummary(){
  const days=totals(0,data.days);
  return [
    'Courses: '+(courseRows().map(c=>`${c.name} ${c.done}/${c.total} lectures done`).join('; ')||'none'),
    `Study streak: ${$('homeStreak').textContent} days. Today: ${fmt(days[dayKey()]||0)}. Last 7 days: ${fmt(span(days,7))}.`,
    'Open tasks: '+(items('task').filter(t=>!t.body.done).slice(0,15).map(t=>`${t.body.title} (${t.body.date})`).join('; ')||'none'),
    'Exams: '+(items('exam').map(e=>`${e.body.title} in ${daysLeft(e.body.date)} days`).join('; ')||'none'),
    'Unfinished syllabus topics: '+(items('topic').filter(t=>!t.body.done).slice(0,30).map(t=>t.body.subject+': '+t.body.title).join('; ')||'none')
  ].join('\n');
}
function coachView(){
  const [b,out]=aiButton('What should I study next?',async out=>answerBox(out,'Study plan '+isoDay(),
    await ask('Using only this record of my progress, say what I should study next and give a short plan for today (3 to 5 steps). Reply in simple English.\n\n'+progressSummary())));
  return [...needKey(),section('Study Coach',note('Sends your course names, progress, open tasks and exam names to Google with your key.'),b,out)];
}
let quiz=null;
function practiceView(){
  const topic=input({placeholder:'Topic, e.g. Newton\'s laws',maxLength:200}),
    count=select([['5','5 questions'],['10','10 questions']],'5'),
    level=select([['easy','Easy'],['medium','Medium'],['hard','Hard']],'medium'),
    box=el('div');
  const show_=()=>{
    if(!quiz)return box.replaceChildren();
    let right=0,left=quiz.length;const score=el('h3');
    box.replaceChildren(...quiz.map((q,i)=>{
      const why=note(q.why);why.hidden=true;
      const options=q.options.map((o,k)=>button(o,()=>{
        if(!why.hidden)return;why.hidden=false;
        options[q.answer].classList.add('good');if(k!==q.answer)options[k].classList.add('bad');else right++;
        if(!--left)score.textContent=`Score: ${right} of ${quiz.length}`;
      },'opt'));
      return el('div',{},el('h3',{textContent:(i+1)+'. '+q.q}),...options,why);
    }),score);
  };
  const [make,out]=aiButton('Make quiz',async out=>{
    const t=topic.value.trim();if(!t)throw new Error('Write a topic first.');
    const raw=await ask(`Make ${count.value} ${level.value} multiple-choice questions on: ${t}. Return JSON only: {"questions":[{"q":"","options":["","","",""],"answer":0,"why":""}]} where answer is the index of the only correct option.`,{json:true});
    let qs;try{qs=JSON.parse(raw).questions.filter(q=>typeof q.q==='string'&&Array.isArray(q.options)&&q.options.length>1&&Number.isInteger(q.answer)&&q.options[q.answer]!==undefined).map(q=>({q:q.q,options:q.options.map(String),answer:q.answer,why:String(q.why||'')}))}catch(e){qs=[]}
    if(!qs.length)throw new Error('The AI reply was not usable. Try again.');
    quiz=qs;out.replaceChildren();show_();
  });
  const [revise,out2]=aiButton('Revision notes',async out=>{
    const t=topic.value.trim();if(!t)throw new Error('Write a topic first.');
    answerBox(out,'Revision: '+t,await ask('Write short revision notes with key points, formulas and 3 recall questions on: '+t));
  });
  show_();
  return [...needKey(),section('Practice and revision',topic,count,level,make,out,box),section('Quick revision',note('Uses the topic written above.'),revise,out2)];
}
function docsView(){
  const file=input({type:'file',accept:'application/pdf,image/png,image/jpeg,image/webp,text/plain,.txt',ariaLabel:'File'}),
    q=area({rows:3,placeholder:'What do you want to know? e.g. Summarise this',maxLength:2000});
  const [b,out]=aiButton('Ask about the file',async out=>{
    const f=file.files[0];if(!f)throw new Error('Choose a file first.');
    if(f.size>10*1024*1024)throw new Error('File is too big. Use one under 10 MB.');
    const type=f.type||(f.name.endsWith('.txt')?'text/plain':'');
    if(!/^(application\/pdf|image\/(png|jpeg|webp)|text\/plain)$/.test(type))throw new Error('Use a PDF, photo or text file.');
    let part;
    if(type==='text/plain')part={text:(await f.text()).slice(0,200000)};
    else{const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});part={inline_data:{mime_type:type,data:url.slice(url.indexOf(',')+1)}}}
    const question=q.value.trim()||'Summarise this for revision.';
    answerBox(out,f.name+': '+question,await gemini([{role:'user',parts:[part,{text:question}]}]));
  });
  return [...needKey(),section('Ask a file',note('PDF, photo or text up to 10 MB. It is sent to Google with your key; do not upload private documents.'),file,q,b,out)];
}
function notesView(){
  const q=input({type:'search',placeholder:'Search notes'}),box=el('div');
  const draw=()=>{
    const all=[...items('note'),...items('mark'),...items('ainote')].sort((a,b)=>b.u-a.u)
      .filter(n=>JSON.stringify(n.body).toLowerCase().includes(q.value.toLowerCase()));
    box.replaceChildren(list(all.map(n=>{
      if(n.kind==='ainote')return el('li',{},el('details',{style:'width:100%'},el('summary',{textContent:'✨ '+n.body.title}),el('p',{className:'answer',textContent:n.body.text}),removeBtn(n.id,'note')));
      return lineItem((n.kind==='mark'?'🔖 ':'🗒️ ')+(n.body.text||'Bookmark'),n.body.title+' · '+clock(n.body.t),null,
        button('▶',()=>openAt(n.body.video,n.body.t)),removeBtn(n.id,'note'));
    }),'No notes yet. Add them below a lecture, or save an AI answer.'));
  };
  q.oninput=draw;draw();
  return [section('My notes',q,box)];
}
function syllabusView(){
  const topics=items('topic'),subjects=[...new Set(topics.map(t=>t.body.subject))].sort();
  const done=topics.filter(t=>t.body.done).length;
  return [section('Syllabus checklist',
    note(topics.length?`${done} of ${topics.length} topics done`:'Add your subjects and topics.'),el('progress',{max:topics.length||1,value:done}),
    form(f=>{const subject=f.subject.value.trim(),lines=f.topics.value.split('\n').map(v=>v.trim()).filter(Boolean).slice(0,100);if(!subject||!lines.length)return;f.reset();for(const title of lines)put('topic',{subject,title:title.slice(0,150),done:false})},
      input({name:'subject',placeholder:'Subject',maxLength:60,required:true}),area({name:'topics',rows:3,placeholder:'Topics, one per line',required:true}),el('button',{className:'main',textContent:'Add topics'}))),
    ...subjects.map(s=>{const all=topics.filter(t=>t.body.subject===s),n=all.filter(t=>t.body.done).length;
      return section(`${s} · ${Math.round(n/all.length*100)}%`,el('progress',{max:all.length,value:n}),el('ul',{},...all.map(t=>lineItem(t.body.title,'',check(t.body.done,()=>put('topic',{...t.body,done:!t.body.done},t.id),'Done'),removeBtn(t.id,'topic')))))}),
    targets('exam','Exam targets','exam')];
}
function analyticsView(){
  const days=totals(0,data.days);
  const recent=n=>[...Array(n).keys()].reverse().map(i=>[i%(n>10?5:1)?'':String(Number(dayKey(i).split('-')[2])),days[dayKey(i)]||0,dayKey(i)+': '+fmt(days[dayKey(i)]||0)]);
  const week=Array(7).fill(0);for(const [k,s] of Object.entries(days)){const [y,m,d]=k.split('-').map(Number);week[new Date(y,m-1,d).getDay()]+=s}
  const watched=totals(1,data.watched),course={};for(const l of data.lectures){const s=watched[l.id]||0;if(s)course[l.subject||'General']=(course[l.subject||'General']||0)+s}
  const top=Object.entries(course).sort((a,b)=>b[1]-a[1]),tasks=items('task'),done=tasks.filter(t=>t.body.done).length;
  const active=Array.from({length:30},(_,i)=>days[dayKey(i)]||0).filter(s=>s>0).length;
  return [section('Last 14 days',bars(recent(14)),note(`Total ${fmt(span(days,14))}`)),
    section('Last 30 days',bars(recent(30)),note(`Total ${fmt(span(days,30))} · studied on ${active} of 30 days`)),
    section('By weekday (all time)',bars(['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i)=>[d,week[i],d+': '+fmt(week[i])]))),
    section('By course',...(top.length?top.map(([n,s])=>el('div',{},el('div',{className:'line'},n,el('b',{textContent:fmt(s)})),el('progress',{max:top[0][1],value:s}))):[note('Watch a lecture to see this.')])),
    section('Tasks and habits',el('p',{textContent:`${done} of ${tasks.length} tasks done`}),el('progress',{max:tasks.length||1,value:done}),
      ...items('habit').map(h=>el('div',{className:'line'},h.body.name,el('b',{textContent:Array.from({length:30},(_,i)=>h.body.days[addDays(isoDay(),-i)]?1:0).reduce((a,b)=>a+b,0)+'/30 days'}))))];
}
function attendanceView(){
  const rows=items('att').map(a=>{
    const {present:p,total:n,target}=a.body,t=target/100,pc=n?p/n*100:0;
    let advice='Mark your first class.';
    if(n&&pc<target)advice=t>=1?'100% can no longer be reached.':`Attend the next ${Math.ceil((t*n-p)/(1-t)-1e-9)} classes to reach ${target}%.`;
    else if(n){const skip=Math.floor(p/t-n+1e-9);advice=skip>0?`You can miss ${skip} class${skip>1?'es':''} and stay at ${target}%.`:'Do not miss the next class.'}
    return lineItem(`${a.body.name}: ${pc.toFixed(1)}%`,`${p} of ${n} attended. ${advice}`,null,
      button('+ Present',()=>put('att',{...a.body,present:p+1,total:n+1},a.id)),button('+ Absent',()=>put('att',{...a.body,total:n+1},a.id)),removeBtn(a.id,'subject'));
  });
  return [section('Attendance calculator',form(f=>{
    const name=f.subject.value.trim(),present=Number(f.present.value),total=Number(f.total.value),target=Number(f.target.value);
    if(!name)return;if(present>total){alert('Attended cannot be more than total classes.');return}
    f.reset();put('att',{name,present,total,target});
  },input({name:'subject',placeholder:'Subject',maxLength:60,required:true}),
    input({name:'present',type:'number',min:0,max:2000,placeholder:'Classes attended',required:true}),
    input({name:'total',type:'number',min:0,max:2000,placeholder:'Total classes held',required:true}),
    el('label',{className:'mute'},'Target %',input({name:'target',type:'number',min:1,max:100,defaultValue:75,required:true})),
    el('button',{className:'main',textContent:'Add subject'})),list(rows,'No subjects yet.'))];
}
let neet=null;
function rankView(){
  const out1=el('p'),out2=el('p');
  const jee=form(f=>{const p=Number(f.pc.value),n=Number(f.total.value);out1.textContent='Estimated rank: about '+Math.max(1,Math.round((100-p)/100*n)).toLocaleString('en-IN')},
    input({name:'pc',type:'number',min:0,max:100,step:'any',placeholder:'JEE Main percentile',required:true}),
    input({name:'total',type:'number',min:1,max:10000000,placeholder:'Total candidates who appeared',required:true}),el('button',{className:'main',textContent:'Estimate'}));
  const nbox=el('div',{},note('Loading...'));
  const drawNeet=()=>{
    const rows=neet.split('\n').map(l=>l.split(',').map(Number)).filter(r=>r.length===2).sort((a,b)=>b[0]-a[0]);
    if(rows.length<2)return nbox.replaceChildren(note('The admin has not added NEET marks and rank data yet.'));
    nbox.replaceChildren(form(f=>{
      const m=Number(f.marks.value);
      if(m>rows[0][0]||m<rows[rows.length-1][0]){out2.textContent=`The data covers ${rows[rows.length-1][0]} to ${rows[0][0]} marks only.`;return}
      const i=rows.findIndex(r=>r[0]<=m),[m1,r1]=rows[i],[m0,r0]=rows[i-1]||rows[i];
      out2.textContent='Estimated rank: about '+Math.round(m0===m1?r1:r1+(r0-r1)*(m-m1)/(m0-m1)).toLocaleString('en-IN');
    },input({name:'marks',type:'number',min:-180,max:720,placeholder:'NEET marks',required:true}),el('button',{className:'main',textContent:'Estimate'})),out2);
  };
  if(neet!==null)drawNeet();
  else if(!data.name)nbox.replaceChildren(note('Sign in to use the NEET estimate.'));
  else post('/api/tools',{action:'rankTable'}).then(j=>{neet=j.table;drawNeet()}).catch(e=>nbox.replaceChildren(note(e.message)));
  return [section('JEE Main rank estimate',jee,out1,note('A rough estimate from the percentile formula. Official ranks can differ.')),section('NEET rank estimate',nbox,note('Estimate from past data added by the admin. Official ranks can differ.'))];
}
function helpView(){
  const faq=[['How do I add my own playlist?','Ask for access on the Courses tab. After the admin approves, paste a YouTube link there.'],
    ['Why is my study time not rising?','Only time when a lecture is actually playing is counted. The focus timer is not counted.'],
    ['Player keyboard shortcuts','Space or K: play/pause. J and L: 10 seconds back/forward. Arrows: 5 seconds and volume. M: mute. T: theater. F: fullscreen. Shift+N and Shift+P: next and previous.'],
    ['Where are captions?','Use the CC button on the YouTube player.'],
    ['Where is my Gemini key kept?','Only on this device. It is removed when you sign out, and is never part of backups.'],
    ['Will reminders work when the app is closed?','No. Reminders show only while Study Room is open.'],
    ['I forgot my password','On Sign in, tap Forgot password and answer your security questions.'],
    ['How do I contact the admin?','Profile tab, Contact admin.']];
  return [section('Help',...faq.map(([q,a])=>el('details',{},el('summary',{textContent:q}),el('p',{textContent:a}))))];
}
const VIEWS={coach:coachView,practice:practiceView,docs:docsView,notes:notesView,syllabus:syllabusView,analytics:analyticsView,attendance:attendanceView,rank:rankView,help:helpView};
const toolGrid=()=>el('div',{className:'tools'},...TOOLS.map(([k,icon,name])=>el('button',{type:'button',onclick:()=>openTool(k)},el('i',{textContent:icon}),name)));
function drawTool(){
  if(!VIEWS[tool]){$('tools').replaceChildren(section('Study tools',toolGrid()));return}
  $('tools').replaceChildren(el('p',{},button('‹ Home',()=>show('home'))),...VIEWS[tool]());
}
const examLine=el('div',{className:'notice',hidden:true});
$('continue').before(examLine);
$('enrolled').previousElementSibling.before(section('Study tools',toolGrid()));
function drawExam(){
  const next=items('exam').filter(e=>daysLeft(e.body.date)>=0).sort((a,b)=>a.body.date.localeCompare(b.body.date))[0];
  examLine.hidden=!next;
  if(next){const n=daysLeft(next.body.date);examLine.textContent=`🎯 ${next.body.title}: ${n?n+' days left':'today'}`}
}
function redraw(){
  drawExam();
  if(!$('planner').hidden)drawPlanner();
  // AI screens keep their typed text and answers
  if(!$('tools').hidden&&!['coach','practice','docs'].includes(tool))drawTool();
  drawNotes();
}

/* ---------- My courses tabs ---------- */
let courseTab='all';
const courseState=n=>{const a=inCourse(n);return a.every(l=>l.done)?'done':a.some(l=>l.done||l.pos>0)?'progress':'new'};
const tabRow=el('div',{className:'row'});
$('enrolled').before(tabRow);
function drawCourses(){
  const names=mine();
  const sorted=pref('coursesort','name')==='recent'?[...names].sort((a,b)=>Math.max(0,...inCourse(b).map(l=>l.u||0))-Math.max(0,...inCourse(a).map(l=>l.u||0))):names;
  tabRow.hidden=!names.length;
  tabRow.replaceChildren(...[['all','All'],['progress','In progress'],['new','Not started'],['done','Completed']].map(([k,t])=>button(t,()=>{courseTab=k;drawCourses()},'small'+(k===courseTab?' main':''))),
    select([['name','Sort: name'],['recent','Sort: recently studied']],pref('coursesort','name'),e=>{keep('coursesort',e.target.value);drawCourses()}));
  if(!names.length)return;
  const shown=sorted.filter(n=>courseTab==='all'||courseState(n)===courseTab);
  $('enrolled').replaceChildren(...(shown.length?shown.map(tile):[note('No courses here.')]));
}

/* ---------- lecture list: search, progress, length ---------- */
let durations={};try{durations=JSON.parse(localStorage.getItem('studyroom_dur'))||{}}catch(e){}
const saveDur=()=>keep('studyroom_dur',JSON.stringify(durations));
const find=input({type:'search',placeholder:'Search lectures'}),total=note(''),finish=input({type:'number',min:1,max:365,placeholder:'Finish in how many days?'}),plan=note('');
const listTools=el('div',{id:'listtools'},find,total,finish,plan);
$('list').before(listTools);
const filterList=()=>{const q=find.value.toLowerCase();for(const li of $('list').children)li.hidden=!li.textContent.toLowerCase().includes(q)};
find.oninput=filterList;
const bits=v=>{let n=0;for(let i=0;i<20;i++)n+=v>>i&1;return n};
let asked_='',askedCourse='';
function courseTime(){
  const all=course?inCourse(course):[];
  const known=all.filter(l=>durations[l.id]),sum=known.reduce((a,l)=>a+durations[l.id],0),left=known.filter(l=>!l.done).reduce((a,l)=>a+durations[l.id],0);
  total.textContent=!all.length?'':!known.length?'Course length appears as you play lectures.':`Length ${fmt(sum)}, left ${fmt(left)}`+(known.length<all.length?` (known for ${known.length} of ${all.length} lectures)`:'');
  const n=Number(finish.value);
  plan.textContent=n>0&&left?`About ${fmt(Math.ceil(left/n/(Number($('speed').value)||1)))} a day at ${$('speed').value}x speed.`:'';
}
finish.oninput=courseTime;
function askDurations(){
  if(!data.name||!course||askedCourse===course)return;
  askedCourse=course;
  const ids=inCourse(course).map(l=>l.id).filter(i=>!durations[i]);
  if(!ids.length)return;
  (async()=>{for(let i=0;i<ids.length&&i<300;i+=50){const j=await post('/api/tools',{action:'durations',ids:ids.slice(i,i+50)});if(!j.on)return;Object.assign(durations,j.durations)}saveDur();courseTime()})().catch(()=>{});
}
let listCourse=null;
function drawList(){
  if(listCourse!==course){listCourse=course;find.value='';finish.value=''}
  listTools.hidden=!course;
  const all=course?inCourse(course):[];
  [...$('list').children].forEach((li,i)=>{
    const l=all[i];if(!l)return;
    li.querySelector('.t').append(el('progress',{max:20,value:l.done?20:bits(l.seen||0),ariaLabel:'Watched'}));
  });
  filterList();courseTime();
  if(!$('watch').classList.contains('off'))askDurations();
}

/* ---------- player: notes, bookmarks, theater, keyboard ---------- */
let pending=null;
function openAt(video,t){
  const l=data.lectures.find(v=>v.id===video&&!v.deleted);
  if(!l){alert('That lecture is no longer in your courses.');return}
  course=l.subject||'General';
  if(current&&current.id===video&&ready){show('watch');render();player.seekTo(t,true);player.playVideo();return}
  pending={id:video,t};l.pos=t;const done=l.done;l.done=false;play(l);l.done=done;save();
}
const noteText=area({rows:2,placeholder:'Note for this moment...',maxLength:1000}),noteList=el('div'),noteSay=note('');
const here=()=>ready&&current&&player.getVideoData?.().video_id===current.id?Math.floor(player.getCurrentTime()):null;
function addMoment(kind){
  const t=here();
  if(t===null){noteSay.textContent='Play a lecture first.';return}
  const text=noteText.value.trim();
  if(kind==='note'&&!text){noteSay.textContent='Write the note first.';return}
  noteSay.textContent='';noteText.value='';
  put(kind,{video:current.id,title:current.title,t,text});
}
const notesBox=section('Notes and bookmarks',noteText,el('div',{className:'row'},button('Save note',()=>addMoment('note'),'main'),button('🔖 Bookmark',()=>addMoment('mark'))),noteSay,noteList);
notesBox.id='notesbox';
$('list').closest('section').before(notesBox);
function drawNotes(){
  const all=current?[...items('note'),...items('mark')].filter(n=>n.body.video===current.id).sort((a,b)=>a.body.t-b.body.t):[];
  noteList.replaceChildren(list(all.map(n=>lineItem((n.kind==='mark'?'🔖 ':'')+(n.body.text||'Bookmark'),clock(n.body.t),null,
    button('▶',()=>openAt(n.body.video,n.body.t)),removeBtn(n.id,'note'))),current?'No notes for this lecture.':'Play a lecture to add notes.'));
}
const theater=()=>document.body.classList.toggle('theater');
const fullscreen=()=>{if(document.fullscreenElement)document.exitFullscreen();else $('frame').requestFullscreen?.().catch(()=>{})};
// full screen starts unzoomed and turns sideways where the phone allows it
document.addEventListener('fullscreenchange',()=>{
  if(document.fullscreenElement){document.querySelector('[data-zoom="1"]').click();screen.orientation?.lock?.('landscape').catch(()=>{})}
  else{try{screen.orientation?.unlock?.()}catch(e){}$('frame').scrollTo(0,0)}
});
$('speed').closest('.zoombar').append(button('Theater',theater));
const iconButton=(label,path)=>{const b=button('',fullscreen,'fsbtn');b.setAttribute('aria-label',label);b.title=label;b.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;return b};
const exitFull=iconButton('Small screen','M4 14h6v6M10 14l-7 7M20 10h-6V4M14 10l7-7');exitFull.id='exitfull';$('frame').append(exitFull);
if(document.fullscreenEnabled){const open=iconButton('Full screen','M15 3h6v6M21 3l-7 7M9 21H3v-6M3 21l7-7');open.id='fsopen';$('zoomrow').append(open)}
addEventListener('keydown',e=>{
  if($('watch').classList.contains('off')||e.ctrlKey||e.metaKey||e.altKey||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(k===' '&&/BUTTON|SUMMARY/.test(e.target.tagName))return;
  if(k==='t'){e.preventDefault();theater();return}
  if(k==='f'){e.preventDefault();fullscreen();return}
  if(!ready||!current)return;
  const act={' ':()=>player.getPlayerState()===1?player.pauseVideo():player.playVideo(),k:()=>act[' '](),j:()=>seek(-10),l:()=>seek(10),
    arrowleft:()=>seek(-5),arrowright:()=>seek(5),arrowup:()=>player.setVolume(Math.min(100,player.getVolume()+10)),arrowdown:()=>player.setVolume(Math.max(0,player.getVolume()-10)),
    m:()=>player.isMuted()?player.unMute():player.mute(),n:()=>e.shiftKey&&step(1),p:()=>e.shiftKey&&step(-1)}[k];
  if(act){e.preventDefault();act()}
});
// learn each lecture's length while it plays
setInterval(()=>{
  if(!ready||!current||player.getVideoData?.().video_id!==current.id)return;
  const d=Math.round(player.getDuration()||0);
  if(pending&&pending.id===current.id&&player.getPlayerState()===1){if(Math.abs(player.getCurrentTime()-pending.t)>5)player.seekTo(pending.t,true);pending=null}
  if(d>0&&durations[current.id]!==d){durations[current.id]=d;saveDur();courseTime()}
},2000);

/* ---------- Ask AI: own key and voice ---------- */
const serverAsk=$('ask').onsubmit,aiNote=note('');
$('chat').before(aiNote);
const drawAiNote=()=>aiNote.textContent=gem().key?'Using your own Gemini key, so app question limits do not apply.':'Using the app\'s AI. You can add your own Gemini key in Profile → Settings.';
$('ask').onsubmit=async e=>{
  if(!gem().key)return serverAsk(e);
  e.preventDefault();
  const text=$('question').value.trim(),send=$('ask').querySelector('button.main');
  if(!text||send.disabled)return;
  send.disabled=true;$('aimsg').textContent='Thinking...';
  const mine_=bubble(text,true);
  try{
    const answer=await gemini([...talk.slice(-6),{role:'user',text}].map(m=>({role:m.role,parts:[{text:m.text}]})));
    talk.push({role:'user',text},{role:'model',text:answer});
    bubble(answer);$('question').value='';$('aimsg').textContent='';
  }catch(x){mine_.remove();$('aimsg').textContent=x.message||'Could not reach the AI.'}
  send.disabled=false;
};
const Listen=window.SpeechRecognition||window.webkitSpeechRecognition;
const voice=el('div',{className:'row'});
if(Listen){
  const lang=el('select',{ariaLabel:'Voice language'},el('option',{value:'en-IN',textContent:'English'}),el('option',{value:'hi-IN',textContent:'हिन्दी'}));
  let rec=null;
  const mic=button('🎤 Speak',()=>{
    if(rec){rec.stop();return}
    rec=new Listen();rec.lang=lang.value;
    rec.onresult=ev=>{$('question').value=($('question').value+' '+ev.results[0][0].transcript).trim().slice(0,2000)};
    rec.onerror=ev=>{$('aimsg').textContent=ev.error==='not-allowed'?'Allow the microphone to speak your question.':'Could not hear you.'};
    rec.onend=()=>{rec=null;mic.textContent='🎤 Speak'};
    rec.start();mic.textContent='■ Stop';
  });
  voice.append(mic,lang);
}else voice.append(note('Voice typing is not supported in this browser.'));
if(window.speechSynthesis){
  const read=check(pref('readaloud','')==='1',()=>{keep('readaloud',read.checked?'1':'0');if(!read.checked)speechSynthesis.cancel()},'Read answers aloud');
  read.style.width='auto';
  voice.append(el('label',{className:'mute'},read,' Read answers aloud'));
  new MutationObserver(changes=>{
    for(const c of changes)for(const node of c.addedNodes)if(read.checked&&!node.classList.contains('me')){
      speechSynthesis.cancel();
      const say=new SpeechSynthesisUtterance(node.textContent.slice(0,3000));say.lang=/[\u0900-\u097f]/.test(node.textContent)?'hi-IN':'en-IN';speechSynthesis.speak(say);
    }
  }).observe($('chat'),{childList:true});
}
$('ask').before(voice);

/* ---------- reminders (while the app is open) ---------- */
function remind(text){
  if(window.Notification?.permission==='granted'){
    navigator.serviceWorker?.ready.then(r=>r.showNotification('Study Room',{body:text,icon:'icon-192.png'})).catch(()=>{try{new Notification(text)}catch(e){}});
  }
  examNotice.textContent='⏰ '+text;examNotice.hidden=false;
}
const examNotice=el('div',{className:'notice',hidden:true,onclick:()=>examNotice.hidden=true});
document.querySelector('main').prepend(examNotice);
function reminders(){
  if(pref('remind','')!=='1')return;
  const now=new Date(),hm=String(now.getHours()).padStart(2,'0')+':'+String(now.getMinutes()).padStart(2,'0'),today=isoDay();
  let sent_={};try{sent_=JSON.parse(localStorage.getItem('studyroom_fired'))||{}}catch(e){}
  if(sent_.day!==today)sent_={day:today};
  const fire=(id,text)=>{if(!sent_[id]){sent_[id]=1;keep('studyroom_fired',JSON.stringify(sent_));remind(text)}};
  for(const t of items('task'))if(!t.body.done&&t.body.date===today&&t.body.time&&t.body.time<=hm)fire(t.id+t.body.time,'Task: '+t.body.title);
  const at=pref('remindat','');
  if(at&&at<=hm)fire('daily'+at,'Time to study!');
}
setInterval(reminders,30000);

/* ---------- settings in categories, backup ---------- */
const applyLook=()=>{
  let t;try{t=localStorage.getItem('theme')}catch(e){}
  theme(t||(window.matchMedia&&matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));
  document.body.classList.toggle('calm',pref('calm','')==='1');
};
const settingsKids=el('div');
function buildSettings(){
  const box=$('settingsbox'),group=(title,...kids)=>el('details',{},el('summary',{textContent:title}),...kids);
  const toggle=(label,key,after)=>{const c=check(pref(key,'')==='1',async()=>{keep(key,c.checked?'1':'0');await after?.(c)},label);c.style.width='auto';return el('label',{className:'mute',style:'display:block'},c,' '+label)};
  const aiBox=el('div'),drawKey=()=>{aiBox.replaceChildren(keyForm(drawAiNote))};
  const remindSay=note('Reminders show only while Study Room is open.');
  const lookSel=()=>{let t='';try{t=localStorage.getItem('theme')||''}catch(e){}return select([['','Theme: follow phone'],['light','Theme: light'],['dark','Theme: dark']],t,e=>{try{if(e.target.value)localStorage.setItem('theme',e.target.value);else localStorage.removeItem('theme')}catch(x){}applyLook()})};
  const goal=select([...$('goal').options].map(o=>[o.value,'Daily goal: '+o.textContent]),pref('goal','60'),e=>{keep('goal',e.target.value);$('goal').value=e.target.value;stats()});
  const speed=select([...$('speed').options].map(o=>[o.value,'Default speed: '+o.value+'x']),pref('speed','1'),e=>{$('speed').value=e.target.value;$('speed').onchange()});
  const restoreSay=note('Backup has planner, habits, syllabus, notes and attendance. It does not include study time or your Gemini key.');
  const file=input({type:'file',accept:'application/json,.json',hidden:true,onchange:async()=>{
    const f=file.files[0];file.value='';if(!f)return;
    try{
      if(f.size>5e6)throw 0;
      const j=JSON.parse(await f.text());if(j.app!=='studyroom'||!Array.isArray(j.items))throw 0;
      const box_=readBox();let n=0;
      for(const i of j.items.slice(0,2000)){
        if(!/^[\w-]{1,40}$/.test(i?.id)||!['task','habit','goal','exam','topic','note','mark','ainote','att'].includes(i.kind)||!validBody(i.kind,i.body))continue;
        box_[i.id]={id:i.id,kind:i.kind,body:i.body,u:Date.now(),dirty:true};n++;
      }
      writeBox(box_);later();redraw();restoreSay.textContent=`Restored ${n} items.`;
    }catch(e){restoreSay.textContent='That is not a Study Room backup file.'}
  }});
  box.append(
    group('Account',$('photobox'),$('renameform')),
    group('Study preferences',goal,speed,note('Exam targets are in Planner → Goals & exams.'),button('Open exam targets',()=>{planTab='goals';show('planner')})),
    group('Notifications',toggle('Remind me about timed tasks','remind',async c=>{
      if(c.checked&&window.Notification&&Notification.permission==='default')await Notification.requestPermission();
      remindSay.textContent=c.checked&&window.Notification?.permission!=='granted'?'Phone notifications are not allowed, so reminders show inside the app.':'Reminders show only while Study Room is open.';
    }),el('label',{className:'mute'},'Daily study reminder at',input({type:'time',value:pref('remindat',''),onchange:e=>keep('remindat',e.target.value)})),remindSay),
    group('Appearance',lookSel(),toggle('Reduce motion','calm',applyLook)),
    group('Privacy & security',$('secdetails'),$('secmsg'),$('change')),
    group('AI configuration',aiBox),
    group('Data & backup',el('p',{},$('export')),el('p',{},button('Download backup',()=>download(new Blob([JSON.stringify({app:'studyroom',version:1,items:Object.values(readBox()).filter(i=>!i.del).map(({id,kind,body})=>({id,kind,body}))})],{type:'application/json'}),'study-room-backup.json')),' ',button('Restore backup',()=>file.click())),file,restoreSay,
      el('p',{},button('Reset preferences',()=>{if(!confirm('Reset theme, goal, speed and reminder settings? Your study data stays.'))return;for(const k of ['theme','goal','speed','auto','remind','remindat','calm','readaloud','coursesort'])try{localStorage.removeItem(k)}catch(e){}location.reload()}))));
  box.querySelector(':scope>h3')?.remove();box.querySelector(':scope>p:empty')?.remove();
  $('gosecurity').addEventListener('click',()=>{$('secdetails').parentElement.open=true;$('secdetails').scrollIntoView({behavior:'smooth'})});
  $('goal').addEventListener('change',()=>goal.value=$('goal').value);
  drawKey();
}
// only accept shapes the screens can draw
function validBody(kind,b){
  if(!b||typeof b!=='object'||JSON.stringify(b).length>12000)return false;
  const s=v=>typeof v==='string',d=v=>s(v)&&/^\d{4}-\d\d-\d\d$/.test(v),n=v=>Number.isFinite(v)&&v>=0;
  return {task:()=>s(b.title)&&d(b.date),habit:()=>s(b.name)&&b.days&&typeof b.days==='object',goal:()=>s(b.title)&&d(b.date),exam:()=>s(b.title)&&d(b.date),
    topic:()=>s(b.subject)&&s(b.title),note:()=>s(b.video)&&n(b.t),mark:()=>s(b.video)&&n(b.t),ainote:()=>s(b.title)&&s(b.text),att:()=>s(b.name)&&n(b.present)&&n(b.total)&&n(b.target)}[kind]();
}
buildSettings();

/* ---------- admin: NEET data ---------- */
const neetText=area({rows:4,placeholder:'marks,rank  (one per line)\n700,2000\n650,20000',maxLength:5000});
document.querySelector('[data-panel=app]').prepend(section('NEET rank data',note('Paste marks,rank pairs from a past official result. Users get an estimate from this.'),neetText,
  button('Save NEET data',async()=>{await admin({action:'neetTable',value:neetText.value});neet=null},'main')));
document.querySelector('[data-group=app]').addEventListener('click',()=>{if(!neetText.value)post('/api/tools',{action:'rankTable'}).then(j=>neetText.value=j.table).catch(()=>{})});

/* ---------- hook into the main app ---------- */
const baseRender=render,basePlay=play,baseShow=show;
let drawnFor=null;
render=function(){
  baseRender();drawCourses();drawList();
  if(drawnFor!==data.name){drawnFor=data.name;drawExam();drawNotes();drawAiNote();syncItems()}
};
play=function(l){basePlay(l);drawNotes()};
show=function(tab){
  if(tab!=='watch')document.body.classList.remove('theater');
  baseShow(tab);
  if(tab==='planner'){planDate=planTab==='today'?isoDay():planDate;drawPlanner()}
  if(tab==='ai')drawAiNote();
  if(tab==='watch')setTimeout(askDurations);
};
document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>show(b.dataset.tab));
window.onSignOut=name=>{try{
  localStorage.removeItem('studyroom_gemini_'+name);
  // items not yet uploaded stay on the device until the next sign-in
  if(!Object.values(readBox('studyroom_items_'+name)).some(i=>i.dirty))localStorage.removeItem('studyroom_items_'+name);
}catch(e){}};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncItems()});
setInterval(syncItems,60000);
applyLook();render();
