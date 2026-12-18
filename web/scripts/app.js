(function(){
"use strict";

/* ── 8-Semester Course Catalog ── */
var SEMESTERS={
L1T1:{label:"L-1 T-1",title:"Level 1, Term I",totalCredits:19.5,courses:[
{code:"EEE 101",name:"Electrical Circuit I",theory:true},
{code:"EEE 102",name:"Electrical Circuits I Laboratory",theory:false},
{code:"CSE 109",name:"Computer Programming",theory:true},
{code:"CSE 110",name:"Computer Programming Sessional",theory:false},
{code:"CE 106",name:"Engineering Drawing",theory:false},
{code:"PHY 121",name:"Waves and Oscillations, Optics and Thermal Physics",theory:true},
{code:"MATH 157",name:"Calculus I",theory:true},
{code:"MATH 159",name:"Calculus II",theory:true}
]},
L1T2:{label:"L-1 T-2",title:"Level 1, Term II",totalCredits:19.5,courses:[
{code:"EEE 105",name:"Electrical Circuits II",theory:true},
{code:"EEE 106",name:"Electrical Circuits II Laboratory",theory:false},
{code:"PHY 165",name:"Electricity and Magnetism, Modern Physics and Mechanics",theory:true},
{code:"PHY 102",name:"Physics Sessional",theory:false},
{code:"CHEM 101",name:"Chemistry",theory:true},
{code:"CHEM 114",name:"Inorganic Quantitative Analysis Sessional",theory:false},
{code:"MATH 257",name:"Ordinary and Partial Differential Equations",theory:true},
{code:"HUM 127/277/137",name:"Sociology / Fundamental of Economics / Professional Ethics",theory:true}
]},
L2T1:{label:"L-2 T-1",title:"Level 2, Term I",totalCredits:19.5,courses:[
{code:"EEE 201",name:"Electronic Circuits I",theory:true},
{code:"EEE 202",name:"Electronic Circuits I Laboratory",theory:false},
{code:"EEE 203",name:"Energy Conversion I",theory:true},
{code:"EEE 211",name:"Continuous Signals and Linear Systems",theory:true},
{code:"EEE 212",name:"Numerical Technique Laboratory",theory:false},
{code:"MATH 259",name:"Linear Algebra",theory:true},
{code:"HUM 135",name:"English",theory:true},
{code:"HUM 272",name:"Developing English Skills Laboratory",theory:false}
]},
L2T2:{label:"L-2 T-2",title:"Level 2, Term II",totalCredits:19.5,courses:[
{code:"EEE 205",name:"Energy Conversion II",theory:true},
{code:"EEE 206",name:"Energy Conversion II Laboratory",theory:false},
{code:"EEE 207",name:"Electronic Circuits II",theory:true},
{code:"EEE 208",name:"Electronic Circuits II Laboratory",theory:false},
{code:"EEE 209",name:"Engineering Electromagnetics",theory:true},
{code:"ME 267",name:"Mechanical Engineering Fundamentals",theory:true},
{code:"ME 268",name:"Mechanical Engineering Fundamentals Laboratory",theory:false},
{code:"MATH 357",name:"Probability and Statistics",theory:true}
]},
L3T1:{label:"L-3 T-1",title:"Level 3, Term I",totalCredits:19.5,courses:[
{code:"EEE 305",name:"Power System I",theory:true},
{code:"EEE 306",name:"Power System I Laboratory",theory:false},
{code:"EEE 307",name:"Electrical Properties of Materials",theory:true},
{code:"EEE 309",name:"Communication System I",theory:true},
{code:"EEE 310",name:"Communication System I Laboratory",theory:false},
{code:"EEE 311",name:"Digital Signal Processing I",theory:true},
{code:"EEE 312",name:"Digital Signal Processing I Laboratory",theory:false},
{code:"HUM 279",name:"Financial and Managerial Accounting",theory:true}
]},
L3T2:{label:"L-3 T-2",title:"Level 3, Term II",totalCredits:19.5,courses:[
{code:"EEE 303",name:"Digital Electronics",theory:true},
{code:"EEE 304",name:"Digital Electronics Laboratory",theory:false},
{code:"EEE 313",name:"Solid State Devices",theory:true},
{code:"EEE 315",name:"Power Electronics",theory:true},
{code:"EEE 316",name:"Power Electronics Laboratory",theory:false},
{code:"EEE 317",name:"Control System I",theory:true},
{code:"EEE 318",name:"Control System I Laboratory",theory:false},
{code:"IPE 493",name:"Industrial Management",theory:true}
]},
L4T1:{label:"L-4 T-1",title:"Level 4, Term I",totalCredits:21.0,courses:[
{code:"EEE 400",name:"Thesis",theory:false},
{code:"EEE 415",name:"Microprocessors and Embedded Systems",theory:true},
{code:"EEE 416",name:"Microprocessors and Embedded Systems Laboratory",theory:false},
{code:"EEE 439",name:"Communication Systems II",theory:true},
{code:"Elective I",name:"Elective I (EEE XXX)",theory:true},
{code:"Elective II",name:"Elective II (EEE XXX)",theory:true},
{code:"Elective II Lab",name:"Elective II Laboratory (EEE XXX)",theory:false},
{code:"Elective III",name:"Elective III (EEE XXX)",theory:true}
]},
L4T2:{label:"L-4 T-2",title:"Level 4, Term II",totalCredits:19.5,courses:[
{code:"EEE 400",name:"Thesis",theory:false},
{code:"EEE 414",name:"Electrical Service Design",theory:false},
{code:"Elective IV",name:"Elective IV (EEE XXX)",theory:true},
{code:"Elective IV Lab",name:"Elective IV Laboratory (EEE XXX)",theory:false},
{code:"Elective V",name:"Elective V (EEE XXX)",theory:true},
{code:"Elective VI",name:"Elective VI (EEE XXX)",theory:true},
{code:"Elective VI Lab",name:"Elective VI Laboratory (EEE XXX)",theory:false},
{code:"Elective VII",name:"Elective VII (EEE XXX)",theory:true}
]}
};

var SEM_ORDER=["L1T1","L1T2","L2T1","L2T2","L3T1","L3T2","L4T1","L4T2"];

/* ── Storage Keys & Versioning ── */
var STORAGE_VERSION=1;
var DEFAULT_SEMESTER=SEM_ORDER[0];
var activeSemester=DEFAULT_SEMESTER;

function semKeys(semId){
if(semId==="L2T2"){
return{routine:"bsd_routine_v1",events:"bsd_events_v1",marks:"bsd_marks_v1",assignments:"bsd_assignments_v1"};
}
return{
routine:"bsd_routine_v1_"+semId,
events:"bsd_events_v1_"+semId,
marks:"bsd_marks_v1_"+semId,
assignments:"bsd_assignments_v1_"+semId
};
}

/* ── Safe Storage Helpers ── */
function load(key){
try{var s=BSDStore.getItem(key);return s?JSON.parse(s):[];}catch(e){return[];}
}
function save(key,data){
try{BSDStore.setItem(key,JSON.stringify(data));}catch(e){setStatus("Storage error: "+e.message);}
}

/* ── State ── */
var routine=[];
var events=[];
var marks=[];
var assignments=[];
var tools=window.PlannerTools;
var viewingWeek;
var editingOccurrence;
var renderedGradeSemester;

/* ── Utility ── */
function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,8);}

function setStatus(msg){
var el=document.getElementById("status");
if(el)el.textContent=msg;
}

function todayStr(){
var d=new Date();
var y=d.getFullYear();
var m=String(d.getMonth()+1).padStart(2,"0");
var dd=String(d.getDate()).padStart(2,"0");
return y+"-"+m+"-"+dd;
}

function plannerSnapshot(){
return {sem:activeSemester,routine:routine,events:events,marks:marks,assignments:assignments,
courses:getActiveCourses().map(function(c){return Object.assign({},c,courseSlotConfig(c));})};
}

