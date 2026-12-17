import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aStartPos;
  attribute vec3 aTargetPos;
  attribute vec4 aStartQuat;
  attribute vec4 aTargetQuat;
  attribute vec2 aScale;
  attribute vec4 aUvRect;
  attribute vec2 aClipX;
  attribute vec3 aTargetColor;
  attribute vec3 aFlyColor;
  attribute vec2 aTiming;
  attribute vec3 aBloomPivot;
  attribute vec3 aBloomMeta;

  uniform float uProgress;
  uniform float uBloom;
  uniform float uTime;

  varying vec2 vUv;
  varying vec2 vQuadUv;
  varying vec2 vClipX;
  varying float vEaseT;
  varying vec3 vColor;
  varying float vFlightGlow;

  vec3 rotateByQuat(vec3 v, vec4 q) {
    vec3 t = 2.0 * cross(q.xyz, v);
    return v + q.w * t + cross(q.xyz, t);
  }

  vec4 nlerpQuat(vec4 q1, vec4 q2, float t) {
    float d = dot(q1, q2);
    vec4 q2Adj = d < 0.0 ? -q2 : q2;
    return normalize(mix(q1, q2Adj, t));
  }

  vec3 rotateAxisAngle(vec3 v, vec3 axis, float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
  }

  vec4 quatFromAxisAngle(vec3 axis, float angle) {
    float halfA = angle * 0.5;
    float s = sin(halfA);
    return vec4(axis * s, cos(halfA));
  }

  vec4 quatMul(vec4 a, vec4 b) {
    return vec4(
      a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
      a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
      a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
      a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z
    );
  }

  void main() {
    float delay = aTiming.x;
    float seed = aTiming.y;
    float duration = 0.42;

    float localT = clamp((uProgress - delay) / duration, 0.0, 1.0);
    float invT = 1.0 - localT;
    float easeT = 1.0 - invT * invT * invT;

    // Gentle drift in the initial swirling ribbon cloud
    float driftWeight = 1.0 - smoothstep(0.0, 0.45, easeT);
    float driftX = sin(uTime * 1.1 + seed * 12.0) * 0.30 * driftWeight;
    float driftY = cos(uTime * 0.9 + seed * 9.0) * 0.09 * driftWeight;
    vec3 startP = aStartPos + vec3(driftX, driftY, 0.0);

    // Compute current bud-to-bloom pose of this instance's target on its petal
    vec3 foldedTargetPos = aTargetPos;
    vec4 foldedTargetQuat = aTargetQuat;

    float openDelta = aBloomMeta.y;
    if (openDelta > 0.0001) {
      float az = aBloomMeta.x;
      float tierNorm = aBloomMeta.z;

      float localB = clamp((uBloom - tierNorm * 0.22) / 0.78, 0.0, 1.0);
      float easeB = localB * localB * (3.0 - 2.0 * localB);
      float closeAngle = openDelta * (1.0 - easeB);

      vec3 hingeAxis = vec3(-sin(az), 0.0, cos(az));
      foldedTargetPos = aBloomPivot + rotateAxisAngle(aTargetPos - aBloomPivot, hingeAxis, closeAngle);

      vec4 hingeQuat = quatFromAxisAngle(hingeAxis, closeAngle);
      foldedTargetQuat = normalize(quatMul(hingeQuat, aTargetQuat));
    }

    // Curved swirling vortex arc mid-flight into the closing bud
    float arc = sin(easeT * 3.14159265);
    float swirlAngle = (seed - 0.5) * 1.6;
    vec3 perp = vec3(-startP.z, 0.4 * (seed - 0.5), startP.x);
    float perpLen = max(length(perp), 0.001);
    vec3 swirlOffset = (perp / perpLen) * (arc * 0.72 * sin(swirlAngle + seed * 6.28));

    // Gentle living breeze once settled
    float settleWeight = smoothstep(0.85, 1.0, localT);
    float sway = sin(uTime * 0.85 + foldedTargetPos.y * 0.7 + foldedTargetPos.x * 0.5) * 0.009 * settleWeight;
    vec3 targetP = foldedTargetPos + vec3(sway, sway * 0.35, -sway * 0.5);

    vec3 centerPos = mix(startP, targetP, easeT) + swirlOffset;

    float flyScale = mix(1.75, 1.0, easeT);
    vec3 localVertex = vec3(position.x * aScale.x * flyScale, position.y * aScale.y * flyScale, 0.0);

    vec4 q = nlerpQuat(aStartQuat, foldedTargetQuat, easeT);
    vec3 worldPos = centerPos + rotateByQuat(localVertex, q);

    vQuadUv = uv;
    vClipX = aClipX;
    vEaseT = easeT;
    vUv = aUvRect.xy + uv * aUvRect.zw;

    vColor = mix(aFlyColor, aTargetColor, smoothstep(0.45, 0.98, easeT));
    vFlightGlow = arc;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(worldPos, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uAtlas;

  varying vec2 vUv;
  varying vec2 vQuadUv;
  varying vec2 vClipX;
  varying float vEaseT;
  varying vec3 vColor;
  varying float vFlightGlow;

  void main() {
    if (vEaseT > 0.88) {
      if (vQuadUv.x < vClipX.x || vQuadUv.x > vClipX.y) discard;
    }

    float alpha = texture2D(uAtlas, vUv).a;
    if (alpha < 0.22) discard;

    vec3 finalColor = vColor * (1.0 + vFlightGlow * 0.32);
    float coverage = smoothstep(0.18, 0.84, alpha);

    gl_FragColor = vec4(finalColor, coverage);
  }
`;

export function createFlowerMesh(instanceData, atlasTexture) {
  const baseQuad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = baseQuad.index;
  geometry.attributes.position = baseQuad.attributes.position;
  geometry.attributes.uv = baseQuad.attributes.uv;
  geometry.instanceCount = instanceData.count;

  geometry.setAttribute(
    'aStartPos',
    new THREE.InstancedBufferAttribute(instanceData.startPos, 3)
  );
  geometry.setAttribute(
    'aTargetPos',
    new THREE.InstancedBufferAttribute(instanceData.targetPos, 3)
  );
  geometry.setAttribute(
    'aStartQuat',
    new THREE.InstancedBufferAttribute(instanceData.startQuat, 4)
  );
  geometry.setAttribute(
    'aTargetQuat',
    new THREE.InstancedBufferAttribute(instanceData.targetQuat, 4)
  );
  geometry.setAttribute(
    'aScale',
    new THREE.InstancedBufferAttribute(instanceData.scaleAttr, 2)
  );
  geometry.setAttribute(
    'aUvRect',
    new THREE.InstancedBufferAttribute(instanceData.uvRectAttr, 4)
  );
  geometry.setAttribute(
    'aClipX',
    new THREE.InstancedBufferAttribute(instanceData.clipXAttr, 2)
  );
  geometry.setAttribute(
    'aTargetColor',
    new THREE.InstancedBufferAttribute(instanceData.targetColorAttr, 3)
  );
  geometry.setAttribute(
    'aFlyColor',
    new THREE.InstancedBufferAttribute(instanceData.flyColorAttr, 3)
  );
  geometry.setAttribute(
    'aTiming',
    new THREE.InstancedBufferAttribute(instanceData.timingAttr, 2)
  );
  geometry.setAttribute(
    'aBloomPivot',
    new THREE.InstancedBufferAttribute(instanceData.bloomPivotAttr, 3)
  );
  geometry.setAttribute(
    'aBloomMeta',
    new THREE.InstancedBufferAttribute(instanceData.bloomMetaAttr, 3)
  );

  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uAtlas: { value: atlasTexture },
      uProgress: { value: 0.0 },
      uBloom: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    side: THREE.DoubleSide,
    depthTest: true,
    depthWrite: true,
    transparent: false,
    alphaToCoverage: true,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return { mesh, material, geometry };
}
