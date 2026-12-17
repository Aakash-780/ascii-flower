import * as THREE from 'three';

export const TOTAL_INSTANCES = 22000;

function createRng(seed = 20250311) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  return [
    mix(c1[0], c2[0], t),
    mix(c1[1], c2[1], t),
    mix(c1[2], c2[2], t),
  ];
}

// Vibrant, luminous pink-magenta-blush palette
const TEXT_DEEP = [0.82, 0.24, 0.52]; // #d13d85 rich rose-magenta
const TEXT_MID = [0.98, 0.48, 0.72]; // #fa7ab8 bright sakura pink
const TEXT_BRIGHT = [1.0, 0.82, 0.91]; // #ffd1e8 luminous blush pink
const TEXT_CORAL = [1.0, 0.58, 0.70]; // #ff94b3 warm coral-pink accent
const TEXT_LAVENDER = [0.92, 0.56, 0.88]; // #eb8fe0 soft orchid-pink accent

const STEM_TEXT_DARK = [0.24, 0.62, 0.38]; // #3d9e61
const STEM_TEXT_MID = [0.42, 0.78, 0.54]; // #6bc78a
const STEM_TEXT_LIGHT = [0.64, 0.94, 0.72]; // #a3f0b8

const LIGHT_DIR = new THREE.Vector3(0.22, 0.88, 0.42).normalize();

/**
 * Smooth rounded camellia/rose petal width envelope in normalized coords u in [0, 1].
 * Zero spikes: narrow attachment, plump rounded upper lobe, smooth circular tip.
 */
function petalHalfWidthNorm(u) {
  if (u <= 0.001 || u >= 0.999) return 0;
  const baseExpand = 0.22 + 0.78 * Math.pow(Math.sin(u * Math.PI * 0.5), 0.62);
  const tTip = Math.max(0, (u - 0.54) / 0.46);
  const tipRound = Math.sqrt(Math.max(0, 1.0 - tTip * tTip));
  return baseExpand * tipRound;
}

/**
 * Evaluates a point on a smooth cupped camellia/rose petal in 3D space.
 * (u in [0, 1] longitudinal, s in [-1, 1] lateral across full maxWidth).
 */
function evalSmoothPetal(u, s, params, out) {
  const {
    azimuth,
    tiltAngle,
    length,
    maxWidth,
    cupDepth,
    curlOut,
    waveAmp,
    petalSeed,
    baseRadius,
    baseY,
  } = params;

  const r = u * length;
  const lat = s * maxWidth * 0.5;

  // Longitudinal elevation: rises at tiltAngle, spoons outward slightly at outer edge
  const elev = tiltAngle + curlOut * Math.pow(u, 1.85);

  // Smooth lateral spoon-cupping (edges curl upward toward flower center)
  const wNorm = petalHalfWidthNorm(u);
  const sRatio = wNorm > 0.02 ? clamp(Math.abs(s) / wNorm, 0, 1) : 0;
  const lateralCup = cupDepth * (sRatio * sRatio) * Math.sin(u * Math.PI * 0.85);

  // Very subtle organic undulation (NOT spiky)
  const gentleWave = waveAmp * u * Math.sin(s * 3.1 + petalSeed);

  // Local petal frame: radial (cos az, 0, sin az), lateral (-sin az, 0, cos az)
  const radialDist = baseRadius + r * Math.sin(elev) - lateralCup * Math.cos(elev);
  const height = baseY + r * Math.cos(elev) + lateralCup * Math.sin(elev) + gentleWave;

  const cosA = Math.cos(azimuth);
  const sinA = Math.sin(azimuth);

  out.set(
    radialDist * cosA - lat * sinA,
    height,
    radialDist * sinA + lat * cosA
  );
  return out;
}

function evalStemCenter(t, out) {
  const y = mix(-0.26, -3.15, t);
  const x = 0.04 * Math.sin(t * Math.PI * 0.9);
  const z = 0.02 * Math.sin(t * Math.PI * 0.7);
  out.set(x, y, z);
  return out;
}

function evalLeafPoint(u, v, leafParams, out) {
  const {
    attachT,
    azimuth,
    length,
    maxWidth,
    pitchUp,
    archDroop,
    twist,
    midribFold,
  } = leafParams;

  const root = new THREE.Vector3();
  evalStemCenter(attachT, root);

  const bladeEnvelope = Math.sin(Math.pow(u, 0.72) * Math.PI) * (1.0 - 0.08 * u);
  const halfW = maxWidth * bladeEnvelope;

  const forward = u * length;
  const spineY =
    u * length * Math.tan(pitchUp) -
    archDroop * Math.pow(u, 1.85) * length;

  const lat = v * halfW;
  const foldY = midribFold * Math.abs(v) * bladeEnvelope;

  const ang = azimuth + twist * u * v;
  const cosA = Math.cos(ang);
  const sinA = Math.sin(ang);

  out.set(
    root.x + forward * cosA - lat * sinA,
    root.y + spineY + foldY,
    root.z + forward * sinA + lat * cosA
  );
  return out;
}