function storeAssistantEdits(writes, backward){
var applied=[];
try{
writes.forEach(function(entry){
var value=backward?entry.before:entry.after;
if(value===null)BSDStore.removeItem(entry.key);
else BSDStore.setItem(entry.key,value);
applied.push(entry);
});
}catch(error){
applied.reverse().forEach(function(entry){
var value=backward?entry.after:entry.before;
if(value===null)BSDStore.removeItem(entry.key);
else BSDStore.setItem(entry.key,value);
});
throw new Error("The planner could not save those changes. Check available storage and try again.");
}
}

function refreshAssistantEdits(changes){
var keys=semKeys(activeSemester);
routine=load(keys.routine);
marks=load(keys.marks);
events=load(keys.events);
assignments=load(keys.assignments);
tools.adoptAssistantChanges(changes);
renderRoutine();
renderEvents(true);
renderMarks(true);
renderAssessmentTracker();
updateMarkTotals();
renderOverview();
}

function applyAssistantEdits(semester,actions){
if(semester!==activeSemester)throw new Error("The active semester changed. Return to the original semester and resend the request.");
var planner=tools.getBackup();
var result=window.PlannerActions.apply(plannerSnapshot(),planner.changes,actions,
  {tools:tools,today:todayStr(),uid:uid});
var keys=semKeys(semester);
var writes=[];
["routine","events","marks","assignments"].forEach(function(field){
var before=BSDStore.getItem(keys[field]);
var after=JSON.stringify(result.draft[field]);
if(JSON.stringify(load(keys[field]))!==after)writes.push({key:keys[field],before:before,after:after});
});
var changesUpdated=JSON.stringify(planner.changes)!==JSON.stringify(result.draft.changes);
if(changesUpdated){
var key=tools.assistantChangesStorage;
writes.push({key:key,before:BSDStore.getItem(key),after:JSON.stringify(Object.assign({},planner,{changes:result.draft.changes}))});
}
storeAssistantEdits(writes,false);
if(writes.length)refreshAssistantEdits(result.draft.changes);
return {receipt:result.receipt,undo:writes.length?function(){
if(activeSemester!==semester)throw new Error("Switch back to the semester where the change was made.");
if(writes.some(function(entry){return BSDStore.getItem(entry.key)!==entry.after;})){
throw new Error("Those records changed again. Review them in Routine or Assessments.");
}
storeAssistantEdits(writes,true);
refreshAssistantEdits(changesUpdated?planner.changes:tools.getBackup().changes);
}:null};
}

function parseTimeToMin(t){
if(!t)return -1;
var p=t.split(":");
if(p.length!==2)return -1;
var h=parseInt(p[0],10),m=parseInt(p[1],10);
if(isNaN(h)||isNaN(m)||h<0||h>23||m<0||m>59)return -1;
return h*60+m;
}

function validateDateStr(s){
if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
var parts=s.split("-");
var y=parseInt(parts[0],10),m=parseInt(parts[1],10),d=parseInt(parts[2],10);
if(m<1||m>12||d<1||d>31)return false;
var dt=new Date(y,m-1,d);
return dt.getFullYear()===y&&dt.getMonth()===m-1&&dt.getDate()===d;
}

function dateCompare(a,b){
if(a<b)return -1;if(a>b)return 1;return 0;
}

function el(tag,attrs,children){
var e=document.createElement(tag);
if(attrs)Object.keys(attrs).forEach(function(k){
if(k==="textContent")e.textContent=attrs[k];
else if(k==="className")e.className=attrs[k];
else e.setAttribute(k,attrs[k]);
});
if(children)children.forEach(function(c){if(c)e.appendChild(c);});
return e;
}

/* ── Course Helpers ── */
function getActiveCourses(){
var sem=SEMESTERS[activeSemester];
return sem?sem.courses:[];
}

function courseTitle(code){
var courses=getActiveCourses();
for(var i=0;i<courses.length;i++){
if(courses[i].code===code)return courses[i].name;
}
// Fallback: search all semesters
for(var s=0;s<SEM_ORDER.length;s++){
var sem=SEMESTERS[SEM_ORDER[s]];
for(var j=0;j<sem.courses.length;j++){
if(sem.courses[j].code===code)return sem.courses[j].name;
}
}
return code;
}

function isTheoryCourse(code){
var courses=getActiveCourses();
for(var i=0;i<courses.length;i++){
if(courses[i].code===code)return courses[i].theory;
}
return true;
}

/* ── Populate Course Selects ── */
function populateCourseSelects(){
var allCourses=getActiveCourses();

// Main course selects (routine form, event form, mark form)
var mainSelects=document.querySelectorAll("select[name=course]");
mainSelects.forEach(function(sel){
while(sel.options.length>0)sel.remove(0);
allCourses.forEach(function(c){
var opt=document.createElement("option");
opt.value=c.code;
opt.textContent=c.code+" — "+c.name;
sel.appendChild(opt);
});
});
}

/* ── Populate Semester Select ── */
function populateSemesterSelect(){
var sel=document.getElementById("semester-select");
if(!sel)return;
while(sel.options.length>0)sel.remove(0);
SEM_ORDER.forEach(function(id){
var sem=SEMESTERS[id];
var opt=document.createElement("option");
opt.value=id;
opt.textContent=sem.label+" — "+sem.title;
if(id===activeSemester)opt.selected=true;
sel.appendChild(opt);
});
updateHeaderSubtitle();
if(!sel.dataset.bound){
sel.dataset.bound="1";
sel.addEventListener("change",function(){switchSemester(sel.value);});
}
}

function updateHeaderSubtitle(){
var sub=document.getElementById("header-subtitle");
if(!sub)return;
var sem=SEMESTERS[activeSemester];
if(sem){
sub.textContent="BUET EEE · "+sem.label;
}
}

/* ── Switch Semester ── */
function switchSemester(semId){
if(!SEMESTERS[semId])return;
activeSemester=semId;
try{BSDStore.setItem("bsd_active_sem_v1",semId);}catch(e){}

var keys=semKeys(semId);
routine=load(keys.routine);
events=load(keys.events);
marks=load(keys.marks);
assignments=load(keys.assignments);

populateCourseSelects();
updateHeaderSubtitle();
renderRoutine();
renderAssessmentTracker();
renderEvents(true);
renderMarks(true);
updateMarkTotals();
renderOverview();
setStatus("Switched to "+SEMESTERS[semId].label);
}

/* ── Navigation ── */
var VIEW_NAV_PARENTS={routine:"overview",practice:"academics",study:"academics",notebooks:"academics"};
function navViewFor(view){return VIEW_NAV_PARENTS[view]||view;}
function activeViewId(){
var v=document.querySelector(".view.active");
if(v&&v.id&&v.id.indexOf("view-")===0)return v.id.slice(5);
var b=document.querySelector("nav [data-view].active");
return b?b.getAttribute("data-view"):"overview";
}
function syncAcademicsSubnav(view){
var subnav=document.getElementById("academics-subnav");
if(!subnav)return;
var isAcad=view==="academics"||VIEW_NAV_PARENTS[view]==="academics";
subnav.hidden=!isAcad;
subnav.querySelectorAll("[data-academics-link]").forEach(function(btn){
btn.setAttribute("aria-pressed",btn.getAttribute("data-academics-link")===view?"true":"false");
});
}
function openView(view){
if(!view)return false;
var target=document.getElementById("view-"+view);
var navTarget=navViewFor(view);
var btns=document.querySelectorAll("[data-view]");
var match=document.querySelector('[data-view="'+navTarget+'"]');
if(!target&&!match)return false;
btns.forEach(function(b){b.classList.remove("active");b.removeAttribute("aria-current");});
if(match){match.classList.add("active");match.setAttribute("aria-current","page");}
window.scrollTo?.(0,0);
document.querySelectorAll(".view").forEach(function(v){v.classList.remove("active");});
if(target)target.classList.add("active");
syncAcademicsSubnav(view);
if(view==="overview")renderOverview();
if(view==="routine")renderRoutine();
document.dispatchEvent(new CustomEvent("planner:view",{detail:view}));
return true;
}
function initNav(){
var btns=document.querySelectorAll("[data-view]");
btns.forEach(function(btn){
btn.addEventListener("click",function(){
openView(btn.getAttribute("data-view"));
});
});
syncAcademicsSubnav(activeViewId());
}

