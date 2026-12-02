import { CHOICES, DIGITS, PLACES, numericResponse, questionNumber, questionRange } from './sheet.js';
import { SPECIMEN_ANCHORS, SPECIMEN_PAGE } from './specimen.js';

// A4 coordinates shared by the blank form and the image reader.
export const PAGE = {width: 840, height: 1188};
export const ANCHORS = [[44,46],[796,46],[796,1142],[44,1142]];
const CSAT_ANCHORS = [[44, 46], [1144, 46], [1144, 817], [44, 817]];
const COLUMNS = 4, ROWS = 25;
const markerHalf = 10;
const ROW_HEIGHT = 33;
const CHOICE_WIDTH = 141;
const DIGIT_WIDTH = 62;
const DIGIT_STEP = 79;

export function bubble(number,choice){
 const col=Math.floor((number-1)/ROWS),row=(number-1)%ROWS;
 return [80+col*185+choice*22,230+row*34];
}
const codeX=i=>122+i*15;
function formBits(code){return [1,0,1,...Array.from({length:7},(_,i)=>(code>>i)&1),0,1];}
function registrationMarks(anchors, code) {
 const markers = anchors.map(([x, y]) => `<rect x="${x - markerHalf}" y="${y - markerHalf}" width="20" height="20"/>`);
 const codes = formBits(code).map((bit, index) => bit ? `<rect x="${codeX(index) - 4}" y="42" width="8" height="8"/>` : '');
 return `<g fill="#141414">${markers.join('')}${codes.join('')}</g>`;
}

export function paperSVG(form){
 if (typeof form === 'object') return csatPaperSVG(form);
 const count = form;
 if(!Number.isInteger(count)||count<1||count>COLUMNS*ROWS)throw Error('객관식 문항 수를 확인해 주세요.');
 const rows=[];
 for(let n=1;n<=count;n++){
  const [x,y]=bubble(n,0);
  rows.push('<text x="'+(x-14)+'" y="'+(y+4)+'" fill="#4f514a" text-anchor="middle" font-size="13">'+n+'</text>');
  for(let c=1;c<=5;c++){
   const [cx,cy]=bubble(n,c);
   rows.push('<ellipse cx="'+cx+'" cy="'+cy+'" rx="7.4" ry="10.2" fill="white" stroke="#bf7972" stroke-width="1.2"/><text x="'+cx+'" y="'+(cy+3.5)+'" text-anchor="middle" font-size="10" fill="#c88f87">'+c+'</text>');
  }
  if(n%5===0)rows.push('<path d="M'+(x-32)+' '+(y+17)+'h166" stroke="#d7b8ad"/>');
 }
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 1188" font-family="sans-serif"><rect width="840" height="1188" fill="white"/>'+registrationMarks(ANCHORS,count)+'<text x="50" y="120" font-size="32" font-weight="700" fill="#284839">교시  ·  객관식 답안지</text><text x="52" y="159" font-size="15" fill="#4e564e">'+count+'문항　　각 문항에서 한 곳만 진하게 채우세요.</text><path d="M48 185H792" stroke="#b7776f" stroke-width="3"/>'+rows.join('')+'<text x="50" y="1096" font-size="14" fill="#5a655b">촬영할 때 네 모서리의 검은 사각형을 모두 포함하세요.</text></svg>';
}

function choicePoint(column, y, number, choice) {
 return [column.x + 26 + choice * 20, y + (number - column.first) * ROW_HEIGHT];
}

function digitPoint(block, index, place, digit) {
 return [block.x + index * DIGIT_STEP + 11 + place * 20, block.y + digit * ROW_HEIGHT];
}

function printedBubble(x, y, value) {
 return `<ellipse cx="${x}" cy="${y}" rx="6.6" ry="9.3" fill="white" stroke="#d678aa"/>
 <text x="${x}" y="${y + 3.2}" text-anchor="middle" font-size="9.5" fill="#cf79a6">${value}</text>`;
}

