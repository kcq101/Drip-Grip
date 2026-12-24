// The 3D side: the character, his bucket, the jumper-cable clamps and their chain.
// Everything outside this file works in "loft pixels", the coordinates of loft.jpg (941 x 1672).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { makeHat, wearHat } from './hat.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Q = () => new THREE.Quaternion();
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Camera matched to the photo: vanishing point, eye height (m) and focal length (px).
const VX = 470, VY = 900, EYE = 1.45, FOCAL = 1500;
const NIPPLE_VERTS = [3169, 5194];
const LINKS = 15;
const DANCES = ['Bubble_Dance', 'Cherish_Pop_Dance', 'Arm_Circle_Shuffle'];

export async function createHero(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.34;
  const key = new THREE.DirectionalLight(0xffb676, 1.55); key.position.set(-2, 3, 2.5);
  const rim = new THREE.DirectionalLight(0x6f9dff, 2.2); rim.position.set(1.5, 2, -3);
  scene.add(key, rim, new THREE.HemisphereLight(0xffe2c0, 0x3a2016, 0.5));
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 30);
  camera.position.set(0, EYE, 0);

  // ---- character
  const bytes = Uint8Array.from(atob(window.CHARACTER_GLB), c => c.charCodeAt(0));
  window.CHARACTER_GLB = null;
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '');
  const tl = new THREE.TextureLoader();
  const [color, normal, rough] = await Promise.all(['color', 'normal', 'rough'].map(n => tl.loadAsync(`assets/${n}.jpg`)));
  for (const t of [color, normal, rough]) { t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; }
  color.colorSpace = THREE.SRGBColorSpace;
  const root = new THREE.Group(); scene.add(root);
  root.add(gltf.scene);
  let skin;
  gltf.scene.traverse(o => { if (o.isSkinnedMesh) skin = o; });
  skin.frustumCulled = false;
  skin.material = new THREE.MeshStandardMaterial({ map: color, normalMap: normal, roughnessMap: rough, metalnessMap: rough, metalness: 1, roughness: 1, side: THREE.DoubleSide });
  const bone = n => skin.skeleton.bones.find(b => b.name.endsWith(n));
  const hips = bone('Hips'), chest = bone('Spine2'), spine = bone('Spine1'), head = bone('Head');
  root.updateMatrixWorld(true);
  const hat = makeHat(1); wearHat(hat, head);
  const chestBindInv = chest.getWorldQuaternion(Q()).invert();

  const arms = ['Left', 'Right'].map(side => {
    const a = { up: bone(side + 'Arm'), fore: bone(side + 'ForeArm'), hand: bone(side + 'Hand'), sx: side === 'Left' ? 1 : -1 };
    const p = b => b.getWorldPosition(V());
    a.l1 = p(a.up).distanceTo(p(a.fore)); a.l2 = p(a.fore).distanceTo(p(a.hand));
    // The hand's own frame in the bind pose: finger direction and palm-side normal.
    const h = p(a.hand), f = p(bone(side + 'HandMiddle1')).sub(h).normalize();
    const across = p(bone(side + 'HandIndex1')).sub(p(bone(side + 'HandPinky1'))).normalize();
    const n = V().crossVectors(across, f).multiplyScalar(a.sx).normalize(); // points out of the back of the hand
    const m = new THREE.Matrix4().makeBasis(f, V().crossVectors(n, f).normalize(), n);
    a.grip = Q().setFromRotationMatrix(m).invert().multiply(a.hand.getWorldQuaternion(Q()));
    return a;
  });

  // ---- animation clips, held in place so that the game moves him
  const mixer = new THREE.AnimationMixer(gltf.scene), act = {};
  for (const c of gltf.animations) {
    for (const t of c.tracks) if (/Hips\.position/.test(t.name)) {
      const v = t.values, x0 = v[0], z0 = v[2], keep = DANCES.includes(c.name) && c.name !== 'Bubble_Dance' ? 0.35 : c.name === 'Dead' ? 0.5 : 0;
      for (let i = 0; i < v.length; i += 3) { v[i] = (v[i] - x0) * keep; v[i + 2] = (v[i + 2] - z0) * keep; }
    }
    act[c.name] = mixer.clipAction(c);
  }
  
  const weights = { Running: 0, Walking: 1, Cherish_Pop_Dance: 0, Dead: 0, Bubble_Dance: 0, Arm_Circle_Shuffle: 0, Catching_Breath: 0 };
  for (const k in weights) { act[k].play(); act[k].setEffectiveWeight(weights[k]); }
  act.Dead.timeScale = act.Catching_Breath.timeScale = 0; // the loss scene sets their time by hand

  // ---- bucket
  const steel = new THREE.MeshStandardMaterial({ color: 0xb9c3c9, metalness: 0.9, roughness: 0.32, side: THREE.DoubleSide });
  const bucket = new THREE.Group(); scene.add(bucket);
  const BH = 0.3, R1 = 0.21, R0 = 0.15;
  const shell = new THREE.Mesh(new THREE.CylinderGeometry(R1, R0, BH, 32, 1, true), steel); shell.position.y = BH / 2;
  const base = new THREE.Mesh(new THREE.CircleGeometry(R0, 32), steel); base.rotation.x = Math.PI / 2;
  bucket.add(shell, base);
  for (const [y, r, w] of [[BH, R1, 0.011], [BH * 0.72, lerp(R0, R1, 0.72) + 0.002, 0.006], [BH * 0.62, lerp(R0, R1, 0.62) + 0.002, 0.006], [0.005, R0, 0.008]]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(r, w, 8, 36), steel); t.rotation.x = Math.PI / 2; t.position.y = y; bucket.add(t);
  }
  const water = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshStandardMaterial({ color: 0x3fb4f5, roughness: 0.08, metalness: 0.1, emissive: 0x0d4f86, emissiveIntensity: 0.7 }));
  water.rotation.x = -Math.PI / 2; bucket.add(water);

  // ---- clamps
  const copper = new THREE.MeshStandardMaterial({ color: 0xe08a4a, metalness: 0.95, roughness: 0.28 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1, roughness: 0.18 });
  const grips = [0xd81f2c, 0x17181c].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.05 }));
  function wedge(z0, z1, w0, w1, h0, h1) { // a tapered bar from z0 to z1
    const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const far = p.getZ(i) > 0;
      p.setXYZ(i, p.getX(i) * (far ? w1 : w0), p.getY(i) * (far ? h1 : h0), far ? z1 : z0);
    }
    g.computeVertexNormals(); return g;
  }
  const PIVOT = 0.075;
  const clamps = [0, 1].map(i => {
    const g = new THREE.Group(); g.scale.setScalar(1.3); scene.add(g);
    const halves = [1, -1].map(s => {
      const h = new THREE.Group(); h.position.z = PIVOT; g.add(h);
      const jaw = new THREE.Mesh(wedge(-PIVOT, 0.012, 0.022, 0.034, 0.008, 0.018), copper); jaw.position.y = s * 0.008;
      const hold = new THREE.Mesh(wedge(0, 0.055, 0.034, 0.036, 0.016, 0.018), grips[i]); hold.position.set(0, s * 0.012, 0.005);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.0155, 0.05, 4, 10), grips[i]);
      tail.rotation.x = Math.PI / 2; tail.position.set(0, s * 0.013, 0.078); tail.scale.x = 1.15;
      h.add(jaw, hold, tail);
      for (let k = 0; k < 4; k++) {
        const t = new THREE.Mesh(new THREE.ConeGeometry(0.0048, 0.011, 4), copper);
        t.position.set(0, s * 0.001, -PIVOT + 0.006 + k * 0.012); t.rotation.x = s > 0 ? Math.PI : 0; h.add(t);
      }
      return h;
    });
    const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.046, 14), chrome); spring.rotation.z = Math.PI / 2; spring.position.z = PIVOT; g.add(spring);
    const ring = new THREE.Object3D(); ring.position.set(0, -0.013, 0.112); halves[1].add(ring);
    return { g, halves, ring, bite: 0 };
  });
  const linkGeo = new THREE.TorusGeometry(0.0125, 0.0036, 6, 14); linkGeo.scale(1.45, 0.85, 1);
  const chain = new THREE.InstancedMesh(linkGeo, chrome, LINKS); chain.frustumCulled = false; scene.add(chain);
  const pts = Array.from({ length: LINKS + 1 }, () => ({ p: V(), o: V() }));
  let chainReady = false;

  // ---- helpers
  const q1 = Q(), q2 = Q(), a1 = V(), a2 = V(), a3 = V();
  function aim(b, from, to, w) { // swing bone b so that direction `from` becomes `to`
    q1.setFromUnitVectors(from.normalize(), to.normalize());
    setWorld(b, q1.multiply(b.getWorldQuaternion(q2)), w);
  }
  function setWorld(b, wq, w) {
    const local = b.parent.getWorldQuaternion(Q()).invert().multiply(wq);
    b.quaternion.slerp(local, w); b.updateMatrixWorld(true);
  }
  function reach(a, target, handQ, s, w) {
    const S = a.up.getWorldPosition(V()), l1 = a.l1 * s, l2 = a.l2 * s;
    const dir = V().subVectors(target, S), d = clamp(dir.length(), 0.1, (l1 + l2) * 0.995); dir.normalize();
    const pole = V(a.sx * 0.75, -0.7, -0.35).applyQuaternion(root.quaternion);
    pole.addScaledVector(dir, -pole.dot(dir)).normalize();
    const c = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1);
    const elbow = V().copy(S).addScaledVector(dir, l1 * c).addScaledVector(pole, l1 * Math.sqrt(1 - c * c));
    aim(a.up, a1.subVectors(a.fore.getWorldPosition(a2), S).clone(), elbow.clone().sub(S), w);
    const E = a.fore.getWorldPosition(V());
    aim(a.fore, a.hand.getWorldPosition(V()).sub(E), V().subVectors(target, E), w);
    setWorld(a.hand, handQ, w);
  }
  function toLoft(v) { return { x: VX + FOCAL * v.x / -v.z, y: VY - FOCAL * (v.y - EYE) / -v.z, k: FOCAL / -v.z }; }

  const tip = { x: 0, v: 0, y: 0, w: 0 };
  const S = { yaw: 0, hold: 1, drop: 0, tilt: 0, sway: 0, swayV: 0, lastVx: 0, dance: '', bag: [] };
  // Random order, but every dance gets a turn before any repeats, and never the same one twice running.
  function nextDance() {
    if (!S.bag.length) {
      S.bag = [...DANCES];
      for (let i = S.bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [S.bag[i], S.bag[j]] = [S.bag[j], S.bag[i]]; }
      if (S.bag[S.bag.length - 1] === S.dance) S.bag.unshift(S.bag.pop());
    }
    return S.bag.pop();
  }
  const api = {
    hatAt: { x: 0, y: 0 }, plip() { tip.w = -1.2; tip.v = 0.9; },
    get dance() { return S.dance; },
    draw: true, rim: { x: 0, y: 0, r: 60 }, chest: { x: 0, y: 0 }, clampAt: [{ x: 0, y: 0 }, { x: 0, y: 0 }], scale: 1,
    resize(w, h, dpr, view) {
      renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
      api.look(view);
    },
    look(view) { // aim the camera at a window of the loft picture
      const n = 0.1 / FOCAL;
      camera.projectionMatrix.makePerspective((view.x0 - VX) * n, (view.x1 - VX) * n, (VY - view.y0) * n, (VY - view.y1) * n, 0.1, 30);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
    pose(mode) {
      S.mode = mode;
      if (mode === 'dance') { S.dance = nextDance(); act[S.dance].reset().play(); }
    },
    // st: px, py feet position; vx, vy speed (px/s); fill 0..1; tight 0..1; ow 0..1 pain flash; dump 0..1 toss progress; stun
    update(dt, time, st) {
      const mode = S.mode, depth = FOCAL * EYE / (st.py - VY);
      const s = lerp(1.08, 0.82, clamp((st.py - 1285) / 280, 0, 1));
      api.scale = s;
      root.position.set((st.px - VX) * depth / FOCAL, 0, -depth);
      root.scale.setScalar(s);
      const speed = Math.hypot(st.vx, st.vy * 1.6), run = clamp(speed / 330, 0, 1);
      const wantYaw = mode === 'play' ? (st.dump > 0 ? -0.55 : clamp(st.vx / 520, -1, 1) * 0.95) : mode === 'dead' ? st.loss.yaw : 0;
      S.yaw += (wantYaw - S.yaw) * Math.min(1, dt * (mode === 'dead' ? 5 : 11));
      root.rotation.y = S.yaw;

      const goal = { Running: 0, Walking: 0, Cherish_Pop_Dance: 0, Dead: 0, Bubble_Dance: 0, Arm_Circle_Shuffle: 0, Catching_Breath: 0 };
      if (mode === 'dead') { goal[st.loss.clip] = 1; act.Dead.time = st.loss.dead; act.Catching_Breath.time = st.loss.breath; } else if (mode === 'dance') goal[S.dance] = 1;
      else { goal.Running = run; goal.Walking = 1 - run; }
      const f = Math.min(1, dt * (mode === 'dead' ? 9 : 10));
      for (const k in weights) { weights[k] += (goal[k] - weights[k]) * f; act[k].setEffectiveWeight(weights[k]); }
      act.Running.timeScale = 0.75 + clamp(speed / 900, 0, 1) * 0.75;
      act.Walking.timeScale = 1.25 + st.tight * 0.5; // nervous marching on the spot
      mixer.update(dt);

      // pain: arch back, shake the head, tremble as the clamps bite
      if (mode === 'dead') { // shudder through the snap and the long scream
        const j = st.loss.shake;
        root.position.x += Math.sin(time * 63) * 0.012 * j; spine.rotateX(-0.35 * st.loss.arch); head.rotateX(-0.45 * st.loss.arch);
        head.rotateY(Math.sin(time * 41) * 0.12 * j); spine.rotateZ(Math.sin(time * 52) * 0.03 * j);
      } else {
        const ow = st.ow, shake = Math.sin(time * 46) * ow;
        if (st.thrill) root.position.y += Math.abs(Math.sin(ow * Math.PI)) * 0.09 * s; // a thrilled little hop
        spine.rotateX(-0.3 * ow + st.tight * 0.1 * (1 - ow)); spine.rotateZ(shake * 0.06);
        head.rotateX((st.thrill ? -0.6 : -0.35) * ow); head.rotateY(shake * (st.thrill ? 0.1 : 0.35) + Math.sin(time * 2.3) * 0.18 * (1 - ow));
        if (st.tight > 0.6) root.position.x += Math.sin(time * 61) * 0.006 * (st.tight - 0.6) / 0.4;
        if (st.stun > 0) spine.rotateZ(Math.sin(time * 9) * 0.22);
      }
      root.updateMatrixWorld(true);

      // bucket: held at the belly, tipped forward to throw, left on the floor otherwise
      const held = mode === 'dead' || mode === 'dance' ? 0 : 1;
      S.hold += (held - S.hold) * Math.min(1, dt * 9);
      S.swayV += (-(st.vx - S.lastVx) * 0.00035 - S.sway * 90 * dt - S.swayV * 9 * dt); S.lastVx = st.vx;
      S.sway = clamp(S.sway + S.swayV * dt, -0.3, 0.3);
      const toss = st.dump > 0 ? Math.sin(Math.min(1, st.dump) * Math.PI) : 0;
      const bob = Math.sin(time * 15) * 0.012 * run;
      const hy = 0.8 - st.fill * 0.07 + bob + toss * 0.3, hz = 0.42 + toss * 0.1;
      const upright = mode === 'dance';
      bucket.position.set(lerp(upright ? 0.62 : 0.55, 0, S.hold), lerp(upright ? 0 : 0.17, hy, S.hold), lerp(0.1, hz, S.hold));
      root.localToWorld(bucket.position);
      if (mode === 'dead') { // dropped: it bounces and rolls to a stop where it fell
        const d = FOCAL * EYE / (st.loss.by - VY), t = st.loss.t;
        if (t < 0.02) S.from = bucket.position.clone();
        bucket.position.set((st.loss.bx - VX) * d / FOCAL, 0.17 * s, -d);
        if (S.from) bucket.position.lerpVectors(S.from, bucket.position.clone(), Math.min(1, t / 0.45));
        if (t > 0.45) bucket.position.y += Math.abs(Math.sin((t - 0.45) * 9)) * 0.2 * Math.exp(-(t - 0.45) * 4);
      }
      bucket.quaternion.copy(mode === 'dead' ? q2.identity() : root.quaternion).multiply(q1.setFromEuler(new THREE.Euler(toss * 1.35, 0, S.sway * 1.2 + (1 - S.hold) * (upright ? 0 : -1.5))));
      bucket.scale.setScalar(s);
      water.visible = st.fill > 0.02;
      const wl = 0.03 + st.fill * 0.255; water.position.y = wl; water.scale.setScalar(lerp(R0, R1, wl / BH) - 0.004);
      bucket.updateMatrixWorld(true);

      if (S.hold > 0.02) for (const a of arms) {
        const target = bucket.localToWorld(V(a.sx * 0.215, 0.15, -0.075));
        const fwd = V(-a.sx * 0.12, -0.1, 1).applyQuaternion(bucket.quaternion).normalize();
        const back = V(a.sx, 0.1, 0).applyQuaternion(bucket.quaternion); back.addScaledVector(fwd, -back.dot(fwd)).normalize();
        const m = new THREE.Matrix4().makeBasis(fwd, V().crossVectors(back, fwd), back);
        reach(a, target, Q().setFromRotationMatrix(m).multiply(a.grip), s, S.hold);
      }
      const r = toLoft(bucket.localToWorld(V(0, BH, 0)));
      api.rim.x = r.x; api.rim.y = r.y; api.rim.r = R1 * s * r.k;

      // clamps ride on the actual skin, so they stay put through every animation
      skin.updateMatrixWorld(true); skin.skeleton.update();
      const cq = chest.getWorldQuaternion(Q()).multiply(chestBindInv);
      clamps.forEach((c, i) => {
        const side = i ? 1 : -1;
        skin.getVertexPosition(NIPPLE_VERTS[i], a1).applyMatrix4(skin.matrixWorld);
        c.bite += (st.tight - c.bite) * Math.min(1, dt * 14);
        const bite = c.bite, jitter = st.ow * Math.sin(time * 70 + i * 2) * 0.12;
        c.g.quaternion.copy(cq).multiply(q1.setFromEuler(new THREE.Euler(lerp(0.75, 0.22, bite) + jitter, side * lerp(0.4, 0.2, bite), side * 1.15)));
        c.g.position.copy(a1).add(a2.set(0, 0, -0.012 * s).applyQuaternion(cq));
        c.g.scale.setScalar(1.3 * s * (mode === 'dead' ? 1 + 0.55 * Math.exp(-st.loss.t * 2.2) : 1));
        const open = lerp(0.44, 0.02, bite);
        c.halves[0].rotation.x = open; c.halves[1].rotation.x = -open;
        c.g.updateMatrixWorld(true);
        api.clampAt[i] = toLoft(a1);
      });
      const ends = clamps.map(c => c.ring.getWorldPosition(V()));
      const span = ends[0].distanceTo(ends[1]), seg = Math.max(span * 1.01, lerp(0.5, 0.27, st.tight) * s) / LINKS;
      if (!chainReady) { pts.forEach((q, i) => { q.p.lerpVectors(ends[0], ends[1], i / LINKS); q.o.copy(q.p); }); chainReady = true; }
      const h = Math.min(dt, 0.033);
      for (const q of pts) { a3.subVectors(q.p, q.o).multiplyScalar(0.94); if (a3.length() > 0.12) a3.setLength(0.12); q.o.copy(q.p); q.p.add(a3); q.p.y -= 9 * h * h * s; }
      for (let it = 0; it < 14; it++) {
        pts[0].p.copy(ends[0]); pts[LINKS].p.copy(ends[1]);
        for (let i = 0; i < LINKS; i++) {
          const A = pts[i].p, B = pts[i + 1].p; a3.subVectors(B, A); const L = a3.length() || 1e-5;
          a3.multiplyScalar((L - seg) / L * 0.5); A.add(a3); B.sub(a3);
        }
      }
      pts[0].p.copy(ends[0]); pts[LINKS].p.copy(ends[1]);
      const mat = new THREE.Matrix4(), sc = V();
      for (let i = 0; i < LINKS; i++) {
        const A = pts[i].p, B = pts[i + 1].p; a3.subVectors(B, A); const L = a3.length() || 1e-5; a3.divideScalar(L);
        q1.setFromUnitVectors(a1.set(1, 0, 0), a3).multiply(q2.setFromAxisAngle(a1, i % 2 ? Math.PI / 2 : 0));
        mat.compose(a2.addVectors(A, B).multiplyScalar(0.5), q1, sc.set(Math.max(0.7, L / 0.0235), s, s)); chain.setMatrixAt(i, mat);
      }
      chain.instanceMatrix.needsUpdate = true;
      // the hat's tip trails behind when he turns or runs, on a loose spring
      const h2 = Math.min(dt, 0.033), dvx = st.vx * 0.00009 - S.yaw * 0.012;
      tip.v += ((-dvx - tip.x) * 120 - tip.v * 7) * h2; tip.x = clamp(tip.x + tip.v * h2, -0.06, 0.05);
      tip.w += ((Math.sin(time * 15) * 0.012 * run + st.ow * 0.03 - tip.y) * 160 - tip.w * 9) * h2; tip.y = clamp(tip.y + tip.w * h2, -0.015, 0.04);
      hat.userData.swing(tip.x, tip.y, Math.abs(tip.x) * -0.3);
      const ha = toLoft(hat.localToWorld(a1.set(0, 0.09, 0))); api.hatAt.x = ha.x; api.hatAt.y = ha.y;
      const c = toLoft(chest.getWorldPosition(a1)); api.chest.x = c.x; api.chest.y = c.y;
      if (api.draw) renderer.render(scene, camera);
    },
  };
  api.pose('play');
  return api;
}
