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
// Render resolution.
//
// This scene is fragment-bound — measured at roughly 19ms per megapixel, scaling
// linearly — because a forward renderer prices every one of the room's ~20 lights
// against every lit fragment. Pixel count is therefore the single most expensive
// knob here, and it costs the *square* of the ratio: going to 2 on a HiDPI display
// quadruples the work. An earlier version of this file did exactly that in the
// name of sharpness and made the app noticeably laggy.
//
// 1.5 is the compromise: clearly sharper than 1, at ~1.4x the fragment cost
// rather than 4x. The adaptive step below then backs off further on machines or
// schemas where even that does not hold frame rate.
const MAX_PIXEL_RATIO = 1.5;
const MIN_PIXEL_RATIO = 1.0;
let currentPixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
renderer.setPixelRatio(currentPixelRatio);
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
// Fitted the same way as PUNCTUAL_INTENSITY_SCALE: exposure was swept while
// measuring the luminance distribution from four points in the hall. At 1.0 the
// median pixel sits near 0.10, which is a legible histogram but reads as simply
// too dark; past ~2.8 the shelf lights start clipping. 2.2 puts the median at
// 0.16-0.24 with under 1% blown — dim and candlelit, but plainly readable.
renderer.toneMappingExposure = 2.2;
document.body.appendChild(renderer.domElement);

// Back-fills anisotropy on the textures built before this renderer existed.
applyMaxAnisotropy(renderer.capabilities.getMaxAnisotropy());

// Single global trim applied on top of the per-light conversion below, so the
// overall level can be dialled without disturbing the relative balance between
// fixtures. Swept against the same luminance measurements as the exposure: at 1
// the hall is correctly exposed but reads dim; past ~6 the monitor and shelf
// lights start to run hot. This is the knob to reach for to taste — unlike the
// old blanket multiplier it cannot reintroduce the close-range blowouts, because
// each light keeps its own working-distance conversion.
//
// Dropped from 5.0 to 0.75 across two passes as the walls went from dark wood
// to plaster, and then as that plaster was reworked lighter and less mottled. Pale surfaces bounce
// far more of the same light back at the camera than the old dark wood did — the
// unchanged rig measured more than twice as bright afterwards — so the trim has
// to come down to hold the mood. This is a real coupling worth remembering: any
// change to the room's albedo needs a matching change here.
const ROOM_BRIGHTNESS = 0.75;

// Converts one of the scene's old pre-physical intensities into candela.
//
// A single global multiplier cannot do this job, which is what the first attempt
// at this got wrong. The old lighting model fell off roughly linearly to a hard
// cutoff at `distance`; physicallyCorrectLights replaces that with true
// inverse-square. How much brightness that costs depends entirely on how far the
// light sits from what it actually lights, and this scene spans two orders of
// magnitude there: a chandelier works at ~8 units, a monitor's screen glow at
// ~0.3. Applying the room-scale factor to the close-range lights made them about
// 900x too bright — that is why the monitor and the reading tables blew out to
// flat white while the hall itself still looked dim.
//
// So each light converts against its own working distance instead. `refDistance`
// is where that light does its job: the height of a lamp above its table, the
// gap from a sconce to its wall. The conversion reproduces the old model's
// brightness at exactly that distance, and inverse-square takes over elsewhere.
function legacyToCandela(oldIntensity, distance, refDistance, oldDecay = 1) {
    const falloff = Math.pow(Math.max(0, 1 - refDistance / distance), oldDecay);
    return oldIntensity * falloff * refDistance * refDistance * ROOM_BRIGHTNESS;
}


