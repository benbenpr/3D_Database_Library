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
// The canvas was rendering at 1 device pixel per CSS pixel and being upscaled by
// the browser on HiDPI displays. Capped at 2 because the cost is quadratic in
// this ratio and the difference above 2x is not visible.
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// Colour management, the half of the pipeline that lives on the renderer: the
// tone mapper works in linear space and its result has to be encoded back to
// sRGB on the way out. Without this the ACES curve below was being applied to
// mis-decoded input and written out unencoded, which is what flattened the
// midtones and crushed the shadows. Texture-side decoding lives in textures.js.
renderer.outputEncoding = THREE.sRGBEncoding;
// Punctual (point/spot) light intensities are now in candela and fall off with
// true inverse-square. This is why every such intensity in the scene is scaled
// up from its old arbitrary value — see PUNCTUAL_INTENSITY_SCALE.
renderer.physicallyCorrectLights = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
document.body.appendChild(renderer.domElement);

// Back-fills anisotropy on the textures built before this renderer existed.
applyMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

// Converts the scene's old pre-physical light intensities into candela. Kept as a
// named constant rather than folded into each call site so the original,
// hand-tuned relative balance between the lights survives the change.
//
// 4*PI is the nominal watt->candela convention, but it alone leaves the room far
// too dark, because switching physicallyCorrectLights on also moves these lights
// from decay 1-1.5 with a linear distance cutoff to true inverse-square. Over the
// 5-15 unit distances this hall actually works at, that costs far more brightness
// than the unit change gives back. The extra factor is fitted, not derived: light
// intensity was swept while measuring the share of crushed (<2%) and blown (>98%)
// pixels from four camera positions around the hall. Below ~5x the shelves keep
// 10%+ of their pixels at pure black; above ~8x the shelf lights start to clip.
const PUNCTUAL_INTENSITY_SCALE = 4 * Math.PI * 5;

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
    // renderer.outputEncoding only takes effect on materials three.js builds
    // itself, and only when drawing straight to the screen. The post chain ends
    // in a hand-written ShaderPass drawing to the screen, which bypasses that
    // conversion entirely — so with the composer active the linear buffer would
    // reach the display unencoded and the whole scene would come out dark. This
    // final pass does the conversion the composer path skips. The non-composer
    // fallback below still relies on renderer.outputEncoding, which is correct
    // for it.
    if (typeof THREE.GammaCorrectionShader !== 'undefined') {
        composer.addPass(new THREE.ShaderPass(THREE.GammaCorrectionShader));
    } else {
        console.warn('GammaCorrectionShader missing; the composer output will render dark.');
    }
} else {
    console.warn('Bloom postprocessing scripts failed to load; rendering without bloom.');
}

// Image-based lighting.
//
// Every metal in this scene — the chandelier's brass, the gilded picture frames,
// the monitor's aluminium — was specified with high metalness and then given
// nothing to reflect, and a metal with no reflections resolves to near-black.
// That, not the geometry, is why they read as plastic.
//
// A generic bright-room probe would fight the candlelit mood, so this is a
// purpose-built equirectangular gradient: near-black vault overhead, a warm band
// at sconce height where the real fixtures sit, and a dark floor bounce below.
// Cheap to build, and it gives the metals a plausible interior to mirror.
function createInteriorEnvTexture() {
    const w = 256, h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // v=0 is straight up, v=1 straight down.
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.00, '#0a0704');   // vault, barely lit
    grad.addColorStop(0.34, '#241505');   // upper wall
    grad.addColorStop(0.50, '#6b3f14');   // sconce band, at the horizon
    grad.addColorStop(0.66, '#2a1808');   // lower wall
    grad.addColorStop(1.00, '#0d0805');   // floor bounce
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // A few brighter blooms around the horizon so reflections get some variation
    // to catch instead of a perfectly uniform ring, which reads as CG chrome.
    for (let i = 0; i < 6; i++) {
        const x = (i + 0.5) * (w / 6) + (Math.random() - 0.5) * 12;
        const y = h * 0.5 + (Math.random() - 0.5) * 8;
        const r = 14 + Math.random() * 10;
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, 'rgba(255, 178, 106, 0.55)');
        glow.addColorStop(1, 'rgba(255, 178, 106, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.encoding = THREE.sRGBEncoding;
    return tex;
}

