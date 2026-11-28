'use strict';
const paintVineTitle=(()=>{
  const glyphs={
    'Д':['M8 77 Q22 66 28 12 L54 12 L66 77','M2 90 L2 77 Q37 73 73 77 L73 91'],
    'Р':['M13 82 Q11 45 13 12 L37 12 C66 11 68 52 37 52 L13 52'],
    'Е':['M61 12 L14 12 Q13 46 14 81 L62 81','M16 46 L50 46'],
    'В':['M13 81 L13 12 L37 12 C62 12 65 45 41 46 L15 46','M41 46 C71 45 71 81 41 81 L13 81'],
    'О':['M64 47 C64 16 51 10 37 10 C4 10 3 42 10 63 C16 87 47 90 57 71 C62 62 64 54 64 47'],
    'А':['M5 81 Q20 42 35 11 Q53 48 66 82','M17 57 L53 57'],
    'К':['M12 12 Q15 46 12 82','M62 12 Q39 32 14 48 L64 81'],
    'Н':['M13 12 L13 81','M62 12 L62 82','M14 45 Q37 42 61 45']
  };
  function trace(path){
    const node=document.createElementNS('http://www.w3.org/2000/svg','path');
    node.setAttribute('d',path);
    const length=node.getTotalLength();
    const count=Math.ceil(length/1.4);
    return Array.from({length:count+1},(_,index)=>{
      const {x,y}=node.getPointAtLength(length*index/count);
      return {x,y};
    });
  }
  const vines=Object.fromEntries(Object.entries(glyphs).map(([letter,strokes])=>[letter,strokes.map(trace)]));
  const runners=[
    trace('M44 965 Q76 958 96 936 Q132 909 198 927 Q230 939 251 927'),
    trace('M676 965 Q643 958 622 937 Q582 913 522 928 Q491 938 468 927')
  ];
  function grow(t,start,duration){
    const p=Math.min(1,Math.max(0,(t-start)/duration));
    return p*p*(3-2*p);
  }
  function leaf(ctx,x,y,angle,size,green){
    ctx.save();
    ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);
    ctx.fillStyle=green?'#b9d57b':'#f6d277';
    ctx.beginPath();ctx.moveTo(0,0);
    ctx.quadraticCurveTo(4,-8,14,-4);ctx.quadraticCurveTo(11,4,0,0);ctx.fill();
    ctx.strokeStyle=green?'#537842':'#9d763d';ctx.lineWidth=.7;
    ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(9,-2.5);ctx.stroke();
    ctx.restore();
  }
  function branch(ctx,points,p,index,secondary=false){
    const end=Math.floor(p*(points.length-1));
    if(end<1)return;
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.beginPath();ctx.moveTo(points[0].x,points[0].y);
    for(let i=1;i<=end;i++)ctx.lineTo(points[i].x,points[i].y);
    ctx.shadowColor='#291830d8';ctx.shadowBlur=secondary?4:7;ctx.shadowOffsetY=2;
    ctx.lineWidth=secondary?5:11;ctx.strokeStyle='#415c2f';ctx.stroke();
    ctx.shadowBlur=0;ctx.shadowOffsetY=0;
    ctx.lineWidth=secondary?2:6;
    const light=ctx.createLinearGradient(0,10,0,82);
    light.addColorStop(0,'#fff0a5');light.addColorStop(.5,'#efce75');light.addColorStop(1,'#9cc36d');
    ctx.strokeStyle=secondary?'#bfca75':light;ctx.stroke();
    for(let i=17;i<end-3;i+=29){
      const a=points[i],b=points[i+1],side=(i+index)%2?1:-1;
      const direction=Math.atan2(b.y-a.y,b.x-a.x)+side*.77;
      leaf(ctx,a.x,a.y,direction,Math.min(1.06,(end-i)/11),(i+index)%3!==0);
    }
  }
  function word(ctx,text,y,scale,start,spacing,time){
    const widthRun=(text.length-1)*spacing+74;
    let x=(720-widthRun*scale)/2;
    [...text].forEach((letter,index)=>{
      ctx.save();ctx.translate(x,y);ctx.scale(scale,scale);
      vines[letter].forEach((stroke,j)=>branch(ctx,stroke,grow(time,start+index*.077+j*.133,.60),index+j));
      ctx.restore();x+=spacing*scale;
    });
  }
  return (ctx,t)=>{
    if(t<12.23)return;
    const reveal=grow(t,12.23,.65);
    ctx.save();
    const shade=ctx.createRadialGradient(357,833,97,357,833,397);
    shade.addColorStop(0,`rgba(25,20,37,${reveal*.46})`);
    shade.addColorStop(1,'rgba(25,20,37,0)');
    ctx.fillStyle=shade;ctx.fillRect(0,415,720,820);
    word(ctx,'ДРЕВО',695,.85,12.29,83,t);
    word(ctx,'ДРАКОНОВ',792,.99,12.62,80,t);
    runners.forEach((stroke,i)=>branch(ctx,stroke,grow(t,13.05+i*.12,1.13),i,true));
    ctx.globalAlpha=grow(t,13.57,.57);
    ctx.fillStyle='#fff1ca';ctx.shadowColor='#261a35';ctx.shadowBlur=7;ctx.shadowOffsetY=2;
    ctx.font='600 30px Georgia, serif';
    ctx.textAlign='center';
    const letters=[...'СКОРО'];
    letters.forEach((letter,i)=>ctx.fillText(letter,360+(i-2)*30,958));
    ctx.restore();
  };
})();
