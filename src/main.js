import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LANGUAGES } from './languages.js';
import { createTextAtlas } from './textAtlas.js';
import {
  buildFlowerInstanceData,
  buildFlowerBackingMesh,
  TOTAL_INSTANCES,
} from './flowerGeometry.js';
import { createFlowerMesh } from './flowerShader.js';
import { createMeadowGroup } from './meadow.js';
import { initAudioDeck } from './audioDeck.js';
import './style.css';

// Stage 1: Phrases swirl in from the dark silhouette storm into a closed flower bud (0s -> 2.7s)
const GATHER_DURATION_SEC = 2.7;
// Stage 2: Flower bud cascades open into full bloom (1.8s -> 4.7s)
const BLOOM_START_SEC = 1.85;
const BLOOM_DURATION_SEC = 2.85;

const stage = document.getElementById('stage');
const countEl = document.getElementById('hud-count');
const langsEl = document.getElementById('hud-langs');

function getResponsiveCameraDistance(aspect) {
  const baseDist = 8.1;
  if (aspect < 1.0) {
    return baseDist / Math.max(0.54, aspect * 1.12);
  }
  return baseDist;
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

async function waitForFontsBriefly() {
  if (!document.fonts || !document.fonts.ready) return;
  await Promise.race([
    document.fonts.ready,
    new Promise((resolve) => setTimeout(resolve, 350)),
  ]);
}

async function init() {
  await waitForFontsBriefly();

  const disposeAudioDeck = initAudioDeck();

  const width = stage.clientWidth || window.innerWidth;
  const height = stage.clientHeight || window.innerHeight;
  const aspect = width / Math.max(1, height);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 1);
  stage.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(42, aspect, 0.05, 100);
  const initialDist = getResponsiveCameraDistance(aspect);

  // Start facing straight into the swirling storm & upright closed bud (00:03-00:05),
  // then smoothly elevate during the bloom so the open flower is shown in 3/4 view.
  const camStartPos = new THREE.Vector3(0, 0.25, initialDist * 1.02);
  const camEndPos = new THREE.Vector3(0, 1.65, initialDist * 0.94);
  const targetStart = new THREE.Vector3(0, -0.82, 0);
  const targetEnd = new THREE.Vector3(0, -0.76, 0);

  camera.position.copy(camStartPos);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(targetStart);
  controls.enableDamping = true;
  controls.dampingFactor = 0.055;
  controls.enableZoom = true;
  controls.minDistance = 0.45;
  controls.maxDistance = 18.0;
  controls.enablePan = true;
  controls.screenSpacePanning = true;
  controls.autoRotate = false;
  controls.update();

  let userTookControl = false;
  controls.addEventListener('start', () => {
    userTookControl = true;
  });

  const maxTexSize = renderer.capabilities.maxTextureSize || 2048;
  const { texture, glyphs } = createTextAtlas(maxTexSize);
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const flowerGroup = new THREE.Group();
  scene.add(flowerGroup);

  const backing = buildFlowerBackingMesh();
  flowerGroup.add(backing.mesh);

  const meadow = createMeadowGroup();
  scene.add(meadow.group);

  const instanceData = buildFlowerInstanceData(glyphs);
  const { mesh, material } = createFlowerMesh(instanceData, texture);
  flowerGroup.add(mesh);

  const seenLangs = new Uint8Array(LANGUAGES.length);
  let lastDisplayedCount = -1;
  let lastDisplayedLangs = -1;
  let assemblyStartMs = performance.now();
  let assemblyDone = false;

  function updateHud(progress) {
    if (progress >= 1.0) {
      if (!assemblyDone) {
        countEl.textContent = TOTAL_INSTANCES.toLocaleString('en-US');
        langsEl.textContent = `${LANGUAGES.length} languages`;
        assemblyDone = true;
      }
      return;
    }

    seenLangs.fill(0);
    let arrived = 0;
    let uniqueLangs = 0;

    const timing = instanceData.timingAttr;
    const langIdx = instanceData.langIndexAttr;
    const duration = 0.42;

    for (let i = 0; i < instanceData.count; i++) {
      const localT = (progress - timing[i * 2]) / duration;
      if (localT >= 0.85) {
        arrived++;
        const l = langIdx[i];
        if (seenLangs[l] === 0) {
          seenLangs[l] = 1;
          uniqueLangs++;
        }
      }
    }

    if (arrived !== lastDisplayedCount) {
      lastDisplayedCount = arrived;
      countEl.textContent = arrived.toLocaleString('en-US');
    }
    if (uniqueLangs !== lastDisplayedLangs) {
      lastDisplayedLangs = uniqueLangs;
      langsEl.textContent =
        uniqueLangs === 1 ? '1 language' : `${uniqueLangs} languages`;
    }
  }

  function replayAssembly() {
    assemblyStartMs = performance.now();
    assemblyDone = false;
    userTookControl = false;
    lastDisplayedCount = -1;
    lastDisplayedLangs = -1;

    const dist = getResponsiveCameraDistance(camera.aspect);
    camStartPos.set(0, 0.25, dist * 1.02);
    camEndPos.set(0, 1.65, dist * 0.94);
    camera.position.copy(camStartPos);
    controls.target.copy(targetStart);
    controls.update();
    flowerGroup.rotation.y = 0;

    material.uniforms.uProgress.value = 0;
    material.uniforms.uBloom.value = 0;
    backing.material.uniforms.uProgress.value = 0;
    backing.material.uniforms.uBloom.value = 0;
    meadow.update(0, 0);
    updateHud(0);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'r' || e.key === 'R') {
      replayAssembly();
    }
  });

  const resizeObserver = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const w = entry.contentRect.width;
      const h = entry.contentRect.height;
      if (w > 0 && h > 0) {
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(w, h);
      }
    }
  });
  resizeObserver.observe(stage);

  let rafId = 0;
  let lastNow = performance.now();
  function animate(now) {
    rafId = requestAnimationFrame(animate);

    const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;

    const elapsedSec = (now - assemblyStartMs) / 1000;
    const progress = Math.min(1.0, Math.max(0.0, elapsedSec / GATHER_DURATION_SEC));
    const rawBloom = Math.min(
      1.0,
      Math.max(0.0, (elapsedSec - BLOOM_START_SEC) / BLOOM_DURATION_SEC)
    );
    const bloom = easeInOutCubic(rawBloom);

    const timeSec = now * 0.001;
    material.uniforms.uProgress.value = progress;
    material.uniforms.uBloom.value = bloom;
    material.uniforms.uTime.value = timeSec;

    backing.material.uniforms.uProgress.value = progress;
    backing.material.uniforms.uBloom.value = bloom;
    meadow.update(timeSec, progress);

    // Gently turn only the main flower while keeping the grass meadow stationary
    if (!userTookControl && progress >= 0.9) {
      flowerGroup.rotation.y += dt * 0.16;
    }

    // Smooth cinematic camera tilt-up as the bud blooms open (yields immediately if user interacts)
    if (!userTookControl && rawBloom < 1.0) {
      const elevY = THREE.MathUtils.lerp(camStartPos.y, camEndPos.y, bloom);
      const radiusXZ = THREE.MathUtils.lerp(camStartPos.z, camEndPos.z, bloom);
      camera.position.set(0, elevY, radiusXZ);
      controls.target.lerpVectors(targetStart, targetEnd, bloom);
    }

    updateHud(progress);
    controls.update();
    renderer.render(scene, camera);
  }

  rafId = requestAnimationFrame(animate);

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      cancelAnimationFrame(rafId);
      disposeAudioDeck();
      resizeObserver.disconnect();
      controls.dispose();
      renderer.dispose();
      texture.dispose();
      backing.geometry.dispose();
      backing.material.dispose();
      meadow.dispose();
      mesh.geometry.dispose();
      material.dispose();
    });
  }
}

init();
