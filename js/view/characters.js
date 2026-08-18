// Player avatar and NPC character models (downloaded GLBs, loaded once and reused via clone()).

// The third-person avatar is a group so the plain cylinder (shown immediately) can be
// swapped for the downloaded character model once it loads, without disturbing the
// position/rotation/visibility code elsewhere that treats `avatarMesh` as a single object.
const avatarMesh = new THREE.Group();
avatarMesh.position.y = 0;
avatarMesh.visible = false;
scene.add(avatarMesh);

const avatarGeo = new THREE.CylinderGeometry(0.4, 0.4, 1.4, 16);
const avatarMat = new THREE.MeshStandardMaterial({ color: 0x00d2ff, roughness: 0.3 });
const avatarFallbackMesh = new THREE.Mesh(avatarGeo, avatarMat);
avatarFallbackMesh.position.y = 0.7;
avatarFallbackMesh.castShadow = true;
avatarMesh.add(avatarFallbackMesh);

// Character GLBs are ~2.7 world units tall with feet at local y=0, so
// CHARACTER_MODEL_SCALE brings that down to a human-ish ~1.75 units.
const CHARACTER_MODEL_SCALE = 0.65;
// The librarian stands a bit taller than the player/generic NPCs, so she reads
// clearly behind the desk.
const LIBRARIAN_MODEL_SCALE = CHARACTER_MODEL_SCALE * 1.16;
const characterModelCache = {};
const characterModelLoader = (typeof THREE.GLTFLoader !== 'undefined') ? new THREE.GLTFLoader() : null;

// Loads (and caches) a character GLB, calling onReady(templateScene) once available.
// Repeat calls for the same URL reuse the cache instead of re-fetching.
function loadCharacterModel(url, onReady) {
    if (!characterModelLoader) return;
    const cached = characterModelCache[url];
    if (cached && cached.scene) { onReady(cached.scene); return; }
    if (cached) { cached.waiting.push(onReady); return; }

    characterModelCache[url] = { scene: null, waiting: [onReady] };
    characterModelLoader.load(url, (gltf) => {
        gltf.scene.traverse(o => { if (o.isMesh) o.castShadow = true; });
        const entry = characterModelCache[url];
        entry.scene = gltf.scene;
        entry.waiting.forEach(cb => cb(gltf.scene));
        entry.waiting = [];
    }, undefined, (err) => {
        console.warn('Could not load character model:', url, err);
        delete characterModelCache[url];
    });
}

function cloneCharacterModel(template, scale = CHARACTER_MODEL_SCALE) {
    const clone = template.clone(true);
    clone.scale.setScalar(scale);
    return clone;
}

// Renders the player's character to a PNG data URL, framed head-and-shoulders,
// for use as the photo on the library card intro screen. Doing it as a real
// render rather than shipping a drawn portrait means the card shows the avatar
// you actually walk around as — and it stays correct if PLAYER_MODEL_URL changes.
//
// This borrows the main renderer but never touches the main scene: it builds a
// throwaway scene and camera, draws into an offscreen target, and restores the
// render target afterwards. Called once, at model load.
function renderAvatarPortrait(template, width = 320, height = 400) {
    const portraitScene = new THREE.Scene();

    const figure = template.clone(true);
    portraitScene.add(figure);

    // Frame the top of the model: head plus a little shoulder, the way an ID
    // photo crops. Measured rather than hardcoded so it survives a model swap.
    const box = new THREE.Box3().setFromObject(figure);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    // Framing swept by measuring subject coverage and edge margins across
    // candidate crops: this one leaves ~15% headroom above the head with the
    // shoulders filling the width and the chest cropped, which is how an ID
    // photo sits. Tighter than this and the head touches the top edge.
    const headY = box.max.y - size.y * 0.18;
    const frameHeight = size.y * 0.52;

    const camera = new THREE.OrthographicCamera(
        -frameHeight * (width / height) / 2, frameHeight * (width / height) / 2,
        frameHeight / 2, -frameHeight / 2,
        0.01, 100
    );
    // Slightly off-axis, so it reads as a photograph rather than an elevation.
    camera.position.set(center.x + size.y * 0.16, headY, center.z + size.y * 1.2);
    camera.lookAt(center.x, headY, center.z);

    // Simple, warm studio lighting. Directional and ambient intensities are not
    // affected by physicallyCorrectLights, so these need no candela conversion.
    const key = new THREE.DirectionalLight(0xfff2dd, 2.2);
    key.position.set(1.2, 1.6, 2.0);
    portraitScene.add(key);
    const fill = new THREE.DirectionalLight(0x9fb0cc, 0.8);
    fill.position.set(-1.5, 0.4, 1.0);
    portraitScene.add(fill);
    portraitScene.add(new THREE.AmbientLight(0xffffff, 0.55));

    const target = new THREE.WebGLRenderTarget(width, height, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat
    });

    const previousTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(portraitScene, camera);

    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
    renderer.setRenderTarget(previousTarget);
    target.dispose();

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    // WebGL reads bottom-up; canvas ImageData is top-down.
    for (let y = 0; y < height; y++) {
        const src = (height - 1 - y) * width * 4;
        const dst = y * width * 4;
        image.data.set(pixels.subarray(src, src + width * 4), dst);
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
}

