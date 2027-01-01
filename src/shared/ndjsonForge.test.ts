import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parseNdjsonLine,
  serializeEntityPartsForModify,
  StreamingBlueprintBuilder,
} from './ndjsonForge.ts';

test('parseNdjsonLine parses meta and arbitrary part configurations safely', () => {
  const meta = parseNdjsonLine(
    '{"meta":true,"name":"Aquarium Monster Sofa","category":"vehicle","drivable":true,"maxSpeed":34,"idleMode":"bob"}'
  );
  assert.equal(meta?.kind, 'meta');
  if (meta?.kind === 'meta') {
    assert.equal(meta.data.name, 'Aquarium Monster Sofa');
    assert.equal(meta.data.drivable, true);
    assert.equal(meta.data.maxSpeed, 34);
  }

  const glass = parseNdjsonLine(
    '```json {"id":"tank","s":"box","d":[2.2,1.4,2.2],"p":[0,2.5,0],"r":[0,0,0],"c":"#8cf","m":0.1,"rg":0.05,"op":0.35,"em":null,"role":"static"}'
  );
  assert.equal(glass?.kind, 'part');
  if (glass?.kind === 'part') {
    assert.equal(glass.data.color, '#88CCFF');
    assert.equal(glass.data.opacity, 0.35);
    assert.equal(glass.data.textureType, 'glass');
  }

  // Invalid garbage returns null safely
  assert.equal(parseNdjsonLine('```'), null);
  assert.equal(parseNdjsonLine('Here is your model:'), null);
  assert.equal(parseNdjsonLine('{broken json'), null);
});

test('StreamingBlueprintBuilder deduplicates materials, handles duplicate ids, and infers drivable physics', () => {
  const builder = new StreamingBlueprintBuilder('glass aquarium sofa on monster wheels');
  const meta = parseNdjsonLine('{"meta":true,"name":"Aquarium Sofa","category":"vehicle","drivable":true,"maxSpeed":30}');
  assert.equal(meta?.kind, 'meta');
  if (meta?.kind === 'meta') builder.applyMeta(meta.data);

  const w1 = parseNdjsonLine('{"id":"w","s":"wheel_spoke","d":[1.2,0.8,0.3],"p":[-1.7,1.2,-1.8],"r":[0,0,1.5708],"c":"#111111","m":0.1,"rg":0.85,"op":1,"em":null,"role":"steer_wheel"}');
  const w2 = parseNdjsonLine('{"id":"w","s":"wheel_spoke","d":[1.2,0.8,0.3],"p":[1.7,1.2,-1.8],"r":[0,0,1.5708],"c":"#111111","m":0.1,"rg":0.85,"op":1,"em":null,"role":"steer_wheel"}');
  const fish = parseNdjsonLine('{"id":"fish","s":"crystal_shard","d":[0.2,0.2,0.5],"p":[0,2.4,0],"r":[0,0,0],"c":"#FF7700","m":0.2,"rg":0.3,"op":1,"em":"#FFAA00","role":"beacon"}');

  assert.equal(w1?.kind, 'part');
  assert.equal(w2?.kind, 'part');
  assert.equal(fish?.kind, 'part');
  if (w1?.kind === 'part') builder.addPart(w1.data);
  if (w2?.kind === 'part') builder.addPart(w2.data);
  if (fish?.kind === 'part') builder.addPart(fish.data);

  const bp = builder.toBlueprint('ai');
  assert.equal(bp.parts.length, 3);
  assert.equal(bp.parts[0].id, 'w');
  assert.equal(bp.parts[1].id, 'w_2');
  assert.equal(bp.materialPalette.length, 2, 'identical wheel materials should be deduplicated');
  assert.equal(bp.physics.isDrivable, true);
  assert.ok(bp.physics.halfExtents[0] >= 2.0);

  const serialized = serializeEntityPartsForModify(bp);
  assert.match(serialized, /"meta":true/);
  assert.match(serialized, /"wheel_spoke"/);
});

