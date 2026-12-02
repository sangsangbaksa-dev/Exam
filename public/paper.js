// A4 coordinates shared by the blank form and the image reader.
export const PAGE = {width: 840, height: 1188};
export const ANCHORS = [[44,46],[796,46],[796,1142],[44,1142]];
const COLUMNS = 4, ROWS = 25;
const markerHalf = 10;
export function bubble(number,choice){
 const col=Math.floor((number-1)/ROWS),row=(number-1)%ROWS;
 return [80+col*185+choice*22,230+row*34];
}
const codeX=i=>122+i*15;
function countBits(count){return [1,0,1,...Array.from({length:7},(_,i)=>(count>>i)&1),0,1];}
export function paperSVG(count){
 if(!Number.isInteger(count)||count<1||count>COLUMNS*ROWS)throw Error('객관식 문항 수를 확인해 주세요.');
 const markers=ANCHORS.map(([x,y])=>'<rect x="'+(x-markerHalf)+'" y="'+(y-markerHalf)+'" width="20" height="20"/>');
 const codes=countBits(count).map((bit,i)=>bit?'<rect x="'+(codeX(i)-4)+'" y="42" width="8" height="8"/>':'');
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
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 840 1188" font-family="sans-serif"><rect width="840" height="1188" fill="white"/><g fill="#141414">'+markers.join('')+codes.join('')+'</g><text x="50" y="120" font-size="32" font-weight="700" fill="#284839">교시  ·  객관식 답안지</text><text x="52" y="159" font-size="15" fill="#4e564e">'+count+'문항　　각 문항에서 한 곳만 진하게 채우세요.</text><path d="M48 185H792" stroke="#b7776f" stroke-width="3"/>'+rows.join('')+'<text x="50" y="1096" font-size="14" fill="#5a655b">촬영할 때 네 모서리의 검은 사각형을 모두 포함하세요.</text></svg>';
}

// Solve the eight linear constraints of a projective map with partial pivoting.
export function projection(corners){
 const matrix=[];
 for(let i=0;i<4;i++){
  const [x,y]=ANCHORS[i],[u,v]=corners[i];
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
function candidates(image){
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
  if(end>total*.00007 && end<total*.005 && fill>.60 && shape>.5 && shape<2 && bw>=5 && bh>=5){
   out.push({p:[(maxX+minX)/2,(maxY+minY)/2],area:end,quality:fill/(1+Math.abs(Math.log(shape)))});
  }
 }
 return out;
}
function codeMatches(image,map,count){
 const expected=countBits(count);
 const localWhite=sample(image,map(117,62));
 const ink=sample(image,map(...ANCHORS[0]));
 if(localWhite-ink<65)return false;
 return expected.every((b,i)=>{
  const values=[-1,0,1].map(dx=>sample(image,map(codeX(i)+dx,46))).sort((a,b)=>a-b);
  return Number(values[1]<(localWhite+ink)*.5)===b;
 });
}
export function locateForm(image,count){
 const all=candidates(image);
 const ideals=[[0,0],[image.width,0],[image.width,image.height],[0,image.height]];
 const options=ideals.map(([x,y])=>all.filter(({p})=>(x===0?p[0]<image.width*.6:p[0]>image.width*.4)&&(y===0?p[1]<image.height*.6:p[1]>image.height*.4))
   .sort((a,b)=>distance(a.p,[x,y])/(a.quality+.3)-distance(b.p,[x,y])/(b.quality+.3)).slice(0,5));
 for(const a of options[0])for(const b of options[1])for(const c of options[2])for(const d of options[3]){
  const group=[a,b,c,d],areas=group.map(k=>k.area);
  if(Math.max(...areas)>3.6*Math.min(...areas)||new Set(group).size!==4)continue;
  const pts=group.map(k=>k.p);
  for(let i=0;i<4;i++){
   const corners=pts.slice(i).concat(pts.slice(0,i));
   try{if(codeMatches(image,projection(corners),count))return corners;}catch{}
  }
 }
 return null;
}
export function readForm(image,corners,count){
 const map=projection(corners);
 if(!codeMatches(image,map,count))throw Error('양식의 문항 수 또는 기준점이 맞지 않아요. 인쇄할 때 선택한 객관식 문항 수와 네 모서리를 확인해 주세요.');
 return Array.from({length:count},(_,index)=>{
  const strength=[];
  for(let choice=1;choice<=5;choice++){
   const [x,y]=bubble(index+1,choice);
   const refs=[[-10,0],[10,0],[0,-13],[0,13]].map(([dx,dy])=>sample(image,map(x+dx,y+dy))).sort((a,b)=>a-b);
   const paper=refs[2];let dark=0,weight=0;
   for(let dx=-4;dx<=4;dx+=2)for(let dy=-6;dy<=6;dy+=2){
    const red=sample(image,map(x+dx,y+dy));
    if(red<paper*.68)dark++;
    weight++;
   }
   strength.push(dark/weight);
  }
  const marks=strength.map((s,i)=>s>=.49?i+1:null).filter(Boolean);
  const uncertain=strength.some(s=>s>.18&&s<.49);
  const answer=marks.length===1&&!uncertain?marks[0]:null;
  return {answer,status:answer?'marked':marks.length>1?'multiple':uncertain?'uncertain':'blank'};
 });
}