const pmremGenerator = new THREE.PMREMGenerator(renderer);
pmremGenerator.compileEquirectangularShader();
const envSourceTexture = createInteriorEnvTexture();
scene.environment = pmremGenerator.fromEquirectangular(envSourceTexture).texture;
envSourceTexture.dispose();
pmremGenerator.dispose();

// Lighting & floor
//
// Ambient and hemisphere are both much weaker than before: with scene.environment
// supplying indirect light, leaving them at their old strength double-counts the
// fill and flattens out every form in the room. Neither is affected by
// physicallyCorrectLights, so these values are unscaled.
const ambientLight = new THREE.AmbientLight(0xffcfa0, 0.10);
scene.add(ambientLight);

const hemiLight = new THREE.HemisphereLight(0x8a6a4a, 0x2a1c10, 0.18);
scene.add(hemiLight);

const skylightMoon = new THREE.DirectionalLight(0x7a6a55, 0.35);
skylightMoon.position.set(20, 80, 20);
skylightMoon.castShadow = true;
skylightMoon.shadow.mapSize.set(2048, 2048);
scene.add(skylightMoon);
scene.add(skylightMoon.target);

// This light's shadow camera was left at three.js's default +/-5 unit orthographic
// frustum while the hall it lights is well over a hundred units across, so it was
// resolving shadows for about 4% of the floor and silently dropping the rest.
// The room's dimensions aren't known until buildLibraryEnvironment runs, so the
// frustum gets fitted from there.
function fitSkylightShadow(roomWidth, roomDepth) {
    const extent = Math.max(roomWidth, roomDepth) * 0.5 + 5;
    const cam = skylightMoon.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 1;
    cam.far = 200;
    cam.updateProjectionMatrix();
    skylightMoon.shadow.needsUpdate = true;
}

// Day/night presets for the room's global lighting.
//
// The window views already switch between a daylight and a night sky off the
// system clock, but the hall's own lighting did not follow: at midday you got a
// bright blue sky visible through the glass while the room stayed moonlit and
// candle-warm. The eye reads that contradiction immediately, however good the
// rest of the shading is. These presets keep the ambient, hemisphere, skylight
// and fog in agreement with whatever the windows are showing.
//
// Ambient/hemisphere/directional intensities are unaffected by
// physicallyCorrectLights, so these are plain unscaled values.
function applyTimeOfDay(daytime) {
    if (daytime) {
        skylightMoon.color.setHex(0xcfe0ff);
        skylightMoon.intensity = 1.15;
        ambientLight.color.setHex(0xbfd0e8);
        ambientLight.intensity = 0.16;
        hemiLight.color.setHex(0x9fb8d4);
        hemiLight.groundColor.setHex(0x3a2c1c);
        hemiLight.intensity = 0.38;
        scene.background.setHex(0x121a24);
        scene.fog.color.setHex(0x121a24);
    } else {
        skylightMoon.color.setHex(0x7a6a55);
        skylightMoon.intensity = 0.35;
        ambientLight.color.setHex(0xffcfa0);
        ambientLight.intensity = 0.10;
        hemiLight.color.setHex(0x8a6a4a);
        hemiLight.groundColor.setHex(0x2a1c10);
        hemiLight.intensity = 0.18;
        scene.background.setHex(0x060508);
        scene.fog.color.setHex(0x060508);
    }
}

// The floor needs a far denser tiling than the furniture: the shared woodTexture
// repeats 4x over whatever it is mapped to, which across a 300-unit plane stretched
// a single 512px tile over 75 units and turned the grain into a blur. Cloning lets
// the floor carry its own repeat without disturbing the shelves and walls.
function floorTexture(source, repeat) {
    const tex = source.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    return tex;
}

const FLOOR_SIZE = 300;
const FLOOR_TILE_REPEAT = 60; // ~5 world units per tile

const floorGeo = new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE);
const floorMat = new THREE.MeshStandardMaterial({
    map: floorTexture(woodTexture, FLOOR_TILE_REPEAT),
    normalMap: floorTexture(woodNormalMap, FLOOR_TILE_REPEAT),
    normalScale: WOOD_NORMAL_SCALE,
    // Was 0.3/0.1, which is the response of polished plastic. Aged boards in a
    // library scatter far more than they reflect, and wood is a dielectric, so
    // metalness belongs at zero.
    roughness: 0.68,
    metalness: 0.0
});
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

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
