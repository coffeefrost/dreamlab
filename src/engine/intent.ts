import {articulate} from './relationships.ts';
import {fitModules} from './composition.ts';
import type {BlueprintMaterialDef as Material, BlueprintPart as Part, EntityBlueprint, GameRules} from '../shared/types.ts';
import {ARCHETYPES, identifyArchetype, type ArchetypeKey} from './archetypes.ts';
import {compileInstantBlueprint, applyModularAttachments} from './instantForge.ts';
import {layout, measure, overlap, type Relation, type SceneItem, type SceneOptions} from './assembly.ts';

export type {SceneItem, SceneOptions};
export interface PromptCheck {
  phrase: string;
  kind: 'subject'|'count'|'color'|'material'|'feature'|'size'|'relation'|'environment'|'unknown'|'coherence';
  status: 'matched'|'partial'|'missing';
  evidence: string;
}
export interface PromptAudit {
  checks: PromptCheck[];
  matched: number;
  total: number;
  score: number;
  complete: boolean;
}

const colors: Record<string,string> = {
  red:'#C12727', crimson:'#A81F26', scarlet:'#D32F24', orange:'#E86D20', amber:'#EFA024',
  yellow:'#F1BC1B', lime:'#9ACD32', green:'#358456', emerald:'#108261', olive:'#67713F',
  teal:'#127F82', turquoise:'#21ADA5', cyan:'#23CDE0', blue:'#2665C8', cobalt:'#2653A7',
  navy:'#1B355A', purple:'#733DA3', violet:'#8647BC', magenta:'#C12E90', pink:'#F178A2',
  white:'#EDEBE5', ivory:'#F2E7C9', black:'#171A20', grey:'#747880', gray:'#747880',
  brown:'#734728', beige:'#C2AB84', burgundy:'#781D36', sand:'#BE9F72', charcoal:'#2E333A',
};
type Finish = [Material['textureType'],string,number,number];
const finishes: Record<string, Finish> = {
  gold:['gold','#D8A547',0.95,0.25], golden:['gold','#D8A547',0.95,0.25],
  copper:['copper','#B86840',0.88,0.34], bronze:['copper','#A87549',0.84,0.38],
  silver:['brushed_metal','#CFD4D8',0.94,0.22], chrome:['brushed_metal','#E3E8EB',0.98,0.1],
  metal:['brushed_metal','#A0A9B2',0.8,0.33], steel:['brushed_metal','#94A0AB',0.86,0.3],
  wood:['wood','#95623C',0.04,0.71], wooden:['wood','#95623C',0.04,0.71],
  stone:['concrete','#8E8981',0.03,0.84], concrete:['concrete','#898A8A',0.02,0.9],
  glass:['glass','#80BDD7',0.12,0.1], ice:['glass','#8BC0DE',0.14,0.24],
  rubber:['rubber','#25272B',0.02,0.92], leather:['leather','#784829',0.02,0.73],
  ceramic:['ceramic','#E4E4DE',0.1,0.26], carbon:['carbon','#25282E',0.46,0.32],
};
const sizes: Record<string,number> = {
  tiny:0.45, mini:0.52, small:0.68, compact:0.8, smaller:0.72, half:0.5,
  big:1.28, large:1.3, giant:1.55, huge:1.65, massive:1.8, colossal:2, bigger:1.4, larger:1.4, double:2,
};
const counts: Record<string,number> = {
  zero:0, one:1, two:2, twin:2, dual:2, pair:2, three:3, triple:3, four:4, quad:4, five:5,
  six:6, seven:7, eight:8, nine:9, ten:10, eleven:11, twelve:12,
};
const relations: Record<string,Relation> = {
  'left of':'left','right of':'right','in front of':'front',behind:'behind', beside:'beside',
  'next to':'beside',near:'beside', alongside:'beside', under:'under',below:'under',beneath:'under',
  above:'above',over:'above','on top of':'on',on:'on',
};
const settings: Record<string,Partial<GameRules>> = {
  sunset:{dayTime:18,weather:'clear'}, dusk:{dayTime:18.6,weather:'clear'},
  sunrise:{dayTime:6.5,weather:'clear'}, dawn:{dayTime:6,weather:'clear'},
  noon:{dayTime:12,weather:'clear'}, day:{dayTime:13,weather:'clear'}, night:{dayTime:22,weather:'night'},
  midnight:{dayTime:0,weather:'night'}, overcast:{weather:'overcast'}, cloudy:{weather:'overcast'},
  'dust storm':{weather:'dust'},
};
// Match only part metadata. Blueprint names and prompts often just echo the request.
const features: Record<string,RegExp> = {
  rocket:/rocket engine/, strap:/strap/, rear:/jet bell/, back:/jet bell/, booster:/jet bell/, pennant:/flag/,
  rotor:/\brotor\b/, ducted:/duct|shroud/, wing:/\bwing|airfoil/, winged:/\bwing|airfoil/,
  cockpit:/cockpit|canopy|windshield/, 'landing gear':/landing (?:gear|strut)|wheel|skid/,
  wheel:/\bwheel|\btire/, tire:/\bwheel|\btire/, headlight:/headlight|headlamp/,
  arm:/\barm\b|forearm/, leg:/\bleg\b|femur/, armor:/armo[u]?r|plating|glacis/, armored:/armo[u]?r|plating|glacis/,
  cannon:/cannon|barrel|railgun/, gun:/gun|cannon|barrel/, turret:/turret/, horn:/horn/, spike:/spike/,
  eye:/\beye\b|optic/, tail:/\btail\b/, door:/door/, roof:/roof/, window:/window|glass|windshield/,
  stripe:/stripe|livery|band/, light:/light|lamp|beacon|led\b/, beacon:/beacon/, body:/body|torso|chassis|hull|fuselage/,
  hood:/hood/, engine:/engine|turbine|nacelle/, thruster:/thruster|nozzle/, spoiler:/spoiler|rear wing/,
  sail:/sail/, flag:/flag/, mast:/mast/, rescue:/rescue|medic/, antenna:/antenna|aerial/,
};
const stop = /^(?:please|give|show|me|build|create|generate|spawn|i|want|draw|place|add|make|turn|paint|repaint|change|color|colour|set|it|its|my|this|that|object|a|an|the|to|into|at|of|in|and|or|with|has|having|featuring|equipped|made|out|on|is|be|some|size|by|as|,|;|\+)$/;
const numberOf = (s:string) => /^\d+$/.test(s) ? Number(s) : Object.hasOwn(counts,s) ? counts[s] : undefined;
const featureOf = (s:string) => {
  const key=s.replace(/s$/,'');
  return Object.hasOwn(features,key) ? features[key] : undefined;
};
const signal = (p:Part) => [p.id,p.name,p.shape,p.role].join(' ').replace(/[_-]/g,' ').toLowerCase();
const relevant = (bp:EntityBlueprint, feature?:string) => {
  if (feature==='rotor' || feature==='rotors') {
    const rotors=bp.parts.filter(p=>p.role==='rotor');
    if (rotors.length) return rotors;
  }
  if (feature==='cockpit') return bp.parts.filter(p=>featureOf(feature)!.test(signal(p)) && !/strut|frame|divider|trim|seal/.test(signal(p)));
  if (feature) return bp.parts.filter(p => featureOf(feature)?.test(signal(p)));
  const primary = bp.parts.filter(p=>p.materialIndex===0);
  return primary.length ? primary : bp.parts.filter(p=>p.materialIndex===bp.parts[0]?.materialIndex);
};

