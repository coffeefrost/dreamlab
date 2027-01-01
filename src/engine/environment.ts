import * as THREE from 'three';

// The same radiance function lights the PBR materials and the visible background.
// Match the low sun in the equirectangular photograph to the live light's azimuth.
export function airfieldSky(loaded: () => void) {
  const panorama = new THREE.TextureLoader().load('/environment/freight-station.jpg', loaded);
  panorama.wrapS = THREE.RepeatWrapping;
  panorama.colorSpace = THREE.SRGBColorSpace;
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color() },
      uHorizonColor: { value: new THREE.Color() },
      uGroundColor: { value: new THREE.Color() },
      uSunColor: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uSky: { value: panorama },
      uWeather: { value: 0 },
      uReady: { value: false },
    },
    vertexShader: `
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = (projectionMatrix * vec4(mat3(viewMatrix) * position, 1.)).xyww;
      }
    `,
    fragmentShader: `
      uniform sampler2D uSky;
      uniform vec3 uTopColor, uHorizonColor, uGroundColor, uSunColor, uSunDir;
      uniform float uWeather;
      uniform bool uReady;
      varying vec3 vRay;

      void main() {
        vec3 d = normalize(vRay);
        float angle = atan(d.x, -d.z) - atan(uSunDir.x, -uSunDir.z);
        vec2 uv = vec2(.596 + angle * .159155, .5 + asin(clamp(d.y, -1., 1.)) * .31831);
        vec3 photo = texture2D(uSky, uv).rgb;
        float luma = dot(photo, vec3(.22,.66,.12));
        float high = smoothstep(.0,.58,d.y);
        vec3 sky = mix(uHorizonColor, uTopColor, sqrt(max(d.y, 0.)));
        if (uReady) {
          // Night, dust and cloud cover keep the landscape while filtering daylight.
          vec3 tinted = sky * (.3 + luma * 1.65);
          sky = mix(photo * vec3(1.5,1.55,1.65), tinted, uWeather);
        }
        float sun = max(dot(d, uSunDir), 0.);
        float air = exp(-abs(d.y) * 8.);
        sky += uSunColor * (1. - uWeather * .87) *
          (.35 * air * pow(sun, 5.) + .53 * pow(sun, 90.) + 12. * pow(sun, 7000.));
        sky = mix(uGroundColor, sky, smoothstep(-.21,-.018,d.y));
        gl_FragColor = vec4(sky, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function airfield(scene: THREE.Scene, aniso: number, reduced: boolean) {
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  const asphalt = new THREE.MeshStandardMaterial({
    color: '#8b8c90', roughness: .77, metalness: .05, normalScale: new THREE.Vector2(.65,.65)
  });
  const maps = ['map', 'normalMap', 'roughnessMap'] as const;
  const names = ['diff', 'normal', 'rough'];
  let ready = 0;
  const publish = () => {
    if (++ready !== maps.length) return;
    maps.forEach((key, i) => {
      if (textures[i].image) asphalt[key] = textures[i];
    });
    if (asphalt.map) asphalt.color.set('#c7cbcf');
    asphalt.needsUpdate = true;
  };
  names.forEach((name, i) => {
    const t = loader.load('/environment/asphalt-' + name + '.jpg', publish, undefined, publish);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(72,72);
    t.anisotropy = Math.min(reduced ? 2 : 8, aniso);
    if (i === 0) t.colorSpace = THREE.SRGBColorSpace;
    textures.push(t);
  });

  // Composite weathering in the lit runway material. Both the pigment and the
  // underlying aggregate contribute to the reflected sky, including at grazing angles.
  asphalt.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      #ifdef USE_MAP
        vec2 m = (vMapUv - 36.) * 5.;
        vec2 span = max(fwidth(m),vec2(.0001));
        float wear = texture2D(map, vMapUv.yx * .221).r;
        float gravel = sampledDiffuseColor.r;
        float wet = smoothstep(.14,.25,wear * .77 + gravel * .23);
        vec2 grid = abs(fract((m + vec2(4.,2.)) / 8.) - .5) * 8.;
        vec2 joints = 1. - smoothstep(vec2(.006),.013 + span,grid);
        float seam = max(joints.x,joints.y) * (1. - smoothstep(.02,.12,max(span.x,span.y)));
        float line = 1. - smoothstep(.058,.067+span.x,abs(abs(m.x)-5.));
        float center = (1. - smoothstep(.09,.1+span.x,abs(m.x))) *
          step(.63, fract((m.y+4.)/8.)) * step(7.,abs(m.y));
        float faded = smoothstep(.061,.227,gravel * .65 + wear * .35);
        vec3 paint = mix(vec3(.79,.39,.055),vec3(.7,.69,.61),center);
        diffuseColor.rgb *= mix(1.02,.63,wet);
        diffuseColor.rgb = mix(diffuseColor.rgb,paint, max(line,center)*faded*.87);
        diffuseColor.rgb *= 1.-.65*seam;
      #endif
    `).replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      #ifdef USE_MAP
        roughnessFactor = clamp(roughnessFactor + .18 - .17*wet + .06*seam, .46, .95);
      #endif
    `);
  };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(360,360), asphalt);
  floor.rotation.x = -Math.PI/2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Visible silhouettes are outside the physics boundary (46 m). Cluster into
  // two draw calls so individual railings and aerials stay inexpensive.
  const metal = new THREE.MeshStandardMaterial({ roughness: .76, metalness: .38 });
  const light = new THREE.MeshBasicMaterial({ color: new THREE.Color(4,1.16,.25) });
  const box = new THREE.BoxGeometry();
  const steel = new THREE.InstancedMesh(box,metal,1024);
  const lamps = new THREE.InstancedMesh(box,light,128);
  const part = new THREE.Object3D();
  const shade = new THREE.Color();
  let n = 0, l = 0;
  const place = (x:number,y:number,z:number,w:number,h:number,d:number,c:number,rz=0) => {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.z = rz;
    part.updateMatrix();
    if (c) {
      steel.setMatrixAt(n,part.matrix);
      steel.setColorAt(n++,shade.set(c));
    } else lamps.setMatrixAt(l++,part.matrix);
  };
  const dark = 0x282d30, pale = 0x88877b, rust = 0xa65730;
  for (const [x,z,h] of [[33,-66,14],[-49,-48,8],[23,65,11],[-72,5,16]]) {
    place(x,h*.5,z,3.4,h,3.2,pale);
    place(x+1.58,h*.5,z+1.48,.68,h,.94,dark);
    place(x,h-1.1,z,3.64,.42,3.45,rust);
    place(x,h,z,6,.5,5,dark);
    place(x,h+1.3,z,5.7,2.1,4.7,0x233139);
    place(x,h+2.54,z,6.6,.42,5.4,pale);
    place(x,h+2.95,z,2.45,.53,2.2,dark);
    for (let i=-3; i<=3; ++i) place(x+i*.951,h+1.3,z,.093,2.14,4.8,pale);
    for (let i=0;i<4;++i) {
      place(x-1+i*.65,h+3.3+i*.4,z,.085,2+i*.8,.085,dark);
    }
    place(x+.95,h+6.74,z,.18,.18,.18,0);
  }
  for (const z of [-57,56]) {
    for (const x of [-45,-22,19,44]) {
      const y = x<0 ? 10 : 7;
      place(x,y*.5,z,.21,y,.21,dark);
      place(x,y,z,2.2,.64,.3,dark);
      for (let i=-2;i<=2;i++) place(x+i*.4,y,z,.26,.31,.36,0);
    }
    for (let i=0;i<14;i++) {
      const x = -53 + i*8;
      const h = 2.4 + ((i*73)%5)*.76;
      place(x,h/2,z*1.32,7.82,h,9,i%3===0?rust:pale);
      place(x,h,z*1.32,8.1,.22,9.48,dark);
      for (let j=0;j<6;++j) place(x+j*1.28-3.11,h*.71,z*1.32,1,.51,9.05,dark);
    }
    for (const sign of [-1,1]) {
      const x=sign*53;
      for (const dx of [-1,1]) place(x+dx,10,z,.13,20,.13,dark);
      for(let i=0;i<10;i++) place(x,i*2+1,z,.098,2.82,.095,dark,(i%2?1:-1)*Math.PI/4);
      for(let i=0;i<3;i++) place(x,16+i*2,z,5.4-i,.17,.24,dark);
      place(x,21,z,.14,2.4,.14,dark);
      place(x,22.27,z,.19,.19,.19,0);
    }
  }
  steel.count=n;
  lamps.count=l;
  scene.add(steel,lamps);
  return () => {
    scene.remove(floor,steel,lamps);
    [floor.geometry,box,steel,lamps,asphalt,metal,light,...textures].forEach(v=>v.dispose());
  };
}