/* ── Routine ── */
function addRoutineEntry(course,day,start,end,place,isExtra,date){
var startMin=parseTimeToMin(start);
var endMin=parseTimeToMin(end);
if(startMin<0||endMin<0){setStatus("Invalid time format. Use HH:MM.");return false;}
if(startMin>=endMin){setStatus("Start time must be before end time.");return false;}
var entry={id:uid(),course:course,day:parseInt(day,10),start:start,end:end,place:place||"",extra:!!isExtra};
if(date)entry.date=date;
routine.push(entry);
save(semKeys(activeSemester).routine,routine);
renderRoutine();
renderOverview();
setStatus(isExtra?"Extra class added.":"Routine entry added.");
return true;
}

function importRoutineEntriesBatch(items,replaceExisting){
if(!Array.isArray(items))return 0;
if(replaceExisting){
tools.discardOccurrences(activeSemester,routine.filter(function(entry){return !entry.date;}).map(function(entry){return entry.id;}));
routine=routine.filter(function(entry){return !!entry.date;});
}
var existingKeys={};
routine.filter(function(r){return !r.date;}).forEach(function(r){
existingKeys[r.course+"|"+r.day+"|"+r.start+"|"+r.end+"|"+(r.place||"")]=true;
});
var added=0;
items.forEach(function(item){
var sM=parseTimeToMin(item.start),eM=parseTimeToMin(item.end);
var d=parseInt(item.day,10);
if(!item.course||isNaN(d)||d<0||d>6||sM<0||eM<0||sM>=eM)return;
var key=item.course+"|"+d+"|"+item.start+"|"+item.end+"|"+(item.place||"");
if(existingKeys[key])return;
existingKeys[key]=true;
routine.push({id:uid(),course:item.course,day:d,start:item.start,end:item.end,place:item.place||""});
added++;
});
save(semKeys(activeSemester).routine,routine);
renderRoutine();
renderOverview();
setStatus("Added "+added+" routine entr"+(added===1?"y":"ies")+".");
return added;
}

function removeRoutineEntry(id){
var target=routine.find(function(r){return r.id===id;});
if(!target||!confirm("Permanently remove "+target.course+" from the routine?"))return;
routine=routine.filter(function(r){return r.id!==id;});
save(semKeys(activeSemester).routine,routine);
tools.discardOccurrences(activeSemester,[id]);
renderRoutine();
renderOverview();
setStatus("Class removed.");
}

function syncOccurrenceFields(){
var form=document.getElementById("routine-occurrence-form");
var operation=form.elements.operation.value;
var base=routine.find(function(entry){return entry.id===editingOccurrence.id;});
var moving=operation==="move";
var cancelling=operation==="cancel";
document.getElementById("routine-move-fields").hidden=cancelling;
document.getElementById("routine-move-fields").disabled=cancelling;
document.getElementById("routine-move-date").hidden=!moving;
form.elements.date.disabled=!moving;
if(operation==="series"&&base){
form.elements.start.value=base.start;
form.elements.end.value=base.end;
form.elements.place.value=base.place;
}
document.getElementById("routine-dialog-error").textContent="";
}

function editRoutineOccurrence(entry, operation){
editingOccurrence=entry;
var dialog=document.getElementById("routine-occurrence");
var form=document.getElementById("routine-occurrence-form");
var base=routine.find(function(item){return item.id===entry.id;});
var date=entry.originalDate;
var oneTime=!!base.date;
var series=form.elements.operation.querySelector('[value="series"]');
series.disabled=oneTime;
series.hidden=oneTime;
form.elements.operation.value=operation;
form.elements.date.value=entry.date;
form.elements.start.value=entry.start;
form.elements.end.value=entry.end;
form.elements.place.value=entry.place||"";
document.getElementById("routine-dialog-title").textContent=entry.course+" · "+tools.dateLabel(date);
document.getElementById("routine-dialog-detail").textContent=base.start+"–"+base.end+(base.place?" · "+base.place:"");
syncOccurrenceFields();
dialog.showModal();
}

function initRoutineChanges(){
var dialog=document.getElementById("routine-occurrence");
var form=document.getElementById("routine-occurrence-form");
form.elements.operation.addEventListener("change",syncOccurrenceFields);
document.getElementById("routine-dialog-close").addEventListener("click",function(){dialog.close();});
document.getElementById("routine-remove-series").addEventListener("click",function(){
var id=editingOccurrence.id;
dialog.close();
removeRoutineEntry(id);
});
document.getElementById("week-prev").addEventListener("click",function(){
viewingWeek=tools.shiftDate(viewingWeek||tools.weekStart(todayStr()),-7);
renderRoutine();
});
document.getElementById("week-next").addEventListener("click",function(){
viewingWeek=tools.shiftDate(viewingWeek||tools.weekStart(todayStr()),7);
renderRoutine();
});
document.getElementById("week-current").addEventListener("click",function(){
viewingWeek=undefined;
renderRoutine();
});
form.addEventListener("submit",function(event){
event.preventDefault();
var operation=form.elements.operation.value;
var base=routine.find(function(item){return item.id===editingOccurrence.id;});
if(!base)return;
var fields={date:form.elements.date.value,start:form.elements.start.value,
end:form.elements.end.value,place:form.elements.place.value.trim()};
if(operation!=="cancel"&&fields.start>=fields.end){
document.getElementById("routine-dialog-error").textContent="Start time must be before end time.";
return;
}
if(operation==="series"){
Object.assign(base,{start:fields.start,end:fields.end,place:fields.place});
save(semKeys(activeSemester).routine,routine);
}else{
var changes=operation==="cancel"?{cancelled:true}:fields;
if(!tools.saveOccurrence(activeSemester,base.id,editingOccurrence.originalDate,changes))return;
}
dialog.close();
document.dispatchEvent(new Event("planner:routine-changed"));
setStatus(operation==="cancel"?"Class occurrence cancelled.":"Timetable updated.");
});
document.addEventListener("planner:routine-changed",function(){
renderRoutine();
renderOverview();
});
}

function detectOverlaps(entries){
entries=entries||routine;
var overlaps={};
for(var i=0;i<entries.length;i++){
for(var j=i+1;j<entries.length;j++){
var a=entries[i],b=entries[j];
if(a.day!==b.day)continue;
var as=parseTimeToMin(a.start),ae=parseTimeToMin(a.end);
var bs=parseTimeToMin(b.start),be=parseTimeToMin(b.end);
if(as<be&&bs<ae){overlaps[a.id]=true;overlaps[b.id]=true;}
}
}
return overlaps;
}

