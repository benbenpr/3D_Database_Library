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

const PLAYER_MODEL_URL = encodeURI('/objects/kenney_blocky-characters_20/Models/GLB format/character-k.glb');
loadCharacterModel(PLAYER_MODEL_URL, (template) => {
    avatarFallbackMesh.visible = false;
    avatarMesh.add(cloneCharacterModel(template));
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