// Bloom post-processing (candle flames / neon connectors glow)
let composer = null;
let bloomPass = null;
if (typeof THREE.EffectComposer !== 'undefined' && typeof THREE.UnrealBloomPass !== 'undefined') {
    // EffectComposer's default render target is UnsignedByteType — 8 bits per
    // channel, holding *linear* light values. Linear 0.0-0.1 covers most of a
    // candlelit room and gets only ~25 of the available 256 codes, and the gamma
    // pass at the end of this chain then stretches that sliver across half the
    // display range. The result was heavy contour banding around every light,
    // tinted, because each channel quantises at different levels.
    //
    // This was latent before colour management went in: without the gamma pass
    // the darks stayed compressed and the banding stayed below the eye's
    // threshold. Correcting the gamma is what made it visible, so the buffer has
    // to carry the precision to match — half float gives the dark end orders of
    // magnitude more resolution at negligible cost.
    const composerTargetType = renderer.capabilities.isWebGL2 ||
        renderer.extensions.has('EXT_color_buffer_half_float')
        ? THREE.HalfFloatType
        : THREE.UnsignedByteType;

    if (composerTargetType === THREE.UnsignedByteType) {
        console.warn('Half-float render targets unavailable; expect banding in dark gradients.');
    }

    const drawSize = renderer.getDrawingBufferSize(new THREE.Vector2());
    const composerTarget = new THREE.WebGLRenderTarget(drawSize.width, drawSize.height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat,
        type: composerTargetType,
        encoding: THREE.LinearEncoding
    });

    composer = new THREE.EffectComposer(renderer, composerTarget);
    composer.addPass(new THREE.RenderPass(scene, camera));
    bloomPass = new THREE.UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.85,  // strength
        0.55,  // radius
        0.78   // threshold: only the brightest emissive surfaces (flames, neon) bloom
    );
    // UnrealBloomPass allocates its own eleven render targets (one bright-pass plus
    // five mip levels, horizontal and vertical) and hardcodes their parameters
    // without a `type`, so they all default to 8-bit as well. The glow is a wide,
    // very low-amplitude gradient computed at successively halved resolutions and
    // then upsampled — precisely the signal 8 bits cannot hold — which is what put
    // the chunky concentric steps around the chandelier and across the vault.
    // Reassigning the texture type and disposing forces reallocation at half float
    // the next time each target is bound.
    if (composerTargetType === THREE.HalfFloatType) {
        const bloomTargets = [
            bloomPass.renderTargetBright,
            ...bloomPass.renderTargetsHorizontal,
            ...bloomPass.renderTargetsVertical
        ];
        bloomTargets.forEach(target => {
            target.texture.type = THREE.HalfFloatType;
            target.dispose();
        });
    }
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
    grad.addColorStop(0.00, '#1c1410');   // vault, barely lit
    grad.addColorStop(0.34, '#4a2e12');   // upper wall
    grad.addColorStop(0.50, '#a8661f');   // sconce band, at the horizon
    grad.addColorStop(0.66, '#543014');   // lower wall
    grad.addColorStop(1.00, '#241a12');   // floor bounce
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
        ambientLight.intensity = 0.05;
        hemiLight.color.setHex(0x9fb8d4);
        hemiLight.groundColor.setHex(0x3a2c1c);
        hemiLight.intensity = 0.11;
        scene.background.setHex(0x121a24);
        scene.fog.color.setHex(0x121a24);
    } else {
        skylightMoon.color.setHex(0x7a6a55);
        skylightMoon.intensity = 0.35;
        ambientLight.color.setHex(0xffcfa0);
        ambientLight.intensity = 0.07;
        hemiLight.color.setHex(0x8a6a4a);
        hemiLight.groundColor.setHex(0x2a1c10);
        hemiLight.intensity = 0.10;
        scene.background.setHex(0x060508);
        scene.fog.color.setHex(0x060508);
    }
}

// The room's large surfaces need a far denser tiling than the furniture does.
// The shared woodTexture repeats 4x over whatever it is mapped to, and box/plane
// UVs run 0-1 per face regardless of the face's real size — so on a 300-unit floor
// that stretched one 512px tile across 75 world units, and on a 150-unit wall
// across 37. Both turned the grain into a smear. Cloning lets each surface carry
// its own repeat without disturbing the shelves and furniture, and independent U/V
// keeps the tile square on faces that aren't (a wall is long and short, not both).
//
// Per-surface tile sizes live in the SURFACES table below.

function tiledTexture(source, uRepeat, vRepeat) {
    const tex = source.clone();
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(uRepeat, vRepeat);
    tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    return tex;
}