/* ── Render Routine Grid (Weekly Timetable) ── */
function renderRoutineGrid(){
var gridContainer=document.getElementById("routine-grid");
if(!gridContainer)return;
gridContainer.textContent="";

var start=viewingWeek||tools.weekStart(todayStr());
var end=tools.shiftDate(start,6);
var days=Array.from({length:7},function(_,i){return tools.shiftDate(start,i);});
var entries=days.flatMap(function(date){return tools.occurrenceList(routine,activeSemester,date);});
document.getElementById("routine-week").textContent=tools.dateLabel(start)+" – "+tools.dateLabel(end);
tools.renderChanges(plannerSnapshot(),start);
if(!entries.length){
gridContainer.appendChild(el("p",{className:"empty-msg",textContent:"No classes scheduled for this week."}));
return;
}

// Determine hour range
var minStartMin=Infinity,maxEndMin=-Infinity;
entries.forEach(function(r){
var s=parseTimeToMin(r.start),e=parseTimeToMin(r.end);
if(s<minStartMin)minStartMin=s;
if(e>maxEndMin)maxEndMin=e;
});
var minHour=Math.min(8,Math.floor(minStartMin/60));
var maxHour=Math.max(17,Math.ceil(maxEndMin/60));

var overlaps=detectOverlaps(entries);

// Build table
var table=document.createElement("table");
table.className="timetable-grid";

// Header row
var thead=document.createElement("thead");
var headerRow=document.createElement("tr");
headerRow.appendChild(el("th",{textContent:"Day"}));
for(var h=minHour;h<maxHour;h++){
var label=String(h).padStart(2,"0")+":00";
headerRow.appendChild(el("th",{textContent:label}));
}
thead.appendChild(headerRow);
table.appendChild(thead);

// Body
var tbody=document.createElement("tbody");
days.forEach(function(date){
var row=document.createElement("tr");
row.appendChild(el("td",{className:"tt-day-label",textContent:tools.dateLabel(date)}));

var dayEntries=entries.filter(function(r){return r.date===date;})
.sort(function(a,b){return parseTimeToMin(a.start)-parseTimeToMin(b.start);});

// Place cells strictly in hour order from minHour to maxHour
var hourCovered={};
for(var h=minHour;h<maxHour;h++){
if(hourCovered[h])continue;
var startingAtH=dayEntries.filter(function(r){
var sh=Math.floor(parseTimeToMin(r.start)/60);
return sh===h||(h===minHour&&sh<minHour);
});
if(startingAtH.length===0){
row.appendChild(el("td",{className:"tt-empty"}));
continue;
}
var maxSpan=1;
var cellEntries=[];
for(var hour=h;hour<h+maxSpan;hour++){
dayEntries.filter(function(entry){return Math.floor(parseTimeToMin(entry.start)/60)===hour;}).forEach(function(entry){
cellEntries.push(entry);
maxSpan=Math.min(maxHour-h,Math.max(maxSpan,Math.ceil(parseTimeToMin(entry.end)/60)-h));
});
}
var cell=document.createElement("td");
if(maxSpan>1)cell.colSpan=maxSpan;
for(var hh=h;hh<h+maxSpan;hh++){hourCovered[hh]=true;}

cellEntries.forEach(function(r){
var block=el("div",{className:"tt-block"});
if(!isTheoryCourse(r.course)){
block.classList.add("is-lab");
}else{
block.classList.add("is-theory");
}
if(r.extra)block.classList.add("is-extra");
if(overlaps[r.id])block.classList.add("is-overlap");

var delBtn=el("button",{type:"button",className:"tt-block-del",textContent:"×"});
delBtn.title="Cancel this occurrence";
delBtn.setAttribute("aria-label","Cancel "+r.course+" on "+tools.dateLabel(date));
delBtn.addEventListener("click",function(ev){
ev.stopPropagation();
editRoutineOccurrence(r,"cancel");
});
block.appendChild(delBtn);

var open=el("button",{type:"button",className:"tt-entry-open",textContent:r.course});
open.addEventListener("click",function(ev){ev.stopPropagation();editRoutineOccurrence(r,"move");});
block.appendChild(open);
if(r.moved)block.appendChild(el("span",{className:"tt-extra-pill",textContent:"Moved"}));
if(r.extra){
block.appendChild(el("span",{className:"tt-extra-pill",textContent:"Extra"}));
}
block.appendChild(document.createElement("br"));
block.appendChild(document.createTextNode(r.start+"–"+r.end));
if(r.place){
block.appendChild(document.createElement("br"));
block.appendChild(document.createTextNode(r.place));
}
block.title="Change this class occurrence";
block.style.cursor="pointer";
block.addEventListener("click",function(){editRoutineOccurrence(r,"move");});
cell.appendChild(block);
});
row.appendChild(cell);
}

tbody.appendChild(row);
});
table.appendChild(tbody);
gridContainer.appendChild(table);
}

function renderRoutine(){
renderRoutineGrid();
}

/* ── Events / Assessments ── */
function addEvent(course,type,title,date,time,place){
if(!validateDateStr(date)){setStatus("Invalid date. Use YYYY-MM-DD.");return false;}
events.push({id:uid(),course:course,type:type,title:title,date:date,time:time||"",place:place||""});
save(semKeys(activeSemester).events,events);
renderEvents();
renderOverview();
setStatus("Assessment added.");
return true;
}

function removeEvent(id){
if(!confirm("Remove this assessment?"))return;
events=events.filter(function(e){return e.id!==id;});
save(semKeys(activeSemester).events,events);
renderEvents();
renderOverview();
setStatus("Assessment removed.");
}

function editEvent(id){
var ev=events.find(function(e){return e.id===id;});
if(!ev)return;
var newTitle=prompt("Title:",ev.title);
if(newTitle===null)return;
var newDate=prompt("Date (YYYY-MM-DD):",ev.date);
if(newDate===null)return;
if(!validateDateStr(newDate)){setStatus("Invalid date.");return;}
var newTime=prompt("Time (HH:MM):",ev.time);
if(newTime===null)return;
var newPlace=prompt("Place:",ev.place);
if(newPlace===null)newPlace=ev.place;
ev.title=newTitle;ev.date=newDate;ev.time=newTime||"";ev.place=newPlace;
save(semKeys(activeSemester).events,events);
renderEvents();
renderOverview();
setStatus("Assessment updated.");
}

function renderEvents(skipTracker){
var container=document.getElementById("event-list");
if(!container)return;
container.textContent="";
if(events.length===0){
container.appendChild(el("p",{className:"empty-msg",textContent:"No assessments yet."}));
if(!skipTracker)renderAssessmentTracker();
return;
}
var today=todayStr();
var sorted=events.slice().sort(function(a,b){return dateCompare(a.date,b.date);});
sorted.forEach(function(ev){
var info=el("div",{className:"info"});
var badgeClass="badge-"+ev.type;
var typeLabel={ct:"CT",lab:"Lab",assignment:"Assignment",exam:"Exam",other:"Other"}[ev.type]||ev.type;
info.appendChild(el("span",{className:"badge "+badgeClass,textContent:typeLabel}));
info.appendChild(document.createTextNode(ev.course+" — "+ev.title));
info.appendChild(document.createElement("br"));
var dateSpan=el("span");
dateSpan.textContent=ev.date+(ev.time?" "+ev.time:"")+(ev.place?" @ "+ev.place:"");
if(ev.date>today)dateSpan.classList.add("upcoming");
else if(ev.date<today)dateSpan.classList.add("overdue");
info.appendChild(dateSpan);
var actions=el("div",{className:"actions"});
var editBtn=el("button",{textContent:"Edit"});
editBtn.addEventListener("click",function(){editEvent(ev.id);});
var delBtn=el("button",{className:"del",textContent:"Remove"});
delBtn.addEventListener("click",function(){removeEvent(ev.id);});
actions.appendChild(editBtn);
actions.appendChild(delBtn);
container.appendChild(el("div",{className:"list-item"},[info,actions]));
});
if(!skipTracker)renderAssessmentTracker();
}

/* ── Marks ── */
function addMark(course,title,earned,total,date){
var earnedNum=parseFloat(earned);
var totalNum=parseFloat(total);
if(isNaN(earnedNum)||isNaN(totalNum)){setStatus("Earned and Total must be numeric.");return false;}
if(earnedNum<0){setStatus("Earned cannot be negative.");return false;}
if(totalNum<=0){setStatus("Total must be positive.");return false;}
if(earnedNum>totalNum){setStatus("Earned cannot exceed total.");return false;}
if(!validateDateStr(date)){setStatus("Invalid date. Use YYYY-MM-DD.");return false;}
marks.push({id:uid(),course:course,title:title,earned:earnedNum,total:totalNum,date:date});
save(semKeys(activeSemester).marks,marks);
renderMarks();
renderOverview();
updateMarkTotals();
setStatus("Mark added.");
return true;
}

function removeMark(id){
if(!confirm("Remove this mark?"))return;
marks=marks.filter(function(m){return m.id!==id;});
save(semKeys(activeSemester).marks,marks);
renderMarks();
renderOverview();
updateMarkTotals();
setStatus("Mark removed.");
}