test('CAD solver resolves attach contacts, bilateral mirroring, ring arrays, and sculpted shapes', () => {
  const builder = new StreamingBlueprintBuilder('armored glass aquarium car');
  const chassis = parseNdjsonLine('{"id":"chassis","s":"box","d":[2.4,0.6,4.0],"p":[0,1.0,0],"r":[0,0,0],"c":"#181C24","m":0.7,"rg":0.3,"tex":"carbon"}');
  const tank = parseNdjsonLine('{"id":"tank","s":"hollow_tank","d":[1.8,1.2,1.8],"p":[0,0,0],"att":{"to":"chassis","f":"top","in":0.05},"c":"#99DDFF","op":0.35,"tex":"glass"}');
  const exhaust = parseNdjsonLine('{"id":"exh","s":"tube","d":[0.1,0,0],"pts":[[0.8,0.8,1.4],[1.1,1.1,1.9],[1.2,1.6,2.1]],"mir":1,"c":"#CBD5E1","m":0.95,"rg":0.18,"tex":"brushed_metal"}');
  const bolts = parseNdjsonLine('{"id":"rivet","s":"sphere","d":[0.06,0.06,0.06],"p":[0,2.5,0],"rep":{"n":6,"ax":"ring","r":0.7},"c":"#F59E0B","m":0.95,"rg":0.2,"tex":"gold"}');
  const wing = parseNdjsonLine('{"id":"wing","s":"poly_extrude","d":[0,0,0.08],"pts":[[0,0],[1.4,-0.3],[1.1,0.5],[0,0.4]],"p":[1.2,1.3,0.4],"mir":1,"role":"wing_r","c":"#38BDF8"}');
  const barrel = parseNdjsonLine('{"id":"gun","s":"lathe_custom","d":[0,0,0],"pts":[[0.18,0],[0.18,0.3],[0.1,0.35],[0.1,1.2],[0.15,1.25],[0.15,1.4]],"par":"tank","role":"barrel_pitch","att":{"to":"tank","f":"top","in":0.04},"c":"#334155"}');

  for (const ev of [chassis, tank, exhaust, bolts, wing, barrel]) {
    assert.equal(ev?.kind, 'part');
    if (ev?.kind === 'part') builder.addPart(ev.data);
  }

  const bp = builder.toBlueprint('ai');
  // 1 chassis + 1 tank + 2 mirrored tubes + 6 ring bolts + 2 mirrored wings + 1 lathe barrel = 13
  assert.equal(bp.parts.length, 13);

  const tankPart = bp.parts.find((p) => p.id === 'tank')!;
  // chassis top is 1.0 + 0.3 = 1.3; tank halfH = 0.6; inset = 0.05 => 1.85
  assert.ok(Math.abs(tankPart.position[1] - 1.85) < 0.02, `Expected tank y ~1.85, got ${tankPart.position[1]}`);

  const wL = bp.parts.find((p) => p.id === 'wing_l')!;
  const wR = bp.parts.find((p) => p.id === 'wing_r')!;
  assert.equal(wL.role, 'wing_l');
  assert.equal(wR.role, 'wing_r');
  assert.ok(wL.position[0] < 0 && wR.position[0] > 0);
  assert.ok(wL.pts && wR.pts && wL.pts[1][0] === -wR.pts[1][0]);

  const gun = bp.parts.find((p) => p.id === 'gun')!;
  assert.equal(gun.parentId, 'tank');
  assert.ok(gun.position[1] > 0 && gun.position[1] < 1.5, 'barrel_pitch should store parent-local Y offset');
  assert.ok(gun.pts && gun.pts.length === 6);

  const glassMat = bp.materialPalette[tankPart.materialIndex];
  assert.equal(glassMat.textureType, 'glass');
  assert.ok((glassMat.transmission ?? 0) > 0.5);
});