interface Term {
  word:string;
  kind:PromptCheck['kind'];
  feature?:string;
  negative?:boolean;
}
interface Group {
  text:string;
  key:ArchetypeKey|null;
  terms:Term[];
  relation?:Relation;
  connector?:string;
  count:number;
}

function parse(prompt:string, edit:boolean) {
  const rules: Partial<GameRules> = {};
  const environment: string[] = [];
  let ride: string | undefined;
  const source = prompt.toLowerCase()
    .replace(/\b(?:and\s+)?(?:it(?:'s|’s| is)\s+)?(?:riding|rides|driving|drives)\s+(?:on\s+)?(?:a |an |the )?([^,;]+?)(?=\s+(?:and|playing|with|holding)\b|[,;]|$)/,(_,name:string)=>{
      ride=name.trim();return ' ';
    }).replace(/\bstrapped\b/g,'strap').replace(/\bjet engines?\b/g,'rocket engine')
    .replace(/\b(?:dust storm|sunset|dusk|sunrise|dawn|noon|day|night|midnight|overcast|cloudy)\b/g,word=>{
      Object.assign(rules,settings[word]); environment.push(word); return ' ';
    })
    .replace(/\b(?:to the |on the )?(left|right) of\b/g,'$1 of')
    .replace(/\s+/g,' ').trim();
  const groups: Group[] = [];
  let connector: string | undefined;
  for (const chunk of source.split(/(\b(?:left of|right of|in front of|behind|beside|next to|near|alongside|under|below|beneath|above|over|on top of|on|with|and|plus)\b|[,;+])/)) {
    if (!chunk.trim()) continue;
    const text = chunk.trim();
    if (Object.hasOwn(relations,text) || /^(?:with|and|plus|[,;+])$/.test(text)) {
      if (!connector || !relations[connector]) connector = text;
      continue;
    }
    const key = identifyArchetype(text);
    const previous = groups.at(-1);
    const noun = key && text.match(ARCHETYPES[key])?.[0];
    const accessory = noun && (featureOf(noun) || /^(?:twin |blade|gate|core)/.test(noun));
    if (previous && (edit || !key || (accessory && !relations[connector!] && connector!==';'))) {
      previous.text += ' ' + (connector ?? '') + ' ' + text;
      previous.key ??= key;
    } else {
      groups.push({text,key,terms:[],count:1,connector,relation:relations[connector!]});
    }
    connector = undefined;
  }
  for (const g of groups) {
    const noun = g.key && g.text.match(ARCHETYPES[g.key])?.[0];
    const words = (noun ? g.text.replace(noun,' @ ') : g.text)
      .match(/landing gear|#[a-f0-9]{6}\b|[\p{L}\p{N}]+|[@,;+]/gu) ?? [];
    let from = 0;
    let negative = false;
    let previousFeature:string|undefined;
    const scope = (feature?: string) => {
      for (let i=from;i<g.terms.length;i++) g.terms[i].feature ??= feature;
      from = g.terms.length;
    };
    for (const word of words) {
      if (word === '@' && noun) {
        scope();
        g.terms.push({word:noun, kind:'subject'});
        from = g.terms.length;
      } else if (/^(no|without|remove|delete)$/.test(word)) negative = true;
      else if (stop.test(word)) {
        if (/^(with|and|,|;|\+)$/.test(word)) {scope(); negative=false; previousFeature=undefined;}
      } else if (featureOf(word)) {
        if (word==='ducted' || word==='rescue' || word==='armored' || word==='winged') {
          g.terms.push({word,kind:'feature',feature:word,negative});
          continue;
        }
        scope(word);
        previousFeature=word;
        g.terms.push({word,kind:'feature',feature:word,negative});
        from=g.terms.length;
      } else {
        const kind = numberOf(word)!==undefined ? 'count' : Object.hasOwn(colors,word) || word.startsWith('#') ? 'color'
          : Object.hasOwn(sizes,word) ? 'size' : Object.hasOwn(finishes,word) || /^(matte|glossy|weathered|glowing|neon)$/.test(word) ? 'material' : 'unknown';
        g.terms.push({word,kind,negative,feature:previousFeature});
      }
    }
    const count = g.terms.find(t=>t.kind==='count'&&!t.feature);
    if (count && !edit) g.count = numberOf(count.word)!;
  }
  return {groups,environment,rules,ride};
}

function surface(t:Term, base:Material): Material {
  const w=t.word;
  if (t.kind==='color') {
    const color=colors[w] ?? w;
    return {...base,color,...(base.emissive ? {emissive:color} : {})};
  }
  if (w==='glowing' || w==='neon') return {...base,emissive:base.color,emissiveIntensity:1.6};
  if (w==='weathered' || w==='matte') return {...base,roughness:0.72,clearcoat:0.06};
  if (w==='glossy') return {...base,roughness:0.16,clearcoat:0.9};
  const [textureType,color,metalness,roughness]=finishes[w];
  return {name:w,textureType,color,metalness,roughness,opacity:textureType==='glass'?0.74:1};
}

// Split a shared material only when a request addresses a subset of its parts.
function apply(bp:EntityBlueprint, terms:Term[]) {
  const removed=new Set<string>();
  for (const t of terms) if (t.negative && t.kind==='feature') {
    relevant(bp,t.word).forEach(p=>removed.add(p.id));
  }
  if (removed.size) bp.parts=bp.parts.filter(p=>{
    if (p.parentId && removed.has(p.parentId)) removed.add(p.id);
    return !removed.has(p.id);
  });
  for (const kind of ['material','color','size']) for (const t of terms) {
    if (t.kind!==kind || t.negative) continue;
    const parts=relevant(bp,t.feature);
    if (kind==='size') {
      if (!t.feature) bp.scale=Math.max(0.12,Math.min(4,bp.scale*sizes[t.word]));
      continue;
    }
    for (const i of new Set(parts.map(p=>p.materialIndex))) {
      const base=bp.materialPalette[i];
      if (!base || (t.kind==='material' && matches(t,base))) continue;
      const mat=surface(t,base);
      if (bp.parts.some(p=>p.materialIndex===i && !parts.includes(p))) {
        const next=bp.materialPalette.push(mat)-1;
        for (const p of parts) if (p.materialIndex===i) p.materialIndex=next;
      } else bp.materialPalette[i]=mat;
    }
  }
}

function matches(t:Term,m:Material): boolean {
  const w=t.word;
  if (t.kind==='color') {
    const color=colors[w] ?? w;
    if (!/^#[\da-f]{6}$/i.test(m.color)) return false;
    return [1,3,5].every(i=>Math.abs(parseInt(color.slice(i,i+2),16)-parseInt(m.color.slice(i,i+2),16))<=30);
  }
  if (w==='glowing' || w==='neon') return !!m.emissive && (m.emissiveIntensity ?? 0)>0.5;
  if (w==='matte' || w==='weathered') return m.roughness>=0.55 && (m.clearcoat ?? 0)<0.5;
  if (w==='glossy') return m.roughness<0.3;
  const [texture,,metal,rough]=finishes[w];
  return m.textureType===texture && Math.abs(m.metalness-metal)<0.36 && Math.abs(m.roughness-rough)<0.55;
}

function inspect(t:Term,item:SceneItem,reference?:EntityBlueprint): [boolean,string] {
  const {blueprint:bp}=item;
  if (t.kind==='subject' && reference) {
    const ids=new Map(bp.parts.map(p=>[p.id,p.shape]));
    const n=reference.parts.filter(p=>ids.get(p.id)===p.shape).length;
    return [reference.category!=='custom' && n>=Math.max(2,Math.ceil(reference.parts.length*0.6)),
      n+' of '+reference.parts.length+' reference shapes at matching part IDs'];
  }
  const parts=relevant(bp,t.feature);
  const label=t.feature ?? 'body';
  if (t.kind==='count') {
    const count=numberOf(t.word)!;
    return [parts.length===count,label+' · '+parts.length+' of '+count+' requested'];
  }
  if (t.kind==='size') {
    const factor=sizes[t.word], ratio=item.scale/(reference?.scale ?? 1);
    return [!t.feature && Math.abs(ratio-factor)<0.12,t.feature?'Part resizing needs review':'Scale ×'+item.scale.toFixed(2)];
  }
  if (t.kind==='material' || t.kind==='color') {
    const mats=[...new Set(parts.map(p=>bp.materialPalette[p.materialIndex]).filter(Boolean))];
    const ok=mats.length>0 && mats.every(m=>matches(t,m));
    const values=mats.map(m=>t.kind==='color'?m.color:
      (t.word==='glowing' || t.word==='neon') ? m.emissive ?? 'unlit' : (m.textureType ?? 'plain')+' · roughness '+m.roughness.toFixed(2));
    return [t.negative ? !ok : ok,label+' · '+(values.slice(0,2).join(', ') || 'no matching surface')];
  }
  if (t.kind==='feature' && /^(back|rear)$/.test(t.word)) {
    const aft=parts.some(p=>p.position[2]>0 && p.id.startsWith('jet_bell'));
    return [aft,'Rear propulsion mount '+(aft?'at +Z':'missing')];
  }
  if (t.kind==='feature') return [t.negative ? !parts.length : !!parts.length,
    parts.slice(0,2).map(p=>p.name).join(', ') || 'No matching parts'];
  if (/^(drivable|driveable)$/.test(t.word)) return [bp.physics.isDrivable,'Driving controls '+(bp.physics.isDrivable?'enabled':'unavailable')];
  if(t.word==='top'){
    const eyes=bp.parts.filter(p=>p.id.startsWith('eye_'));
    const high=Math.max(...bp.parts.filter(p=>!p.parentId).map(p=>p.position[1]));
    return [eyes.length>0 && eyes.every(p=>p.position[1]>=high*.55),'Eye height relative to the upper structure'];
  }
  if(t.word==='trumpet')return [bp.parts.some(p=>p.id==='trumpet_bell'),'Bell, tuning slide and valves'];
  if(t.word==='playing')return [false,'Playing pose only · sound and fingering unverified'];
  const found=bp.parts.find(p=>signal(p).split(' ').includes(t.word));
  return [false,found ? 'Named on '+found.name+' · appearance unverified' : 'No structural check for this word'];
}

function audit(plan:ReturnType<typeof parse>,items:SceneItem[],options:{target?:EntityBlueprint;rules?:Partial<GameRules>},refs:(EntityBlueprint|undefined)[]):PromptAudit {
  const checks:PromptCheck[]=[];
  const check=(kind:PromptCheck['kind'],phrase:string,ok:boolean,evidence:string,partial=false)=>
    checks.push({kind,phrase,status:ok?'matched':partial?'partial':'missing',evidence});
  const bodies=items.map(item=>({...measure(item),position:item.position}));
  let cursor=0;
  let previous:typeof bodies=[];
  plan.groups.forEach((g,i)=>{
    const count=options.target?1:g.key?g.count:0;
    const selected=items.slice(cursor,cursor+count);
    const current=bodies.slice(cursor,cursor+count);
    cursor+=count;
    for (const t of g.terms) {
      const phrase=(t.negative?'without ':'')+t.word;
      if (t.kind==='count' && !t.feature) {
        check('count',phrase,selected.length===numberOf(t.word), selected.length+' built out of '+numberOf(t.word)+' requested',!!selected.length);
        continue;
      }
      const results=selected.map(item=>inspect(t,item,refs[i]));
      const failed=results.find(r=>!r[0]);
      check(t.kind,phrase,!!selected.length && !failed, failed?.[1] ?? results[0]?.[1] ?? 'No matching object built',
        results.some(r=>r[0] || r[1].includes('unverified')) || (t.kind==='subject' && !!selected.length));
    }
    if (g.relation) {
      const rel=g.relation;
      const ok=previous.length>0 && current.length>0 && previous.every(a=>current.every(b=>{
        const dx=b.position[0]-a.position[0],dy=b.position[1]-a.position[1],dz=b.position[2]-a.position[2];
        switch (rel) {
          case 'left': return dx>0;
          case 'right': return dx<0;
          case 'front': return dz<0;
          case 'behind': return dz>0;
          case 'above': return -dy>b.height;
          case 'under': return dy>a.height;
          case 'on': return Math.abs(-dy-b.height)<0.1 && Math.abs(dx)<a.x+b.x && Math.abs(dz)<a.z+b.z;
          case 'beside': return Math.abs(dx)>0 && Math.abs(dz)<a.z+b.z+1;
        }
      }));
      check('relation',g.connector!,ok,ok?'Placement agrees in world space':'Check relative positions');
    }
    previous=current;
  });
  for (const phrase of plan.environment) {
    const expected=settings[phrase];
    const ok=Object.entries(expected).every(([k,v])=>options.rules?.[k as keyof GameRules]===v);
    check('environment',phrase,ok,ok?'Scene lighting and weather':'Check scene lighting and weather');
  }
  if (plan.ride) {
    const vehicle=items[0]?.blueprint;
    const mounted=vehicle?.parts.filter(p=>p.id.startsWith('ride_'))??[];
    const expected=compileInstantBlueprint(plan.ride);
    const ok=!!vehicle?.physics.isDrivable && expected.parts.every(p=>mounted.some(a=>a.id==='ride_'+p.id));
    check('relation','riding '+plan.ride,ok,ok?'Mounted on '+mounted.length+' vehicle parts with driving controls':'No compatible drivable mount');
  }
  const invalid=bodies.find(b=>b.error || !b.position.every(Number.isFinite));
  const collision=bodies.some((b,i)=>bodies.slice(i+1).some(other=>overlap(b,other)));
  const issue=invalid ? invalid.error ?? 'Invalid placement' : collision ? 'Estimated object bounds overlap'
    : items.length!==cursor ? 'Unexpected object count' : '';
  if (items.length || !plan.environment.length) check('coherence','Assembly',!!items.length && !issue,
    issue || (items.length ? 'Part hierarchy, dimensions and estimated bounds checked' : 'No geometry to inspect'));
  const matched=checks.filter(c=>c.status==='matched').length;
  const total=checks.length;
  return {checks,matched,total,score:total?Math.round(100*matched/total):0,complete:!!total && matched===total};
}

function reference(g:Group) {
  const noun=g.terms.find(t=>t.kind==='subject')?.word;
  if (noun) {
    const ref=compileInstantBlueprint(noun);
    if (ref.category==='custom' && noun.endsWith('s')) return compileInstantBlueprint(noun.slice(0,-1));
    return ref;
  }
}

/** Inspect independently generated or edited blueprints in prompt order. */
export function auditScene(prompt:string,items:SceneItem[],options:{target?:EntityBlueprint;rules?:Partial<GameRules>}={}):PromptAudit {
  const plan=parse(prompt,!!options.target);
  return audit(plan,items,options,plan.groups.map(g=>options.target ?? reference(g)));
}

export function compileScene(prompt:string,options:SceneOptions={}) {
  const plan=parse(prompt,!!options.target);
  let available=Math.max(0,Math.min(20,Math.floor(options.maxEntities ?? 12)));
  const refs=plan.groups.map(g=>options.target ?? reference(g));
  const groups=plan.groups.map((g,i)=>{
    const items:SceneItem[]=[];
    const ref=refs[i];
    if (ref && (options.target || ref.category!=='custom') && available && g.count) {
      const bp=options.target ? structuredClone(options.target) : compileInstantBlueprint(g.text);
      if (!options.target) {
        if (bp.category==='custom') Object.assign(bp,structuredClone(ref));
        bp.scale=ref.scale;
      }
      else if (bp.materialPalette.length>=7) bp.parts=applyModularAttachments(g.text,bp.parts);
      const carrier=i===0 && plan.ride ? compileInstantBlueprint(plan.ride) : undefined;
      fitModules(bp,g.text);
      articulate(bp,g.text,carrier?.physics.isDrivable?carrier:undefined);
      apply(bp,g.terms);
      const changed=!options.target || JSON.stringify(bp)!==JSON.stringify(options.target);
      const count=Math.min(available,g.count);
      if (changed && bp.parts.length) for (let k=0;k<count;k++) {
        const blueprint=k===0 ? bp : structuredClone(bp);
        items.push({blueprint,position:options.origin ? [...options.origin] : [0,0,0],
          rotation:[0,options.yaw ?? Math.PI*0.78,0],scale:bp.scale});
        available--;
      }
    }
    return {items,relation:g.relation};
  });
  if (!options.target) layout(groups,options);
  const items=groups.flatMap(g=>g.items);
  return {items,rules:plan.rules,audit:audit(plan,items,{target:options.target,rules:plan.rules},refs)};
}
