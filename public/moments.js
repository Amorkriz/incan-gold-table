// Only public game events generate shared cues. A change in presence, connection
// or an unrevealed vote is never a draw, even when the room version changes.
export function moments(previous, room, { entering=false, settleAfter=0 }={}) {
  const before=previous?.game, g=room.game;
  if(!g || (!previous && !entering))return [];
  if(previous && (previous.code!==room.code || previous.me!==room.me))return [];
  const fresh=!before || g.turn!==before.turn;
  if(before && (g.turn<before.turn || g.turn>before.turn+1))return [];
  if(!fresh && (before.stage!=='choosing'||g.stage==='choosing'))return [];

  const cues=[];
  const add=(name,at)=>cues.push({name,at});
  const card=g.path.at(-1);
  const disaster=Boolean(g.result?.hazard);
  let settle=settleAfter;
  if(fresh){
    const first=!before || before.round!==g.round;
    if(first)add('round',0);
    const deal=first?150:0;
    add('deal',deal);
    add(disaster?'disaster':card.kind==='hazard'?card.value:card.kind,deal+245);
    settle=deal+630;
  }
  if(g.stage==='choosing')return cues;

  if(!disaster){
    add('reveal',settle);
    if(g.result.exit.length)add('bank',settle+160);
    if(g.result.claimed.length)add('claim',settle+340);
    if(g.stage==='roundEnd')add('safe',settle+(g.result.claimed.length?840:530));
  }
  if(g.stage==='finished'){
    add(g.winners.includes(room.me)?'win':'finish',disaster?890:settle+750);
  }
  return cues;
}
