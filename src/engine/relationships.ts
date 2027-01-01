import {makeWorldBox} from '../shared/spatialSolver.ts';
import type {EntityBlueprint, Vec3} from '../shared/types.ts';
import {PartKit,sides} from './partKit.ts';

function envelope(bp:EntityBlueprint){
  const boxes=bp.parts.filter(p=>!p.parentId).map(p=>makeWorldBox(p,p.position));
  const bottom=Math.min(...boxes.map(b=>b.minY));
  const top=Math.max(...boxes.map(b=>b.maxY));
  const x=Math.max(...boxes.map(b=>b.hx+Math.abs(b.cx)));
  const z=Math.max(...boxes.map(b=>b.hz+Math.abs(b.cz)));
  return {bottom,top,x,z,boxes};
}

// Normalize a child into the parent's metre system, retaining joint-local transforms.
function resize(bp:EntityBlueprint,factor:number,offset:Vec3){
  for(const p of bp.parts){
    p.dims=p.dims.map(v=>v*factor) as Vec3;
    p.position=p.position.map((v,i)=>v*factor+(p.parentId?0:offset[i])) as Vec3;
    if(p.pts)p.pts=p.pts.map(pt=>pt.map(v=>v*factor));
    if(p.bevel)p.bevel*=factor;
  }
}

export function articulate(bp:EntityBlueprint,phrase:string,carrier?:EntityBlueprint){
  const eyes=/\beyes?\b/.test(phrase),arms=/\barms?\b/.test(phrase);
  const horn=/\btrumpet\b/.test(phrase);
  if(!eyes&&!arms&&!horn&&!carrier)return;
  const source=structuredClone(bp);
  const k=new PartKit();
  if(carrier){
    const body=envelope(bp), base=envelope(carrier);
    const seat=carrier.parts.find(p=>/seat|saddle/.test(p.id));
    const seatY=seat?makeWorldBox(seat,seat.position).maxY:base.top;
    const z=seat?.position[2]??0;
    const f=Math.min(base.z*.93/body.x,base.z*.81/body.z,base.z*1.82/(body.top-body.bottom));
    resize(bp,f,[0,seatY-body.bottom*f-.025,z]);
    const first=bp.materialPalette.length;
    bp.materialPalette.push(...carrier.materialPalette);
    for(const part of carrier.parts){
      bp.parts.push({...part,id:'ride_'+part.id,materialIndex:part.materialIndex+first,
        parentId:part.parentId?'ride_'+part.parentId:undefined});
    }
    bp.category='vehicle';
    bp.audio=carrier.audio;bp.controlsHint=carrier.controlsHint;
    bp.physics={...carrier.physics};bp.animation=carrier.animation;
    bp.physics.halfExtents=[Math.max(base.x,body.x*f), (seatY+f*(body.top-body.bottom))/2,base.z];
  }
  const bounds=envelope({...bp,parts:bp.parts.filter(p=>!p.id.startsWith('ride_'))});
  const h=bounds.top-bounds.bottom;
  const substantial=bounds.boxes.filter(b=>b.hx>=bounds.x*.32&&b.hz>=bounds.z*.32);
  const face=(substantial.length?substantial:bounds.boxes).reduce((a,b)=>a.maxY>b.maxY?a:b);
  const r=Math.min(face.hx*.405,h*.095);
  const y=face.maxY-Math.min(face.hy,r*1.15);
  const front=face.minZ;
  const mouth:Vec3=[face.cx,y-r*1.54,front-.3*r];
  if(eyes){
    const white=bp.materialPalette.push({name:'Porcelain',color:'#FAF7DF',textureType:'ceramic',roughness:.25,metalness:.04})-1;
    for(const [s,id] of sides){
      const x=face.cx+s*1.28*r;
      k.add('eye_'+id,'sphere',[r,r,r],[x,y,front],white);
      k.add('pupil_'+id,'sphere',[.57*r,.63*r,.28*r],[x-.12*s*r,y,front-.83*r],1,undefined,{role:'eye_scan'});
      k.add('catchlight_'+id,'sphere',[.13*r,.13*r,.08*r],[x-.19*r,y+.21*r,front-1.09*r],white);
    }
  }
  if(horn){
    const brass=bp.materialPalette.push({name:'Brass',color:'#FFC34F',metalness:.78,roughness:.26,textureType:'gold'})-1;
    const [x,my,mz]=mouth;
    const tip=mz-r*7;
    k.rod('mouthpiece',[x,my,front+r],[x,my,mz],r*.36,brass);
    k.rod('leadpipe',mouth,[x,my,tip],r*.17,brass);
    k.rod('trumpet_bell',[x,my,tip+1.7*r],[x,my,tip],.25*r,brass,1.45*r);
    k.rod('bore',[x,my,tip],[x,my,tip-.045*r],1.29*r,1);
    k.add('flare_rim','torus',[r*1.42,.105*r,.1],[x,my,tip],brass);
    k.tube('tuning_slide',[[x,my,mz-r],[x,my-r*1.4,mz-r],[x,my-r*1.4,tip+r*2],[x,my,tip+2*r]],.145*r,brass);
    for(let i=0;i<3;i++)k.rod('valve_'+i,[x,my-1.48*r,mz-r*(2+i)],[x,my+.85*r,mz-r*(2+i)],.215*r,brass).role='piston';
  }
  if(arms||horn){
    const shoulder=horn ? face : bounds.boxes.reduce((a,b)=>a.hx+a.hy>b.hx+b.hy?a:b);
    for(const [s,id] of sides){
      const a:Vec3=[shoulder.cx+s*shoulder.hx,shoulder.cy,shoulder.cz];
      const b:Vec3=[a[0]+s*2*r,a[1]-.15*h,a[2]-bounds.z];
      const grip=carrier?.parts.find(p=>/handlebar/.test(p.id));
      const c:Vec3=horn?[mouth[0]+s*.41*r,mouth[1]-.62*r,mouth[2]-(s+3)*r]:
        grip?[s*grip.dims[2]*.44,grip.position[1],grip.position[2]]:[b[0],b[1]-.21*h,b[2]-r];
      k.rod('arm_'+id,a,b,.57*r,0);
      k.rod('forearm_'+id,b,c,.48*r,2);
      for(const [idx,pos] of [a,b,c].entries())k.add('joint_'+idx+id,'sphere',[r*.79,r*.79,r*.79],pos,idx===2?5:1);
    }
  }
  if(bp.parts.length+k.parts.length>120||bp.materialPalette.length>32){Object.assign(bp,source);return;}
  if(bp.parts.some(p=>k.parts.some(q=>q.id===p.id))){Object.assign(bp,source);return;}
  bp.parts.push(...k.parts);
}
