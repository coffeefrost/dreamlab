import {fixture,camera} from "./demo-fixtures.mjs";
import {createAssemblyRenderBridge} from "../assembly-render-demo/assembly-render.core.mjs";
const $=id=>document.getElementById(id),canvas=$("view"),mode=$("mode"),slider=$("value"),reset=$("reset"),status=$("status"),reading=$("reading");
let gl,program,vao,vb,ib,uniforms,bridge=null,spec=null,current=null,epoch=0,queued=false,yaw=.65,pitch=.32,drag=null,glUnavailable=false;
const VS=`#version 300 es
layout(location=0) in vec3 p;
uniform vec3 target,right,up,viewDir;
uniform vec2 span;
uniform float depthRadius;
out vec3 world;
void main(){
 world=p;vec3 q=p-target;
 gl_Position=vec4(dot(q,right)/span.x,dot(q,up)/span.y,-dot(q,viewDir)/depthRadius,1.0);
}`;
const FS=`#version 300 es
precision highp float;
in vec3 world;
uniform vec3 color;
out vec4 frag;
void main(){
 vec3 n=normalize(cross(dFdx(world),dFdy(world)));
 float l=.35+.65*abs(dot(n,normalize(vec3(.45,.85,.65))));
 frag=vec4(color*l,1.);
}`;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}
function initGL(){
 gl=canvas.getContext("webgl2",{antialias:true,preserveDrawingBuffer:false});
 if(!gl)throw Error("WebGL2 unavailable");
 program=gl.createProgram();const vs=shader(gl.VERTEX_SHADER,VS),fs=shader(gl.FRAGMENT_SHADER,FS);
 gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.deleteShader(vs);gl.deleteShader(fs);gl.useProgram(program);
 uniforms=Object.fromEntries(["target","right","up","viewDir","span","depthRadius","color"].map(k=>[k,gl.getUniformLocation(program,k)]));
 vao=gl.createVertexArray();gl.bindVertexArray(vao);vb=gl.createBuffer();ib=gl.createBuffer();
 gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
 gl.enable(gl.DEPTH_TEST);gl.clearColor(.035,.055,.08,1);
}
function draw(){
 if(glUnavailable)return;
 gl.viewport(0,0,canvas.width,canvas.height);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 if(!current)return;
 gl.useProgram(program);gl.bindVertexArray(vao);
 const c=camera(yaw,pitch,canvas.width/canvas.height);
 for(const k of ["target","right","up"])gl.uniform3fv(uniforms[k],c[k]);
 gl.uniform3fv(uniforms.viewDir,c.view);gl.uniform2f(uniforms.span,c.halfWidth,c.halfHeight);gl.uniform1f(uniforms.depthRadius,c.depthRadius);
 for(const [i,p] of current.parts.entries()){
  gl.uniform3fv(uniforms.color,i===0?[.28,.42,.55]:[.87,.61,.32]);
  gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,p.worldPositions,gl.DYNAMIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,p.indices,gl.DYNAMIC_DRAW);
  gl.drawElements(gl.TRIANGLES,p.indices.length,gl.UNSIGNED_INT,0);
 }
 if(gl.getError()!==gl.NO_ERROR)throw Error("WebGL draw error");
}
function enable(on){slider.disabled=!on;reset.disabled=!on;}
function report(error){epoch++;queued=false;bridge=null;current=null;drag=null;reading.textContent="";status.textContent=String(error);enable(false);}
function show(v){
 reading.textContent=v.toFixed(mode.value==="hinge"?0:2)+spec.unit;
 status.textContent="Mesh supplied to WebGL • "+current.parts.reduce((s,p)=>s+p.indices.length/3,0).toLocaleString()+" triangles • "+current.meshBuilds+" cached local meshes";
}
function load(){
 if(glUnavailable)return;
 try{
 const r=++epoch;queued=false;current=null;bridge=null;drag=null;enable(false);reading.textContent="";status.textContent="Preparing CPU meshes…";draw();
 requestAnimationFrame(()=>{
  if(glUnavailable||r!==epoch)return;
  try{
   spec=fixture(mode.value);
   const init=createAssemblyRenderBridge(spec.graph,spec.jointId);
   if(!init.ok)throw Error(init.code+": "+(init.detail?.code||init.detail||""));
   bridge=init.bridge;current=bridge.snapshot(32);
   if(!current.ok)throw Error(current.code);
   slider.min=spec.min;slider.max=spec.max;slider.step=spec.step;slider.value=0;
   draw();show(0);enable(true);
  }catch(e){report(e.message);}
 });
 }catch(e){report(e.message);}
}
function update(){
 if(glUnavailable||!bridge||queued)return;
 queued=true;const r=epoch;
 requestAnimationFrame(()=>{
  if(glUnavailable||r!==epoch)return;
  queued=false;
  try{
   const v=Number(slider.value),result=bridge.setValue(spec.toJoint(v),32);
   if(!result.ok){status.textContent="Movement rejected: "+result.code;slider.value=mode.value==="hinge"?current.value*180/Math.PI:current.value;return;}
   current=result;draw();show(v);
  }catch(e){report(e.message);}
 });
}
function redraw(){if(glUnavailable||!current)return;try{draw();}catch(e){report(e.message);}}
try{
 initGL();mode.onchange=load;slider.oninput=update;reset.onclick=()=>{slider.value=0;update();};
 canvas.onpointerdown=e=>{if(glUnavailable||!current||drag||e.isPrimary===false||e.button!==0)return;try{canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY};}catch{drag=null;}};
 canvas.onpointermove=e=>{if(!drag||drag.id!==e.pointerId||glUnavailable)return;yaw+=(e.clientX-drag.x)*.008;pitch=Math.max(-1.2,Math.min(1.2,pitch+(e.clientY-drag.y)*.008));drag={id:e.pointerId,x:e.clientX,y:e.clientY};redraw();};
 const endDrag=e=>{if(drag?.id===e.pointerId)drag=null;};
 canvas.onpointerup=endDrag;canvas.onpointercancel=endDrag;canvas.onlostpointercapture=endDrag;
 canvas.onkeydown=e=>{if(glUnavailable||!current)return;let handled=true;if(e.key==="ArrowLeft")yaw-=.12;else if(e.key==="ArrowRight")yaw+=.12;else if(e.key==="ArrowUp")pitch=Math.min(1.2,pitch+.12);else if(e.key==="ArrowDown")pitch=Math.max(-1.2,pitch-.12);else handled=false;if(handled){e.preventDefault();redraw();}};
 canvas.addEventListener("webglcontextlost",()=>{glUnavailable=true;mode.disabled=true;report("WebGL context lost. Reload to retry.");});
 load();
}catch(e){mode.disabled=true;report(e.message);}
