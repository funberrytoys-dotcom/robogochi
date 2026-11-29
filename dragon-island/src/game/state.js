// Saved progress of the island: crystals, friendship level and the dragon's needs.
const KEY='toysberry.island.v1';
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const XP_PER_LEVEL=lvl=>60+lvl*40;

function fresh(){return {gems:15,xp:0,level:1,needs:{hunger:.45,energy:.85,fun:.5},seen:Date.now(),treeTaps:0}}

export function createState(){
  let s;
  try{s={...fresh(),...JSON.parse(localStorage.getItem(KEY)||'{}')}}catch{s=fresh()}
  // Needs drift while the game is closed, but never into misery.
  const away=Math.min(8*3600,(Date.now()-(s.seen||Date.now()))/1000);
  s.needs.hunger=clamp(s.needs.hunger-away/5400,.15);s.needs.fun=clamp(s.needs.fun-away/7200,.2);s.needs.energy=clamp(s.needs.energy+away/3600,0,1);
  const listeners=new Set();let saveTimer=0;
  const emit=e=>listeners.forEach(f=>f(e));
  const api={
    get data(){return s},
    on(f){listeners.add(f);return()=>listeners.delete(f)},
    need(k,delta){s.needs[k]=clamp(s.needs[k]+delta);emit({type:'needs'})},
    // Reward: crystals + friendship. Returns true when a new level was reached.
    reward(gems=0,xp=0){
      s.gems+=gems;s.xp+=xp;let up=false;
      while(s.xp>=XP_PER_LEVEL(s.level)){s.xp-=XP_PER_LEVEL(s.level);s.level++;up=true}
      emit({type:'reward',gems,xp,levelUp:up});save();return up;
    },
    spend(n){if(s.gems<n)return false;s.gems-=n;emit({type:'reward',gems:-n,xp:0});save();return true},
    tick(dt,{sleeping}){
      s.needs.hunger=clamp(s.needs.hunger-dt/420);
      s.needs.fun=clamp(s.needs.fun-dt/360);
      s.needs.energy=clamp(s.needs.energy+(sleeping?dt/25:-dt/600));
      saveTimer+=dt;if(saveTimer>5){saveTimer=0;save()}
    },
    progress(){return s.xp/XP_PER_LEVEL(s.level)},
    reset(){s=fresh();save();emit({type:'reset'})},
    save
  };
  function save(){s.seen=Date.now();try{localStorage.setItem(KEY,JSON.stringify(s))}catch{}}
  addEventListener('pagehide',save);
  return api;
}
