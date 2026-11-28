export const FAMILIES = Object.freeze(['contact-impact','weapon-trails','projectiles','blocks-counters','destruction','character-reactions','transformation','formations','elemental-reactions','terrain-contacts','camera-cinematic','audio-feedback']);
export class PresentationQueue {
 constructor({maxQueued=128,maxAgeTicks=90}={}){this.maxQueued=maxQueued;this.maxAgeTicks=maxAgeTicks;this.queue=[];this.ids=new Set();}
 accept(cue,nowTick){
  if(!cue||typeof cue.eventId!=='string'||typeof cue.presetId!=='string')throw Error('invalid cue');
  if(!Number.isInteger(cue.tick)||cue.tick>nowTick||nowTick-cue.tick>this.maxAgeTicks)return false;
  if(this.ids.has(cue.eventId)||this.queue.length>=this.maxQueued)return false;
  this.queue.push({...cue});this.ids.add(cue.eventId);return true;
 }
 drain(){const next=this.queue;this.queue=[];this.ids.clear();return next;}
}
export function materialResponse({material,wetness=0,impulse=0}) {if(!material)throw Error('material required');const w=Math.max(0,Math.min(1,wetness));return {material,wetness:w,impactClass:impulse>=10?'heavy':'light',overlay:w>.5?'wet':'dry',gameplayAuthority:false};}
