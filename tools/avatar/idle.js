// Angles in radians around the character's rest-space axes. Smooth anticipation,
// short holds and slow returns keep the gaze separate from the breathing cycle.
function ease(x){
  const u=Math.min(1,Math.max(0,x));
  return u*u*(3-2*u);
}
function gesture(t,start,lead,hold,out){
  return ease((t-start)/lead)-ease((t-start-lead-hold)/out);
}

export function idlePose(time,touchAge,still){
  const t=still?0:time, cycle=t%37;
  const nod=still?0:gesture(touchAge,0,.32,.06,.65);
  const attention=still?0:gesture(touchAge,0,.24,1.15,.85);
  const free=1-attention;
  const glance=gesture(cycle,3.8,1.1,1.45,1.6)*free;
  const read=gesture(cycle,12.25,1.35,1.75,1.25)*free;
  const listen=gesture(cycle,21.5,1.1,1.5,1.7)*free;
  const rest=gesture(cycle,30.4,1.45,1.5,1.65)*free;
  const air=1.42*t+.24*Math.sin(.53*t);
  const breath=Math.sin(air)-.1*Math.sin(2*air);
  const drift=Math.sin(.51*t)*Math.cos(.27*t);
  const turn=-.265*glance-.105*read+.205*listen+.028*drift;
  const dip=-.104*glance+.19*read+.045*listen+.085*rest+.14*nod;
  let blink=gesture(cycle,31.28,.42,1.02,.52)*free;
  for(const start of [2.4,6.6,6.93,10.2,12.8,16.3,20.8,24.5,28.9,35.6])
    blink=Math.max(blink,gesture(cycle,start,.085,.035,.15));
  return {
    breath,turn,dip,drift,blink,attention,nod,
    tilt:.022+.02*Math.sin(t*.73)-.058*read+.105*listen-.04*rest+.04*attention,
    smile:.23*listen+.1*rest+.53*attention,
    gazeX:free*(-.085*gesture(cycle,3.55,.18,2.4,.74)+.066*gesture(cycle,21.27,.23,2.5,.71)),
    gazeY:free*(.074*gesture(cycle,12,.24,2.95,.57)-.045*glance),
    wind:Math.sin(t*1.72)+.37*Math.sin(t*3.13)+.6*glance
  };
}
