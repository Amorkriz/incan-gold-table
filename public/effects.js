import { t } from './i18n.js';
import { moments } from './moments.js';
import { relic } from './expedition.js';

const $=selector=>document.querySelector(selector);
const many=selector=>document.querySelectorAll(selector);
const easeOut='cubic-bezier(.2,.68,.27,1)';
const position=(x,y)=>`translate3d(${x}px,${y}px,0)`;
const paths={
  snake:['rotate(-14deg) translateX(-5%)','rotate(10deg) translateX(4%)','rotate(-5deg)','rotate(3deg)','none'],
  jaguar:['scale(.93)','scale(1.17) translateY(3%)','scale(.98)','none'],
  rocks:['translateY(-17%) rotate(-12deg)','translateY(5%) rotate(4deg)','translateY(-5%)','none'],
  bats:['translate(-12%,6%) rotate(-9deg)','translate(0,-9%) rotate(6deg)','translate(8%,2%) rotate(8deg)','none'],
  spiders:['translateY(-17%) rotate(3deg)','translateY(6%) rotate(-5deg)','translateY(-5%) rotate(3deg)','none']
};

function point(element){
  const r=element?.getBoundingClientRect();
  return r?.width && r.height ? {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}:null;
}
function visible(p){
  return p && p.x>=0 && p.x<=innerWidth && p.y>=0 && p.y<=innerHeight;
}