const PLAYER_MODEL_URL = encodeURI('/objects/kenney_blocky-characters_20/Models/GLB format/character-k.glb');
loadCharacterModel(PLAYER_MODEL_URL, (template) => {
    avatarFallbackMesh.visible = false;
    avatarMesh.add(cloneCharacterModel(template));

    // Fill in the library card's photo. The card renders immediately with a
    // placeholder, so a slow or failed model load just leaves that in place.
    const photo = document.getElementById('member-photo');
    if (!photo) return;
    try {
        photo.src = renderAvatarPortrait(template);
        photo.classList.add('is-loaded');
    } catch (err) {
        console.warn('Could not render the avatar portrait for the library card:', err);
    }
});

const LIBRARIAN_MODEL_URL = encodeURI('/objects/kenney_blocky-characters_20/Models/GLB format/character-i.glb');

// Places the librarian at (x, z) in parentGroup: the downloaded model if it's already
// cached, otherwise the procedural figure immediately (so there's no empty gap) which
// gets swapped for the real model as soon as it finishes loading. `libraryRoomGroup`
// is captured at call time so a stale load callback from a since-rebuilt room is a no-op.
function placeLibrarian(parentGroup, x, z) {
    const cached = characterModelCache[LIBRARIAN_MODEL_URL];
    if (cached && cached.scene) {
        const librarian = cloneCharacterModel(cached.scene, LIBRARIAN_MODEL_SCALE);
        librarian.position.set(x, 0, z);
        parentGroup.add(librarian);
        return;
    }

    const fallback = createProceduralLibrarianFigure();
    fallback.position.set(x, 0, z);
    fallback.scale.setScalar(LIBRARIAN_MODEL_SCALE / CHARACTER_MODEL_SCALE);
    parentGroup.add(fallback);

    const buildToken = libraryRoomGroup;
    loadCharacterModel(LIBRARIAN_MODEL_URL, (template) => {
        if (libraryRoomGroup !== buildToken) return;
        parentGroup.remove(fallback);
        const librarian = cloneCharacterModel(template, LIBRARIAN_MODEL_SCALE);
        librarian.position.set(x, 0, z);
        parentGroup.add(librarian);
    });
}

// Static librarian figure standing behind the reception desk.
function createProceduralLibrarianFigure() {
    const group = new THREE.Group();
    const robeMat = new THREE.MeshStandardMaterial({ color: 0x3a4a5c, roughness: 0.75 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x8a6a30, roughness: 0.6, metalness: 0.3 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd8b48c, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x555560, roughness: 0.85 });
    const glassesMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.6, roughness: 0.3 });

    // Flared robe hem, built from two stacked tapered cylinders instead of one
    // straight cylinder so the silhouette actually reads as a robe.
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.55, 14), robeMat);
    skirt.position.y = 0.32;
    skirt.castShadow = true;
    group.add(skirt);

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.37, 0.85, 14), robeMat);
    body.position.y = 1.0;
    body.castShadow = true;
    group.add(body);

    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), robeMat);
    shoulders.scale.set(1, 0.55, 1);
    shoulders.position.y = 1.42;
    group.add(shoulders);

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 8, 20), trimMat);
    belt.rotation.x = Math.PI / 2;
    belt.position.y = 1.05;
    group.add(belt);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 12), trimMat);
    collar.position.y = 1.44;
    group.add(collar);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 16), skinMat);
    head.position.y = 1.63;
    head.castShadow = true;
    group.add(head);

    const eyeGeo = new THREE.SphereGeometry(0.022, 8, 8);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.5 });
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.08, 1.64, 0.19);
    group.add(leftEye);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.08;
    group.add(rightEye);

    // Small round reading glasses
    const glassRingGeo = new THREE.TorusGeometry(0.055, 0.008, 6, 16);
    const leftGlass = new THREE.Mesh(glassRingGeo, glassesMat);
    leftGlass.position.set(-0.08, 1.64, 0.2);
    group.add(leftGlass);
    const rightGlass = leftGlass.clone();
    rightGlass.position.x = 0.08;
    group.add(rightGlass);
    const glassBridge = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), glassesMat);
    glassBridge.rotation.z = Math.PI / 2;
    glassBridge.position.set(0, 1.64, 0.2);
    group.add(glassBridge);

    // Grey hair cap + short beard for an older, scholarly look
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.225, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hairMat);
    hair.position.y = 1.68;
    group.add(hair);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.22, 10), hairMat);
    beard.position.set(0, 1.5, 0.08);
    beard.rotation.x = Math.PI;
    group.add(beard);

    // Right arm bent toward the desk as if writing; left resting at the side
    const armGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8);
    const leftArm = new THREE.Mesh(armGeo, robeMat);
    leftArm.position.set(-0.34, 1.1, 0.05);
    leftArm.rotation.x = -0.3;
    leftArm.rotation.z = 0.15;
    group.add(leftArm);

    const rightArm = new THREE.Mesh(armGeo, robeMat);
    rightArm.position.set(0.3, 1.15, 0.22);
    rightArm.rotation.x = -1.3;
    group.add(rightArm);

    const handGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const leftHand = new THREE.Mesh(handGeo, skinMat);
    leftHand.position.set(-0.36, 0.86, 0.1);
    group.add(leftHand);
    const rightHand = new THREE.Mesh(handGeo, skinMat);
    rightHand.position.set(0.28, 1.36, 0.42);
    group.add(rightHand);

    return group;
}
