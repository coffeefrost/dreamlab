import {serializeEntityPartsForModify} from '../shared/ndjsonForge';
import type {EntityBlueprint,GameRules,WorldEntityInstance} from '../shared/types';
import type {PromptAudit} from './intent';

export const HERO = 'Weathered orange rescue VTOL with twin ducted rotors, a glass cockpit and landing gear';
export const EXAMPLES = [
  HERO, 'A wooden bed with wheels, two red flags and a rocket engine strapped to the back', 'A teal six-wheel rover', 'Two blue cars left of a red dragon at sunset', 'Crimson stealth fighter jet',
  'Giant emerald spider mech', 'Orange excavator beside a yellow truck',
  'Ice crystal dragon above a stone castle', 'Gold electric guitar', 'Blue car with four red wheels'
];

export type Snapshot = {entities:WorldEntityInstance[]; rules:GameRules; selected:string|null};
export type Report = {prompt:string; audit:PromptAudit; ids:string[]; ms:number; source:'Local'|'Gemini'};
const key = 'dreamlab.studio.v2';

export function saveStudio(state:Snapshot) {
  try {
    localStorage.setItem(key,JSON.stringify(state));
    return true;
  } catch { return false; }
}

export function loadStudio(): Snapshot | undefined {
  try {
    const entry=JSON.parse(localStorage.getItem(key) || 'null');
    if (entry?.rules && Array.isArray(entry.entities) && entry.entities.length<=100 &&
      entry.entities.every((e:WorldEntityInstance)=>e.instanceId && Array.isArray(e.blueprint?.parts) && e.blueprint.parts.length)) return entry;
  } catch { /* A blocked or damaged cache need not prevent a new scene. */ }
}

// Never mutate a playable scene with a half-received remote assembly.
export async function generateRemote(prompt:string, target:EntityBlueprint|undefined,
    signal:AbortSignal, progress:(count:number)=>void):Promise<EntityBlueprint> {
  const res = await fetch('/api/forge/stream',{
    method:'POST', signal, headers:{'Content-Type':'application/json'},
    body:JSON.stringify({prompt,mode:target?'modify':'create',detail:'ultra',
      currentModel:target ? serializeEntityPartsForModify(target) : undefined})
  });
  if (!res.ok || !res.body) throw new Error((await res.json().catch(()=>null))?.error || 'AI generation unavailable.');
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer='';
  try {
    for (;;) {
      const {done,value}=await reader.read();
      buffer+=(value??'')+(done?'\n\n':'');
      const events=buffer.replace(/\r\n/g,'\n').split('\n\n');
      buffer=events.pop()!;
      for (const event of events) {
        const data=event.split('\n').find(x=>x.startsWith('data:'));
        if (!data) continue;
        const payload=JSON.parse(data.slice(5));
        if (event.startsWith('event: error')) throw new Error(payload.error || 'Generation failed.');
        if (payload.partCount) progress(payload.partCount);
        if (event.startsWith('event: done') && payload.blueprint?.parts?.length) return payload.blueprint;
      }
      if(done) throw new Error('The stream ended before the assembly was complete.');
    }
  } finally { void reader.cancel().catch(()=>{}); }
}
