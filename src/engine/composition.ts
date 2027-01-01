import {makeWorldBox} from '../shared/spatialSolver.ts';
import type {BlueprintMaterialDef, EntityBlueprint,Vec3} from '../shared/types.ts';
import {PartKit,halfPi,sides,assembly} from './partKit.ts';

// A surface on a frame. Dimensions, supports, upholstery and backrest are independent.
export function furnishing(prompt:string, palette:BlueprintMaterialDef[]) {
  const k=new PartKit();
  const sleep=/bed|cot|futon/.test(prompt), wide=/king|double|sofa|couch|bench/.test(prompt);
  const seat=/chair|sofa|couch|throne|stool|bench/.test(prompt);
  const padded=sleep||seat&&!/stool|bench/.test(prompt);
  const back=padded||/backrest/.test(prompt);
  const x=sleep?(wide?1.5:1.15):wide?1.82:seat?.76:1.65;
  const z=sleep?2:seat?.8:.96;
  const y=sleep?.55:seat?.68:1.4;
  const linen=palette.push({name:'Natural linen',color:'#f3e8d5',metalness:0,roughness:.93,textureType:'velvet'})-1;
  const wood=palette.push({name:'Oiled walnut',color:'#915637',metalness:.03,roughness:.61,textureType:'wood'})-1;
  const frame=padded?wood:0;
  for(const [s,id] of sides){
    for(const [t,end] of sides){
      const top=t>0&&back?y+1.26:y;
      k.box('leg_'+id+end,[.14,top,.14],[s*(x-.08),top/2,t*(z-.08)],frame);
      k.box('ferrule_'+id+end,[.15,.13,.15],[s*(x-.08),.065,t*(z-.08)],2);
    }
    k.box('rail_'+id,[.13,.26,z*2-.18],[s*(x-.075),y-.12,0],frame);
    if(seat && /arm|sofa|couch|throne/.test(prompt)) k.box('arm_'+id,[.24,.6,z*1.88],[s*x,y+.32,0],0);
  }
  k.box('deck',[2*x,.18,2*z],[0,y,0],frame);
  if(back){
    k.box('backrest',[2*x-.22,1.2,.13],[0,y+.62,z-.07],frame);
    k.box('tufted_panel',[2*x-.38,.91,.15],[0,y+.66,z-.18],0);
    for(let i=-2;i<=2;i++) k.add('button_'+i,'sphere',[.036,.036,.029],[i*x*.32,y+.87,z-.26],2);
  }
  if(padded)k.box('cushion',[2*x-.1,.37,2*z-.33],[0,y+.26,-.11],sleep?linen:0,undefined,.12);
  if(sleep){
    k.box('quilt',[2*x+.06,.24,2*z*.68],[0,y+.5,-z*.34],0,undefined,.1);
    k.box('fold',[2*x+.07,.16,.28],[0,y+.61,z*.27],linen,undefined,.055);
    for(const [s,id] of sides) {
      k.add('pillow_'+id,'sphere',[x*.45,.207,z*.215],[s*x*.465,y+.57,z*.63],linen,[-.22,s*.09,0]);
      k.box('drape_'+id,[.075,.42,2*z*.67],[s*x,y+.31,-z*.34],0);
    }
    for(let i=-3;i<=3;i++) k.box('quilt_seam_'+i,[.016,.013,z*1.21],[x*i*.24,y+.619,-z*.36],linen);
  }
  return assembly(k,'Joinery and upholstery sized around a shared support frame.',[x,(y+(back?1.26:.1))/2,z]);
}

const counts:Record<string,number>={one:1,two:2,twin:2,three:3,four:4,six:6,eight:8};
function quantity(prompt:string,noun:string,fallback:number){
  const word=prompt.match(new RegExp('\\b(one|two|twin|three|four|six|eight|[1-8])(?:[ -]+\\w+){0,2}?[ -]+'+noun+'s?\\b'))?.[1];
  return word ? counts[word]??Number(word) : fallback;
}

