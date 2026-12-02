import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ANCHORS,PAGE,bubble,projection,locateForm,readForm,paperSVG} from '../public/paper.js';

function imageOf(count, marks){
 const {width,height}=PAGE,data=new Uint8ClampedArray(width*height*4).fill(255);
 function rect(x,y,rx,ry){for(let i=x-rx;i<=x+rx;i++)for(let j=y-ry;j<=y+ry;j++){const k=(j*width+i)*4;data[k]=data[k+1]=data[k+2]=22;}}
 for(const [x,y] of ANCHORS)rect(x,y,10,10);
 const bits=[1,0,1,...Array.from({length:7},(_,i)=>(count>>i)&1),0,1];
 bits.forEach((b,i)=>{if(b)rect(122+i*15,46,4,4);});
 for(const [n,choice] of marks)rect(...bubble(n,choice),6,8);
 return {data,width,height};
}
test('form finder verifies registration bits and separates dark, blank and duplicate marks',()=>{
 const image=imageOf(45,[[1,3],[2,2],[2,4],[26,5],[45,1]]);
 const pts=locateForm(image,45);assert.ok(pts);assert.equal(locateForm(image,30),null);
 const rows=readForm(image,pts,45);
 assert.deepEqual(rows[0],{answer:3,status:'marked'});assert.equal(rows[1].status,'multiple');
 assert.equal(rows[2].status,'blank');assert.equal(rows[25].answer,5);assert.equal(rows[44].answer,1);
 assert.throws(()=>readForm(image,pts,30));assert.match(paperSVG(100),/100문항/);
});
test('perspective mapping places each printed corner at its photographed position',()=>{
 const shifted=[[150,90],[630,130],[720,890],[65,940]];
 const map=projection(shifted);
 ANCHORS.forEach(([x,y],i)=>assert.ok(Math.hypot(map(x,y)[0]-shifted[i][0],map(x,y)[1]-shifted[i][1])<.001));
});