function editMark(id){
var mk=marks.find(function(m){return m.id===id;});
if(!mk)return;
var newEarned=prompt("Earned:",String(mk.earned));
if(newEarned===null)return;
var newTotal=prompt("Total:",String(mk.total));
if(newTotal===null)return;
var eN=parseFloat(newEarned),tN=parseFloat(newTotal);
if(isNaN(eN)||isNaN(tN)){setStatus("Must be numeric.");return;}
if(eN<0||tN<=0||eN>tN){setStatus("Invalid values.");return;}
mk.earned=eN;mk.total=tN;
save(semKeys(activeSemester).marks,marks);
renderMarks();
renderOverview();
updateMarkTotals();
setStatus("Mark updated.");
}

function renderMarks(skipTracker){
var container=document.getElementById("mark-list");
if(!container)return;
container.textContent="";
if(marks.length===0){
container.appendChild(el("p",{className:"empty-msg",textContent:"No marks recorded yet."}));
if(!skipTracker)renderAssessmentTracker();
return;
}
var sorted=marks.slice().sort(function(a,b){return dateCompare(b.date,a.date);});
sorted.forEach(function(mk){
var info=el("div",{className:"info"});
info.appendChild(el("strong",{textContent:mk.course+" — "+mk.title}));
info.appendChild(document.createElement("br"));
var pct=(mk.total>0)?((mk.earned/mk.total)*100).toFixed(1):"N/A";
info.appendChild(document.createTextNode(mk.date+" | "+mk.earned+"/"+mk.total+" ("+pct+"%)"));
var actions=el("div",{className:"actions"});
var editBtn=el("button",{textContent:"Edit"});
editBtn.addEventListener("click",function(){editMark(mk.id);});
var delBtn=el("button",{className:"del",textContent:"Remove"});
delBtn.addEventListener("click",function(){removeMark(mk.id);});
actions.appendChild(editBtn);
actions.appendChild(delBtn);
container.appendChild(el("div",{className:"list-item"},[info,actions]));
});
if(!skipTracker)renderAssessmentTracker();
}

/* ── Pre-Populated Course Assessment Tracker (CT 1-4, Lab Test 1-2, Assignments) ── */
function courseSlotConfig(course){
var isHum=/^HUM\b/i.test(course.code);
var m=/(\d{3})\b/.exec(course.code);
var num=m?parseInt(m[1],10):null;
var isTheory=course.theory||(num!==null&&num%2===1);
var isThesis=/\bThesis\b/i.test(course.name);
if(isTheory){return{ctCount:4,labCount:0,isHum:isHum};}
if(!isHum&&!isThesis&&(num===null||num%2===0)){return{ctCount:0,labCount:2,isHum:false};}
return{ctCount:0,labCount:0,isHum:isHum};
}

function getCourseRollupText(courseCode){
var eSum=0,tSum=0,cnt=0;
marks.forEach(function(m){
if(m.course===courseCode){eSum+=m.earned;tSum+=m.total;cnt++;}
});
if(!cnt||tSum<=0)return"No marks yet";
return eSum.toFixed(1).replace(/\.0$/,"")+" / "+tSum.toFixed(1).replace(/\.0$/,"")+" ("+((eSum/tSum)*100).toFixed(1)+"%)";
}

function syncSlotEvent(slotKey,courseCode,type,title,dateStr,timeStr,placeStr){
var idx=-1;
for(var i=0;i<events.length;i++){
if(events[i].slotKey===slotKey){idx=i;break;}
}
if(dateStr&&validateDateStr(dateStr)){
if(idx>=0){
events[idx].date=dateStr;
events[idx].time=timeStr||"";
events[idx].place=placeStr||"";
events[idx].title=title;
}else{
events.push({id:uid(),slotKey:slotKey,course:courseCode,type:type,title:title,date:dateStr,time:timeStr||"",place:placeStr||""});
}
}else if(idx>=0){
events.splice(idx,1);
}
save(semKeys(activeSemester).events,events);
renderEvents(true);
renderOverview();
}

function syncSlotMark(slotKey,courseCode,title,earnedStr,totalStr,dateStr){
var idx=-1;
for(var i=0;i<marks.length;i++){
if(marks[i].slotKey===slotKey){idx=i;break;}
}
var eTrim=String(earnedStr||"").trim();
var tTrim=String(totalStr||"").trim();
if(eTrim===""){
if(idx>=0)marks.splice(idx,1);
save(semKeys(activeSemester).marks,marks);
renderMarks(true);
updateMarkTotals();
renderOverview();
return true;
}
var eNum=parseFloat(eTrim);
var tNum=tTrim===""?20:parseFloat(tTrim);
if(isNaN(eNum)||isNaN(tNum)||eNum<0||tNum<=0||eNum>tNum){
setStatus("Invalid mark: earned must be between 0 and total.");
return false;
}
var recDate=(dateStr&&validateDateStr(dateStr))?dateStr:todayStr();
if(idx>=0){
marks[idx].earned=eNum;
marks[idx].total=tNum;
marks[idx].date=recDate;
marks[idx].title=title;
}else{
marks.push({id:uid(),slotKey:slotKey,course:courseCode,title:title,earned:eNum,total:tNum,date:recDate});
}
save(semKeys(activeSemester).marks,marks);
renderMarks(true);
updateMarkTotals();
renderOverview();
return true;
}

function addCourseAssignment(courseCode,titleText,dueDate){
var existingCount=assignments.filter(function(a){return a.course===courseCode;}).length;
var finalTitle=(titleText||"").trim()||("Assignment "+(existingCount+1));
var validDate=(dueDate&&validateDateStr(dueDate))?dueDate:"";
var item={
id:uid(),
course:courseCode,
title:finalTitle,
date:validDate,
earned:"",
total:"",
done:false
};
assignments.push(item);
save(semKeys(activeSemester).assignments,assignments);
if(validDate){
syncSlotEvent(courseCode+"::asgn::"+item.id,courseCode,"assignment",finalTitle,validDate,"","");
}
renderAssessmentTracker();
setStatus("Added "+finalTitle+" for "+courseCode+".");
return item;
}

function removeCourseAssignment(asgnId){
var target=assignments.find(function(a){return a.id===asgnId;});
assignments=assignments.filter(function(a){return a.id!==asgnId;});
save(semKeys(activeSemester).assignments,assignments);
if(target){
var sk=target.course+"::asgn::"+target.id;
events=events.filter(function(e){return e.slotKey!==sk;});
marks=marks.filter(function(m){return m.slotKey!==sk;});
save(semKeys(activeSemester).events,events);
save(semKeys(activeSemester).marks,marks);
renderEvents(true);
renderMarks(true);
updateMarkTotals();
renderOverview();
}
renderAssessmentTracker();
setStatus("Assignment removed.");
}

