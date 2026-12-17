import * as THREE from 'three';

function createRng(seed = 987654321) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

const WIND_GLSL = /* glsl */ `
  vec2 evalWindOffset(vec2 rootXZ, float hNorm, float seed, float time) {
    float gust = sin(time * 1.35 + rootXZ.x * 0.72 + rootXZ.y * 0.45);
    float ripple = sin(time * 2.45 + rootXZ.x * 1.9 - rootXZ.y * 1.1 + seed * 6.2831);
    float breezeX = (gust * 0.14 + ripple * 0.045 + 0.04) * (hNorm * hNorm);
    float breezeZ = (cos(time * 1.15 + rootXZ.y * 0.8 + seed * 4.1) * 0.05) * (hNorm * hNorm);
    return vec2(breezeX, breezeZ);
  }
`;

/**
 * Creates a tapered multi-segment grass blade geometry anchored at y = 0..1.
 */
function createGrassBladeGeometry() {
  const segs = 5;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = 0.022 * Math.pow(1.0 - t, 0.75);
    const curveZ = 0.08 * t * t;
    positions.push(-halfW, t, curveZ);
    positions.push(halfW, t, curveZ);
    uvs.push(0, t);
    uvs.push(1, t);
  }

  for (let i = 0; i < segs; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 2);
    indices.push(b + 1, b + 3, b + 2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Creates a delicate 5-petal wildflower + thin stem geometry anchored at y = 0 (root) to y = 1 (blossom).
 */
function createMiniFlowerGeometry() {
  const positions = [];
  const parts = []; // 0 = stem, 1 = petal, 2 = golden center
  const heights = []; // normalized height 0..1 for wind bending
  const indices = [];
  let vOff = 0;

  // Slender green stalk from y = 0 to y = 0.96
  const stalkSegs = 4;
  const stalkW = 0.008;
  for (let i = 0; i <= stalkSegs; i++) {
    const t = i / stalkSegs;
    const y = t * 0.96;
    positions.push(-stalkW, y, 0, stalkW, y, 0);
    parts.push(0, 0);
    heights.push(t, t);
    vOff += 2;
  }
  for (let i = 0; i < stalkSegs; i++) {
    const b = i * 2;
    indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }

  // 5 rounded petals tilted gently upward around y = 0.96
  const petalCount = 5;
  const petalLen = 0.095;
  const petalHalfW = 0.036;
  const headY = 0.96;

  for (let p = 0; p < petalCount; p++) {
    const az = (p / petalCount) * Math.PI * 2;
    const cosA = Math.cos(az);
    const sinA = Math.sin(az);
    const base = vOff;

    const pts = [
      [0, 0, 0],
      [0.035, -petalHalfW * 0.7, 0.015],
      [0.035, petalHalfW * 0.7, 0.015],
      [0.075, -petalHalfW, 0.028],
      [0.075, petalHalfW, 0.028],
      [petalLen, 0, 0.035],
    ];

    for (const [r, lat, lift] of pts) {
      const wx = r * cosA - lat * sinA;
      const wz = r * sinA + lat * cosA;
      positions.push(wx, headY + lift, wz);
      parts.push(1);
      heights.push(1.0);
      vOff++;
    }

    indices.push(
      base, base + 1, base + 2,
      base + 1, base + 3, base + 2,
      base + 2, base + 3, base + 4,
      base + 3, base + 5, base + 4
    );
  }

  // Tiny warm center disc
  const centerIdx = vOff;
  positions.push(0, headY + 0.018, 0);
  parts.push(2);
  heights.push(1.0);
  vOff++;

  const centerR = 0.022;
  const ringStart = vOff;
  const ringSegs = 8;
  for (let i = 0; i < ringSegs; i++) {
    const a = (i / ringSegs) * Math.PI * 2;
    positions.push(Math.cos(a) * centerR, headY + 0.014, Math.sin(a) * centerR);
    parts.push(2);
    heights.push(1.0);
    vOff++;
  }
  for (let i = 0; i < ringSegs; i++) {
    const next = (i + 1) % ringSegs;
    indices.push(centerIdx, ringStart + i, ringStart + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aPart', new THREE.Float32BufferAttribute(parts, 1));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heights, 1));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds an instanced 3D swaying grass meadow + tiny colourful wildflowers
 * rooted gently around the bottom of the main flower stem (y = -3.18).
 */
export function createMeadowGroup(seed = 20261217) {
  const rand = createRng(seed);
  const group = new THREE.Group();
  const GROUND_Y = -3.18;

  // ---------------------------------------------------------------------------
  // 1. GRASS BLADES (1,800 instanced blades swaying left-to-right in the wind)
  // ---------------------------------------------------------------------------
  const BLADE_COUNT = 1800;
  const baseBlade = createGrassBladeGeometry();
  const grassGeo = new THREE.InstancedBufferGeometry();
  grassGeo.index = baseBlade.index;
  grassGeo.attributes.position = baseBlade.attributes.position;
  grassGeo.attributes.uv = baseBlade.attributes.uv;
  grassGeo.instanceCount = BLADE_COUNT;

  const gRoot = new Float32Array(BLADE_COUNT * 3);
  const gProps = new Float32Array(BLADE_COUNT * 4); // [height, yaw, lean, seed]
  const gColor = new Float32Array(BLADE_COUNT * 3);

  for (let i = 0; i < BLADE_COUNT; i++) {
    // Organic cluster dense near the stem base, tapering softly outward
    const angle = rand() * Math.PI * 2;
    const radius = mix(0.08, 4.4, Math.pow(rand(), 1.35));
    const x = Math.cos(angle) * radius * 1.25;
    const z = Math.sin(angle) * radius * 0.72;

    gRoot[i * 3 + 0] = x;
    gRoot[i * 3 + 1] = GROUND_Y - 0.03 * rand();
    gRoot[i * 3 + 2] = z;

    const edgeFade = Math.max(0.35, 1.0 - radius / 5.4);
    const height = mix(0.36, 0.98, rand()) * edgeFade;
    const yaw = mix(-0.75, 0.75, rand());
    const lean = mix(-0.18, 0.18, rand());
    const bladeSeed = rand();

    gProps[i * 4 + 0] = height;
    gProps[i * 4 + 1] = yaw;
    gProps[i * 4 + 2] = lean;
    gProps[i * 4 + 3] = bladeSeed;

    // Rich emerald-sage variations
    gColor[i * 3 + 0] = mix(0.18, 0.34, rand());
    gColor[i * 3 + 1] = mix(0.46, 0.74, rand());
    gColor[i * 3 + 2] = mix(0.26, 0.44, rand());
  }

  grassGeo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(gRoot, 3));
  grassGeo.setAttribute('aProps', new THREE.InstancedBufferAttribute(gProps, 4));
  grassGeo.setAttribute('aColor', new THREE.InstancedBufferAttribute(gColor, 3));

  const grassMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aRoot;
      attribute vec4 aProps;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uProgress;

      varying float vH;
      varying vec3 vColor;

      ${WIND_GLSL}

      void main() {
        float grow = smoothstep(0.25, 0.92, uProgress);
        float height = aProps.x * grow;
        float yaw = aProps.y;
        float lean = aProps.z;
        float seed = aProps.w;

        float hNorm = position.y;
        float c = cos(yaw);
        float s = sin(yaw);

        vec3 localPos = vec3(
          position.x * mix(1.0, 1.35, height),
          position.y * height,
          position.z * height + lean * (hNorm * hNorm) * height
        );

        vec3 rotated = vec3(
          localPos.x * c - localPos.z * s,
          localPos.y,
          localPos.x * s + localPos.z * c
        );

        vec2 wind = evalWindOffset(aRoot.xz, hNorm, seed, uTime);
        vec3 worldPos = aRoot + rotated + vec3(wind.x, -abs(wind.x) * 0.18, wind.y);

        vH = hNorm;
        vColor = aColor;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      varying float vH;
      varying vec3 vColor;

      void main() {
        float vis = smoothstep(0.25, 0.75, uProgress);
        if (vis < 0.02) discard;

        // Dark forest base blending into bright sunlit sage-mint blade tips
        vec3 rootCol = vec3(0.04, 0.12, 0.07);
        vec3 tipCol = vColor * 1.32 + vec3(0.08, 0.14, 0.08);
        vec3 col = mix(rootCol, tipCol, smoothstep(0.0, 0.95, vH));

        gl_FragColor = vec4(col * vis, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  const grassMesh = new THREE.Mesh(grassGeo, grassMat);
  grassMesh.frustumCulled = false;
  group.add(grassMesh);

  // ---------------------------------------------------------------------------
  // 2. SMALL LITTLE WILDFLOWERS (95 blossoms bobbing gently in the grass)
  // ---------------------------------------------------------------------------
  const MINI_COUNT = 95;
  const baseMini = createMiniFlowerGeometry();
  const miniGeo = new THREE.InstancedBufferGeometry();
  miniGeo.index = baseMini.index;
  miniGeo.attributes.position = baseMini.attributes.position;
  miniGeo.attributes.aPart = baseMini.attributes.aPart;
  miniGeo.attributes.aHeightNorm = baseMini.attributes.aHeightNorm;
  miniGeo.instanceCount = MINI_COUNT;

  const mRoot = new Float32Array(MINI_COUNT * 3);
  const mProps = new Float32Array(MINI_COUNT * 4); // [height, headScale, yaw, seed]
  const mPetalCol = new Float32Array(MINI_COUNT * 3);

  const wildflowerColors = [
    [0.98, 0.48, 0.72], // sakura pink
    [1.00, 0.76, 0.88], // soft blush
    [1.00, 0.56, 0.68], // coral rose
    [0.90, 0.54, 0.92], // orchid lavender
    [0.96, 0.32, 0.62], // vibrant magenta
    [1.00, 0.86, 0.62], // warm cream-gold
  ];

  for (let i = 0; i < MINI_COUNT; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = mix(0.28, 3.8, Math.pow(rand(), 1.15));
    const x = Math.cos(angle) * radius * 1.25;
    const z = Math.sin(angle) * radius * 0.72;

    mRoot[i * 3 + 0] = x;
    mRoot[i * 3 + 1] = GROUND_Y;
    mRoot[i * 3 + 2] = z;

    const edgeFade = Math.max(0.45, 1.0 - radius / 5.0);
    mProps[i * 4 + 0] = mix(0.32, 0.82, rand()) * edgeFade;
    mProps[i * 4 + 1] = mix(0.75, 1.35, rand());
    mProps[i * 4 + 2] = rand() * Math.PI * 2;
    mProps[i * 4 + 3] = rand();

    const palette = wildflowerColors[Math.floor(rand() * wildflowerColors.length)];
    mPetalCol[i * 3 + 0] = palette[0];
    mPetalCol[i * 3 + 1] = palette[1];
    mPetalCol[i * 3 + 2] = palette[2];
  }

  miniGeo.setAttribute('aRoot', new THREE.InstancedBufferAttribute(mRoot, 3));
  miniGeo.setAttribute('aProps', new THREE.InstancedBufferAttribute(mProps, 4));
  miniGeo.setAttribute('aPetalColor', new THREE.InstancedBufferAttribute(mPetalCol, 3));

  const miniMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uProgress: { value: 0 },
    },
    vertexShader: /* glsl */ `
      attribute float aPart;
      attribute float aHeightNorm;
      attribute vec3 aRoot;
      attribute vec4 aProps;
      attribute vec3 aPetalColor;

      uniform float uTime;
      uniform float uProgress;

      varying float vPart;
      varying float vH;
      varying vec3 vPetalColor;

      ${WIND_GLSL}

      void main() {
        float grow = smoothstep(0.38, 0.96, uProgress);
        float stalkH = aProps.x * grow;
        float headScale = aProps.y * grow;
        float yaw = aProps.z;
        float seed = aProps.w;

        float c = cos(yaw);
        float s = sin(yaw);

        // Scale stem vertically by stalkH and blossom head uniformly by headScale
        vec3 localPos;
        if (aPart < 0.5) {
          localPos = vec3(position.x, position.y * stalkH, position.z);
        } else {
          float headBaseY = 0.96 * stalkH;
          vec3 headRel = vec3(position.x, position.y - 0.96, position.z) * headScale;
          localPos = vec3(headRel.x, headBaseY + headRel.y, headRel.z);
        }

        vec3 rotated = vec3(
          localPos.x * c - localPos.z * s,
          localPos.y,
          localPos.x * s + localPos.z * c
        );

        vec2 wind = evalWindOffset(aRoot.xz, aHeightNorm, seed, uTime);
        vec3 worldPos = aRoot + rotated + vec3(wind.x, -abs(wind.x) * 0.14, wind.y);

        vPart = aPart;
        vH = aHeightNorm;
        vPetalColor = aPetalColor;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uProgress;
      varying float vPart;
      varying float vH;
      varying vec3 vPetalColor;

      void main() {
        float vis = smoothstep(0.38, 0.88, uProgress);
        if (vis < 0.02) discard;

        vec3 col;
        if (vPart < 0.5) {
          col = mix(vec3(0.08, 0.22, 0.12), vec3(0.30, 0.62, 0.38), vH);
        } else if (vPart < 1.5) {
          col = vPetalColor;
        } else {
          col = vec3(1.0, 0.88, 0.52);
        }

        gl_FragColor = vec4(col * vis, 1.0);
      }
    `,
    side: THREE.DoubleSide,
  });

  const miniMesh = new THREE.Mesh(miniGeo, miniMat);
  miniMesh.frustumCulled = false;
  group.add(miniMesh);

  function update(timeSec, progress) {
    grassMat.uniforms.uTime.value = timeSec;
    grassMat.uniforms.uProgress.value = progress;
    miniMat.uniforms.uTime.value = timeSec;
    miniMat.uniforms.uProgress.value = progress;
  }

  function dispose() {
    baseBlade.dispose();
    grassGeo.dispose();
    grassMat.dispose();
    baseMini.dispose();
    miniGeo.dispose();
    miniMat.dispose();
  }

  return { group, update, dispose };
}
