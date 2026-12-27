import * as THREE from 'three';
import map from './data/campusMap.json';

// Hologram of FTKPM and the UMPSA Pekan campus, drawn behind the page as it scrolls.
// Map units are metres: +X east, -Z north, origin at the centre of FTKPM.
// Roads and lakes: © OpenStreetMap contributors (ODbL).

const TEAL = new THREE.Color(0x00a2a2);
const CYAN = new THREE.Color(0x35f0f0);
const BLUE = new THREE.Color(0x2f6fd0);
const TUAH_SCALE = 3.2; // larger than life, so it can be seen from above
const TUAH_SPEED = 13; // metres per second
const WHEEL_RADIUS = 0.32;

// Scroll progress (0 = just after the hero, 1 = page end) -> camera position and target
const SHOTS = [
  { at: 0, pos: [150, 48, 165], look: [20, 0, 10] },
  { at: 0.22, pos: [-40, 105, 235], look: [0, 0, -5] },
  { at: 0.5, pos: [-120, 330, 430], look: [-60, 0, -90] },
  { at: 0.8, pos: [-300, 820, 620], look: [-300, 0, -380] },
  { at: 1, pos: [-340, 1250, 560], look: [-340, 0, -430] }
];

const lineShader = {
  vertexShader: `
    attribute vec3 color;
    varying vec3 vColor;
    varying vec3 vWorld;
    void main() {
      vColor = color;
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  // The campus is revealed outwards from FTKPM, and TUAH's LiDAR sweep lights what it passes
  fragmentShader: `
    uniform float uFade, uReveal, uPulse, uPulseRange, uOpacity;
    uniform vec2 uSensor;
    varying vec3 vColor;
    varying vec3 vWorld;
    void main() {
      float fromCentre = length(vWorld.xz);
      float shown = 1.0 - smoothstep(uReveal * 0.82, uReveal, fromCentre);
      float front = smoothstep(uReveal * 0.8, uReveal * 0.93, fromCentre) * shown;
      float ring = length(vWorld.xz - uSensor) - uPulse;
      float width = 6.0 + uPulse * 0.05;
      float sweep = exp(-ring * ring / (width * width)) * (1.0 - uPulse / uPulseRange);
      vec3 c = vColor * (1.0 + 1.6 * sweep + 0.8 * front);
      gl_FragColor = vec4(c, uOpacity * uFade * shown);
    }`
};

export const createCampusHologram = (renderer, { reduceMotion = false } = {}) => {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 1, 6000);

  const uniforms = {
    uFade: { value: 0 },
    uReveal: { value: 200 },
    uPulse: { value: 0 },
    uPulseRange: { value: 260 },
    uSensor: { value: new THREE.Vector2() }
  };
  const holoMaterial = (opacity) => new THREE.ShaderMaterial({
    ...lineShader,
    uniforms: { ...uniforms, uOpacity: { value: opacity } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide
  });

  // Everything is merged into two draw calls: lines and faint faces
  const linePos = [], lineCol = [], facePos = [], faceCol = [];
  const line = (a, b, c, k = 1) => {
    linePos.push(...a, ...b);
    for (let i = 0; i < 2; i++) lineCol.push(c.r * k, c.g * k, c.b * k);
  };
  const tri = (a, b, d, c, k = 1) => {
    facePos.push(...a, ...b, ...d);
    for (let i = 0; i < 3; i++) faceCol.push(c.r * k, c.g * k, c.b * k);
  };
  const flat = (pts, y, c, k) => {
    const v = pts.map(([x, z]) => new THREE.Vector2(x, z));
    THREE.ShapeUtils.triangulateShape(v, []).forEach(t =>
      tri(...t.map(i => [pts[i][0], y, pts[i][1]]), c, k));
  };
  const outline = (pts, y, c, k, closed = true) => {
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      line([a[0], y, a[1]], [b[0], y, b[1]], c, k);
    }
  };
  const block = ({ p, h }, c, k, floors) => {
    outline(p, 0, c, k * 0.6);
    outline(p, h, c, k);
    if (floors) for (let y = 3.4; y < h - 1; y += 3.4) outline(p, y, c, k * 0.35);
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      line([a[0], 0, a[1]], [a[0], h, a[1]], c, k);
      tri([a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], h, b[1]], c, k);
      tri([a[0], 0, a[1]], [b[0], h, b[1]], [a[0], h, a[1]], c, k);
    });
    flat(p, h, c, k * 1.3);
  };

  map.ftkpm.forEach(b => block(b, CYAN, 1, true));
  map.other.forEach(b => block(b, TEAL, 0.8, false));

  // Roads as two kerb lines; anything far outside the campus is left out
  const inCampus = ([x, z]) => Math.hypot(x + 350, z + 420) < 1500;
  map.roads.forEach(({ p, w }) => {
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1];
      if (!inCampus(a) && !inCampus(b)) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len * w / 2, nz = (b[0] - a[0]) / len * w / 2;
      [-1, 1].forEach(s => line([a[0] + nx * s, 0, a[1] + nz * s], [b[0] + nx * s, 0, b[1] + nz * s], TEAL, 0.42));
    }
  });
  map.walk.forEach(p => outline(p, 3, TEAL, 0.5, false));
  map.lakes.forEach(p => {
    outline(p, 0, BLUE, 1.1);
    flat(p, 0, BLUE, 1.1);
  });

  const ringPts = (cx, cz, r, n, from = 0, to = Math.PI * 2) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const a = from + (to - from) * i / n;
      return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
    });
  outline(ringPts(map.rb[0], map.rb[1], 9.6, 40), 0, CYAN, 0.7, false); // FTKPM roundabout

  // Mosque: base, dome and minaret
  const [mx, mz] = map.mosque;
  block({ p: ringPts(mx, mz, 26, 8).slice(0, 8), h: 11 }, CYAN, 0.8, false);
  for (let j = 0; j < 5; j++) {
    const a = j / 5 * Math.PI / 2;
    outline(ringPts(mx, mz, 17 * Math.cos(a), 24), 11 + 17 * Math.sin(a), CYAN, 0.8, false);
  }
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      const at = (t) => [mx + Math.cos(a) * 17 * Math.cos(t), 11 + 17 * Math.sin(t), mz + Math.sin(a) * 17 * Math.cos(t)];
      line(at(j / 6 * Math.PI / 2), at((j + 1) / 6 * Math.PI / 2), CYAN, 0.6);
    }
  }
  block({ p: ringPts(mx + 40, mz + 12, 3, 6).slice(0, 6), h: 48 }, CYAN, 0.8, false);

  // Chancellery: curved block
  const [cx, cz] = map.chancellery;
  block({ p: [...ringPts(cx, cz, 58, 16, 1.55, 4.15), ...ringPts(cx, cz, 40, 16, 1.55, 4.15).reverse()], h: 18 }, CYAN, 0.7, false);

  // Survey grid
  for (let i = -20; i <= 20; i++) {
    const v = i * 80;
    for (let j = -20; j < 20; j++) {
      const u = j * 80;
      line([v - 320, 0, u - 400], [v - 320, 0, u - 320], BLUE, 0.13);
      line([u - 320, 0, v - 400], [u - 240, 0, v - 400], BLUE, 0.13);
    }
  }

  const geometry = (pos, col) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const faces = new THREE.Mesh(geometry(facePos, faceCol), holoMaterial(0.045));
  const lines = new THREE.LineSegments(geometry(linePos, lineCol), holoMaterial(0.42));
  faces.frustumCulled = lines.frustumCulled = false;
  scene.add(faces, lines);

  // TUAH's ring-road route
  const route = new THREE.CatmullRomCurve3(map.route.map(([x, z]) => new THREE.Vector3(x, 0.1, z)), true, 'centripetal');
  const routeLength = route.getLength();
  const trail = new THREE.Mesh(
    new THREE.TubeGeometry(route, 400, 0.45, 4, true),
    new THREE.MeshBasicMaterial({ color: 0xffd700, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  scene.add(trail);

  const tuah = new THREE.Group();
  tuah.scale.setScalar(TUAH_SCALE);
  scene.add(tuah);
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x7ffcff, transparent: true, depthWrite: false });
  let wheels = [];
  const setTuah = (source) => {
    const model = source.clone(true);
    const meshes = [];
    model.traverse(o => { if (o.isMesh) meshes.push(o); });
    const hull = new THREE.MeshBasicMaterial({ color: 0x06282c, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    hull.transparent = true;
    meshes.forEach(o => {
      o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), edgeMat));
      o.material = hull;
    });
    wheels = ['FL', 'FR', 'RL', 'RR'].map(n => model.getObjectByName(`Wheel_${n}_spin`)).filter(Boolean);
    tuah.userData.hull = hull;
    tuah.add(model);
  };

  let shown = 0; // smoothed scroll progress
  let fade = 0;
  let distance = 0;
  let first = true;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), p2 = new THREE.Vector3(), tangent = new THREE.Vector3();
  const smooth = (t) => t * t * (3 - 2 * t);

  // Returns how visible the campus is (0-1), so the hero scene can hand over to it
  const update = (scrollY, delta, time) => {
    const vh = window.innerHeight;
    const page = document.documentElement.scrollHeight - vh;
    const target = THREE.MathUtils.clamp((scrollY - vh * 0.6) / Math.max(1, page - vh * 0.6), 0, 1);
    fade = smooth(THREE.MathUtils.clamp((scrollY - vh * 0.35) / (vh * 0.6), 0, 1));
    if (first || reduceMotion) shown = target;
    else shown += (target - shown) * Math.min(1, delta * 3);
    first = false;
    if (fade <= 0.001) return 0;

    let i = 0;
    while (i < SHOTS.length - 2 && shown > SHOTS[i + 1].at) i++;
    const a = SHOTS[i], b = SHOTS[i + 1];
    const t = smooth(THREE.MathUtils.clamp((shown - a.at) / (b.at - a.at), 0, 1));
    pos.fromArray(a.pos).lerp(p2.fromArray(b.pos), t);
    look.fromArray(a.look).lerp(p2.fromArray(b.look), t);
    // Portrait screens see a narrower slice, so step back
    const back = Math.max(1, Math.min(1.7, 1.25 / camera.aspect));
    pos.sub(look).multiplyScalar(back);
    if (!reduceMotion) pos.applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.sin(time * 0.08) * 0.12);
    camera.position.copy(pos).add(look);
    camera.lookAt(look);

    if (!reduceMotion) distance = (distance + TUAH_SPEED * delta) % routeLength;
    route.getPointAt(distance / routeLength, tuah.position);
    route.getTangentAt(distance / routeLength, tangent);
    tuah.rotation.y = -Math.atan2(tangent.z, tangent.x); // TUAH faces +X
    wheels.forEach(w => { w.rotation.z = -distance / (WHEEL_RADIUS * TUAH_SCALE); });

    uniforms.uFade.value = fade;
    uniforms.uReveal.value = 190 + 1500 * smooth(Math.min(1, shown / 0.75));
    uniforms.uSensor.value.set(tuah.position.x, tuah.position.z);
    uniforms.uPulseRange.value = 220 + shown * 700;
    uniforms.uPulse.value = reduceMotion ? 0 : (time * 0.28 % 1) * uniforms.uPulseRange.value;
    trail.material.opacity = 0.4 * fade;
    edgeMat.opacity = 0.85 * fade;
    if (tuah.userData.hull) tuah.userData.hull.opacity = fade;
    return fade;
  };

  return {
    update,
    setTuah,
    render: () => renderer.render(scene, camera),
    resize: () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    }
  };
};