function renderAssessmentTracker(){
var grid=document.getElementById("course-tracker-grid");
if(!grid)return;
grid.textContent="";
var courses=getActiveCourses();

courses.forEach(function(course){
var cfg=courseSlotConfig(course);
var card=el("div",{className:"card course-assess-card"});
card.setAttribute("data-course",course.code);

// Header
var head=el("div",{className:"course-assess-head"});
var titleWrap=el("div");
titleWrap.appendChild(el("div",{className:"course-assess-title",textContent:course.code}));
titleWrap.appendChild(el("div",{className:"course-assess-sub",textContent:course.name}));

var badges=el("div",{className:"course-assess-badges"});
if(cfg.ctCount>0){
badges.appendChild(el("span",{className:"badge badge-ct",textContent:cfg.ctCount+" Class Tests"}));
}else if(cfg.labCount>0){
badges.appendChild(el("span",{className:"badge badge-lab",textContent:cfg.labCount+" Lab Tests"}));
}else if(cfg.isHum){
badges.appendChild(el("span",{className:"badge badge-other",textContent:"Humanities Lab"}));
}
var rollupPill=el("span",{className:"assess-rollup-pill",textContent:getCourseRollupText(course.code)});
badges.appendChild(rollupPill);
head.appendChild(titleWrap);
head.appendChild(badges);
card.appendChild(head);

// Helper to build pre-populated CT / Lab Test rows
function buildSlotRow(slotType,indexNum,labelText){
var sk=course.code+"::"+slotType+"::"+indexNum;
var ev=events.find(function(e){return e.slotKey===sk;})||{};
var mk=marks.find(function(m){return m.slotKey===sk;})||{};

var row=el("div",{className:"assess-slot-row"});
row.appendChild(el("span",{className:"assess-slot-label",textContent:labelText}));

var inpDate=document.createElement("input");
inpDate.type="date";
inpDate.value=ev.date||"";
inpDate.title=labelText+" date";

var inpTime=document.createElement("input");
inpTime.type="time";
inpTime.value=ev.time||"";
inpTime.title=labelText+" time";

var inpPlace=document.createElement("input");
inpPlace.type="text";
inpPlace.placeholder="Room";
inpPlace.value=ev.place||"";

var marksPair=el("div",{className:"assess-marks-pair"});
var inpEarned=document.createElement("input");
inpEarned.type="number";
inpEarned.step="any";
inpEarned.min="0";
inpEarned.placeholder="Score";
inpEarned.value=(mk.earned!==undefined)?String(mk.earned):"";

var inpTotal=document.createElement("input");
inpTotal.type="number";
inpTotal.step="any";
inpTotal.min="0.01";
inpTotal.placeholder="20";
inpTotal.value=(mk.total!==undefined)?String(mk.total):"";

marksPair.appendChild(inpEarned);
marksPair.appendChild(el("span",{textContent:"/"}));
marksPair.appendChild(inpTotal);

function onScheduleChange(){
syncSlotEvent(sk,course.code,slotType,labelText,inpDate.value,inpTime.value,inpPlace.value);
if(inpDate.value&&inpEarned.value!==""){
syncSlotMark(sk,course.code,labelText,inpEarned.value,inpTotal.value,inpDate.value);
}
}
function onMarkChange(){
if(inpEarned.value!==""&&inpTotal.value===""){inpTotal.value="20";}
if(syncSlotMark(sk,course.code,labelText,inpEarned.value,inpTotal.value,inpDate.value)){
rollupPill.textContent=getCourseRollupText(course.code);
setStatus(inpEarned.value!==""?(course.code+" "+labelText+" mark saved."):(course.code+" "+labelText+" mark cleared."));
}
}

inpDate.addEventListener("change",onScheduleChange);
inpTime.addEventListener("change",onScheduleChange);
inpPlace.addEventListener("change",onScheduleChange);
inpEarned.addEventListener("change",onMarkChange);
inpTotal.addEventListener("change",onMarkChange);

row.appendChild(inpDate);
row.appendChild(inpTime);
row.appendChild(inpPlace);
row.appendChild(marksPair);
return row;
}

for(var i=1;i<=cfg.ctCount;i++){
card.appendChild(buildSlotRow("ct",i,"CT "+i));
}
for(var j=1;j<=cfg.labCount;j++){
card.appendChild(buildSlotRow("lab",j,"Lab Test "+j));
}
if(cfg.ctCount===0&&cfg.labCount===0){
card.appendChild(el("div",{className:"scan-hint",textContent:cfg.isHum?"No lab tests required for Humanities sessional. Track assignments below.":"No CTs or lab tests configured; track assignments below."}));
}

// Assignments section (available on every course)
var asgnWrap=el("div",{className:"assess-asgn-wrap"});
asgnWrap.appendChild(el("div",{className:"assess-asgn-heading",textContent:"Assignments"}));

var courseAsgns=assignments.filter(function(a){return a.course===course.code;});
courseAsgns.forEach(function(a){
var sk=course.code+"::asgn::"+a.id;
var aRow=el("div",{className:"assess-asgn-row"+(a.done?" is-done":"")});

var chkDone=document.createElement("input");
chkDone.type="checkbox";
chkDone.checked=!!a.done;
chkDone.title="Mark completed";

var inpTitle=document.createElement("input");
inpTitle.type="text";
inpTitle.value=a.title;

var inpDue=document.createElement("input");
inpDue.type="date";
inpDue.value=a.date||"";

var mPair=el("div",{className:"assess-marks-pair"});
var inpAE=document.createElement("input");
inpAE.type="number";inpAE.step="any";inpAE.min="0";inpAE.placeholder="Score";
inpAE.value=a.earned!==""&&a.earned!==undefined?String(a.earned):"";
var inpAT=document.createElement("input");
inpAT.type="number";inpAT.step="any";inpAT.min="0.01";inpAT.placeholder="10";
inpAT.value=a.total!==""&&a.total!==undefined?String(a.total):"";
mPair.appendChild(inpAE);
mPair.appendChild(el("span",{textContent:"/"}));
mPair.appendChild(inpAT);

var delBtn=el("button",{type:"button",className:"assess-asgn-del",textContent:"×"});
delBtn.title="Remove assignment";

chkDone.addEventListener("change",function(){
a.done=chkDone.checked;
save(semKeys(activeSemester).assignments,assignments);
aRow.classList.toggle("is-done",a.done);
renderOverview();
});
function saveAsgnMeta(){
a.title=inpTitle.value.trim()||a.title;
a.date=inpDue.value||"";
save(semKeys(activeSemester).assignments,assignments);
syncSlotEvent(sk,course.code,"assignment",a.title,a.date,"","");
}
function saveAsgnMark(){
if(inpAE.value!==""&&inpAT.value===""){inpAT.value="10";}
a.earned=inpAE.value;
a.total=inpAT.value;
save(semKeys(activeSemester).assignments,assignments);
if(syncSlotMark(sk,course.code,a.title,inpAE.value,inpAT.value,a.date)){
rollupPill.textContent=getCourseRollupText(course.code);
}
}
inpTitle.addEventListener("change",saveAsgnMeta);
inpDue.addEventListener("change",saveAsgnMeta);
inpAE.addEventListener("change",saveAsgnMark);
inpAT.addEventListener("change",saveAsgnMark);
delBtn.addEventListener("click",function(){removeCourseAssignment(a.id);});

aRow.appendChild(chkDone);
aRow.appendChild(inpTitle);
aRow.appendChild(inpDue);
aRow.appendChild(mPair);
aRow.appendChild(delBtn);
asgnWrap.appendChild(aRow);
});

var addRow=el("div",{className:"assess-asgn-add"});
var newTitle=document.createElement("input");
newTitle.type="text";
newTitle.placeholder="Assignment "+(courseAsgns.length+1)+" title (optional)";
var newDue=document.createElement("input");
newDue.type="date";
var addBtn=el("button",{type:"button",textContent:"+ Assignment"});
addBtn.addEventListener("click",function(){
addCourseAssignment(course.code,newTitle.value,newDue.value);
});
newTitle.addEventListener("keydown",function(ev){
if(ev.key==="Enter"){ev.preventDefault();addCourseAssignment(course.code,newTitle.value,newDue.value);}
});
addRow.appendChild(newTitle);
addRow.appendChild(newDue);
addRow.appendChild(addBtn);
asgnWrap.appendChild(addRow);

card.appendChild(asgnWrap);
if(window.Sessional)window.Sessional.renderCourse(card,sessionalHooks(course,cfg,rollupPill));
grid.appendChild(card);
});
}

// Sessional (lab work + attendance) section hooks; lab work dates/marks become slot events/marks.
function sessionalHooks(course,cfg,rollupPill){
var isThesis=/\bThesis\b/i.test(course.name);
return{
sem:activeSemester,
course:course,
sessional:!isThesis&&cfg.ctCount===0,
today:todayStr(),
syncEvent:syncSlotEvent,
syncMark:function(slotKey,courseCode,title,earnedStr,totalStr,dateStr){
var ok=syncSlotMark(slotKey,courseCode,title,earnedStr,totalStr,dateStr);
if(ok&&rollupPill)rollupPill.textContent=getCourseRollupText(course.code);
return ok;
},
refresh:renderAssessmentTracker,
setStatus:setStatus
};
}