function printChoices(sheet, { title, columns, y }) {
 const top = y - 34;
 const firstX = columns[0].x;
 const width = columns.at(-1).x + CHOICE_WIDTH - firstX;
 const heading = title ? `<rect x="${firstX}" y="${top - 20}" width="${width}" height="20" fill="${sheet.color}" fill-opacity=".09"/>
 <rect x="${firstX}" y="${top - 20}" width="${width}" height="20" fill="none" stroke="${sheet.color}"/>
 <text x="${firstX + width / 2}" y="${top - 5}" text-anchor="middle" letter-spacing="4">${title}</text>` : '';
 return heading + columns.map((column) => {
  const {first, last, x} = column;
  const height = (last - first + 1) * ROW_HEIGHT + 17.5;
  const rows = questionRange(first, last).map((number) => {
   const rowY = choicePoint(column, y, number, 1)[1];
   const label = questionNumber(sheet, number);
   const rule = label % 5 === 0 && number < last
    ? `<path d="M${x} ${rowY + ROW_HEIGHT / 2}h${CHOICE_WIDTH}" stroke="${sheet.color}"/>` : '';
   return `<text x="${x + 16}" y="${rowY + 4}" text-anchor="middle" font-weight="${label % 5 === 0 ? 'bold' : 'normal'}">${label}</text>` +
    CHOICES.map(choice => printedBubble(...choicePoint(column, y, number, choice), choice)).join('') + rule;
  });
  return `<rect x="${x}" y="${top}" width="${CHOICE_WIDTH}" height="${height}" rx="4" fill="none" stroke="${sheet.color}"/>
   <rect x="${x}" y="${top}" width="32" height="${height}" fill="${sheet.color}" fill-opacity=".08"/>
   <path d="M${x + 32} ${top}v${height} M${x} ${y - ROW_HEIGHT / 2}h${CHOICE_WIDTH}" stroke="${sheet.color}"/>
   <text x="${x + 4}" y="${y - 21}" font-size="11">문번</text><text x="${x + 86}" y="${y - 21}" text-anchor="middle" letter-spacing="6">답란</text>` + rows.join('');
 }).join('');
}

function printShortAnswers(sheet, block) {
 return block.numbers.map((number, index) => {
  const [left, y] = [block.x + index * DIGIT_STEP, block.y];
  const top = y - 47;
  const height = 10 * ROW_HEIGHT + 30.5;
  return `<rect x="${left}" y="${top}" width="${DIGIT_WIDTH}" height="${height}" rx="4" fill="none" stroke="${sheet.color}"/>
   <text x="${left + DIGIT_WIDTH / 2}" y="${top + 14}" text-anchor="middle" font-weight="bold">${number}번</text>
   <path d="M${left} ${top + 19}h${DIGIT_WIDTH} M${left} ${top + 30.5}h${DIGIT_WIDTH}" stroke="${sheet.color}"/>
   <path d="M${left + 21} ${top + 19}v${height - 19} M${left + 41} ${top + 19}v${height - 19}" stroke="#cc8aab" stroke-dasharray="3 2"/>` +
   PLACES.map((place, column) => `<text x="${left + 11 + column * 20}" y="${top + 28}" text-anchor="middle" font-size="9">${place}</text>` +
    DIGITS.slice(column === 0 ? 1 : 0).map(digit => printedBubble(...digitPoint(block, index, column, digit), digit)).join('')).join('');
 }).join('');
}

function printCandidate(sheet) {
 const xFor = column => 107 + column * 21 + (column >= 4 ? 14 : 0);
 const numberMarks = Array.from({length: 8}, (_, column) => {
  const x = xFor(column);
  return `<rect x="${x - 10}" y="321" width="21" height="337" fill="none" stroke="#d89cb9" stroke-dasharray="3 2"/>
   <path d="M${x - 10} 349h21" stroke="#d89cb9"/>` +
   DIGITS.slice(column === 0 ? 1 : 0).map(digit => printedBubble(x, 367 + digit * 30, digit)).join('');
 }).join('');
 const booklet = sheet.hasBooklet ? `<rect x="298" y="349" width="63" height="124" rx="4" fill="none" stroke="${sheet.color}"/>
   <text x="329" y="370" text-anchor="middle">문형</text><path d="M298 380h63" stroke="${sheet.color}"/>
   <text x="305" y="405" font-size="11">홀수형</text><text x="305" y="446" font-size="11">짝수형</text>
   ${printedBubble(350, 401, '')}${printedBubble(350, 442, '')}` : '';
 return `<rect x="97" y="163" width="264" height="67" rx="4" fill="none" stroke="${sheet.color}"/>
  <path d="M153 163v67 M153 197h208" stroke="${sheet.color}"/>
  <text x="125" y="190" text-anchor="middle">필적</text><text x="125" y="210" text-anchor="middle">확인란</text>
  <rect x="97" y="252" width="182" height="69" rx="4" fill="none" stroke="${sheet.color}"/>
  <path d="M151 252v34 M97 286h182" stroke="${sheet.color}"/>
  <text x="105" y="275">성명</text><text x="188" y="308" text-anchor="middle" letter-spacing="4">수험번호</text>
  ${numberMarks}<text x="187" y="339" text-anchor="middle">–</text>${booklet}`;
}