// An absolutely positioned, clipped overlay keeps short-lived particles out of
// the layout, touch targets and screen reader tree.
export function createEffects(audio, enabled=true) {
  const layer=$('#effects'), animations=new Set();
  const system=window.matchMedia('(prefers-reduced-motion: reduce)');
  const allowed=()=>enabled&&!system.matches&&typeof Element.prototype.animate==='function';
  let earliestReveal=0,originY=0;
  function clearMotion(){
    for(const a of animations)a.cancel();
    animations.clear();
    layer.replaceChildren();
  }
  function reset(){
    clearMotion();
    earliestReveal=0;
    audio.stop();
  }
  function updatePreference(){
    document.documentElement.classList.toggle('still',!allowed());
    if(!allowed())clearMotion();
    const control=$('#motion');
    if(!control)return;
    control.disabled=system.matches;
    control.setAttribute('aria-checked',String(allowed()));
    control.querySelector('b').textContent=system.matches?t('系统已减弱动态效果','Reduced motion is enabled on this device'):enabled?t('牌桌动效已开启','Animations on'):t('牌桌动效已关闭','Animations off');
  }
  updatePreference();
  system.addEventListener?.('change',updatePreference);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)reset()});
  window.addEventListener('pagehide',reset);
  // Projected paths are valid only while the viewport stays in place.
  window.addEventListener('resize',clearMotion);
  window.addEventListener('scroll',()=>{
    if(layer.childElementCount && Math.abs(window.scrollY-originY)>2)layer.replaceChildren();
  },{passive:true});

  function animate(el,id,frames,duration,delay=0,easing=easeOut){
    if(!el)return;
    const transient=el.parentElement===layer;
    const animation=el.animate(frames,{id,duration,delay,fill:transient?'both':'backwards',easing});
    animations.add(animation);
    const remove=()=>{animations.delete(animation);if(transient)el.remove()};
    animation.finished.then(remove,remove);
  }
  function sprite(cls,p,w,h=w,src){
    const el=document.createElement(src?'img':'span');
    el.className=cls;
    if(src){el.src=src;el.alt=''}
    Object.assign(el.style,{left:p.x-w/2+'px',top:p.y-h/2+'px',width:w+'px',height:h+'px'});
    layer.append(el);
    return el;
  }
  function pop(el,delay,scale=1.18){
    animate(el,'accent',{transform:['scale(1)',`scale(${scale})`,'scale(.97)','scale(1)']},380,delay);
  }
  function halo(p,delay,cls=''){
    if(!visible(p))return;
    const ring=sprite('fx-ring '+cls,p,Math.min(p.w,p.h)*1.1);
    animate(ring,'ripple',{transform:['scale(.6)','scale(1.7)'],opacity:[.9,0]},520,delay);
  }
  function sparkle(p,delay,n=8,cls=''){
    if(!visible(p))return;
    for(let j=0;j<n;j++){
      const a=2*Math.PI*(j+.2)/n, radius=p.w*(.46+.14*(j%2));
      const x=radius*Math.cos(a),y=radius*Math.sin(a);
      const star=sprite('fx-star '+cls,p,9+5*(j%3));
      animate(star,'sparkle',[
        {opacity:0,transform:position(x*.53,y*.53)+' scale(.15) rotate(-30deg)'},
        {opacity:1,transform:position(x,y)+' scale(1) rotate(0deg)',offset:.38},
        {opacity:0,transform:position(x*1.22,y*1.22-9)+' scale(.22) rotate(45deg)'}
      ],480+j%3*62,delay+32*j);
    }
  }

  // A short arcing flight with independent depth and rotation. Never substitute
  // flying markers for the authoritative totals, which update immediately.
  function flight(src,from,to,delay,size=26){
    if(!visible(from)||!visible(to))return;
    const el=sprite('fx-loot',from,size,size,src);
    const dx=to.x-from.x,dy=to.y-from.y,h=Math.min(80,28+Math.abs(dx)*.24);
    const frames=Array.from({length:13},(_,index)=>{
      const t=index/12;
      return {transform:position(dx*t,dy*t-4*h*t*(1-t))+
        ` rotate(${36*t-14}deg) scale(${.65+.53*Math.sin(Math.PI*t)})`,
        opacity:Math.min(1,6*t,7*(1-t))};
    });
    animate(el,'loot-flight',frames,490,delay,'cubic-bezier(.29,.05,.55,1)');
  }
  function gain(el,amount,delay){
    const p=point(el);
    if(!amount||!visible(p))return;
    pop(el,delay,1.32);
    const label=sprite('fx-gain',p,51,25);
    label.textContent='+'+amount;
    animate(label,'gain',[
      {opacity:0,transform:'translateY(-4px) scale(.7)'},
      {opacity:1,transform:'translateY(-22px) scale(1)',offset:.3},
      {opacity:1,transform:'translateY(-29px)',offset:.7},
      {opacity:0,transform:'translateY(-44px) scale(.9)'}
    ],760,delay);
  }
  function flip(g,p,at){
    const focus=$('.focusCard'),pile=point($('.stackSpot img'));
    if(!focus||!p||!pile)return;
    focus.dataset.fxTurn=String(g.turn);
    const x=pile.x-p.x,y=pile.y-p.y,s=pile.w/p.w;
    const top=-p.h*.12;
    const transform=(dx,dy,roll,yaw,scale)=>
      `perspective(690px) ${position(dx,dy)} rotateZ(${roll}deg) rotateY(${yaw}deg) scale(${scale})`;
    const back=sprite('fx-back',p,p.w,p.h,'card-back.svg');
    animate(back,'quest-back',[
      {transform:transform(x,y,-8,0,s)},
      {transform:transform(.75*x,top*.66,-14,16,(s+1)/2),offset:.48},
      {transform:transform(.36*x,top,-7,90,1)}
    ],215,at,'linear');
    animate(focus,'quest-flip',[
      {opacity:0,transform:transform(.36*x,top,-7,-90,1)},
      {opacity:1,transform:transform(-2,-4,2,-12,1.05),offset:.65},
      {opacity:1,transform:transform(0,0,0,0,1)}
    ],270,at+210,easeOut);
    animate($('.drawNews'),'card-news',{opacity:[0,1],transform:['translateY(4px)','none']},205,at+250);
    pop([...many('.recent .tile:not(.unrevealed)')].at(-1),at+290,1.09);
  }
  function item(room,p,at){
    const g=room.game,c=g.path.at(-1),mine=g.seats[room.me];
    const img=$('.focusCard .questCard img');
    if(c.kind==='hazard'){
      animate(img,'hazard-'+c.value,{transform:paths[c.value]},450,at+115);
      pop($('[data-hazard="'+c.value+'"]'),at+150,1.13);
      return;
    }
    const gem=c.kind==='treasure', icon=gem?'gem':relic(c.value);
    sparkle(p,at+95,gem?6:11,gem?'aqua':'');
    animate(img,'find',{transform:gem?['scale(.85)','scale(1.10)','none']:
      ['translateY(5px) scale(.8)','translateY(-7px) scale(1.09)','translateY(-4px)','none']},
      gem?410:800,at+95);
    if(!gem){
      halo(p,at+110);
      if(g.available.includes(c.value)){
        flight('art/'+icon+'.svg',p,point($('.onPath>b')),at+300,36);
        pop($('.onPath>b'),at+740);
      }
      return;
    }
    if(c.left){
      flight('art/gem.svg',p,point($('.onPath strong')),at+90);
      pop($('.onPath strong'),at+510);
    }
    if(c.share && mine.active){
      const personal=$('[data-purse="carry"] b');
      const end=point(personal);
      for(let j=0;j<Math.min(3,c.share);j++)flight('art/gem.svg',p,end,at+125+60*j);
      gain(personal,c.share,at+510);
    }
    if(c.share)many('.crewRow').forEach(el=>{
      if(g.seats[el.dataset.player]?.active)pop(el.querySelector('.cargo'),at+420,1.1);
    });
  }
  // All votes become public together. Walk the portraits from the crew
  // to their two destinations during the existing reveal window.
  function showRoutes(room,at){
    const tags=[...many('#app .routeTag')];
    if(!tags.length)return;
    const pace=Math.min(215,790/Math.max(1,tags.length-1));
    tags.forEach((tag,index)=>{
      const id=tag.dataset.routeSeat;
      const row=$('#app [data-player="'+id+'"]');
      const start=point(row?.querySelector('.face'));
      const dest=point(tag.querySelector('.face'));
      const delay=at+60+index*pace;
      const lost=tag.closest('.routeLane').dataset.route==='lost';
      const back=tag.closest('.routeLane').dataset.route==='B';
      const tint=lost?'#ffd1bd':back?'#bce7c8':'#ffe194';
      animate(row,'watch-explorer',[
        {boxShadow:'0 0 0 0 transparent'},{boxShadow:'0 0 0 3px '+tint,backgroundColor:tint,offset:.32},
        {boxShadow:'0 0 0 0 transparent'}
      ],750,delay);
      const moving=visible(start)&&visible(dest);
      if(moving)flight(tag.querySelector('.face').src,start,dest,delay,34);
      const landed=delay+(moving?300:45);
      animate(tag,'explorer-route',[
        {opacity:0,transform:`translate(${back?12:-12}px,5px) scale(.85)`},
        {opacity:1,transform:'translate(0,0) scale(1.06)',offset:.64},
        {opacity:1,transform:'none'}
      ],390,landed);
      if(!room.game || lost || !back)return;
      const payout=tag.querySelector('b');
      if(room.game.seats[id].secured){
        flight('art/gem.svg',point($('.onPath strong')),point(payout),landed+60,20);
        pop(payout,landed+355,1.2);
      }
      const artifact=tag.querySelector('em');
      if(artifact)pop(artifact,landed+430,1.17);
    });
  }
  function reveal(g,at){
    animate($('.gameFeedback'),'choices-revealed',{opacity:[.35,1],transform:['translateY(6px)','none']},230,at);
    many('.crewRow').forEach(el=>{
      if(!g.seats[el.dataset.player]?.choice)return;
      animate(el.querySelector('.state'),'turn-badge',{transform:[
        'perspective(230px) rotateX(-87deg)','perspective(230px) rotateX(8deg)','none']},330,at);
    });
  }
  function bank(room,at){
    const g=room.game;
    for(const id of g.result.exit){
      const row=$('.crewRow[data-player="'+id+'"]');
      pop(row?.querySelector('.face'),at,1.14);
      const mine=id===room.me;
      const dest=mine?$('[data-purse="bank"] b'):row?.querySelector('.cargo');
      if(mine && g.seats[id].secured>g.result.bonus){
        flight('art/gem.svg',point($('[data-purse="carry"] b')),point(dest),at);
      }
      if(g.result.bonus)flight('art/gem.svg',point($('.onPath strong')),point(dest),at+70);
      if(mine)gain(dest,g.seats[id].secured,at+415);
    }
  }
  function claim(room,at){
    const g=room.game,id=g.result.exit[0];
    const dest=id===room.me?$('[data-purse="artifact"] b'):$('[data-player="'+id+'"] .cargo');
    g.result.claimed.forEach((value,j)=>{
      flight('art/'+relic(value)+'.svg',point($('.onPath>b')),point(dest),at+j*85,34);
    });
    if(id===room.me)gain(dest,g.result.claimed.reduce((a,b)=>a+b,0),at+400);
    sparkle(point(dest),at+410,6);
  }
  function disaster(p,at){
    animate($('.vault'),'collapse',{transform:[
      'translate(0)','translate(-4px,1px)','translate(4px,-2px)','translate(-3px,2px)',
      'translate(2px,-1px)','translate(-1px,1px)','translate(0)']},430,at+85,'linear');
    halo(p,at+130,'rust');
    pop($('.struck'),at+130,1.16);
    many('.state.fled').forEach(el=>pop(el,at+280,1.08));
    animate($('.dangerText'),'lost',{opacity:[.25,1],transform:['translateY(-6px)','none']},320,at+185);
  }
  function finish(at){
    const crown=$('.laurel svg'),p=point(crown);
    animate(crown,'coronation',{transform:['translateY(-20px) scale(.7)','translateY(3px) scale(1.1)','none']},530,at);
    many('.finalRanks li').forEach((el,j)=>animate(el,'score',{opacity:[.3,1],transform:['translateY(9px)','none']},310,at+65*j));
    if(!visible(p))return;
    sparkle({...p,w:89},at+110,9);
    // The confetti has a common downward acceleration and varied launch speeds.
    for(let j=0;j<22;j++){
      const bit=sprite('fx-confetti',p,6+j%4,10+j%4);
      const vx=(j%2?1:-1)*(56+(j*43)%142),vy=-160-(j*73)%210;
      const frames=Array.from({length:21},(_,step)=>{
        const t=step/20;
        return {transform:position(vx*t,vy*t+529*t*t)+` rotate(${j*17+t*480}deg) rotateY(${t*720}deg)`,
          opacity:Math.min(1,t*10,(1-t)*3)};
      });
      animate(bit,'celebrate',frames,1120,at+100+j%5*38,'linear');
    }
  }
  function play(previous,room,entering){
    if(document.hidden)return;
    const cues=moments(previous,room,{entering,settleAfter:Math.max(0,earliestReveal-performance.now())});
    if(!cues.length)return;
    if(cues.some(c=>c.name==='deal')){
      reset();
      earliestReveal=performance.now()+cues.find(c=>c.name==='deal').at+460;
    }
    originY=window.scrollY;
    const motion=allowed(),g=room.game;
    const p=motion?point($('.focusCard')):null;
    for(const {name,at} of cues){
      audio.play(name,at/1000);
      if(!motion)continue;
      switch(name){
        case 'round': pop($('.relicTrack .current'),at,1.18);break;
        case 'deal': flip(g,p,at);break;
        case 'disaster': disaster(p,at);showRoutes(room,at+230);break;
        case 'reveal': reveal(g,at);showRoutes(room,at);break;
        case 'bank': bank(room,at);break;
        case 'claim': claim(room,at);break;
        case 'safe': pop($('.nextRelic img'),at);break;
        case 'win': case 'finish': finish(at);break;
        default: item(room,p,at);
      }
    }
  }
  return {reset,updatePreference,
    showVote(room){
      if(!allowed()||document.hidden||!room.ballot?.revealed)return;
      try{clearMotion();originY=window.scrollY;showRoutes(room,0)}catch{clearMotion()}
    },
    toggle(){enabled=!enabled;updatePreference();return enabled},
    play(previous,room,entering){
      // Rendering, voting and countdowns must work even on partial WAAPI implementations.
      try{play(previous,room,entering)}catch{clearMotion()}
    }
  };
}
