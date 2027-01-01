import * as THREE from 'three';
import type { AetherSceneController } from './sceneController';

export interface FrameCheck { visible: number; total: number; clipped: string[]; hidden: string[]; coverage: number }

// Render only the meshes, with depth testing and a unique object ID per draw group.
// The small offscreen pass runs once per build, never in the animation loop.
export function inspectFrame(controller: AetherSceneController, ids: string[]): FrameCheck {
  const { camera, renderer, rigs, canvas } = controller.getReviewView();
  const w = 256, h = Math.max(32, Math.min(512, Math.round(w * canvas.height / canvas.width)));
  const target = new THREE.WebGLRenderTarget(w,h,{depthBuffer:true});
  const previous = renderer.getRenderTarget();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  const materials: THREE.MeshBasicMaterial[] = [];
  const names: string[] = [];
  const selected = new Set(ids);
  const pixels = new Uint8Array(w*h*4);
  try {
    for (const [id, rig] of rigs) {
      rig.root.updateMatrixWorld(true);
      const index = selected.has(id) ? names.push(rig.content.name || id) : 0;
      const mat = new THREE.MeshBasicMaterial({color:new THREE.Color(index/255,0,0),side:THREE.DoubleSide,toneMapped:false});
      materials.push(mat);
      rig.content.traverseVisible(o => {
        if (!(o instanceof THREE.Mesh)) return;
        const proxy = new THREE.Mesh(o.geometry,mat);
        proxy.matrixAutoUpdate=false;
        proxy.matrix.copy(o.matrixWorld);
        scene.add(proxy);
      });
    }
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.readRenderTargetPixels(target,0,0,w,h,pixels);
  } finally {
    renderer.setRenderTarget(previous);
    target.dispose();
    materials.forEach(m=>m.dispose());
  }
  const seen = new Set<number>(), edges = new Set<string>();
  let count = 0;
  for(let p=0;p<w*h;p++) {
    const id=pixels[p*4];
    if (!id || !names[id-1]) continue;
    count++;
    seen.add(id);
    if (p<w || p>=w*(h-1) || p%w===0 || p%w===w-1) edges.add(names[id-1]);
  }
  return {visible:seen.size,total:ids.length,clipped:[...edges],hidden:names.filter((_,i)=>!seen.has(i+1)),coverage:count/(w*h)};
}
