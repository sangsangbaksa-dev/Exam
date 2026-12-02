import {SUBJECTS, createSession, elapsedMs, pauseSession, resumeSession, addLap, finishSession, pace} from './engine.js';
import {icon, subjectIcons, clockArt,positionClock} from './graphics.js';
import {prepareAudio,bell,ambience,playChannel,setMix,listenForNoise} from './audio.js';
import {CHANNELS,PROFILES,normalizeMix} from './noise.js';
import {studioView} from './studio.js';
import './scan.js';
import {landing} from './landing.js';
import {renderOMR,mountOMR,unmountOMR} from './omr.js';
import {OMR_SUBJECTS} from './sheet.js';

const key='gyosi.workspace.v1';
const defaults=()=>({selected:'korean',config:{},settings:{bell:true,noise:true},active:null,history:[]});
let storageError=false;
function read(){
 try{
  const raw=localStorage.getItem(key);if(!raw)return defaults();
  const value=JSON.parse(raw);
  if(!value || !Array.isArray(value.history))throw Error();
  return {...defaults(),...value,settings:{...defaults().settings,...value.settings}};
 }catch{storageError=true;return defaults();}
}
let data=read();
function save(){try{localStorage.setItem(key,JSON.stringify(data));storageError=false;}catch{storageError=true;notify('저장 공간을 사용할 수 없어 이번 기록은 이 탭에만 보관됩니다.');}}
const sub=id=>OMR_SUBJECTS.find(s=>s.id===id)||SUBJECTS[0];
const sel=()=>sub(data.selected);
const config=()=>({...sel(),...data.config?.[sel().id]});
const num=n=>String(n).padStart(2,'0');
const time=(ms,ceil=false)=>{const sec=Math.max(0,(ceil?Math.ceil:Math.floor)(ms/1000));return num(Math.floor(sec/60))+':'+num(sec%60);};
function endAt(start,minutes){const [h,m]=start.split(':').map(Number),v=h*60+m+minutes;return num(Math.floor(v/60)%24)+':'+num(v%60);}
const dateFmt=(d,opts)=>new Intl.DateTimeFormat('ko-KR',{...opts}).format(new Date(d));
const dateLabel=d=>dateFmt(d,{month:'short',day:'numeric'});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const subjectMark=id=>'<span class="subjectMark '+sub(id).id+'">'+icon(subjectIcons[sub(id).id]??'book')+'</span>';
const maxScore=id=>['history','inquiry'].includes(id)?50:100;
const app=document.querySelector('#app'),dialog=document.querySelector('#dialog');
const nav=[['home','대시보드','home'],['practice','시험 연습','timer'],['noise','고사장 소음실','sound'],['omr','OMR 채점','list'],['records','학습 기록','history'],['analysis','페이스 분석','pulse']];
const getPage=()=>{const p=location.hash.slice(1);return nav.some(([id])=>id===p)?p:'welcome';};
let page=getPage(),filter='all',detailId=null,noticeTimer,warningFor=null,previewUntil=0;
setMix(data.settings.mix);
const rec=id=>data.history.find(s=>s.id===id);
function notify(msg){const el=document.querySelector('#notice');el.textContent=msg;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>el.textContent='',4200);}
function go(next){if(location.hash!=='#'+next)location.hash=next;else render();window.scrollTo(0,0);}
window.addEventListener('hashchange',()=>{page=getPage();detailId=null;render();window.scrollTo(0,0);});
function navItems(compact=false){const short={home:'홈',practice:'연습',noise:'소음실',omr:'OMR',records:'기록',analysis:'분석'};return nav.map(([id,label,symbol])=>'<button data-go="'+id+'" '+(page===id?'aria-current="page" class="selected"':'')+'>'+icon(symbol)+'<span>'+(compact?short[id]:label)+'</span></button>').join('');}
function head(title,action=''){return '<div class="pageHead"><h1>'+title+'</h1>'+action+'</div>';}
function subjectCards(){return '<div class="subjectGrid" aria-label="연습 과목 선택">'+SUBJECTS.map(s=>'<button class="subject '+(sel().id===s.id?'active':'')+'" data-subject="'+s.id+'" aria-pressed="'+(sel().id===s.id)+'">'+subjectMark(s.id)+(sel().id===s.id?'<span class="tick">'+icon('check',16)+'</span>':'')+'<span><strong>'+s.name+'</strong><small>'+s.minutes+'분 · '+s.questions+'문항</small></span></button>').join('')+'</div>';}
function empty(title,desc,ic='history'){return '<div class="empty"><span class="emptyIcon">'+icon(ic,27)+'</span><strong>'+title+'</strong><span class="small">'+desc+'</span></div>';}
function recordRows(rows){
 return '<div class="rows">'+rows.map(s=>{
  const omr=s.source==='omr';
  const summary=omr?'OMR · '+s.correct+'/'+s.questions+'문항 정답':s.laps.length+'문항 기록';
  const value=omr?s.earned+' / '+s.possible+'점':time(s.accumulatedMs);
  return '<button class="row" data-detail="'+esc(s.id)+'">'+subjectMark(s.subjectId)+'<div><strong>'+esc(s.title)+'</strong><small>'+dateLabel(s.endedAt)+' · '+summary+'</small></div><span class="rowValue">'+value+'</span>'+icon('chev',16)+'</button>';
 }).join('')+'</div>';
}
function shortcuts(){
 return '<section class="shortcutGrid" aria-label="시험 도구"><button data-go="noise"><span class="shortcutIcon">'+icon('sound',23)+'</span><span><strong>고사장 소음실</strong><small>필기 · 기침 · 시험지 넘김</small></span>'+icon('chev',17)+'</button><button data-go="omr"><span class="shortcutIcon omrAccent">'+icon('list',23)+'</span><span><strong>시험지 · OMR 채점</strong><small>내 시험지로 답안 작성과 오답 확인</small></span>'+icon('chev',17)+'</button></section>';
}
function weekCard(){
 const today=new Date(),monday=new Date(today);monday.setHours(0,0,0,0);monday.setDate(monday.getDate()-(today.getDay()+6)%7);
 const days=Array.from({length:7},(_,i)=>{const d=new Date(monday);d.setDate(d.getDate()+i);return d;});
 const counts=days.map(d=>data.history.filter(s=>new Date(s.endedAt).toDateString()===d.toDateString()).length);
 const max=Math.max(1,...counts);
 return '<section class="panel week"><div class="panelHeader"><h2>이번 주 연습</h2>'+icon('chart')+'</div><div class="weekTop"><strong class="figure">'+counts.reduce((a,b)=>a+b,0)+'<small>회</small></strong><span class="weekRange">'+(monday.getMonth()+1)+'.'+num(monday.getDate())+' – '+(days[6].getMonth()+1)+'.'+num(days[6].getDate())+'</span></div><div class="bars">'+days.map((d,i)=>'<div class="barCol '+(d.toDateString()===today.toDateString()?'today':'')+'" aria-label="'+dateLabel(d)+' '+counts[i]+'회" title="'+counts[i]+'회"><div class="track"><div class="bar" style="height:'+counts[i]/max*100+'%"></div></div><span>'+'월화수목금토일'[i]+'</span></div>').join('')+'</div></section>';
}
function dashboard(){
 const c=data.active||config(),s=sub(c.subjectId||sel().id),target=time(c.minutes*60000/c.questions);
 return head('학습 대시보드')+'<div class="homeBody"><div class="dashboard"><section class="hero"><div class="hero-copy"><div class="heroCaption"><i></i>'+(data.active?'진행 중인 연습':'실전 시뮬레이터')+'</div><h2>'+s.name+' 영역</h2><p class="hero-meta">'+s.period+' &nbsp;·&nbsp; <span class="mono">'+c.start+' – '+endAt(c.start,c.minutes)+'</span></p><button class="heroAction" data-act="'+(data.active?'continue':'start')+'">'+icon('play',15)+(data.active?'연습 이어가기':'연습 시작')+'</button></div><div class="clockScene"><span aria-hidden="true" class="cross one">+</span>'+clockArt()+'<span aria-hidden="true" class="cross two">+</span></div></section>'+weekCard()+'</div>'+shortcuts()+'<section class="group"><div class="sectionHead"><h2>과목별 연습</h2><button class="textBtn" data-go="practice">연습 설정</button></div>'+subjectCards()+'</section><div class="bottomGrid"><section class="panel"><div class="panelHeader"><h2>최근 학습 기록</h2><button class="textBtn" data-go="records">전체 보기</button></div>'+(data.history.length?recordRows(data.history.slice(0,3)):empty('아직 연습 기록이 없어요','연습을 마치면 문항별 시간과 점수를 볼 수 있어요.'))+'</section><section class="panel paceLink"><div class="panelHeader"><h2>목표 페이스</h2>'+icon('pulse')+'</div><div class="metricLine"><span class="muted">'+s.name+' · 문항당</span><strong>'+target+'</strong></div><button class="textBtn" data-go="analysis">내 페이스 분석</button></section></div></div>';
}
function practice(){
 if(data.active)return sessionView();
 const c=config(),s=sel();
 return head('시험 연습')+subjectCards()+'<div class="panes space"><form class="configForm" id="setup"><h2>'+s.name+' 연습 설정</h2><div class="fields"><label class="field full">연습 이름<input name="title" value="'+esc(c.title||s.name+' 영역 연습')+'" maxlength="60" required></label><label class="field">연습 시간 (분)<input type="number" name="minutes" min="1" max="240" value="'+c.minutes+'" required></label><label class="field">문항 수<input type="number" name="questions" min="1" max="150" value="'+c.questions+'" required></label><label class="field full">시험 시계 시작 시각<input type="time" name="start" value="'+c.start+'" required></label></div><button class="primary" type="submit">'+icon('play',16)+'연습 시작</button></form><section class="panel"><div class="panelHeader"><h2>시험 환경</h2>'+icon('sound')+'</div>'+soundFields()+'<button class="textBtn" data-go="noise">소음 믹서 열기</button><p class="helper space">준비한 문제지를 풀면서 문항을 마칠 때마다 랩을 기록하세요.</p></section></div>';
}
function soundFields(){return [['bell','시험 타종','시작 · 5분 전 · 종료'],['noise','고사장 소음','소음실에서 선택한 조합']].map(([k,title,help])=>'<label class="formLine"><span><strong>'+title+'</strong><br><small class="muted">'+help+'</small></span><input type="checkbox" data-setting="'+k+'" '+(data.settings[k]?'checked':'')+'></label>').join('');}
function currentNumber(s,i){return s.originalNumbers?.[i]||i+1;}
function lapList(s){
 if(!s.laps.length)return '<p class="helper space">문항을 풀고 ‘랩 기록’을 누르면 풀이 시간이 표시돼요.</p>';
 const target=s.minutes*60000/s.questions;
 return '<ol class="lapList">'+s.laps.map((l,i)=>'<li><span>'+currentNumber(s,i)+'번 문항'+((s.heard?.[i+1]||[]).length?' <small class="markNoise">'+s.heard[i+1].map(id=>CHANNELS.find(c=>c.id===id)?.name).filter(Boolean).join(' · ')+'</small>':'')+'</span><b class="'+(l.ms>target?'slow':'')+'">'+time(l.ms)+'</b></li>').reverse().join('')+'</ol>';
}
function sessionView(){
 const s=data.active,p=pace(s),running=s.status==='running';
 return head('시험 연습')+'<div class="panes"><section class="panel sessionCard"><div class="sessionFoot"><strong>'+esc(s.title)+'</strong><span class="muted">'+(running?'연습 중':'일시정지')+'</span></div><div class="dialZone">'+clockArt()+'<span class="sessionLabel">남은 시간</span><strong class="countdown" id="remaining">'+time(p.remaining,true)+'</strong></div><div class="actions sessionActions"><button class="primary" data-act="lap" '+(!running||p.completed>=s.questions?'disabled':'')+'>'+icon('flag',17)+(p.completed>=s.questions?'전체 문항 기록됨':currentNumber(s,p.completed)+'번 랩 기록')+'</button><button class="secondary" data-act="toggle">'+icon(running?'pause':'play',15)+(running?'일시정지':'재개')+'</button><button class="secondary" data-act="end">종료</button></div></section><section class="panel"><div class="panelHeader"><h2>문항별 랩타임</h2><b class="mono">'+p.completed+' / '+s.questions+'</b></div><p class="helper">문항당 목표 <b class="mono">'+time(p.target)+'</b></p>'+lapList(s)+'</section></div>';
}
function filterBox(){return '<select class="filter" id="filter" aria-label="기록 과목"><option value="all">전체 과목</option>'+OMR_SUBJECTS.map(s=>'<option value="'+s.id+'" '+(s.id===filter?'selected':'')+'>'+s.name+'</option>').join('')+'</select>';}
const filtered=()=>data.history.filter(s=>filter==='all'||s.subjectId===filter);
function records(){
 const s=detailId&&rec(detailId);if(s)return detail(s);
 const rows=filtered();return head('학습 기록',filterBox())+'<section class="panel">'+(rows.length?recordRows(rows):empty('저장된 기록이 없어요','선택한 과목의 연습을 마치면 이곳에 기록돼요.'))+'</section>';
}
function box(label,value){return '<div class="metricBox"><small>'+label+'</small><b>'+value+'</b></div>';}
function slowLaps(s){if(!s.laps.length)return [];const target=s.minutes*60000/s.questions;return s.laps.map((l,i)=>({...l,original:currentNumber(s,i)})).filter(l=>l.ms>target).sort((a,b)=>b.ms-a.ms);}
function detail(s){
 if(s.source==='omr'){
  return head('OMR 채점 기록','<button class="secondary" data-act="backRecords">목록으로</button>')+
   '<div class="metricGrid">'+box('채점 점수',s.earned+' / '+s.possible)+box('맞힌 문항',s.correct+' / '+s.questions)+box('100점 환산',Math.round(100*s.earned/s.possible)+'점')+'</div>'+
   '<section class="panel"><div class="panelHeader"><h2>'+esc(s.title)+'</h2>'+subjectMark(s.subjectId)+'</div><p class="helper">'+dateLabel(s.endedAt)+' · '+sub(s.subjectId).name+'</p><div class="actions space"><button class="primary" data-go="omr">OMR 채점실 열기</button><button class="secondary" data-act="deleteRecord">기록 삭제</button></div></section>';
 }
 const slow=slowLaps(s),max=maxScore(s.subjectId);
 return head('연습 상세','<button class="secondary" data-act="backRecords">목록으로</button>')+'<div class="metricGrid">'+box('연습 시간',time(s.accumulatedMs))+box('기록한 문항',s.laps.length+' / '+s.questions)+box('점수',s.score==null?'미입력':s.score+' / '+max)+'</div><div class="panes"><section class="panel"><div class="panelHeader"><h2>'+esc(s.title)+'</h2>'+subjectMark(s.subjectId)+'</div><p class="muted">'+dateFmt(s.endedAt,{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit'})+'</p>'+lapList(s)+(slow.length?'<button class="subtle space" data-drill="'+esc(s.id)+'">'+icon('target',17)+'목표 초과 '+Math.min(5,slow.length)+'문항 재연습</button>':'')+'</section><form class="configForm" id="reflection" data-id="'+esc(s.id)+'"><h2>점수와 회고</h2><div class="fields"><label class="field full">원점수 ('+max+'점 만점)<input type="number" min="0" max="'+max+'" name="score" value="'+(s.score??'')+'" placeholder="선택 입력"></label><label class="field full">다음 연습을 위한 메모<textarea name="memo" maxlength="1500" placeholder="다시 풀 문항이나 기억할 점">'+esc(s.memo)+'</textarea></label></div><div class="actions"><button type="submit" class="primary">저장</button><button type="button" class="secondary" data-act="deleteRecord">기록 삭제</button></div></form></div>';
}
function analysis(){
 const rows=filtered(),laps=rows.flatMap(s=>s.laps),avg=laps.length?time(laps.reduce((v,l)=>v+l.ms,0)/laps.length):'—';
 const slow=rows.filter(s=>slowLaps(s).length);
 const scored=rows.filter(s=>s.score!=null).slice(0,8).reverse();
 return head('페이스 분석',filterBox())+'<div class="analysis"><div class="metricGrid">'+box('완료한 연습',rows.length+'회')+box('기록한 문항',laps.length+'개')+box('문항당 평균',avg)+'</div><section class="panel"><h2>목표를 넘긴 문항</h2><p class="helper">연습마다 목표 시간보다 오래 걸린 문항을 최대 5개씩 다시 풀 수 있어요.</p>'+(slow.length?slow.map(s=>'<button class="row" data-drill="'+esc(s.id)+'">'+subjectMark(s.subjectId)+'<div><strong>'+esc(s.title)+'</strong><small>'+dateLabel(s.endedAt)+' · '+slowLaps(s).slice(0,5).map(l=>l.original+'번').join(', ')+'</small></div><span class="textBtn">재연습</span></button>').join(''):empty('재연습할 문항이 없어요','문항별 랩을 기록하면 목표 시간과 비교해요.','target'))+'</section><section class="panel"><h2>최근 성적 추이</h2><p class="helper">원점수를 100점 기준으로 환산한 최근 8회 기록이에요.</p>'+(scored.length?scored.map(s=>{const pct=Math.round(s.source==='omr'?100*s.earned/s.possible:s.score/maxScore(s.subjectId)*100);return '<div class="chartRow"><span>'+dateLabel(s.endedAt)+'</span><span>'+sub(s.subjectId).name+'</span><div class="meter"><i style="width:'+pct+'%"></i></div><b>'+pct+'점</b></div>';}).join(''):empty('입력한 점수가 없어요','학습 기록에서 원점수를 입력하면 추이를 볼 수 있어요.','chart'))+'</section></div>';
}
function render(){
 unmountOMR();
 if(page!=='noise')previewUntil=0;
 if(page==='welcome'){document.title='교시 · 수능 실전 연습실';app.innerHTML=landing(data.active);return;}
 const name=nav.find(([id])=>id===page)[1];
 document.title=name+' · 교시';
 app.innerHTML='<div class="layout"><aside class="sidebar"><button class="brand" data-go="welcome" aria-label="교시 첫 화면"><img src="./mark.svg" alt=""><span><b>교시</b><small>EXAM STUDIO</small></span></button><div class="navTitle">학습 공간</div><nav class="nav" aria-label="주 메뉴">'+navItems()+'</nav><div class="sideFoot"><button data-act="settings">'+icon('settings')+'환경 설정</button><div class="local">'+icon('monitor',17)+(storageError?'저장 공간 확인 필요':'이 기기에 저장')+'</div></div></aside><div><header class="topbar"><span class="crumb">학습 공간 '+icon('chev',13)+' <strong>'+name+'</strong></span><button class="mobileBrand" data-go="welcome"><img src="./mark.svg" alt="">교시</button><div class="topRight"><span class="date">'+icon('calendar',16)+dateFmt(Date.now(),{year:'numeric',month:'long',day:'numeric',weekday:'short'})+'</span><button class="iconBtn mobSettings" data-act="settings" aria-label="환경 설정">'+icon('settings',20)+'</button></div></header><main class="page" id="content" tabindex="-1">'+({home:dashboard,practice,records,analysis,noise:()=>studioView(data.settings,previewUntil>Date.now()),omr:renderOMR}[page])()+'</main></div><nav class="mobileNav" aria-label="모바일 메뉴">'+navItems(true)+'</nav></div>';
 if(page==='omr')mountOMR(app.querySelector('main'));
 const s=data.active||config();positionClock(app,s.start,data.active?elapsedMs(s):0);
}
function modal(title,body){
 if(dialog.open)dialog.close();
 dialog.innerHTML='<div class="modalHead"><h2 id="dialogTitle">'+title+'</h2><button class="iconBtn" data-act="close" aria-label="닫기">'+icon('close')+'</button></div>'+body;
 dialog.setAttribute('aria-labelledby','dialogTitle');dialog.showModal();
}
function showRecord(id){
 page='records';detailId=id;
 if(location.hash!=='#records')history.pushState(null,'','#records');
 render();window.scrollTo(0,0);
}
function begin(c,originalNumbers){
 if(data.active){go('practice');return;}
 const s=createSession({subjectId:c.subjectId||c.id,minutes:c.minutes,questions:c.questions,start:c.start,title:c.title||sub(c.id).name+' 영역 연습'});
 if(originalNumbers)s.originalNumbers=originalNumbers;
 data.active=s;warningFor=null;save();
 if(data.settings.bell)bell();
 go('practice');render();
}
function archive(s){
 if(!data.active||data.active.id!==s.id)return;
 data.history=[s,...data.history.filter(item=>item.id!==s.id)];data.active=null;save();ambience(false);
 if(data.settings.bell)bell();
 if(dialog.open)dialog.close();
 if(page==='omr'){notify('연습 시간을 학습 기록에 저장했어요.');}else showRecord(s.id);
}
async function change(fn){
 const run=()=>{if(!storageError)data=read();fn();};
 if(navigator.locks?.request){await navigator.locks.request(key,run);}else run();
}
function settingsView(){modal('환경 설정',soundFields()+'<button class="textBtn" data-go="noise">소음 믹서 열기</button> <button class="secondary space" data-act="testSound">'+icon('volume',16)+'타종 들어보기</button><p class="helper space">점수와 메모는 현재 브라우저에 보관돼요. 브라우저 데이터를 지우면 기록도 삭제돼요.</p>');}
document.addEventListener('click',async event=>{
 const b=event.target.closest('button');if(!b||b.disabled)return;
 if(b.dataset.go){if(dialog.open)dialog.close();if(b.dataset.go==='records')detailId=null;go(b.dataset.go);return;}
 if(b.dataset.listen){if(!prepareAudio()){notify('이 브라우저는 소리 재생을 지원하지 않아요.');return;}playChannel(b.dataset.listen);return;}
 if(b.dataset.profile){await change(()=>{const profile=b.dataset.profile;const mix=normalizeMix(data.settings.mix);data.settings.mix={...mix,profile,levels:[...PROFILES[profile].levels]};setMix(data.settings.mix);save();render();});return;}
 if(b.dataset.detail){showRecord(b.dataset.detail);return;}
 if(b.dataset.subject){
  await change(()=>{if(data.active){notify('진행 중인 연습을 마친 뒤 과목을 변경할 수 있어요.');return;}data.selected=b.dataset.subject;save();render();document.querySelector('[data-subject="'+data.selected+'"]')?.focus({preventScroll:true});});return;
 }
 if(b.dataset.drill){
  const s=rec(b.dataset.drill);if(!s)return;
  if(data.active){notify('현재 연습을 먼저 마쳐 주세요.');go('practice');return;}
  const laps=slowLaps(s).slice(0,5);
  modal('문항 재연습','<p class="helper">같은 문제지에서 '+laps.map(l=>l.original+'번').join(', ')+' 문항을 순서대로 다시 풀어 보세요.</p><div class="actions space"><button class="primary" data-start-drill="'+esc(s.id)+'">재연습 시작</button><button class="secondary" data-act="close">취소</button></div>');return;
 }
 if(b.dataset.startDrill){
  prepareAudio();
  await change(()=>{const s=rec(b.dataset.startDrill);dialog.close();if(!s)return;const laps=slowLaps(s).slice(0,5);
   begin({id:s.subjectId,title:sub(s.subjectId).name+' 문항 재연습',questions:laps.length,minutes:Math.max(1,Math.ceil(s.minutes/s.questions*laps.length)),start:s.start},laps.map(l=>l.original));
  });return;
 }
 const act=b.dataset.act;
 if(act==='previewNoise'){
  if(!prepareAudio()){notify('이 브라우저는 소리 재생을 지원하지 않아요.');return;}
  previewUntil=previewUntil>Date.now()?0:Date.now()+15000;render();tick();return;
 }
 if(act==='settings'){settingsView();return;}
 if(act==='close'){dialog.close();return;}
 if(act==='continue'){prepareAudio();go('practice');return;}
 if(act==='testSound'){prepareAudio();setTimeout(bell,120);return;}
 if(act==='backRecords'){detailId=null;render();return;}
 if(act==='end'&&data.active){modal('연습을 마칠까요?','<p class="helper">지금까지 기록한 풀이 시간을 저장하고 점수와 회고를 입력할 수 있어요.</p><div class="actions space"><button class="primary" data-act="finish" data-id="'+esc(data.active.id)+'">종료하고 저장</button><button class="secondary" data-act="close">계속 연습</button></div>');return;}
 if(act==='deleteRecord'&&detailId){modal('이 기록을 삭제할까요?','<p class="helper">점수, 메모와 문항별 풀이 시간이 함께 삭제돼요.</p><div class="actions space"><button class="danger" data-act="confirmDelete" data-id="'+esc(detailId)+'">삭제</button><button class="secondary" data-act="close">취소</button></div>');return;}
 if(!['start','lap','toggle','finish','confirmDelete'].includes(act))return;
 prepareAudio();
 const expected=data.active?.id;
 await change(()=>{
  if(act==='confirmDelete'){data.history=data.history.filter(s=>s.id!==b.dataset.id);save();dialog.close();detailId=null;render();return;}
  if(act==='start'){begin(config());return;}
  const s=data.active;if(!s||s.id!==expected)return;
  if(act==='finish' && b.dataset.id===s.id){archive(finishSession(s));return;}
  const next=act==='lap'?addLap(s):s.status==='running'?pauseSession(s):resumeSession(s);
  if(next.status==='finished')archive(next);else{data.active=next;save();render();}
 });
});
window.addEventListener('gyosi-omr-save',async e=>{
 const {id,subjectId,title,earned,possible,correct,count,gradedAt}=e.detail||{};
 if(!id||!OMR_SUBJECTS.some(s=>s.id===subjectId)||![earned,possible,correct,count].every(Number.isFinite)||possible<=0||earned<0||earned>possible)return;
 const recordId='omr-'+id;
 await change(()=>{
  const record={id:recordId,subjectId,title:String(title||sub(subjectId).name+' OMR 채점'),source:'omr',earned,possible,correct,questions:count,score:earned,endedAt:Number.isFinite(gradedAt)?gradedAt:Date.now(),accumulatedMs:0,laps:[]};
  data.history=[record,...data.history.filter(s=>s.id!==recordId)].sort((a,b)=>b.endedAt-a.endedAt);
  save();if(!storageError)notify('채점 결과를 학습 기록에 저장했어요.');
 });
});
document.addEventListener('submit',async event=>{
 event.preventDefault();const form=event.target,entries=Object.fromEntries(new FormData(form));
 if(form.id==='setup'){
  prepareAudio();const subject=sel();
  await change(()=>{if(data.active){go('practice');return;}
   const c={title:entries.title.trim()||subject.name+' 영역 연습',minutes:Number(entries.minutes),questions:Number(entries.questions),start:entries.start};
   data.selected=subject.id;data.config={...data.config,[subject.id]:c};begin({...subject,...c});
  });
 }
 if(form.id==='reflection')await change(()=>{const s=rec(form.dataset.id);if(!s)return;s.score=entries.score===''?null:Number(entries.score);s.memo=entries.memo.trim();save();render();notify('점수와 회고를 저장했어요.');});
});
document.addEventListener('change',async event=>{
 const el=event.target;
 if(el.dataset.level!==undefined){const value=Number(el.value);
  await change(()=>{const mix=normalizeMix(data.settings.mix);if(el.dataset.level==='master')mix.volume=value;else mix.levels[Number(el.dataset.level)]=value;data.settings.mix=mix;setMix(mix);save();});return;}
 if(el.id==='filter'){filter=el.value;render();return;}
 if(el.dataset.setting){prepareAudio();const checked=el.checked;await change(()=>{data.settings[el.dataset.setting]=checked;save();});}
});
document.addEventListener('input',e=>{
 const el=e.target;if(el.dataset.level===undefined)return;el.nextElementSibling.textContent=el.value+'%';
 const mix=normalizeMix(data.settings.mix);if(el.dataset.level==='master')mix.volume=Number(el.value);else mix.levels[Number(el.dataset.level)]=Number(el.value);setMix(mix);
});
listenForNoise(id=>{
 const session=data.active;
 if(!session||session.status!=='running'||!data.settings.noise)return;
 change(()=>{const s=data.active;if(!s||s.id!==session.id||s.status!=='running'||s.laps.length>=s.questions)return;
  const number=s.laps.length+1;
  const heard=s.heard||{};const cues=heard[number]||[];if(cues.includes(id))return;
  s.heard={...heard,[number]:[...cues,id]};save();
 });
});
dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
window.addEventListener('storage',event=>{if(event.key!==key&&event.key!==null)return;data=read();setMix(data.settings.mix);if(page==='omr')return;if(dialog.open)dialog.close();render();});
let finishing=false;
function tick(){
 const s=data.active;
 if(previewUntil && previewUntil<=Date.now()){previewUntil=0;if(page==='noise')render();}
 ambience(Boolean((s?.status==='running'&&data.settings.noise)||previewUntil>Date.now()));
 if(!s)return;
 const p=pace(s);
 if(p.remaining<=0 && !finishing){
  finishing=true;change(()=>{if(data.active?.id===s.id&&pace(data.active).remaining<=0){archive(finishSession(data.active));notify('연습 시간이 끝났어요.');}}).finally(()=>{finishing=false;});return;
 }
 if(s.minutes>5&&s.status==='running'&&p.remaining<=300000&&p.remaining>299000&&warningFor!==s.id){warningFor=s.id;if(data.settings.bell)bell();}
 if(page==='practice'||page==='home')positionClock(app,s.start,p.elapsed);
 const remaining=document.querySelector('#remaining');if(remaining)remaining.textContent=time(p.remaining,true);
}
render();tick();setInterval(tick,350);document.addEventListener('visibilitychange',tick);
if(storageError)notify('기기 저장 공간을 확인해 주세요.');
