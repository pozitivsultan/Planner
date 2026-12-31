import {strict as assert} from 'node:assert';
import {idlePose} from '../tools/avatar/idle.js';

const idle=t=>idlePose(t,99,false);
const still=t=>idlePose(t,.2,true);
assert.deepEqual(still(1),still(32));
assert(idle(5).turn<-.2);
assert(idle(14).dip>.14);
assert(idle(23).tilt>.08);
assert(idle(32).blink>.98);
assert(idlePose(5,.35,false).nod>.95);
let previous=idle(0);
for(let f=1;f<=37*120;f++){
  const pose=idle(f/120);
  for(const [key,value] of Object.entries(pose)){
    assert(Number.isFinite(value));
    assert(Math.abs(previous[key]-value)<.18,key);
  }
  assert(pose.blink>=0&&pose.blink<=1);
  previous=pose;
}
console.log('Idle loop, expressions, tap and reduced motion OK');
