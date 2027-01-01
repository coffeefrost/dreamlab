const v=(x,y,z)=>[x,y,z];
const c=v(0,0,0);
const S=(center,r)=>({kind:'sphere',center,r});
export const cases=[
 {id:'shell',desc:{kind:'difference',left:S(c,2),right:S(c,1)},samples:[[v(0,0,0),1],[v(1,0,0),0],[v(0,1.5,0),-.5],[v(0,0,-2),0],[v(3,0,0),1]]},
 {id:'offset-shell',desc:{kind:'difference',left:S(c,2),right:S(v(.5,0,0),.75)},samples:[[v(.5,0,0),.75],[v(-.25,0,0),0],[v(1,0,0),.25],[v(1.5,0,0),-.25],[v(2,0,0),0]]},
 {id:'bore',desc:{kind:'difference',left:S(c,2),right:{kind:'cappedCylinder',axis:'z',radius:.5,halfHeight:3,center:c}},samples:[[c,.5],[v(0,0,2),.5],[v(0,0,-2),.5],[v(.75,0,0),-.25],[v(.5,0,0),0],[v(.5,0,Math.sqrt(3.75)),0],[v(1,0,0),-.5],[v(2.5,0,0),.5]]},
 {id:'smooth',desc:{kind:'smoothUnion',k:.4,left:S(v(-.75,0,0),1),right:S(v(.75,0,0),1)},samples:[[c,-.35],[v(.1,0,0),-.375],[v(-.1,0,0),-.375],[v(.2,0,0),-.45],[v(.3,0,0),-.55],[v(1.75,0,0),0],[v(2,0,0),.25]]},
 {id:'transform',desc:{kind:'transform',translate:v(3,-1,2),rotateZ:Math.PI/2,scale:2,child:S(v(1,0,0),.5)},samples:[[v(3,1,2),-1],[v(3,2,2),0],[v(3,3,2),1],[v(4,1,2),0],[v(3,0,2),0],[v(3,-1,2),1]]}
];
export function verify(makeEval,tol=1e-6){
 const errors=[]; let checks=0;
 const near=(id,got,want,e=tol)=>{checks++;if(!Number.isFinite(got)||Math.abs(got-want)>e)errors.push({id,got,want,e});};
 for(const {id,desc,samples} of cases){
  const F=makeEval(structuredClone(desc));
  for(const [p,want] of samples)near(id+':'+p.join(','),F(p),want);
  if(id==='smooth'){
   const f=x=>F(v(x,0,0)),h=1e-3;
   near('smooth center derivative',(f(h)-f(-h))/(2*h),0,1e-4);
   near('smooth transition left slope',(f(.2)-f(.2-h))/h,-1,.01);
   near('smooth transition right slope',(f(.2+h)-f(.2))/h,-1,.01);
   near('smooth symmetry',f(-.137),f(.137),tol);
  }
 }
 return {passed:errors.length===0,checks,errors};
}

