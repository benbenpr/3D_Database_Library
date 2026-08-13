// Scene, camera, renderer, post-processing, lighting, floor, and dust motes.

const BASE_FOG_DENSITY = 0.008;
const SHELF_FOG_DENSITY = 0.13; // heavier fog while inspecting a shelf, fades the rest of the room out
const SHELF_WIDTH = 4.5; // must match the width used in createBookshelf()

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x060508);
scene.fog = new THREE.FogExp2(0x060508, BASE_FOG_DENSITY);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

// Bloom post-processing (candle flames / neon connectors glow)
let composer = null;
let bloomPass = null;
if (typeof THREE.EffectComposer !== 'undefined' && typeof THREE.UnrealBloomPass !== 'undefined') {
    composer = new THREE.EffectComposer(renderer);
    composer.addPass(new THREE.RenderPass(scene, camera));
    bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.85,  // strength
        0.55,  // radius
        0.78   // threshold: only the brightest emissive surfaces (flames, neon) bloom
    );
    composer.addPass(bloomPass);
} else {
    console.warn('Bloom postprocessing scripts failed to load; rendering without bloom.');
}

// Lighting & floor
const ambientLight = new THREE.AmbientLight(0xffcfa0, 0.55);
scene.add(ambientLight);

const skylightMoon = new THREE.DirectionalLight(0x7a6a55, 0.35);
skylightMoon.position.set(20, 80, 20);
skylightMoon.castShadow = true;
scene.add(skylightMoon);

const hemiLight = new THREE.HemisphereLight(0x8a6a4a, 0x2a1c10, 0.75);
scene.add(hemiLight);

const floorGeo = new THREE.PlaneGeometry(300, 300);
const floorMat = new THREE.MeshStandardMaterial({
    map: woodTexture,
    normalMap: woodNormalMap,
    normalScale: WOOD_NORMAL_SCALE,
    roughness: 0.3,
    metalness: 0.1
});
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const gridHelper = new THREE.GridHelper(300, 100, 0xd4af37, 0x1f140a);
gridHelper.position.y = 0.01;
scene.add(gridHelper);

// Dust motes (atmosphere)
const DUST_COUNT = 350;
const dustSpeeds = new Float32Array(DUST_COUNT);
const dustPhases = new Float32Array(DUST_COUNT);
const dustGeo = new THREE.BufferGeometry();
const dustPositions = new Float32Array(DUST_COUNT * 3);
for (let i = 0; i < DUST_COUNT; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 140;
    dustPositions[i * 3 + 1] = Math.random() * 9 + 0.3;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 140;
    dustSpeeds[i] = 0.15 + Math.random() * 0.3;
    dustPhases[i] = Math.random() * Math.PI * 2;
}
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));

const dustPoints = new THREE.Points(dustGeo, new THREE.PointsMaterial({
    map: createDustTexture(),
    size: 0.14,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true
}));
scene.add(dustPoints);

function updateDust(delta, elapsed) {
    const pos = dustGeo.attributes.position.array;
    for (let i = 0; i < DUST_COUNT; i++) {
        const iy = i * 3 + 1;
        pos[iy] += dustSpeeds[i] * delta * 0.3;
        pos[i * 3] += Math.sin(elapsed * 0.25 + dustPhases[i]) * delta * 0.04;
        if (pos[iy] > 9.5) pos[iy] = 0.2;
    }
    dustGeo.attributes.position.needsUpdate = true;
}
