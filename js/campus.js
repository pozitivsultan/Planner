import {routes,act,href} from './core.js';
import {state,activeSemester,by,semSubjects,subjectName,subjectAverage,fmtAvg,journalStats,put,commit,removeFileOps} from './store.js';
import {todayISO,fmtDate,esc,uid,diffDays} from './util.js';
import {sheet,fld,inp,selectHtml,confirmDialog,emptyState,icon,fileLinks} from './ui.js';
import {activeTasks,upcomingExams} from './calc.js';
import {badges} from './rewards.js';

const categories={lab:'Лабораторная',practice:'Практика',project:'НИР',paper:'Публикация',conference:'Конференция',certificate:'Сертификат'};
const types={diagnostic:'Диагностика',credit:'Зачёт',makeup:'Отработка'};
const labels={debts:'Долги',progress:'Допуск',lab:'Практика',research:'Наука',awards:'Достижения'};
const overdue=t=>t.dueDate&&t.dueDate<todayISO();
const debtList=()=>activeTasks().filter(t=>!t.completed&&(t.makeup||overdue(t))).sort((a,b)=>(a.dueDate||'9999').localeCompare(b.dueDate||'9999'));
const records=()=>state.materials.filter(m=>m.campus&&m.semesterId===activeSemester()?.id);
const meter=(v,n)=>'<progress class="bar" max="'+(n||1)+'" value="'+v+'"></progress>';
export function campusLink(){
 const exam=upcomingExams()[0];
 return `<a class="card moon-link" href="#/campus"><div class="grow"><h2>Учебный центр</h2><div class="s">Долги · Допуск · Практика · Наука</div>
 <div class="tiny-report">Открыто долгов — ${debtList().length}${exam?' · '+esc(fmtDate(exam.date))+' '+esc(exam.title):''}</div></div>${icon('next')}</a>`;
}
function debts(){
 const items=debtList(), exams=upcomingExams();
 return `<section class="card"><div class="hd"><h2>Осталось сдать · ${items.length}</h2><button class="more" data-act="makeup">+ Добавить</button></div>
 ${items.length?items.map(t=>`<div class="item"><input type="checkbox" aria-label="Закрыть долг" data-act="task-toggle" data-id="${esc(t.id)}"><button class="grow textbutton" data-act="task-edit" data-id="${esc(t.id)}"><div class="t">${esc(t.title)}</div><div class="s">${t.makeup?esc(types[t.debtType]||types.makeup):'Просрочено'} · ${esc(subjectName(t.subjectId))}${t.dueDate?' · '+esc(fmtDate(t.dueDate)):''}</div></button></div>`).join(''):emptyState('Все долги закрыты. Здесь появятся отработки и просроченные задачи.')}
 <a class="btn block" href="#/study/tasks">Все задачи и история</a></section>
 <section class="card"><h2>До экзаменов и зачётов</h2>${exams.map(e=>`<a class="item" href="${href(['study','subject',e.subjectId,'exams'])}"><div class="grow">${esc(e.title)}<div class="s">${esc(fmtDate(e.date,'wd'))}</div></div><b class="badge">${diffDays(todayISO(),e.date)?diffDays(todayISO(),e.date)+' дн.':'Сегодня'}</b></a>`).join('')||emptyState('Укажите дату в журнале или в карточке дисциплины.')}</section>`;
}
function progress(){
 return '<p class="muted small">Расчёт по вашим условиям. Официальный допуск определяет кафедра.</p>'+ (semSubjects().map(s=>{
 const t=state.topics.filter(x=>x.subjectId===s.id),n=t.filter(x=>x.status==='studied').length;
 const rows=records().filter(x=>x.subjectId===s.id&&['lab','practice'].includes(x.campus)),labs=rows.filter(x=>x.done).length;
 const debts=debtList().filter(x=>x.subjectId===s.id).length,{avg}=subjectAverage(s.id),{held}=journalStats(s);
 const missed=state.seminars.filter(x=>x.subjectId===s.id&&x.absent).length;
 const attendance=held?100*(held-missed)/held:null,r=s.criteria;
 const checks=r?[[r.grade,'Средний балл',avg,fmtAvg(avg)],[r.labs,'Работы',labs,labs],[r.att,'Посещаемость, %',attendance,held?Math.floor(attendance):'—'],[r.topics,'Темы',n,n],[r.zero,'Без долгов',debts?0:1,debts?'нет':'да']].filter(a=>a[0]>0):[];
 const passed=checks.filter(([goal,,v])=>v>=goal).length;
 return `<section class="card"><div class="hd"><h2>${esc(s.name)}</h2><button class="more" data-act="criteria" data-id="${esc(s.id)}">Условия</button></div>
 <a class="item" href="${href(['study','subject',s.id,'topics'])}"><div class="grow">Изучено тем · ${n} из ${t.length}${meter(n,t.length)}</div></a>
 <div class="s">Работы ${labs}/${rows.length} · Долги ${debts} · Балл ${fmtAvg(avg)}</div>
 ${checks.length?`<p><b>${passed===checks.length?'Все условия выполнены':'Выполнено '+passed+' из '+checks.length}</b></p>`+checks.map(([target,title,v,label])=>`<div class="item"><span class="grow">${title}</span>${label}${title==='Без долгов'?'':' / '+target} ${v>=target?'✓':'○'}</div>`).join(''):'<p class="small">Задайте условия допуска для этой дисциплины.</p>'}</section>`;
 }).join('')||emptyState('Сначала добавьте дисциплину в разделе «Учёба».'));
}
act.criteria=el=>{
 const s=by('subjects',el.dataset.id),r=s.criteria||{};
 const field=(k,title,max,step=1)=>fld(title,inp(k,r[k]||'',`type="number" min="0" max="${max}" step="${step}"`));
 sheet({title:'Условия допуска',body:`<p class="muted small">Оставьте ненужные поля пустыми. Прошедшие семинары без пропуска считаются посещёнными.</p>
 ${field('grade','Минимальный средний балл',5,.01)+field('labs','Сдано лабораторных и практик',9999)+field('att','Посещаемость, %',100)+field('topics','Изучено тем',9999)}
 <label class="check"><input type="checkbox" name="zero" ${r.zero?'checked':''}>Все долги по предмету закрыты</label>`,
 onSubmit:(f,d)=>put('subjects',{...s,criteria:{grade:+d.grade,labs:+d.labs,att:+d.att,topics:+d.topics,zero:+d.zero}})});
};
function journal(research){
 const allowed=Object.keys(categories).slice(...(research?[2]:[0,2]));
 const list=(research?state.materials:records()).filter(m=>allowed.includes(m.campus)).sort((a,b)=>a.done-b.done||b.date.localeCompare(a.date));
 return `<section class="card"><div class="hd"><h2>${research?'Наука и портфолио':'Журнал работ'}</h2><button class="more" data-act="record" data-category="${allowed[0]}">+ Добавить</button></div>
 <p class="small muted">${research?'Все семестры · НИР, публикации, конференции и сертификаты':'Лабораторные и практика текущего семестра'} · Готово ${list.filter(m=>m.done).length}/${list.length}</p>
 ${allowed.map(k=>list.some(m=>m.campus===k)?`<h3>${categories[k]}</h3>`+list.filter(m=>m.campus===k).map(m=>`<div class="item"><input type="checkbox" aria-label="Выполнено" data-onchange="recordDone" data-id="${esc(m.id)}" ${m.done?'checked':''}><div class="grow"><button class="textbutton" data-act="record" data-id="${esc(m.id)}"><div class="t">${esc(m.title)}</div><div class="s">${esc(fmtDate(m.date,'dmy'))}${m.subjectId?' · '+esc(subjectName(m.subjectId)):''}</div></button>${m.fileId?fileLinks([m.fileId]):''}</div></div>`).join(''):'').join('')||emptyState('Добавьте первую запись. К ней можно прикрепить файл.')}</section>`;
}
act.recordDone=el=>put('materials',{...by('materials',el.dataset.id),done:el.checked});
act.record=el=>{
 const m=by('materials',el.dataset.id),k=m?.campus||el.dataset.category;
 const choices=Object.entries(categories).slice(...(['lab','practice'].includes(k)?[0,2]:[2]));
 const subjects=state.subjects.filter(s=>s.semesterId===(m?.semesterId||activeSemester().id));
 sheet({title:m?'Изменить запись':'Новая запись',body:
 fld('Вид',selectHtml('category',choices,k))+fld('Название',inp('title',m?.title,'required maxlength="200"'))+
 fld('Дисциплина',selectHtml('subjectId',[['','Без дисциплины'],...subjects.map(s=>[s.id,s.name])],m?.subjectId))+
 fld('Дата',inp('date',m?.date||todayISO(),'required type="date"'))+fld(m?.fileId?'Заменить вложение':'Прикрепить файл','<input type="file" name="attachment">')+
 `<label class="check"><input type="checkbox" name="done" ${m?.done?'checked':''}>Выполнено</label>${m?'<button type="button" class="btn danger" data-del>Удалить запись</button>':''}`,
 onMount:(node,r)=>node.querySelector('[data-del]')?.addEventListener('click',async()=>{
 if(await confirmDialog('Удалить запись вместе с вложением?',{danger:true})){await commit([['del','materials',m.id],...removeFileOps(m.fileId?[m.fileId]:[])]);r.close()}
 }),onSubmit:async(f,d)=>{
 const title=d.title.trim();if(!title)throw Error('Введите название');
 const file=d.attachment[0],fileId=file?uid():m?.fileId||'',ops=[];
 if(file){
 if(m?.fileId)ops.push(...removeFileOps([m.fileId]));
 ops.push(['put','files',{id:fileId,name:file.name,size:file.size,type:file.type}],['put','blobs',{id:fileId,blob:file}]);
 }
 ops.push(['put','materials',{...m,id:m?.id||uid(),semesterId:m?.semesterId||activeSemester().id,kind:fileId?'file':'campus',title,subjectId:d.subjectId,campus:d.category,date:d.date,done:d.done,fileId}]);
 await commit(ops);
 }});
};
routes.campus=parts=>{
 const key=Object.hasOwn(labels,parts[1])?parts[1]:'debts';
 const links=Object.entries(labels).map(([v,n])=>`<a class="btn sm ${key===v?'primary':''}" href="#/campus/${v}">${n}</a>`).join('');
 return {title:'Учебный центр',tab:'study',back:'#/study',html:activeSemester()?'<nav class="mini-nav">'+links+'</nav>'+({debts,progress,lab:()=>journal(false),research:()=>journal(true),awards:badges}[key]()) : emptyState('Сначала создайте семестр.')};
};