function updateMarkTotals(){
var container=document.getElementById("mark-totals");
if(!container)return;
container.textContent="";
if(marks.length===0)return;
var byCourse={};
marks.forEach(function(m){
if(!byCourse[m.course])byCourse[m.course]={earned:0,total:0};
byCourse[m.course].earned+=m.earned;
byCourse[m.course].total+=m.total;
});
Object.keys(byCourse).sort().forEach(function(c){
var d=byCourse[c];
var pct=d.total>0?((d.earned/d.total)*100).toFixed(1):"N/A";
container.appendChild(el("div",{textContent:c+": "+d.earned.toFixed(2)+" / "+d.total.toFixed(2)+" ("+pct+"%)"}));
});
}

/* ── Overview ── */
function renderOverview(){
document.dispatchEvent(new CustomEvent("planner:assistant-data",{detail:{snapshot:plannerSnapshot,apply:applyAssistantEdits}}));
if(!document.getElementById("ov-counts"))return;
var snapshot=plannerSnapshot();
tools.renderToday(snapshot);
tools.renderGrades(snapshot);
if(renderedGradeSemester!==activeSemester){
tools.fillGradeInputs(snapshot);
renderedGradeSemester=activeSemester;
}
tools.checkReminders(snapshot);

// CT rollup
var ctUl=document.getElementById("ov-ct-rollup");
if(!ctUl)return;
ctUl.textContent="";
var ctMarks=marks;
if(ctMarks.length===0){
ctUl.appendChild(el("li",{textContent:"No marks recorded."}));
}else{
var rollup={};
ctMarks.forEach(function(m){
if(!rollup[m.course])rollup[m.course]={earned:0,total:0,count:0};
rollup[m.course].earned+=m.earned;
rollup[m.course].total+=m.total;
rollup[m.course].count++;
});
Object.keys(rollup).sort().forEach(function(c){
var d=rollup[c];
var pct=d.total>0?((d.earned/d.total)*100).toFixed(1):"N/A";
ctUl.appendChild(el("li",{textContent:c+": "+d.count+" marks, "+d.earned.toFixed(2)+"/"+d.total.toFixed(2)+" ("+pct+"%)"}));
});
}
if(window.TUITIONS&&window.TUITIONS.renderOverview){window.TUITIONS.renderOverview();}
}

/* ── Export / Import ── */
function exportData(){
var semesters={};
SEM_ORDER.forEach(function(id){
var keys=semKeys(id);
semesters[id]={
routine:load(keys.routine),
events:load(keys.events),
marks:load(keys.marks),
assignments:load(keys.assignments)
};
});

var data={
version:STORAGE_VERSION,
exported:new Date().toISOString(),
activeSemester:activeSemester,
routine:routine,
events:events,
marks:marks,
planner:tools.getBackup(),
sessional:window.Sessional?window.Sessional.getBackup():undefined,
cgpa:window.CGPA?window.CGPA.getBackup():undefined,
study:window.Study?window.Study.getBackup():undefined,
learn:window.LearnStore?window.LearnStore.getBackup():undefined,
examPrep:window.ExamPrep?window.ExamPrep.getBackup():undefined,
notebooks:window.Notebooks?window.Notebooks.getBackup():undefined,
projects:window.PlannerProjects?window.PlannerProjects.getBackup():undefined,
careerResearch:window.CareerResearch?window.CareerResearch.getBackup():undefined,
revisionCards:window.RevisionCards?window.RevisionCards.getBackup():undefined,
ctArchive:window.CtArchive?window.CtArchive.getBackup():undefined,
"planner:circuit-lab":window.CircuitLab?window.CircuitLab.getBackup():undefined,
"planner:numlab":window.ProgrammingLabs?.numeric.getBackup(),
"planner:cpp-lab":window.ProgrammingLabs?.cpp.getBackup(),
semesters:semesters,
tuitions:(window.TUITIONS&&window.TUITIONS.getAll)?window.TUITIONS.getAll():load("bsd_tuitions_v1")
};
var json=JSON.stringify(data,null,2);
var blob=new Blob([json],{type:"application/json"});
var url=URL.createObjectURL(blob);
var a=document.createElement("a");
a.href=url;
a.download="bsd-export-"+todayStr()+".json";
document.body.appendChild(a);
a.click();
document.body.removeChild(a);
URL.revokeObjectURL(url);
setStatus("Data exported.");
}