function csatPaperSVG(sheet) {
 const shortGuide = sheet.short ? `<rect x="690" y="81" width="211" height="160" rx="4" fill="none" stroke="${sheet.color}"/>
  <text x="702" y="105" font-weight="bold">단답형 답란 표기 방법</text>
  <text x="702" y="130" font-size="12">백·십·일의 자리에 맞게 마킹하세요.</text>
  <text x="702" y="151" font-size="12">98은 십에 9, 일에 8을 표시합니다.</text>
  <text x="702" y="172" font-size="12">6은 일에 6을 표시합니다.</text>
  <text x="702" y="193" font-size="12">십에 0을 함께 표시해도 됩니다.</text>` : '';
 const instructions = sheet.subjectId === 'inquiry'
  ? '수험표에 표시된 순서대로 제1선택부터 답안을 마킹하세요.'
  : sheet.short ? '객관식은 한 곳, 단답형은 자릿수에 맞게 마킹하세요.'
  : '문번과 답란을 확인하고 한 문항에 한 곳만 마킹하세요.';
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1188 840" font-family="sans-serif">
  <rect width="1188" height="840" fill="white"/>
  ${registrationMarks(CSAT_ANCHORS, sheet.code)}
  <g fill="${sheet.color}" font-size="13">
  <text x="97" y="92" font-size="17" font-weight="bold">2027학년도 수능형 연습 답안지</text>
  <text x="97" y="133" font-size="${sheet.period === 5 ? 23 : 28}" font-weight="bold">${sheet.period}교시 ${sheet.area} 영역</text>
  <text x="390" y="54" fill="#303633" font-size="12">${instructions}</text>
  ${printCandidate(sheet)}
  <text x="97" y="705" font-size="12">사진으로 읽을 때 네 모서리의 검은</text>
  <text x="97" y="723" font-size="12">사각형이 모두 보이게 촬영하세요.</text>
  <text x="97" y="786" font-size="13" font-weight="bold">교시 · OMR 연습용</text>
  ${shortGuide}
  ${sheet.groups.map(group => printChoices(sheet, group)).join('')}
  ${(sheet.shortBlocks ?? []).map(block => printShortAnswers(sheet, block)).join('')}
  </g></svg>`;
}

// Solve the eight linear constraints of a projective map with partial pivoting.
export function projection(corners, anchors = ANCHORS){
 const matrix=[];
 for(let i=0;i<4;i++){
  const [x,y]=anchors[i],[u,v]=corners[i];
  matrix.push([x,y,1,0,0,0,-x*u,-y*u,u],[0,0,0,x,y,1,-x*v,-y*v,v]);
 }
 for(let col=0;col<8;col++){
  let pivot=col;
  for(let j=col+1;j<8;j++)if(Math.abs(matrix[j][col])>Math.abs(matrix[pivot][col]))pivot=j;
  [matrix[col],matrix[pivot]]=[matrix[pivot],matrix[col]];
  const scale=matrix[col][col];
  if(Math.abs(scale)<1e-8)throw Error('모서리 네 곳을 다시 지정해 주세요.');
  for(let k=col;k<9;k++)matrix[col][k]/=scale;
  for(let j=0;j<8;j++){
   if(j===col)continue;
   const factor=matrix[j][col];
   for(let k=col;k<9;k++)matrix[j][k]-=factor*matrix[col][k];
  }
 }
 const [a,b,c,d,e,f,g,h]=matrix.map(row=>row[8]);
 return (x,y)=>[(a*x+b*y+c)/(g*x+h*y+1),(d*x+e*y+f)/(g*x+h*y+1)];
}
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function sample(image,point){
 const x=Math.round(point[0]),y=Math.round(point[1]);
 if(x<0||x>=image.width||y<0||y>=image.height)return 255;
 return image.data[(y*image.width+x)*4];
}
function candidates(image, narrow){
 const {width:w,height:h,data}=image,total=w*h,mask=new Uint8Array(total),queue=new Int32Array(total);
 // The red channel suppresses the light red printed bubbles and digits.
 let sum=0;
 for(let i=0;i<total;i+=16)sum+=data[i*4];
 const cutoff=Math.max(50,Math.min(146,.58*sum/Math.ceil(total/16)));
 for(let i=0;i<total;i++)mask[i]=Number(data[i*4]<cutoff);
 const out=[];
 for(let i=0;i<total;i++){
  if(!mask[i])continue;
  let begin=0,end=1,minX=w,maxX=0,minY=h,maxY=0;queue[0]=i;mask[i]=0;
  const push=(n)=>{if(mask[n]){mask[n]=0;queue[end++]=n;}};
  while(begin<end){
   const v=queue[begin++],x=v%w,y=Math.floor(v/w);
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);
   if(x>0)push(v-1);if(x+1<w)push(v+1);if(y>0)push(v-w);if(y+1<h)push(v+w);
  }
  const bw=maxX-minX+1,bh=maxY-minY+1,shape=bw/bh,fill=end/(bw*bh);
  const aspect = narrow ? .28 : .5;
  if(end>total*(narrow ? .000035 : .00007) && end<total*.005 && fill>.60 && shape>aspect && shape<1/aspect && bw>=5 && bh>=5){
   out.push({p:[(maxX+minX)/2,(maxY+minY)/2],area:end,quality:fill/(1+Math.abs(Math.log(shape)))});
  }
 }
 return out;
}
function codeMatches(image,map,code,anchors){
 const expected=formBits(code);
 const localWhite=sample(image,map(117,62));
 const ink=sample(image,map(...anchors[0]));
 if(localWhite-ink<65)return false;
 return expected.every((b,i)=>{
  const values=[-1,0,1].map(dx=>sample(image,map(codeX(i)+dx,46))).sort((a,b)=>a-b);
  return Number(values[1]<(localWhite+ink)*.5)===b;
 });
}
function locateRegisteredForm(image, anchors, verify, narrow = false) {
 const all=candidates(image,narrow);
 const ideals=[[0,0],[image.width,0],[image.width,image.height],[0,image.height]];
 const options=ideals.map(([x,y])=>all.filter(({p})=>(x===0?p[0]<image.width*.6:p[0]>image.width*.4)&&(y===0?p[1]<image.height*.6:p[1]>image.height*.4))
   .sort((a,b)=>distance(a.p,[x,y])/(a.quality+.3)-distance(b.p,[x,y])/(b.quality+.3)).slice(0,5));
 for(const a of options[0])for(const b of options[1])for(const c of options[2])for(const d of options[3]){
  const group=[a,b,c,d],areas=group.map(k=>k.area);
  if(Math.max(...areas)>3.6*Math.min(...areas)||new Set(group).size!==4)continue;
  const pts=group.map(k=>k.p);
  for(let i=0;i<4;i++){
   const corners=pts.slice(i).concat(pts.slice(0,i));
   try{if(verify(projection(corners,anchors)))return corners;}catch{}
  }
 }
 return null;
}

export function locateForm(image,form){
 const legacy = typeof form === 'number';
 const anchors = legacy ? ANCHORS : CSAT_ANCHORS;
 const code = legacy ? form : form.code;
 return locateRegisteredForm(image, anchors, map => codeMatches(image, map, code, anchors));
}

function classifyMarks(values, strength, uncertainThreshold = .18) {
 const marks = [];
 let uncertain = false;
 for (const value of values) {
  const fill = strength(value);
  if (fill >= .49) marks.push(value);
  else if (fill > uncertainThreshold) uncertain = true;
 }
 if (marks.length > 1) return {answer: null, status: 'multiple'};
 if (uncertain) return {answer: null, status: 'uncertain'};
 return marks.length ? {answer: marks[0], status: 'marked'} : {answer: null, status: 'blank'};
}

function readMarks(image, map, values, point) {
 return classifyMarks(values, value => {
  const [x, y] = point(value);
  const refs = [[-10,0],[10,0],[0,-13],[0,13]].map(([dx,dy]) => sample(image, map(x+dx,y+dy))).sort((a,b) => a-b);
  const paper = refs[2];
  let dark = 0;
  for (let dx = -4; dx <= 4; dx += 2) {
   for (let dy = -6; dy <= 6; dy += 2) {
    if (sample(image, map(x+dx,y+dy)) < paper * .68) dark += 1;
   }
  }
  return dark / 35;
 });
}

function readNumber(marks) {
 const digits = marks.map(mark => mark.answer);
 const answer = numericResponse(digits);
 if (marks.some(mark => mark.status === 'multiple')) {
  return {answer: null, status: 'multiple', digits: [null, null, null]};
 }
 if (marks.some(mark => mark.status === 'uncertain') || (answer === null && digits.some(digit => digit !== null))) {
  return {answer: null, status: 'uncertain', digits: [null, null, null]};
 }
 return {answer, status: answer === null ? 'blank' : 'marked', digits};
}

export function readForm(image, corners, form) {
 const legacy = typeof form === 'number';
 const anchors = legacy ? ANCHORS : CSAT_ANCHORS;
 const code = legacy ? form : form.code;
 const map = projection(corners, anchors);
 if (!codeMatches(image, map, code, anchors)) {
  throw Error('양식의 종류 또는 기준점이 맞지 않아요. 인쇄할 때 선택한 답안지 형식과 네 모서리를 확인해 주세요.');
 }
 if (legacy) {
  return Array.from({length: form}, (_, index) => readMarks(image, map, CHOICES, choice => bubble(index + 1, choice)));
 }

 const rows = Array(form.count);
 for (const {columns, y} of form.groups) {
  for (const column of columns) {
   for (const number of questionRange(column.first, column.last)) {
    rows[number - 1] = readMarks(image, map, CHOICES, choice => choicePoint(column, y, number, choice));
   }
  }
 }
 for (const block of form.shortBlocks ?? []) {
  for (const [index, number] of block.numbers.entries()) {
   const marks = PLACES.map((_, place) => readMarks(image, map, DIGITS.slice(place === 0 ? 1 : 0),
    digit => digitPoint(block, index, place, digit)));
   rows[number - 1] = readNumber(marks);
  }
 }
 return rows;
}

const topBars = [70.8, 84.8, 98.8, 112.7, 126.8, 154.8, 168.8, 182.8, 196.8, 771.15];
const topGaps = [77.8, 91.8, 105.8, 119.8, 140.8, 147.8, 161.8, 175.8, 189.8, 764.15];
const sideBars = [545.0, 533.5, 521.67, 510.0, 498.33, 486.67];
const median = numbers => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

function specimenLevels(image, map, specimen) {
 const top = topBars.map(x => sample(image, map(x, 18.8)));
 const gaps = topGaps.map(x => sample(image, map(x, 18.8)));
 const ink = median(SPECIMEN_ANCHORS.map(([x, y]) => sample(image, map(x, y))));
 const paper = median([...gaps]);
 if (paper - ink < 70) return null;

 const dark = (paper + ink) / 2;
 if (top.filter(value => value < dark).length < top.length - 1 || gaps.some(value => value < dark)) return null;
 const exactArea = sideBars.every((y, index) =>
  (sample(image, map(771.15, y)) < dark) === (index < specimen.sideMarkCount));
 return exactArea ? {ink, paper} : null;
}

export function locateSpecimen(image, specimen) {
 return locateRegisteredForm(image, SPECIMEN_ANCHORS, map => specimenLevels(image, map, specimen), true);
}

function readSpecimenMarks(image, map, reference, {ink, paper}, points, values) {
 const referenceGreen = (x, y) => {
  const px = Math.round(x * reference.width / SPECIMEN_PAGE.width);
  const py = Math.round(y * reference.height / SPECIMEN_PAGE.height);
  return reference.data[(py * reference.width + px) * 4 + 1];
 };
 return classifyMarks(values.filter((_, index) => points[index]), value => {
  const [x, y] = points[values.indexOf(value)];
  const around = [[-6, 0], [6, 0], [0, -7], [0, 7]];
  const local = around.filter(([dx, dy]) => referenceGreen(x + dx, y + dy) > 205)
   .map(([dx, dy]) => sample(image, map(x + dx, y + dy)));
  const white = local.length ? median(local) : paper;
  const cutoff = ink + Math.max(white - ink, 65) * .25;
  let dark = 0;
  let count = 0;
  for (const dx of [-1.55, -.78, 0, .78, 1.55]) {
   for (const dy of [-2.8, -1.4, 0, 1.4, 2.8]) {
    // Leave out the bubble's printed digit, including on grayscale copies.
    if (referenceGreen(x + dx, y + dy) < 91) continue;
    count += 1;
    if (sample(image, map(x + dx, y + dy)) < cutoff) dark += 1;
   }
  }
  return count ? dark / count : 0;
 }, .28);
}

export function readSpecimen(image, corners, specimen, reference) {
 const map = projection(corners, SPECIMEN_ANCHORS);
 const levels = specimenLevels(image, map, specimen);
 if (!levels) return null;
 const read = (points, values) => readSpecimenMarks(image, map, reference, levels, points, values);
 return specimen.questions.map(({choices, digits}) => choices
  ? read(choices, CHOICES)
  : readNumber(digits.map(column => read(column, DIGITS))));
}
