export const DEMOS=Object.freeze(["hinge","tray"]);
const p=(id,parent,dims,pos)=>({id,parent,shape:"box",dims,pose:{position:pos,rotation:[0,0,0,1]}});
export function fixture(mode){
 if(mode==="hinge")return {jointId:"hinge",max:90,min:0,step:1,unit:"°",toJoint:v=>v*Math.PI/180,graph:{schema:1,parts:[p("base",null,[1.6,1,1],[0,0,0]),p("lid","base",[1.4,.2,.8],[0,.6,0])],joints:[{id:"hinge",type:"revolute",a:"base",b:"lid",anchorA:[0,.5,.4],anchorB:[0,-.1,.4],axis:[1,0,0],limits:[0,Math.PI/2]}]}};
 if(mode==="tray")return {jointId:"slide",max:.4,min:-.3,step:.01,unit:" m",toJoint:v=>v,graph:{schema:1,parts:[p("base",null,[1.6,1,1],[0,0,0]),p("tray","base",[1,1,.8],[0,1,0])],joints:[{id:"slide",type:"prismatic",a:"base",b:"tray",anchorA:[0,.5,0],anchorB:[0,-.5,0],axis:[1,0,0],limits:[-.3,.4]}]}};
 throw Error("Unknown fixture");
}
export function camera(yaw,pitch,aspect){
 if(![yaw,pitch,aspect].every(Number.isFinite)||aspect<=0)throw Error("Camera inputs");
 const q=Math.max(-1.2,Math.min(1.2,pitch)),cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(q),sp=Math.sin(q);
 const right=[cy,0,-sy],up=[-sy*sp,cp,-cy*sp],view=[sy*cp,sp,cy*cp];
 return {right,up,view,target:[0,.5,0],halfWidth:1.55*Math.max(1,aspect),halfHeight:1.55*Math.max(1,1/aspect),depthRadius:4};
}