/**
 * Shared tier configuration for both solid petal meshes and text strips.
 */
function buildPetalConfigs(rand) {
  const tiers = [
    // Tier 0: Outer skirt petals arching outward and drooping gracefully downward
    {
      count: 7,
      tilt: 1.66,
      openDelta: 1.18,
      length: 2.18,
      maxWidth: 1.92,
      cupDepth: 0.16,
      curlOut: 0.44,
      waveAmp: 0.035,
      baseRadius: 0.16,
      baseY: -0.05,
      tierNorm: 0.0,
      strips: 56,
      backStrips: 0,
      faceBudget: 620,
      backBudget: 0,
    },
    // Tier 1: Mid-outer petals arching outward and cascading down just above Tier 0
    {
      count: 7,
      tilt: 1.46,
      openDelta: 1.00,
      length: 2.02,
      maxWidth: 1.72,
      cupDepth: 0.17,
      curlOut: 0.40,
      waveAmp: 0.035,
      baseRadius: 0.14,
      baseY: 0.04,
      tierNorm: 0.20,
      strips: 44,
      backStrips: 26,
      faceBudget: 440,
      backBudget: 230,
    },
    // Tier 2: Middle petals arching gracefully outward like the lower layers
    {
      count: 6,
      tilt: 1.24,
      openDelta: 0.80,
      length: 1.82,
      maxWidth: 1.52,
      cupDepth: 0.18,
      curlOut: 0.36,
      waveAmp: 0.032,
      baseRadius: 0.11,
      baseY: 0.12,
      tierNorm: 0.42,
      strips: 38,
      backStrips: 30,
      faceBudget: 350,
      backBudget: 250,
    },
    // Tier 3: Inner-mid petals curving outward cleanly
    {
      count: 6,
      tilt: 0.98,
      openDelta: 0.58,
      length: 1.56,
      maxWidth: 1.28,
      cupDepth: 0.18,
      curlOut: 0.30,
      waveAmp: 0.028,
      baseRadius: 0.08,
      baseY: 0.20,
      tierNorm: 0.64,
      strips: 34,
      backStrips: 28,
      faceBudget: 280,
      backBudget: 220,
    },
    // Tier 4: Inner rose-cup petals with soft outward curl
    {
      count: 5,
      tilt: 0.72,
      openDelta: 0.38,
      length: 1.26,
      maxWidth: 1.02,
      cupDepth: 0.16,
      curlOut: 0.24,
      waveAmp: 0.022,
      baseRadius: 0.04,
      baseY: 0.28,
      tierNorm: 0.82,
      strips: 30,
      backStrips: 26,
      faceBudget: 240,
      backBudget: 200,
    },
    // Tier 5: Center overlapping rosebud petals closing cleanly over the center
    {
      count: 5,
      tilt: 0.44,
      openDelta: 0.18,
      length: 0.96,
      maxWidth: 0.84,
      cupDepth: 0.14,
      curlOut: 0.16,
      waveAmp: 0.015,
      baseRadius: 0.0,
      baseY: 0.35,
      tierNorm: 0.96,
      strips: 26,
      backStrips: 24,
      faceBudget: 190,
      backBudget: 160,
    },
  ];

  const petals = [];
  for (let tIdx = 0; tIdx < tiers.length; tIdx++) {
    const tier = tiers[tIdx];
    const azOffset = tIdx * 0.45 + 0.18;

    for (let pIdx = 0; pIdx < tier.count; pIdx++) {
      const azimuth = azOffset + (pIdx / tier.count) * Math.PI * 2 + (rand() - 0.5) * 0.07;
      petals.push({
        azimuth,
        tiltAngle: tier.tilt + (rand() - 0.5) * 0.05,
        openDelta: tier.openDelta,
        length: tier.length * mix(0.95, 1.05, rand()),
        maxWidth: tier.maxWidth * mix(0.95, 1.05, rand()),
        cupDepth: tier.cupDepth,
        curlOut: tier.curlOut,
        waveAmp: tier.waveAmp,
        petalSeed: tIdx * 11.3 + pIdx * 4.7,
        baseRadius: tier.baseRadius,
        baseY: tier.baseY + (rand() - 0.5) * 0.03,
        tierNorm: tier.tierNorm,
        strips: tier.strips,
        backStrips: tier.backStrips,
        faceBudget: tier.faceBudget,
        backBudget: tier.backBudget,
      });
    }
  }
  return petals;
}