// The room's surface materials. Keeping them in one table is the point: the hall
// used to apply a single wood texture to walls, vault, columns, floor and
// furniture alike, and the resulting sameness — every surface the same tone, the
// same roughness, the same grain — did more damage to the sense of a real room
// than any lighting problem did. A library reads as architecture because a pale
// matte shell contrasts with dark timber inside it.
//
// tileUnits is the world size one texture tile should span, per surface type:
// plaster is broad and featureless so it can stretch, boards need to stay at
// plausible plank width, masonry courses want to read at roughly block size.
const SURFACES = {
    plaster: { map: () => plasterTexture, normalMap: () => plasterNormalMap,
               tileUnits: 9, roughness: 0.95, metalness: 0.0, normalScale: 0.25 },
    stone:   { map: () => stoneTexture,   normalMap: () => stoneNormalMap,
               tileUnits: 4, roughness: 0.88, metalness: 0.0, normalScale: 0.8 },
    planks:  { map: () => plankTexture,   normalMap: () => plankNormalMap,
               tileUnits: 3, roughness: 0.62, metalness: 0.0, normalScale: 0.7 },
    wood:    { map: () => woodTexture,    normalMap: () => woodNormalMap,
               tileUnits: 5, roughness: 0.70, metalness: 0.0, normalScale: 0.65 }
};

// Builds a material whose texture reads at a consistent physical scale across a
// face of the given world dimensions, regardless of that face's UV layout.
function makeSurfaceMaterial(kind, widthUnits, heightUnits, extra = {}) {
    const surface = SURFACES[kind];
    const u = Math.max(1, Math.round(widthUnits / surface.tileUnits));
    const v = Math.max(1, Math.round(heightUnits / surface.tileUnits));
    const n = surface.normalScale;
    return new THREE.MeshStandardMaterial(Object.assign({
        map: tiledTexture(surface.map(), u, v),
        normalMap: tiledTexture(surface.normalMap(), u, v),
        normalScale: new THREE.Vector2(n, n),
        roughness: surface.roughness,
        metalness: surface.metalness
    }, extra));
}

const FLOOR_SIZE = 300;

// Board flooring rather than the furniture's grain smear. Roughness was 0.3 with
// metalness 0.1 — the response of polished plastic; aged boards scatter far more
// than they reflect, and wood is a dielectric, so metalness belongs at zero.
const floorGeo = new THREE.PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE);
const floorMat = makeSurfaceMaterial('planks', FLOOR_SIZE, FLOOR_SIZE);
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

// Adaptive resolution.
//
// Frame cost here scales with the schema: more tables means more shelves, more
// shelf lights and more geometry, so a ratio that is comfortable for a 4-table
// database can miss frame budget on a 30-table one. Rather than pick one value
// for every machine and every schema, this samples a rolling average and steps
// the ratio between MIN_ and MAX_PIXEL_RATIO.
//
// The thresholds are deliberately far apart (22ms down, 13ms up) so the ratio
// settles instead of oscillating around a single target, and changes are spaced
// out by a cooldown because resizing reallocates every render target in the post
// chain — doing that on consecutive frames would cost more than it saves.
const FRAME_SAMPLE_SIZE = 45;
const DOWNSCALE_ABOVE_MS = 22;   // ~45fps
const UPSCALE_BELOW_MS = 13;     // ~77fps
const RESOLUTION_COOLDOWN_S = 2.0;

const frameSamples = [];
let resolutionCooldown = 0;

function updateAdaptiveResolution(delta) {
    resolutionCooldown -= delta;

    frameSamples.push(delta * 1000);
    if (frameSamples.length < FRAME_SAMPLE_SIZE) return;

    let total = 0;
    for (const ms of frameSamples) total += ms;
    const avg = total / frameSamples.length;
    frameSamples.length = 0;

    if (resolutionCooldown > 0) return;

    let next = currentPixelRatio;
    if (avg > DOWNSCALE_ABOVE_MS) next = Math.max(MIN_PIXEL_RATIO, currentPixelRatio - 0.25);
    else if (avg < UPSCALE_BELOW_MS) next = Math.min(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO), currentPixelRatio + 0.25);

    if (next === currentPixelRatio) return;

    currentPixelRatio = next;
    renderer.setPixelRatio(currentPixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
    resolutionCooldown = RESOLUTION_COOLDOWN_S;
}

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
