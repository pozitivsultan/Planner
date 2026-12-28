import {act} from '../core.js';
import {state,activeSemester,semSubjects,commit,subjectName} from '../store.js';
import {activeTasks,upcomingExams} from '../calc.js';
import {downloadBlob} from '../backup.js';
import {uid,isoDate,slotOfStart,validISO,validTime,addDays} from '../util.js';
import {toast,confirmDialog} from '../ui.js';

const clean=s=>String(s||'').replace(/([\\,;])/g,'\\$1').replace(/\r?\n/g,'\\n');
const stamp=(d,t)=>d.replaceAll('-','')+(t?'T'+t.replace(':','')+'00':'');
act['ics-out']=()=>{
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Dan Heng//Planner//RU'];
 function add(id,date,title,start,end,room){
  const key=start?'':';VALUE=DATE';
  lines.push('BEGIN:VEVENT','UID:'+id+'@planner','DTSTAMP:'+new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z','DTSTART'+key+':'+stamp(date,start),'DTEND'+key+':'+stamp(start?date:addDays(date,1),end),'SUMMARY:'+clean(title),'LOCATION:'+clean(room),'END:VEVENT');
 }
 for(const e of state.events)if(e.semesterId===activeSemester().id&&e.status!=='cancelled')add(e.id,e.date,subjectName(e.subjectId),e.start,e.end,e.room);
 for(const t of activeTasks())if(!t.completed&&t.dueDate)add(t.id,t.dueDate,t.title);
 for(const [i,e] of upcomingExams('0000-01-01').entries())add(e.key+'-'+i,e.date,e.title);
 lines.push('END:VCALENDAR','');
 downloadBlob(new Blob([lines.map(l=>l.match(/.{1,24}/gu)?.join('\r\n ')||'').join('\r\n')],{type:'text/calendar'}),'Planner.ics');
};
function parse(v){
 const m=v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(?:\d\d)?(Z?)$/);
 if(!m)return null;
 const d=m[1]+'-'+m[2]+'-'+m[3],t=m[4]+':'+m[5];
 if(!validISO(d)||!validTime(t))return null;
 const local=new Date(d+'T'+t+m[6]);
 return [isoDate(local),local.toTimeString().slice(0,5)];
}
act['ics-in']=async el=>{
 const file=el.files[0];if(!file)return;
 const blocks=(await file.text()).replace(/\r?\n[ \t]/g,'').split('BEGIN:VEVENT').slice(1);
 el.value='';
 const sem=activeSemester(),subs=semSubjects(),ops=[],events=state.events.slice();
 let count=0;
 for(const block of blocks){
  const lines=block.split('END:VEVENT')[0].split(/\r?\n/);
  const field=k=>(lines.find(x=>x.startsWith(k+':')||x.startsWith(k+';'))||'').split(':').slice(1).join(':').replace(/\\([,;\\])/g,'$1');
  const a=parse(field('DTSTART')),b=parse(field('DTEND')),name=field('SUMMARY').trim();
  if(!a||!b||!name||field('RRULE')||a[0]!==b[0]||a[1]>=b[1]||field('STATUS')==='CANCELLED'||lines.some(l=>l.includes('TZID=')&&!l.includes('TZID='+Intl.DateTimeFormat().resolvedOptions().timeZone+':')))continue;
  let sub=subs.find(s=>s.name===name);
  if(!sub){sub={id:uid(),semesterId:sem.id,name,color:'#377c7a'};subs.push(sub);ops.push(['put','subjects',sub]);}
  if(events.some(e=>e.subjectId===sub.id&&e.date===a[0]&&e.start===a[1]))continue;
  const e={id:uid(),semesterId:sem.id,subjectId:sub.id,date:a[0],start:a[1],end:b[1],slot:slotOfStart(a[1]),room:field('LOCATION'),kind:'',status:'scheduled',source:'manual'};
  ops.push(['put','events',e]);events.push(e);count++;
 }
 if(!count)return toast('Нет новых разовых занятий. Проверьте даты, повторы и часовой пояс.');
 if(await confirmDialog(`Добавить занятий: ${count}. Пропущено: ${blocks.length-count}. Названия станут дисциплинами.`,{okText:'Добавить'}))await commit(ops);
};