// Derive hardpoints from the assembly itself. No coordinates depend on the name
// of the object receiving the mount. Additions also work on a streamed mesh kit.
export function fitModules(bp:EntityBlueprint,raw:string){
  const p=raw.toLowerCase();
  const wants=(pattern:RegExp)=>pattern.test(p)&&!pattern.test(p.match(/\b(?:without|no|remove|delete)\b[^,;]*/)?.[0]??'');
  const wheels=wants(/\b(?:wheels?|wheeled|tires?)\b/)&&!bp.parts.some(a=>/wheel/.test(a.role??''));
  const flags=wants(/\b(?:flags?|pennants?)\b/)&&!bp.parts.some(a=>/flag/.test(a.id));
  const jets=wants(/\b(?:rocket[ -](?:engines?|boosters?|motors?)|thrusters?|boosters?|jet engines?)\b/)&&!bp.parts.some(a=>a.id.startsWith('jet_bell'));
  if(!(wheels||flags||jets)||bp.materialPalette.length<7)return;
  const boxes=bp.parts.filter(a=>!a.parentId).map(a=>makeWorldBox(a,a.position));
  if(!boxes.length)return;
  const deck=boxes.reduce((a,b)=>a.hx*a.hz>b.hx*b.hz?a:b);
  const floor=Math.min(...boxes.map(b=>b.minY));
  const r=Math.max(.21,Math.min(.68,deck.hx*.32,deck.hz*.27));
  const lift=wheels?1.38*r-floor:0;
  const k=new PartKit();
  const y=deck.cy+lift;
  const sx=deck.hx,sz=deck.hz;
  const count=flags?quantity(p,'flag',1):0;
  const mounts=jets?Math.min(4,quantity(p,'(?:rocket|thruster|booster)',1)):0;
  const wheelCount=wheels?quantity(p,'(?:wheel|tire)',4):0;
  if(wheels){
    const n=Math.ceil(wheelCount/2);
    for(let i=0;i<n;i++){
      const z=deck.cz+sz*(n===1?0:-.72+1.44*i/(n-1));
      const reach=sx+r*.28;
      k.rod('axle_'+i,[deck.cx-reach,r,z],[deck.cx+reach,r,z],r*.18,2);
      for(const [s,id] of sides){
        const x=deck.cx+s*sx*.77;
        k.rod('strut_'+i+id,[x,r,z],[x,y,z],r*.17,1);
        k.rod('damper_'+i+id,[x,r,z],[x,r+(y-r)*.55,z],r*.215,5);
        if(i*2+(s>0?1:0)<wheelCount)k.add('wheel_'+i+id,'wheel_spoke',[r,r*.6,r*.65],[deck.cx+s*reach,r,z],4,[0,0,halfPi],{role:i?'wheel':'steer_wheel'});
      }
    }
  }
  const high=Math.max(...boxes.map(b=>b.maxY))+lift;
  for(let i=0;i<count;i++){
    const side=i%2?1:-1;
    const x=deck.cx+side*(sx+.04);
    const z=deck.cz+sz*(.8-(count<=2?0:Math.floor(i/2)*1.6/(Math.ceil(count/2)-1)));
    const mast=high+r*3.2;
    k.box('clamp_'+i,[r*.65,r*.5,r*.64],[x,y,z],2);
    k.rod('pole_'+i,[x,y,z],[x,mast,z],r*.074,2);
    k.add('finial_'+i,'sphere',[r*.14,r*.14,r*.14],[x,mast,z],5);
    k.plate('flag_'+i,[x,mast-r*.23,z],[[0,0],[side*r*2.22,-r*.17],[side*r*1.64,-r*.77],[side*r*2.14,-r*1.32],[0,-r*1.17]],.035,0,[0,-side*.36,0],.008);
  }
  for(let i=0;i<mounts;i++){
    const x=deck.cx+sx*((i+.5)*2/mounts-1);
    const z=deck.cz+sz, h=y+r*.48;
    const a=Math.min(r,sx/mounts*.91);
    k.box('mount_'+i,[1.56*a,1.15*a,a],[x,y,z],2);
    k.rod('rocket_engine_'+i,[x,h,z],[x,h,z+2.24*a],a*.84,1);
    for(let t=0;t<3;t++){
      const zz=z+(.31+t*.76)*a;
      k.rod('strap_'+i+'_'+t,[x,h,zz],[x,h,zz+.19*a],a*.93,5);
    }
    k.rod('jet_bell_'+i,[x,h,z+2*a],[x,h,z+3.17*a],a*.52,2,a);
    k.rod('exhaust_'+i,[x,h,z+3.16*a],[x,h,z+3.21*a],a*.84,1);
    k.rod('igniter_'+i,[x,h,z+3.2*a],[x,h,z+3.23*a],a*.61,6).role='thruster';
  }
  if(bp.parts.length+k.parts.length>120)return;
  if(lift)for(const part of bp.parts)if(!part.parentId)part.position[1]+=lift;
  bp.parts.push(...k.parts);
  if(wheels||jets){
    const physics=bp.physics;
    physics.isDrivable=true;physics.isStatic=false;
    physics.maxSpeed=jets?Math.max(39,physics.maxSpeed*1.2):18;
    physics.turnRate=2.12;physics.jumpImpulse=7;
    physics.halfExtents=[Math.max(physics.halfExtents[0],sx+(wheels?r*.61:0)),Math.max(physics.halfExtents[1],(high-floor)/2),Math.max(physics.halfExtents[2],sz+(jets?r*3.23:0))];
    physics.radius=Math.max(physics.halfExtents[0],physics.halfExtents[2]);
    bp.controlsHint='E to drive · WASD to move · Shift to boost';
    bp.audio={engineType:jets?'turbine':'car_v8',baseFreq:jets?114:70,modRate:6,volume:.1};
    bp.category='vehicle';
  }
}
