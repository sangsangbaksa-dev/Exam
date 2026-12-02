import {ANCHORS,locateForm,paperSVG,readForm} from './paper.js';
let scan;
const directions=['왼쪽 위','오른쪽 위','오른쪽 아래','왼쪽 아래'];
const label={marked:'인식',multiple:'중복 마킹',uncertain:'확인 필요',blank:'미응답'};
function note(message){scan?.root.querySelector('[data-scan-note]').replaceChildren(message);}
function stop(){
 if(!scan)return;
 scan.root.remove();
 scan=null;
}
function draw(){
 const {canvas,image,corners}=scan;
 const ctx=canvas.getContext('2d');ctx.putImageData(image,0,0);
 for(const [i,[x,y]] of corners.entries()){
  ctx.lineWidth=3;ctx.strokeStyle='#e65b2c';ctx.beginPath();ctx.arc(x,y,Math.max(7,canvas.width*.011),0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#163b2d';ctx.font='bold 18px sans-serif';ctx.fillText(String(i+1),x+8,y+8);
 }
}
function review(){
 const {image,corners,count,root}=scan;
 const rows=readForm(image,corners,count);
 scan.rows=rows;scan.manual=false;
 const manual=rows.filter(r=>r.status==='multiple'||r.status==='uncertain').length;
 root.querySelector('[data-review]').innerHTML='<h3>인식 결과</h3><p class="helper">사진과 비교한 뒤 답안을 적용하세요. 중복되거나 흐린 마킹은 직접 선택할 수 있어요.</p><div class="scanRows">'+rows.map((r,i)=>'<label><strong>'+(i+1)+'번</strong><small>'+label[r.status]+'</small><select data-correction="'+i+'" aria-label="'+(i+1)+'번 인식 답안"><option value="">미응답</option>'+[1,2,3,4,5].map(n=>'<option '+(r.answer===n?'selected':'')+' value="'+n+'">'+n+'번</option>').join('')+'</select></label>').join('')+'</div><button class="primary" type="button" data-apply-scan>검토한 객관식 답안 적용</button>';
 note('자동 판독 '+rows.filter(r=>r.answer).length+'개 · 중복 또는 불확실 '+manual+'개 · 총 '+count+'문항');
}
async function loadPhoto(file){
 const current=scan,root=scan.root,request=++scan.version;
 scan.rows=null;scan.image=null;scan.corners=[];scan.manual=false;
 root.querySelector('[data-review]').replaceChildren();root.querySelector('.scanImage').hidden=true;
 if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>25*1024*1024){note('25MB 이하의 JPG, PNG 또는 WebP 사진을 선택해 주세요.');return;}
 note('사진에서 기준점을 찾고 있어요.');
 const url=URL.createObjectURL(file);
 try{
  const photo=new Image();photo.src=url;await photo.decode();
  if(scan!==current||current.version!==request)return;
  const ratio=Math.min(1,1300/Math.max(photo.width,photo.height)),canvas=current.canvas;
  canvas.width=Math.max(1,Math.round(photo.width*ratio));canvas.height=Math.max(1,Math.round(photo.height*ratio));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(photo,0,0,canvas.width,canvas.height);
  current.image=ctx.getImageData(0,0,canvas.width,canvas.height);
  root.querySelector('.scanImage').hidden=false;
  current.corners=locateForm(current.image,current.count)||[];
  if(current.corners.length===4){draw();review();}
  else{current.manual=true;note('자동 위치 확인이 어려워요. 사진에서 답안지의 왼쪽 위 검은 사각형 중심을 누르세요.');}
 }catch(e){if(scan===current&&current.version===request)note(e.message.startsWith('양식')?e.message:'사진을 읽을 수 없어요. 네 기준점이 보이는 JPG 또는 PNG를 사용해 주세요.');}
 finally{URL.revokeObjectURL(url);}
}
function open(count){
 if(!Number.isInteger(count)||count<1||count>100)return;
 stop();const root=document.createElement('dialog');root.className='scanDialog';
 root.setAttribute('aria-labelledby','scan-title');
 root.innerHTML='<div class="modalHead"><h2 id="scan-title">종이 답안지 인식</h2><button class="secondary" data-close-scan>닫기</button></div><p class="helper">교시 전용 '+count+'문항 객관식 양식을 인쇄해 마킹한 뒤, 네 모서리가 보이도록 촬영하세요. 사진은 이 기기에서 판독합니다.</p><div class="actions space"><button class="secondary" data-print>빈 답안지 인쇄 · PDF</button><label class="primary scanUpload">마킹 사진 선택<input type="file" accept="image/jpeg,image/png,image/webp" aria-label="마킹 사진 선택"></label></div><p data-scan-note class="helper space" role="status"></p><div class="scanImage" hidden><canvas aria-label="촬영한 OMR 답안지"></canvas><div class="actions"><button class="textBtn" data-corners>기준점 다시 지정</button></div></div><div data-review></div><div class="scanPrint" aria-hidden="true">'+paperSVG(count)+'</div>';
 document.body.append(root);scan={root,count,version:0,canvas:root.querySelector('canvas'),corners:[],manual:false};
 root.addEventListener('close',()=>{if(scan?.root===root)stop();});
 root.addEventListener('click',e=>{
  const el=e.target;
  if(el.closest('[data-close-scan]')){root.close();return;}
  if(el.closest('[data-print]')){window.print();return;}
  if(el.closest('[data-corners]')){
   scan.corners=[];scan.manual=true;scan.rows=null;root.querySelector('[data-review]').replaceChildren();draw();note('왼쪽 위 검은 사각형 중심을 누르세요.');return;
  }
  if(el.closest('[data-apply-scan]')&&scan.rows){
   const answers=scan.rows.map(r=>r.answer);
   window.dispatchEvent(new CustomEvent('gyosi-scan-answers',{detail:{answers}}));
   root.close();return;
  }
  if(el===scan.canvas&&scan.manual){
   const bounds=el.getBoundingClientRect();
   scan.corners.push([(e.clientX-bounds.left)*el.width/bounds.width,(e.clientY-bounds.top)*el.height/bounds.height]);
   draw();
   if(scan.corners.length<ANCHORS.length){note(directions[scan.corners.length]+' 검은 사각형 중심을 누르세요.');}
   else{try{review();}catch(err){scan.manual=false;note(err.message+' ‘기준점 다시 지정’을 누르면 다시 시도할 수 있어요.');}}
  }
 });
 root.addEventListener('change',e=>{
  const input=e.target;
  if(input.type==='file'){const file=input.files[0];input.value='';if(file)loadPhoto(file);}
  if(input.matches('[data-correction]')&&scan.rows){scan.rows[Number(input.dataset.correction)].answer=Number(input.value)||null;}
 });
 root.showModal();
}
window.addEventListener('gyosi-open-scan',e=>open(e.detail?.choiceCount));
window.addEventListener('hashchange',stop);