function importData(file){
var reader=new FileReader();
reader.onload=function(e){
try{
var data=JSON.parse(e.target.result);
if(!data||typeof data!=="object"){setStatus("Invalid JSON structure.");return;}
if(data.version!==STORAGE_VERSION){setStatus("Version mismatch (expected "+STORAGE_VERSION+", got "+data.version+").");return;}

// Validate routine entries if present
function validateRoutine(arr,label){
for(var i=0;i<arr.length;i++){
var r=arr[i];
if(!r||typeof r.course!=="string"||typeof r.day!=="number"||r.day<0||r.day>6)
{setStatus("Invalid routine entry in "+label+" at index "+i+".");return false;}
if(r.date&&!tools.validDate(r.date)){setStatus("Invalid date in routine entry "+i+" of "+label+".");return false;}
var start=parseTimeToMin(r.start),end=parseTimeToMin(r.end);
if(start<0||end<0||start>=end){setStatus("Invalid time in routine entry "+i+" of "+label+".");return false;}
}
return true;
}
function validateEvents(arr,label){
for(var i=0;i<arr.length;i++){
var ev=arr[i];
if(!ev||!validateDateStr(ev.date)){setStatus("Invalid event date in "+label+" at index "+i+".");return false;}
if(["ct","lab","assignment","exam","other"].indexOf(ev.type)===-1){setStatus("Invalid event type in "+label+" at index "+i+".");return false;}
}
return true;
}
function validateMarks(arr,label){
for(var i=0;i<arr.length;i++){
var mk=arr[i];
if(typeof mk.earned!=="number"||typeof mk.total!=="number"||mk.total<=0||mk.earned<0||mk.earned>mk.total)
{setStatus("Invalid mark in "+label+" at index "+i+".");return false;}
if(!validateDateStr(mk.date)){setStatus("Invalid mark date in "+label+" at index "+i+".");return false;}
}
return true;
}

if(data.semesters){
// New format with all semesters
for(var s=0;s<SEM_ORDER.length;s++){
var id=SEM_ORDER[s];
var sd=data.semesters[id];
if(!sd)continue;
if(sd.routine&&!validateRoutine(sd.routine,id))return;
if(sd.events&&!validateEvents(sd.events,id))return;
if(sd.marks&&!validateMarks(sd.marks,id))return;
}
}else{
// Legacy format (single semester, import into L2T2)
if(!Array.isArray(data.routine)||!Array.isArray(data.events)||!Array.isArray(data.marks)){setStatus("Missing required arrays.");return;}
if(!validateRoutine(data.routine,"import"))return;
if(!validateEvents(data.events,"import"))return;
if(!validateMarks(data.marks,"import"))return;
}

if(data["planner:circuit-lab"]!==undefined&&window.CircuitLab){window.CircuitLab.validateBackup(data["planner:circuit-lab"]);}
if(data["planner:numlab"]!==undefined&&window.ProgrammingLabs){window.ProgrammingLabs.numeric.validateBackup(data["planner:numlab"]);}
if(data["planner:cpp-lab"]!==undefined&&window.ProgrammingLabs){window.ProgrammingLabs.cpp.validateBackup(data["planner:cpp-lab"]);}
if(!confirm("This will replace all current data. Continue?"))return;

if(data.semesters){
// Import all semesters
SEM_ORDER.forEach(function(id){
var sd=data.semesters[id];
if(!sd)return;
var keys=semKeys(id);
save(keys.routine,sd.routine||[]);
save(keys.events,sd.events||[]);
save(keys.marks,sd.marks||[]);
save(keys.assignments,sd.assignments||[]);
});
// Import active semester if specified
if(data.activeSemester&&SEMESTERS[data.activeSemester]){
activeSemester=data.activeSemester;
try{BSDStore.setItem("bsd_active_sem_v1",activeSemester);}catch(e){}
}else{
activeSemester=DEFAULT_SEMESTER;
try{BSDStore.setItem("bsd_active_sem_v1",activeSemester);}catch(e){}
}
// Load active semester data into state
var keys=semKeys(activeSemester);
routine=load(keys.routine);
events=load(keys.events);
marks=load(keys.marks);
assignments=load(keys.assignments);
}else{
// Legacy import into L2T2
activeSemester="L2T2";
try{BSDStore.setItem("bsd_active_sem_v1","L2T2");}catch(e){}
routine=data.routine;
events=data.events;
marks=data.marks;
assignments=Array.isArray(data.assignments)?data.assignments:[];
var keys=semKeys("L2T2");
save(keys.routine,routine);
save(keys.events,events);
save(keys.marks,marks);
save(keys.assignments,assignments);
}

if(data.planner!==undefined){
tools.restoreBackup(data.planner);
renderedGradeSemester=undefined;
}
if(data.sessional!==undefined&&window.Sessional){window.Sessional.restoreBackup(data.sessional);}
if(data.cgpa!==undefined&&window.CGPA){window.CGPA.restoreBackup(data.cgpa);window.CGPA.render();}
if(data.study!==undefined&&window.Study){window.Study.restoreBackup(data.study);window.Study.render();}
// Study tutor: lessons, knowledge map, flashcards (FSRS), tutor settings and prompts.
// Provider API keys are never in a backup: they live outside planner data (learn-keys.bin / IndexedDB).
if(data.learn!==undefined&&window.LearnStore){window.LearnStore.restoreBackup(data.learn);}
if(data.examPrep!==undefined&&window.ExamPrep){window.ExamPrep.restoreBackup(data.examPrep);}
if(data.notebooks!==undefined&&window.Notebooks){window.Notebooks.restoreBackup(data.notebooks);}
if(data.projects!==undefined&&window.PlannerProjects){window.PlannerProjects.restoreBackup(data.projects);}
if(data.careerResearch!==undefined&&window.CareerResearch){window.CareerResearch.restoreBackup(data.careerResearch);}
if(data.revisionCards!==undefined&&window.RevisionCards){window.RevisionCards.restoreBackup(data.revisionCards);}
if(data.ctArchive!==undefined&&window.CtArchive){window.CtArchive.restoreBackup(data.ctArchive);}
if(data["planner:circuit-lab"]!==undefined&&window.CircuitLab){window.CircuitLab.restoreBackup(data["planner:circuit-lab"],true);}
if(data["planner:numlab"]!==undefined&&window.ProgrammingLabs){window.ProgrammingLabs.numeric.restoreBackup(data["planner:numlab"],true);}
if(data["planner:cpp-lab"]!==undefined&&window.ProgrammingLabs){window.ProgrammingLabs.cpp.restoreBackup(data["planner:cpp-lab"],true);}
if(Array.isArray(data.tuitions)){
if(window.TUITIONS&&window.TUITIONS.setAll){window.TUITIONS.setAll(data.tuitions);}
else{save("bsd_tuitions_v1",data.tuitions);}
}

populateSemesterSelect();
populateCourseSelects();
updateHeaderSubtitle();
renderRoutine();
renderAssessmentTracker();
renderEvents(true);
renderMarks(true);
updateMarkTotals();
renderOverview();
// Once everything is restored, so every view (Study, lessons, knowledge map) redraws from it.
document.dispatchEvent(new Event("planner:backup-restored",{bubbles:true}));
setStatus("Data imported successfully.");
}catch(err){
setStatus("Import error: "+err.message);
}
};
reader.onerror=function(){setStatus("File read error.");};
reader.readAsText(file);
}

/* ── Form Handlers ── */
function initForms(){
var routineForm=document.getElementById("routine-form");
if(routineForm){
routineForm.addEventListener("submit",function(e){
e.preventDefault();
var f=e.target;
var date=f.elements.date.value;
if(!tools.validDate(date))return;
var day=new Date(date+"T12:00").getDay();
var previousWeek=viewingWeek;
viewingWeek=tools.weekStart(date);
if(addRoutineEntry(f.elements.course.value,day,f.elements.start.value,f.elements.end.value,f.elements.place.value,true,date)){
f.reset();
}else{
viewingWeek=previousWeek;
}
});
}

var eventForm=document.getElementById("event-form");
if(eventForm){
eventForm.addEventListener("submit",function(e){
e.preventDefault();
var f=e.target;
addEvent(f.elements.course.value,f.elements.type.value,f.elements.title.value,f.elements.date.value,f.elements.time.value,f.elements.place.value);
f.reset();
});
}

var markForm=document.getElementById("mark-form");
if(markForm){
markForm.addEventListener("submit",function(e){
e.preventDefault();
var f=e.target;
addMark(f.elements.course.value,f.elements.title.value,f.elements.earned.value,f.elements.total.value,f.elements.date.value);
f.reset();
updateMarkTotals();
});
}

var exportBtn=document.getElementById("export-btn");
if(exportBtn)exportBtn.addEventListener("click",exportData);

var importFile=document.getElementById("import-file");
var importBtn=document.getElementById("import-btn");
if(importBtn&&importFile){
importBtn.addEventListener("click",function(){importFile.click();});
importFile.addEventListener("change",function(){
if(importFile.files.length>0){
importData(importFile.files[0]);
importFile.value="";
}
});
}
}

/* ── Init ── */
function init(){
// Retire the cached feed from the planner store and any stale browser mirror.
["bsd_section_v1","bsd_announcements_v1","bsd_member_v1"].forEach(function(key){
BSDStore.removeItem(key);
try{localStorage.removeItem(key);}catch(e){}
});
try{sessionStorage.removeItem("ann_cr_code");}catch(e){}

// Load active semester from storage
try{
var saved=BSDStore.getItem("bsd_active_sem_v1");
if(saved&&SEMESTERS[saved])activeSemester=saved;
}catch(e){}

// Load data for active semester
var keys=semKeys(activeSemester);
routine=load(keys.routine);
events=load(keys.events);
marks=load(keys.marks);
assignments=load(keys.assignments);

populateSemesterSelect();
populateCourseSelects();
initNav();
initForms();
initRoutineChanges();
tools.init(plannerSnapshot);
renderRoutine();
renderAssessmentTracker();
renderEvents(true);
renderMarks(true);
updateMarkTotals();
renderOverview();
setStatus(BSDStore.notice()||"Ready");
}

if(document.readyState==="loading"){
document.addEventListener("DOMContentLoaded",init);
}else{
init();
}

/* ── Routine Scan Hook ── */
window.__BSD_ROUTINE_HOOK__={
getActiveCourses:getActiveCourses,
getActiveSemester:function(){return activeSemester;},
switchSemester:switchSemester,
getSemesterLabel:function(id){return SEMESTERS[id]?SEMESTERS[id].label:id;},
importBatch:importRoutineEntriesBatch,
setStatus:setStatus
};

// Lets calendar-sync.js import events into the active term.
window.BSD_EVENTS={add:addEvent};

/* ── Test Seams (expose for testing) ── */
// Read-only catalog for other scripts (cgpa.js).
window.BUET_CATALOG={SEMESTERS:SEMESTERS,SEM_ORDER:SEM_ORDER,active:function(){return activeSemester;}};
window.PlannerNav=Object.freeze({
open:openView,
parentOf:function(view){return navViewFor(view);},
active:activeViewId
});
window.__BSD_TEST__={
exportData:exportData,
importData:importData,
getState:function(){return{routine:routine,events:events,marks:marks,assignments:assignments};},
courseSlotConfig:courseSlotConfig,
sessionalHooks:sessionalHooks,
SEMESTERS:SEMESTERS
};

})();