/**
 * Builds the solid opaque 3D flower backing mesh (deep plum petals with crisp pale-pink rims,
 * plus dark-green calyx/stem/leaves) so front petals cleanly occlude petals behind them,
 * matching Reference Image 2.
 */
export function buildFlowerBackingMesh(seed = 20250311) {
  const rand = createRng(seed);
  const petals = buildPetalConfigs(rand);

  const positions = [];
  const uvs = [];
  const colors = [];
  const rimFlags = [];
  const bloomPivot = [];
  const bloomMeta = []; // [azimuth, openDelta, tierNorm]
  const indices = [];

  let vertOffset = 0;
  const p = new THREE.Vector3();

  // 1. Solid Petal Meshes (high subdivision for silky-smooth rounded contours)
  const segU = 38;
  const segS = 34;

  for (const petal of petals) {
    const baseVert = vertOffset;
    const pivX = petal.baseRadius * Math.cos(petal.azimuth);
    const pivY = petal.baseY;
    const pivZ = petal.baseRadius * Math.sin(petal.azimuth);

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const wNorm = petalHalfWidthNorm(u);

      for (let is = 0; is <= segS; is++) {
        const sNorm = (is / segS) * 2 - 1;
        const s = sNorm * wNorm;

        evalSmoothPetal(u, s, petal, p);
        positions.push(p.x, p.y, p.z);

        const edgeProx = Math.max(u, Math.abs(sNorm));
        uvs.push(u, Math.abs(sNorm));

        // Rich vibrant rose-berry backing surface (colourful yet deep enough for text contrast)
        const uShade = smoothstep(0.05, 0.92, u);
        const rCol = mix(0.24, 0.54, uShade) * mix(1.0, 0.88, petal.tierNorm);
        const gCol = mix(0.03, 0.09, uShade) * mix(1.0, 0.88, petal.tierNorm);
        const bCol = mix(0.14, 0.34, uShade) * mix(1.0, 0.88, petal.tierNorm);
        colors.push(rCol, gCol, bCol);
        rimFlags.push(edgeProx > 0.0 ? 1.0 : 0.0);
        bloomPivot.push(pivX, pivY, pivZ);
        bloomMeta.push(petal.azimuth, petal.openDelta, petal.tierNorm);

        vertOffset++;
      }
    }

    for (let iu = 0; iu < segU; iu++) {
      for (let is = 0; is < segS; is++) {
        const a = baseVert + iu * (segS + 1) + is;
        const b = a + 1;
        const c = a + (segS + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  // 2. Solid Calyx / Sepals & Stem Cylinder
  const stemSegY = 20;
  const stemSegR = 14;
  const stemBase = vertOffset;
  const sc = new THREE.Vector3();

  for (let iy = 0; iy <= stemSegY; iy++) {
    const t = iy / stemSegY;
    evalStemCenter(t, sc);
    // Swell slightly at top (t < 0.18) to form rounded calyx cup
    const calyxSwell = t < 0.18 ? mix(0.36, 0.095, smoothstep(0.0, 0.18, t)) : mix(0.092, 0.072, t);

    for (let ir = 0; ir <= stemSegR; ir++) {
      const theta = (ir / stemSegR) * Math.PI * 2;
      const sepalFlare = t < 0.14 ? 1.0 + 0.16 * Math.cos(theta * 5.0) * (1.0 - t / 0.14) : 1.0;
      const r = calyxSwell * sepalFlare;

      positions.push(
        sc.x + Math.cos(theta) * r,
        sc.y,
        sc.z + Math.sin(theta) * r
      );
      uvs.push(0.5, 0.5);
      colors.push(0.09, 0.28, 0.16);
      rimFlags.push(0.0);
      bloomPivot.push(0, 0, 0);
      bloomMeta.push(0, 0, 0);
      vertOffset++;
    }
  }

  for (let iy = 0; iy < stemSegY; iy++) {
    for (let ir = 0; ir < stemSegR; ir++) {
      const a = stemBase + iy * (stemSegR + 1) + ir;
      const b = a + 1;
      const c = a + (stemSegR + 1);
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  // 3. Solid Leaves Backing (matching text leaves)
  const leafConfigs = [
    {
      attachT: 0.38,
      azimuth: 0.38,
      length: 1.55,
      maxWidth: 0.42,
      pitchUp: 0.30,
      archDroop: 0.24,
      twist: 0.04,
      midribFold: 0.08,
    },
    {
      attachT: 0.54,
      azimuth: 3.38,
      length: 1.40,
      maxWidth: 0.38,
      pitchUp: 0.14,
      archDroop: 0.26,
      twist: -0.04,
      midribFold: 0.07,
    },
  ];

  for (const leaf of leafConfigs) {
    const lBase = vertOffset;
    const luSeg = 26;
    const lvSeg = 18;

    for (let iu = 0; iu <= luSeg; iu++) {
      const u = iu / luSeg;
      for (let iv = 0; iv <= lvSeg; iv++) {
        const v = (iv / lvSeg) * 2 - 1;
        evalLeafPoint(u, v, leaf, p);
        positions.push(p.x, p.y, p.z);
        uvs.push(u, Math.abs(v));
        colors.push(0.10, 0.30, 0.17);
        rimFlags.push(0.0);
        bloomPivot.push(0, 0, 0);
        bloomMeta.push(0, 0, 0);
        vertOffset++;
      }
    }

    for (let iu = 0; iu < luSeg; iu++) {
      for (let iv = 0; iv < lvSeg; iv++) {
        const a = lBase + iu * (lvSeg + 1) + iv;
        const b = a + 1;
        const c = a + (lvSeg + 1);
        const d = c + 1;
        indices.push(a, c, b);
        indices.push(b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('aIsPetal', new THREE.Float32BufferAttribute(rimFlags, 1));
  geometry.setAttribute('aBloomPivot', new THREE.Float32BufferAttribute(bloomPivot, 3));
  geometry.setAttribute('aBloomMeta', new THREE.Float32BufferAttribute(bloomMeta, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0.0 },
      uBloom: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      attribute float aIsPetal;
      attribute vec3 aBloomPivot;
      attribute vec3 aBloomMeta;

      uniform float uBloom;

      varying vec3 vColor;
      varying vec2 vUv;
      varying float vIsPetal;
      varying vec3 vNormal;

      vec3 rotateAxisAngle(vec3 v, vec3 axis, float angle) {
        float c = cos(angle);
        float s = sin(angle);
        return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
      }

      void main() {
        vec3 pos = position;
        if (aIsPetal > 0.5) {
          float az = aBloomMeta.x;
          float openDelta = aBloomMeta.y;
          float tierNorm = aBloomMeta.z;

          // Cascading bloom: outer petals unfurl slightly before inner petals
          float localB = clamp((uBloom - tierNorm * 0.22) / 0.78, 0.0, 1.0);
          float easeB = localB * localB * (3.0 - 2.0 * localB);
          float closeAngle = openDelta * (1.0 - easeB);

          vec3 hingeAxis = vec3(-sin(az), 0.0, cos(az));
          pos = aBloomPivot + rotateAxisAngle(pos - aBloomPivot, hingeAxis, closeAngle);
        }

        vColor = color;
        vUv = uv;
        vIsPetal = aIsPetal;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      varying vec3 vColor;
      varying vec2 vUv;
      varying float vIsPetal;
      varying vec3 vNormal;

      void main() {
        // Backing mesh fades in smoothly once phrases start landing into the bud
        float opacity = smoothstep(0.35, 0.92, uProgress);
        if (opacity < 0.02) discard;

        vec3 col = vColor;

        // Crisp luminous pink outer rim line on rounded petals
        if (vIsPetal > 0.5) {
          float edgeDist = max(vUv.x, vUv.y);
          float rim = smoothstep(0.970, 0.996, edgeDist) * smoothstep(0.16, 0.36, vUv.x);
          vec3 rimColor = vec3(1.0, 0.68, 0.83);
          col = mix(col, rimColor, rim * 0.85);
        }

        gl_FragColor = vec4(col * opacity, opacity);
      }
    `,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, material, geometry };
}

/**
 * Generates 22,000 instanced text quads arranged in tight parallel rows cleanly inside
 * each smooth rounded petal, calyx, stem, and leaf.
 */
export function buildFlowerInstanceData(glyphs, seed = 20250311) {
  const rand = createRng(seed);
  const petals = buildPetalConfigs(rand);

  const startPos = new Float32Array(TOTAL_INSTANCES * 3);
  const targetPos = new Float32Array(TOTAL_INSTANCES * 3);
  const startQuat = new Float32Array(TOTAL_INSTANCES * 4);
  const targetQuat = new Float32Array(TOTAL_INSTANCES * 4);
  const scaleAttr = new Float32Array(TOTAL_INSTANCES * 2);
  const uvRectAttr = new Float32Array(TOTAL_INSTANCES * 4);
  const clipXAttr = new Float32Array(TOTAL_INSTANCES * 2);
  const targetColorAttr = new Float32Array(TOTAL_INSTANCES * 3);
  const flyColorAttr = new Float32Array(TOTAL_INSTANCES * 3);
  const timingAttr = new Float32Array(TOTAL_INSTANCES * 2);
  const bloomPivotAttr = new Float32Array(TOTAL_INSTANCES * 3);
  const bloomMetaAttr = new Float32Array(TOTAL_INSTANCES * 3); // [azimuth, openDelta, tierNorm]
  const langIndexAttr = new Uint16Array(TOTAL_INSTANCES);

  let idx = 0;

  const p = new THREE.Vector3();
  const pu = new THREE.Vector3();
  const ps = new THREE.Vector3();
  const tu = new THREE.Vector3();
  const ts = new THREE.Vector3();
  const norm = new THREE.Vector3();
  const mat4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const sQuat = new THREE.Quaternion();
  const euler = new THREE.Euler();

  function pickGlyphIndex(delayNorm) {
    if (delayNorm < 0.032) {
      return rand() < 0.55 ? 0 : 1;
    }
    if (delayNorm < 0.08) {
      return Math.floor(rand() * Math.min(glyphs.length, 24));
    }
    return Math.floor(rand() * glyphs.length);
  }

  function pushInstance({
    posVec,
    xAxis,
    yAxis,
    zAxis,
    colorRGB,
    isGreen,
    delayBias,
    glyphIndex,
    quadW,
    quadH,
    clipMin = 0.0,
    clipMax = 1.0,
    pivotX = 0.0,
    pivotY = 0.0,
    pivotZ = 0.0,
    azimuth = 0.0,
    openDelta = 0.0,
    tierNorm = 0.0,
  }) {
    if (idx >= TOTAL_INSTANCES) return false;
    const i = idx++;

    targetPos[i * 3 + 0] = posVec.x;
    targetPos[i * 3 + 1] = posVec.y;
    targetPos[i * 3 + 2] = posVec.z;

    mat4.makeBasis(xAxis, yAxis, zAxis);
    quat.setFromRotationMatrix(mat4);

    targetQuat[i * 4 + 0] = quat.x;
    targetQuat[i * 4 + 1] = quat.y;
    targetQuat[i * 4 + 2] = quat.z;
    targetQuat[i * 4 + 3] = quat.w;

    const delay = clamp(delayBias + (rand() - 0.5) * 0.22, 0.0, 0.56);
    timingAttr[i * 2 + 0] = delay;
    timingAttr[i * 2 + 1] = rand();

    const glyph = glyphs[glyphIndex];
    langIndexAttr[i] = glyphIndex;

    uvRectAttr[i * 4 + 0] = glyph.uvRect[0];
    uvRectAttr[i * 4 + 1] = glyph.uvRect[1];
    uvRectAttr[i * 4 + 2] = glyph.uvRect[2];
    uvRectAttr[i * 4 + 3] = glyph.uvRect[3];

    scaleAttr[i * 2 + 0] = quadW;
    scaleAttr[i * 2 + 1] = quadH;

    clipXAttr[i * 2 + 0] = clipMin;
    clipXAttr[i * 2 + 1] = clipMax;

    bloomPivotAttr[i * 3 + 0] = pivotX;
    bloomPivotAttr[i * 3 + 1] = pivotY;
    bloomPivotAttr[i * 3 + 2] = pivotZ;

    bloomMetaAttr[i * 3 + 0] = azimuth;
    bloomMetaAttr[i * 3 + 1] = openDelta;
    bloomMetaAttr[i * 3 + 2] = tierNorm;

    targetColorAttr[i * 3 + 0] = colorRGB[0];
    targetColorAttr[i * 3 + 1] = colorRGB[1];
    targetColorAttr[i * 3 + 2] = colorRGB[2];

    if (isGreen) {
      const f = mixColor(STEM_TEXT_MID, [0.68, 0.92, 0.74], rand());
      flyColorAttr[i * 3 + 0] = f[0];
      flyColorAttr[i * 3 + 1] = f[1];
      flyColorAttr[i * 3 + 2] = f[2];
    } else {
      const f = mixColor([0.86, 0.30, 0.62], [0.98, 0.78, 0.90], rand());
      flyColorAttr[i * 3 + 0] = f[0];
      flyColorAttr[i * 3 + 1] = f[1];
      flyColorAttr[i * 3 + 2] = f[2];
    }

    // Wide scattered horizontal ribbons around a dark central bud silhouette (frames 00:03-00:04)
    const bandY = mix(-4.0, 2.9, rand());
    const ringRadius = mix(1.9, 7.2, Math.pow(rand(), 0.68));
    const ringAngle = rand() * Math.PI * 2;
    startPos[i * 3 + 0] = Math.cos(ringAngle) * ringRadius * 1.25;
    startPos[i * 3 + 1] = bandY + Math.sin(ringAngle * 2.0) * 0.35;
    startPos[i * 3 + 2] = Math.sin(ringAngle) * ringRadius * 0.88;

    euler.set(
      (rand() - 0.5) * 0.24,
      (rand() - 0.5) * 0.45,
      (rand() - 0.5) * 0.12
    );
    sQuat.setFromEuler(euler);
    startQuat[i * 4 + 0] = sQuat.x;
    startQuat[i * 4 + 1] = sQuat.y;
    startQuat[i * 4 + 2] = sQuat.z;
    startQuat[i * 4 + 3] = sQuat.w;

    return true;
  }

  // ---------------------------------------------------------------------------
  // 1. PETALS: Parallel woven text strips with guaranteed per-petal budget
  //    Iterates center-outward (Tier 5 -> Tier 0) so inner petals NEVER run dry.
  // ---------------------------------------------------------------------------
  const PETAL_TARGET_COUNT = 19400;
  const eps = 0.01;
  const uSamples = 64;

  const petalsReversed = [...petals].reverse();
  for (const petal of petalsReversed) {
    if (idx >= PETAL_TARGET_COUNT) break;

    const pivX = petal.baseRadius * Math.cos(petal.azimuth);
    const pivY = petal.baseY;
    const pivZ = petal.baseRadius * Math.sin(petal.azimuth);
    const marginInset = 0.945;

    const faces = [
      { dir: 1, numStrips: petal.strips, budget: petal.faceBudget },
      ...(petal.backStrips > 0
        ? [{ dir: -1, numStrips: petal.backStrips, budget: petal.backBudget }]
        : []),
    ];

    for (const face of faces) {
      if (idx >= PETAL_TARGET_COUNT) break;
      const { dir, numStrips, budget } = face;
      const remaining = PETAL_TARGET_COUNT - idx;
      const faceLimit = Math.min(remaining, budget);
      const baseScaleBoost = mix(1.0, 1.18, petal.tierNorm);

      const faceCandidates = [];

      for (let st = 0; st < numStrips; st++) {
        const s = mix(-0.93, 0.93, (st + 0.5) / numStrips);
        const absS = Math.abs(s);

        let uMin = -1;
        let uMax = -1;
        for (let k = 1; k < uSamples; k++) {
          const uTest = k / uSamples;
          if (petalHalfWidthNorm(uTest) * marginInset >= absS) {
            if (uMin < 0) uMin = uTest;
            uMax = uTest;
          }
        }

        if (uMin < 0 || uMax - uMin < 0.05) continue;
        uMin = Math.max(0.05, uMin);
        uMax = Math.min(0.965, uMax);

        let cursorU = uMin + rand() * 0.025;
        while (cursorU < uMax) {
          const delayBias = mix(0.02, 0.44, (1.0 - petal.tierNorm) * 0.45 + cursorU * 0.35);
          const gIdx = pickGlyphIndex(delayBias);
          const glyph = glyphs[gIdx];

          const baseH = mix(0.025, 0.031, rand()) * baseScaleBoost;
          const quadH = baseH * Math.min(1.0, 7.2 / Math.max(5.5, glyph.aspect));
          const quadW = quadH * glyph.aspect;
          const uSpan = quadW / petal.length;

          const uCenter = cursorU + uSpan * 0.5;
          const uEnd = cursorU + uSpan;

          const clipMax = uEnd > uMax ? clamp((uMax - cursorU) / uSpan, 0.05, 1.0) : 1.0;
          const uEval = clamp(uCenter, 0.03, 0.96);

          evalSmoothPetal(uEval, s, petal, p);
          evalSmoothPetal(Math.min(0.99, uEval + eps), s, petal, pu);
          evalSmoothPetal(uEval, s + eps * 0.5, petal, ps);

          tu.subVectors(pu, p).normalize();
          ts.subVectors(ps, p).normalize();
          norm.crossVectors(ts, tu).normalize();
          if (dir < 0) {
            norm.negate();
          }
          ts.crossVectors(norm, tu).normalize();

          p.addScaledVector(norm, 0.008 + rand() * 0.003);

          const nDotL = norm.dot(LIGHT_DIR) * 0.5 + 0.5;
          let col = mixColor(TEXT_DEEP, TEXT_MID, smoothstep(0.08, 0.55, uEval));
          const accentRoll = rand();
          if (accentRoll < 0.22) {
            col = mixColor(col, TEXT_CORAL, 0.45);
          } else if (accentRoll < 0.42) {
            col = mixColor(col, TEXT_LAVENDER, 0.40);
          }
          col = mixColor(col, TEXT_BRIGHT, smoothstep(0.55, 0.95, uEval) * 0.80);
          const shade = mix(0.88, 1.15, nDotL);

          faceCandidates.push({
            posVec: p.clone(),
            xAxis: tu.clone(),
            yAxis: ts.clone(),
            zAxis: norm.clone(),
            colorRGB: [
              clamp(col[0] * shade, 0, 1),
              clamp(col[1] * shade, 0, 1),
              clamp(col[2] * shade, 0, 1),
            ],
            isGreen: false,
            delayBias,
            glyphIndex: gIdx,
            quadW,
            quadH,
            clipMin: 0.0,
            clipMax,
            pivotX: pivX,
            pivotY: pivY,
            pivotZ: pivZ,
            azimuth: petal.azimuth,
            openDelta: petal.openDelta,
            tierNorm: petal.tierNorm,
          });

          cursorU = uEnd + mix(0.008, 0.018, rand());
        }
      }

      if (faceCandidates.length <= faceLimit) {
        for (const item of faceCandidates) {
          pushInstance(item);
        }
      } else {
        // Uniformly subsample across all strips so every edge of the petal stays evenly covered
        for (let k = 0; k < faceLimit; k++) {
          const pick = Math.floor((k * faceCandidates.length) / faceLimit);
          pushInstance(faceCandidates[pick]);
        }
      }
    }
  }

  // If any budget remains under PETAL_TARGET_COUNT, add fine parallel accent lines on inner petals
  let safety = 0;
  while (idx < PETAL_TARGET_COUNT && safety < 5000) {
    safety++;
    const petal = petals[Math.floor(rand() * petals.length)];
    const u = mix(0.18, 0.88, rand());
    const maxS = petalHalfWidthNorm(u) * 0.86;
    const s = mix(-maxS, maxS, rand());

    const delayBias = mix(0.04, 0.44, u);
    const gIdx = pickGlyphIndex(delayBias);
    const glyph = glyphs[gIdx];
    const quadH = 0.021 * Math.min(1.0, 7.6 / Math.max(6.0, glyph.aspect));
    const quadW = quadH * glyph.aspect;
    const uSpan = quadW / petal.length;
    const clipMax = u + uSpan * 0.5 > 0.93 ? clamp((0.93 - (u - uSpan * 0.5)) / uSpan, 0.1, 1.0) : 1.0;

    evalSmoothPetal(u, s, petal, p);
    evalSmoothPetal(Math.min(0.99, u + eps), s, petal, pu);
    evalSmoothPetal(u, s + eps * 0.5, petal, ps);
    tu.subVectors(pu, p).normalize();
    ts.subVectors(ps, p).normalize();
    norm.crossVectors(ts, tu).normalize();
    ts.crossVectors(norm, tu).normalize();
    p.addScaledVector(norm, 0.011);

    const col = mixColor(TEXT_DEEP, TEXT_BRIGHT, smoothstep(0.15, 0.92, u));
    pushInstance({
      posVec: p,
      xAxis: tu,
      yAxis: ts,
      zAxis: norm,
      colorRGB: col,
      isGreen: false,
      delayBias,
      glyphIndex: gIdx,
      quadW,
      quadH,
      clipMin: 0.0,
      clipMax,
      pivotX: petal.baseRadius * Math.cos(petal.azimuth),
      pivotY: petal.baseY,
      pivotZ: petal.baseRadius * Math.sin(petal.azimuth),
      azimuth: petal.azimuth,
      openDelta: petal.openDelta,
      tierNorm: petal.tierNorm,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. CALYX / SEPAL CUP (550 instances)
  // ---------------------------------------------------------------------------
  const calyxTarget = idx + 550;
  const stemCenter = new THREE.Vector3();
  while (idx < calyxTarget && idx < TOTAL_INSTANCES) {
    const t = rand();
    const theta = rand() * Math.PI * 2;
    const sepalWave = 1.0 + 0.16 * Math.cos(theta * 5.0) * (1.0 - t);
    const radius = mix(0.365, 0.10, smoothstep(0.0, 1.0, t)) * sepalWave;
    const y = mix(-0.26, -0.74, t);

    p.set(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
    const outN = new THREE.Vector3(Math.cos(theta), -0.35 * (1.0 - t), Math.sin(theta)).normalize();
    const xAxis = new THREE.Vector3(0, -1, 0);
    const yAxis = new THREE.Vector3().crossVectors(outN, xAxis).normalize();
    xAxis.crossVectors(yAxis, outN).normalize();
    p.addScaledVector(outN, 0.008);

    const delayBias = mix(0.12, 0.42, t);
    const gIdx = pickGlyphIndex(delayBias);
    const glyph = glyphs[gIdx];
    const quadH = 0.022;
    const quadW = Math.min(0.20, quadH * glyph.aspect);

    const nDotL = outN.dot(LIGHT_DIR) * 0.5 + 0.5;
    const col = mixColor(STEM_TEXT_DARK, STEM_TEXT_LIGHT, nDotL * 0.85);

    pushInstance({
      posVec: p,
      xAxis,
      yAxis,
      zAxis: outN,
      colorRGB: col,
      isGreen: true,
      delayBias,
      glyphIndex: gIdx,
      quadW,
      quadH,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. STEM (1,050 instances in clean vertical green strips)
  // ---------------------------------------------------------------------------
  const stemTarget = idx + 1050;
  const stemNext = new THREE.Vector3();
  const stemTan = new THREE.Vector3();
  while (idx < stemTarget && idx < TOTAL_INSTANCES) {
    const t = mix(0.15, 0.98, rand());
    const theta = rand() * Math.PI * 2;
    const radius = mix(0.095, 0.075, t) + 0.006;

    evalStemCenter(t, stemCenter);
    evalStemCenter(Math.min(1.0, t + 0.01), stemNext);
    stemTan.subVectors(stemNext, stemCenter).normalize();

    const radial = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
    p.copy(stemCenter).addScaledVector(radial, radius);

    const xAxis = stemTan.clone().negate();
    const yAxis = new THREE.Vector3().crossVectors(radial, xAxis).normalize();
    xAxis.crossVectors(yAxis, radial).normalize();

    const delayBias = mix(0.18, 0.50, t);
    const gIdx = pickGlyphIndex(delayBias);
    const glyph = glyphs[gIdx];
    const quadH = 0.020;
    const quadW = Math.min(0.22, quadH * glyph.aspect);

    const nDotL = radial.dot(LIGHT_DIR) * 0.5 + 0.5;
    const col = mixColor(STEM_TEXT_DARK, STEM_TEXT_LIGHT, nDotL);

    pushInstance({
      posVec: p,
      xAxis,
      yAxis,
      zAxis: radial,
      colorRGB: col,
      isGreen: true,
      delayBias,
      glyphIndex: gIdx,
      quadW,
      quadH,
    });
  }

  // ---------------------------------------------------------------------------
  // 4. LEAVES (remaining instances up to 22,000, aligned cleanly inside blades)
  // ---------------------------------------------------------------------------
  const leafConfigs = [
    {
      attachT: 0.38,
      azimuth: 0.38,
      length: 1.55,
      maxWidth: 0.42,
      pitchUp: 0.30,
      archDroop: 0.24,
      twist: 0.04,
      midribFold: 0.08,
    },
    {
      attachT: 0.54,
      azimuth: 3.38,
      length: 1.40,
      maxWidth: 0.38,
      pitchUp: 0.14,
      archDroop: 0.26,
      twist: -0.04,
      midribFold: 0.07,
    },
  ];

  let leafToggle = 0;
  while (idx < TOTAL_INSTANCES) {
    const leaf = leafConfigs[leafToggle % 2];
    leafToggle++;

    const u = mix(0.08, 0.90, rand());
    const v = mix(-0.88, 0.88, rand());

    evalLeafPoint(u, v, leaf, p);
    evalLeafPoint(Math.min(0.99, u + eps), v, leaf, pu);
    evalLeafPoint(u, Math.min(0.99, v + eps), leaf, ps);

    tu.subVectors(pu, p).normalize();
    ts.subVectors(ps, p).normalize();
    norm.crossVectors(ts, tu).normalize();
    if (norm.y < 0) norm.negate();
    ts.crossVectors(norm, tu).normalize();
    p.addScaledVector(norm, 0.008);

    const delayBias = mix(0.22, 0.54, u);
    const gIdx = pickGlyphIndex(delayBias);
    const glyph = glyphs[gIdx];
    const quadH = 0.020 * Math.min(1.0, 7.6 / Math.max(6.0, glyph.aspect));
    const quadW = quadH * glyph.aspect;
    const clipMax = u + (quadW * 0.5) / leaf.length > 0.92 ? 0.65 : 1.0;

    const nDotL = norm.dot(LIGHT_DIR) * 0.5 + 0.5;
    const edgeHi = smoothstep(0.5, 1.0, Math.abs(v)) * 0.35 + smoothstep(0.65, 1.0, u) * 0.35;
    const col = mixColor(STEM_TEXT_DARK, STEM_TEXT_LIGHT, clamp(nDotL * 0.7 + edgeHi, 0, 1));

    pushInstance({
      posVec: p,
      xAxis: tu,
      yAxis: ts,
      zAxis: norm,
      colorRGB: col,
      isGreen: true,
      delayBias,
      glyphIndex: gIdx,
      quadW,
      quadH,
      clipMin: 0.0,
      clipMax,
    });
  }

  return {
    count: idx,
    startPos,
    targetPos,
    startQuat,
    targetQuat,
    scaleAttr,
    uvRectAttr,
    clipXAttr,
    targetColorAttr,
    flyColorAttr,
    timingAttr,
    bloomPivotAttr,
    bloomMetaAttr,
    langIndexAttr,
  };
}
