export const CHANNELS = [
  {id:'room',name:'시험장 공기음',description:'낮게 이어지는 환기 소리'},
  {id:'pencil',name:'연필 필기',description:'가까운 자리에서 끊어지는 사각거림'},
  {id:'paper',name:'시험지 넘김',description:'간헐적으로 들리는 종이 마찰음'},
  {id:'cough',name:'마른기침',description:'인접한 좌석의 짧은 기침'},
  {id:'chair',name:'의자 움직임',description:'바닥을 스치는 낮은 마찰음'},
];
export const PROFILES = {
  quiet:{name:'조용한 교실',levels:[20,22,12,0,0],interval:24},
  standard:{name:'일반 고사장',levels:[30,48,44,35,25],interval:12},
  busy:{name:'소음 적응 훈련',levels:[43,65,70,64,54],interval:6}
};
export function defaultMix(){return {profile:'standard',levels:[...PROFILES.standard.levels],volume:55};}
export function normalizeMix(value){
 const fallback=defaultMix();
 const clamp=(v,d)=>Number.isFinite(Number(v))?Math.max(0,Math.min(100,Math.round(Number(v)))):d;
 return {profile:Object.hasOwn(PROFILES,value?.profile)?value.profile:fallback.profile,
  levels:fallback.levels.map((d,i)=>clamp(value?.levels?.[i],d)),volume:clamp(value?.volume,fallback.volume)};
}
export function pickEvent(levels,random=Math.random){
 const options=CHANNELS.slice(1).filter((_,i)=>levels[i+1]>0);
 return options.length?options[Math.min(options.length-1,Math.floor(random()*options.length))].id:null;
}