test('CAD coherence fixes: tube centering, asymmetric wing mirrorX, wheel clearance, creature drivability, rotated bounds', () => {
  // 1. Tube with duplicated world coords in pts and p must NOT double-offset
  const jetBuilder = new StreamingBlueprintBuilder('stealth jet');
  const jetMeta = parseNdjsonLine('{"meta":true,"name":"Jet","category":"vehicle","drivable":true,"maxSpeed":40}');
  if (jetMeta?.kind === 'meta') jetBuilder.applyMeta(jetMeta.data);
  const tube = parseNdjsonLine('{"id":"rail","s":"tube","d":[0.06,0,0],"p":[0,2.0,0],"pts":[[0,1.6,-1],[0,2.2,0],[0,1.8,1]],"c":"#526075"}');
  const wing = parseNdjsonLine('{"id":"w","s":"wing_swept","d":[2.8,0.12,2.0],"p":[1.8,1.2,0.4],"mir":1,"role":"wing_r","c":"#64748B"}');
  const fin = parseNdjsonLine('{"id":"fin","s":"poly_extrude","d":[0,0,0.1],"pts":[[-1,0],[1,0],[0.8,1.5],[-0.2,1.2]],"p":[0,2.0,1.8],"r":[0,1.5708,0],"c":"#526075"}');
  for (const ev of [tube, wing, fin]) {
    assert.equal(ev?.kind, 'part');
    if (ev?.kind === 'part') jetBuilder.addPart(ev.data);
  }
  const jetBp = jetBuilder.toBlueprint('ai');
  const railPart = jetBp.parts.find((p) => p.id === 'rail')!;
  // Centroid y of [1.6, 2.2] is 1.9, so must NOT jump to 3.9!
  assert.ok(Math.abs(railPart.position[1] - 1.9) < 0.05, `Tube double-offset detected: y=${railPart.position[1]}`);
  const wingL = jetBp.parts.find((p) => p.id === 'w_l')!;
  const wingR = jetBp.parts.find((p) => p.id === 'w_r')!;
  assert.equal(wingR.mirrorX, undefined, 'Authored +X wing stays unmirrored');
  assert.equal(wingL.mirrorX, true, 'Opposite -X wing receives mirrorX geometric reflection');
  assert.equal(jetBp.audio.engineType, 'turbine');
  assert.equal(jetBp.physics.isDrivable, true);

  // 2. Creature with accidental drivable:true and no wheels stays non-drivable
  const dragonBuilder = new StreamingBlueprintBuilder('dragon');
  const dMeta = parseNdjsonLine('{"meta":true,"name":"Dragon","category":"creature","drivable":true}');
  if (dMeta?.kind === 'meta') dragonBuilder.applyMeta(dMeta.data);
  const body = parseNdjsonLine('{"id":"torso","s":"loft","d":[0,0,0],"pts":[[0.6,0.6,-1],[1.6,1.2,0],[0.5,0.5,1]],"p":[0,1.5,0],"c":"#991B1B"}');
  if (body?.kind === 'part') dragonBuilder.addPart(body.data);
  const dragonBp = dragonBuilder.toBlueprint('ai');
  assert.equal(dragonBp.physics.isDrivable, false);

  // 3. Monster truck wheel clearance pushes swallowed wheels cleanly outside wide tank/chassis
  const truckBuilder = new StreamingBlueprintBuilder('aquarium monster truck');
  const tMeta = parseNdjsonLine('{"meta":true,"name":"AquaTruck","category":"vehicle","drivable":true}');
  if (tMeta?.kind === 'meta') truckBuilder.applyMeta(tMeta.data);
  const tank = parseNdjsonLine('{"id":"tank","s":"hollow_tank","d":[2.8,1.2,2.8],"p":[0,1.4,0],"c":"#88CCFF","op":0.35,"tex":"glass"}');
  const wf = parseNdjsonLine('{"id":"wf","s":"wheel_spoke","d":[1.0,0.6,0],"p":[1.1,1.0,-1.4],"r":[0,0,1.5708],"mir":1,"role":"steer_wheel","c":"#222222"}');
  if (tank?.kind === 'part') truckBuilder.addPart(tank.data);
  if (wf?.kind === 'part') truckBuilder.addPart(wf.data);
  const truckBp = truckBuilder.toBlueprint('ai');
  const wR = truckBp.parts.find((p) => p.id === 'wf_r')!;
  const wL = truckBp.parts.find((p) => p.id === 'wf_l')!;
  // Tank halfW = 1.4, wheel halfW = 0.3 => wheels MUST be >= 1.78 from center!
  assert.ok(wR.position[0] >= 1.75, `Right wheel clipped inside tank: x=${wR.position[0]}`);
  assert.ok(wL.position[0] <= -1.75, `Left wheel clipped inside tank: x=${wL.position[0]}`);

  // 5. parentId without attach keeps parent-local coords intact (no double subtraction!)
  const turret = parseNdjsonLine('{"id":"turret","s":"cylinder","d":[0.4,0.4,0.3],"p":[0,2.0,2.2],"role":"turret_yaw"}');
  const barrel = parseNdjsonLine('{"id":"barrel","s":"box","d":[0.2,0.2,1.0],"p":[0,0.15,-0.3],"par":"turret","role":"barrel_pitch"}');
  if (turret?.kind === 'part') truckBuilder.addPart(turret.data);
  if (barrel?.kind === 'part') truckBuilder.addPart(barrel.data);
  // 6. Oversized translucent sphere engulfing hollow_tank vehicle gets stripped
  const giantBubble = parseNdjsonLine('{"id":"bubble","s":"sphere","d":[2.8,2.2,2.8],"p":[0,2.0,0],"op":0.3,"tex":"water","c":"#88EEFF"}');
  if (giantBubble?.kind === 'part') truckBuilder.addPart(giantBubble.data);
  const truckBp2 = truckBuilder.toBlueprint('ai');
  const bPart = truckBp2.parts.find((p) => p.id === 'barrel')!;
  assert.equal(bPart.parentId, 'turret');
  assert.ok(Math.abs(bPart.position[1] - 0.15) < 0.01 && Math.abs(bPart.position[2] - (-0.3)) < 0.01, `Barrel parent-local offset corrupted: ${JSON.stringify(bPart.position)}`);
  assert.ok(!truckBp2.parts.some((p) => p.id === 'bubble'), 'Oversized translucent bubble should be stripped on tank vehicle');

  // 7. mir:1 child attaching to mirrored parent welds onto BOTH _l and _r instead of [0,1,0]
  const limbBuilder = new StreamingBlueprintBuilder('mech');
  const thigh = parseNdjsonLine('{"id":"thigh","s":"mech_leg_seg","d":[0.3,0.9,0.3],"p":[0.8,1.5,0],"mir":1}');
  const calf = parseNdjsonLine('{"id":"calf","s":"mech_leg_seg","d":[0.25,0.9,0.25],"p":[0.01,1.0,0],"mir":1,"att":{"to":"thigh","f":"bottom","in":0.05}}');
  if (thigh?.kind === 'part') limbBuilder.addPart(thigh.data);
  if (calf?.kind === 'part') limbBuilder.addPart(calf.data);
  const limbBp = limbBuilder.toBlueprint('ai');
  const calfL = limbBp.parts.find((p) => p.id === 'calf_l')!;
  const calfR = limbBp.parts.find((p) => p.id === 'calf_r')!;
  assert.ok(calfL && calfR, 'Both calves should be spawned from mirrored parent attach');
  assert.ok(Math.abs(calfL.position[0] - (-0.8)) < 0.05 && Math.abs(calfR.position[0] - 0.8) < 0.05, `Calves dropped off thighs: L=${calfL.position[0]}, R=${calfR.position[0]}`);
});
