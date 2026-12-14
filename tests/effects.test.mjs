import test from 'node:test';
import assert from 'node:assert/strict';
import { moments } from '../public/moments.js';
import { createSound } from '../public/sound.js';
import { HAZARDS } from '../game.mjs';

const lobby={code:'1034',me:'a'};
const treasure={kind:'treasure',value:7};
const gift={kind:'artifact',value:8};
const hazard=value=>({kind:'hazard',value});
function room(turn,stage='choosing',card=treasure,opts={}){
  return {...lobby,game:{turn,round:opts.round||1,stage,path:[card],winners:opts.winners||[],
    result:stage==='choosing'?null:{exit:[],claimed:[],...opts.result}}};
}
const names=(...args)=>moments(...args).map(cue=>cue.name);

test('新开局先播放开场和发牌，刷新、重连、切房、版本更新不会重放',()=>{
  const first=room(1);
  assert.deepEqual(names(lobby,first),['round','deal','treasure']);
  assert.deepEqual(names(null,first,{entering:true}),['round','deal','treasure']);
  assert.deepEqual(names(null,first),[]);
  assert.deepEqual(names(first,first),[]);
  assert.deepEqual(names(first,{...room(2),code:'1234'}),[]);
  assert.deepEqual(names(room(3),room(1)),[]);
  assert.deepEqual(names(first,room(6)),[]);
  assert.deepEqual(names(first,lobby),[]);
  assert.deepEqual(names(room(3,'roundEnd'),room(4,'choosing',gift,{round:2})),['round','deal','artifact']);
});

test('相邻同面值也翻牌；同一张牌只揭晓一次，暗选不泄露选择',()=>{
  const first=room(1);
  const voted=structuredClone(first);
  voted.game.seats={a:{choice:'A'},b:{choice:null,voted:true}};
  const show=room(1,'revealed');
  assert.deepEqual(names(first,voted),[]);
  assert.deepEqual(moments(voted,show,{settleAfter:160}),[{name:'reveal',at:160}]);
  assert.deepEqual(names(show,{...show,version:100}),[]);
  assert.deepEqual(names(show,room(2)),['deal','treasure']);
});

test('五个警告各自独立，同种灾难再次出现时只触发灾难反馈',()=>{
  for(const h of HAZARDS){
    const last=room(7,'revealed');
    const warning=room(8,'choosing',hazard(h));
    assert.deepEqual(names(last,warning),['deal',h]);
    const disaster=room(9,'roundEnd',hazard(h),{result:{hazard:h}});
    assert.deepEqual(names(room(8,'revealed'),disaster),['deal','disaster']);
    assert.deepEqual(names(disaster,disaster),[]);
  }
});

test('回营、独得神器、自动代选、平安收队按事件顺序播放',()=>{
  const previous=room(3,'choosing',gift);
  const claimed=room(3,'roundEnd',gift,{result:{exit:['a'],claimed:[8]}});
  const shared=room(3,'revealed',gift,{result:{exit:['b','c']}});
  assert.deepEqual(names(previous,claimed),['reveal','bank','claim','safe']);
  assert.deepEqual(names(previous,shared),['reveal','bank']);
  const cues=moments(room(2,'revealed'),claimed);
  assert.deepEqual(cues.map(c=>c.name),['deal','artifact','reveal','bank','claim','safe']);
  assert.ok(cues.every((c,i)=>i===0||c.at>cues[i-1].at));
});

test('终局音乐区分共同获胜和其他玩家，终局既不重播也不叠加轮末音乐',()=>{
  const old=room(18,'choosing',treasure,{round:5});
  const finished=room(18,'finished',treasure,{round:5,result:{exit:['a','b']},winners:['b','a']});
  assert.deepEqual(names(old,finished),['reveal','bank','win']);
  assert.deepEqual(names({...old,me:'c'},{...finished,me:'c'}),['reveal','bank','finish']);
  assert.deepEqual(names(finished,finished),[]);
  const disaster=room(19,'finished',hazard('rocks'),{round:5,result:{hazard:'rocks'},winners:['b']});
  assert.deepEqual(names(old,disaster),['deal','disaster','finish']);
});

test('缺少 Web Audio 仍可进行其余操作',()=>{
  const sound=createSound();
  assert.doesNotThrow(()=>{
    sound.unlock();sound.play('treasure');sound.stop();sound.setEnabled(false);
  });
});
