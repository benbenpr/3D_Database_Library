// The library hall itself: walls, vaulted ceiling, columns, windows, doors,
// wall decor, the chandelier, the reception desk, and scattered furniture.

function createChandelier() {
    const group = new THREE.Group();

    const brassMat = new THREE.MeshStandardMaterial({
        color: 0xd4af37,
        metalness: 0.85,
        roughness: 0.25
    });
    const candleMat = new THREE.MeshStandardMaterial({ color: 0xfff8e7, roughness: 0.8 });
    const flameMat = new THREE.MeshStandardMaterial({
        color: 0xffa500,
        emissive: 0xff7700,
        emissiveIntensity: 2.0
    });

    const chainGeo = new THREE.CylinderGeometry(0.04, 0.04, 4, 8);
    const chain = new THREE.Mesh(chainGeo, brassMat);
    chain.position.y = 2;
    group.add(chain);

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 16), brassMat);
    group.add(core);

    const tiers = [
        { radius: 2.2, count: 8, height: -0.2 },
        { radius: 1.3, count: 5, height: 0.8 }
    ];

    tiers.forEach(tier => {
        const ringGeo = new THREE.TorusGeometry(tier.radius, 0.05, 8, 24);
        const ring = new THREE.Mesh(ringGeo, brassMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = tier.height;
        group.add(ring);

        for (let i = 0; i < tier.count; i++) {
            const angle = (i / tier.count) * Math.PI * 2;
            const x = Math.cos(angle) * tier.radius;
            const z = Math.sin(angle) * tier.radius;

            const armGeo = new THREE.CylinderGeometry(0.03, 0.03, tier.radius, 8);
            const arm = new THREE.Mesh(armGeo, brassMat);
            arm.position.set(x / 2, tier.height, z / 2);
            arm.rotation.y = -angle;
            arm.rotation.z = Math.PI / 2;
            group.add(arm);

            const bobeche = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.08, 0.05, 12), brassMat);
            bobeche.position.set(x, tier.height + 0.03, z);
            group.add(bobeche);

            const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), candleMat);
            candle.position.set(x, tier.height + 0.23, z);
            group.add(candle);

            const flame = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 8), flameMat);
            flame.position.set(x, tier.height + 0.48, z);
            group.add(flame);
        }
    });

    // Hangs roughly 8 units above the floor of the hall it lights.
    const light = createChandelierLight(0);
    group.add(light);
    group.add(light.target);

    return group;
}

// Warm point light hung inside the chandelier, shared by both the procedural
// fallback and the downloaded model. `yOffset` drops it from the fixture's
// attachment point down to roughly where its bulb cluster actually is (see
// placeChandelier). Shadow camera is tightened to the light's own 30-unit
// reach instead of three.js's default far=500, which otherwise wastes the
// shadow map's depth precision on empty space far beyond anything this light
// can even reach.
function createChandelierLight(yOffset = 0) {
    // A wide downward spot, not an omni.
    //
    // An omni here put a hard bright ellipse on the vault directly above the
    // fixture: it was calibrated to light the floor about 8 units below, but the
    // ceiling is only a few units above, and inverse-square does not care which
    // one you meant — at 6 units the vault was receiving roughly three times the
    // illuminance that reads as white on plaster.
    //
    // A real chandelier has a canopy over its lamps that stops exactly this, and
    // a downward spot is the cheapest honest equivalent. The wide angle and heavy
    // penumbra keep the pool on the floor soft rather than making it read as a
    // theatre spotlight.
    const light = new THREE.SpotLight(
        0xffb26a,
        legacyToCandela(3.5, 30, 8, 1.5),
        34,
        Math.PI / 2.4,   // ~75 degrees half-angle
        0.9,             // penumbra: almost entirely falloff, no visible rim
        2
    );
    light.position.set(0, yOffset, 0);
    light.target.position.set(0, yOffset - 10, 0);
    light.castShadow = true;
    light.shadow.camera.near = 0.5;
    light.shadow.camera.far = 34;
    light.shadow.mapSize.set(1024, 1024);
    return light;
}

// Downloaded chandelier model (objects/hanglamp_v2_L1.../chandelier.obj) — a
// detailed crystal-and-brass hanging lamp, loaded once and reused via clone().
const CHANDELIER_MODEL_DIR = '/objects/hanglamp_v2_L1.123c4c39e800-c2c0-47ab-b4b2-cfb572d8d0f3/hanglamp_v2_L1.123c4c39e800-c2c0-47ab-b4b2-cfb572d8d0f3/';
let chandelierTemplate = null;
let chandelierWaiting = [];
let chandelierLoadStarted = false;

function loadChandelierModel(onReady) {
    if (chandelierTemplate) { onReady(chandelierTemplate); return; }
    chandelierWaiting.push(onReady);
    if (chandelierLoadStarted) return;
    chandelierLoadStarted = true;

    if (typeof THREE.MTLLoader === 'undefined' || typeof THREE.OBJLoader === 'undefined') {
        console.warn('MTLLoader/OBJLoader not available — keeping the procedural chandelier.');
        return;
    }

    const mtlLoader = new THREE.MTLLoader();
    mtlLoader.setPath(CHANDELIER_MODEL_DIR);
    mtlLoader.load('chandelier.mtl', (materials) => {
        materials.preload();
        const objLoader = new THREE.OBJLoader();
        objLoader.setMaterials(materials);
        objLoader.setPath(CHANDELIER_MODEL_DIR);
        objLoader.load('chandelier.obj', (object) => {
            // This file's 3ds Max source is Z-up and was never converted to
            // Three.js's Y-up convention, so it loaded lying on its side.
            // Cross-sectional profiling of the mesh (radius per axis-slice)
            // confirmed local +Z — not +Y — is the true hang axis: narrow at
            // one end (the ceiling mount), flaring out to the wide crystal
            // body. Rotating +Z onto +Y fixes the orientation.
            object.rotation.x = -Math.PI / 2;
            object.updateMatrixWorld(true);

            // The raw 3ds-Max export's units/pivot are unknown, so measure the
            // actual bounding box rather than guessing a scale factor: fit it
            // to a target width, then re-center it under its own hanging
            // point (the model's top, not its geometric middle).
            const rawBox = new THREE.Box3().setFromObject(object);
            const rawSize = new THREE.Vector3();
            rawBox.getSize(rawSize);
            const targetWidth = 3.2;
            object.scale.setScalar(targetWidth / Math.max(rawSize.x, rawSize.z));

            const scaledBox = new THREE.Box3().setFromObject(object);
            const center = new THREE.Vector3();
            scaledBox.getCenter(center);
            const hangHeight = scaledBox.max.y - scaledBox.min.y;
            object.position.x -= center.x;
            object.position.z -= center.z;
            object.position.y -= scaledBox.max.y;

            object.traverse(o => {
                if (!o.isMesh) return;
                // This mesh is ~92k dense, thin crystal facets right next to its own
                // light source — letting it cast (point-light, 6-pass cubemap) shadows
                // on itself produced a huge, wrong-looking self-shadow blob. The room's
                // other shadow-casters (tables, chairs, desk) don't need it to.
                o.castShadow = false;
                o.receiveShadow = true;
                const mats = Array.isArray(o.material) ? o.material : [o.material];
                mats.forEach(mat => {
                    if (mat && mat.name && mat.name.includes('lamps')) {
                        mat.emissive = new THREE.Color(0xffa500);
                        mat.emissiveIntensity = 1.2;
                    }
                });
            });

            object.userData.hangHeight = hangHeight;
            chandelierTemplate = object;
            chandelierWaiting.forEach(cb => cb(object));
            chandelierWaiting = [];
        }, undefined, (err) => {
            console.warn('Could not load chandelier.obj:', err);
            chandelierWaiting = [];
        });
    }, undefined, (err) => {
        console.warn('Could not load chandelier.mtl:', err);
        chandelierWaiting = [];
    });
}

// Places the chandelier at (x, y, z) in parentGroup: the procedural version
// immediately (so there's no empty gap while the download loads), swapped for
// the real model as soon as it's ready. `libraryRoomGroup` is captured at call
// time so a stale load callback from a since-rebuilt room is a no-op.
function placeChandelier(parentGroup, x, y, z) {
    const fallback = createChandelier();
    fallback.position.set(x, y, z);
    parentGroup.add(fallback);

    const buildToken = libraryRoomGroup;
    loadChandelierModel((template) => {
        if (libraryRoomGroup !== buildToken) return;
        parentGroup.remove(fallback);
        const wrapper = new THREE.Group();
        wrapper.add(template.clone(true));
        // The model hangs from y=0 (its top/attachment point) down to
        // y=-hangHeight. Drop the light to roughly the middle of that instead
        // of leaving it at the attachment point, where it sat right on top of
        // the densest, thinnest part of the mesh.
        const lightY = -(template.userData.hangHeight || 0) * 0.45;
        const chandelierLight = createChandelierLight(lightY);
        wrapper.add(chandelierLight);
        wrapper.add(chandelierLight.target);   // a spot aims at its target object
        wrapper.position.set(x, y, z);
        parentGroup.add(wrapper);
    });
}

// Bay module. These are the numbers that must stay constant for the hall to be
// bakeable: change any of them and every previously baked lightmap is invalid.
const HALL_WIDTH = 34;          // clear span, wall face to wall face
const HALL_WALL_HEIGHT = 10;    // springing line of the vault
const BAY_DEPTH = 10;           // one structural bay, column centre to column centre
// Shelf centre from the wall face. The columns project 1.2 from the wall, so a
// 2.0-deep shelf centred at 1.6 had its back 0.6 behind the column front face:
// they never actually intersected (columns sit on bay boundaries, shelves on bay
// centres) but from any oblique angle down the hall they merged into each other.
// 2.4 puts the shelf back clear of the column line.
const SHELF_WALL_INSET = 2.4;
const SCONCE_Y = 4.2;           // sconce height on the wall
const WINDOW_SILL_Y = 2.0;      // addWindow measures from the sill, not the centre
const CHANDELIER_BAY_INTERVAL = 3;
// Caps on how many fixtures of each kind may carry a real light, whatever the
// hall's length. See the stride derivation in buildLibraryEnvironment.
const LIT_SCONCE_BUDGET = 5;
const LIT_WINDOW_BUDGET = 5;
const CHANDELIER_BUDGET = 4;
const TABLE_SPACING = 9;        // reading tables down the centre of the nave
const SOFA_WIDTH = 2.3;         // a sofa is a sofa; it does not stretch to fit a wall

function buildLibraryEnvironment(tableCount) {
    if (libraryRoomGroup) {
        scene.remove(libraryRoomGroup);
    }

    libraryRoomGroup = new THREE.Group();

    // The hall is a fixed-span nave divided into identical bays, rather than one
    // room scaled to the schema.
    //
    // Every dimension used to be a function of the table count
    // (roomWidth = roomDepth = max(18, tableCount * 5.5) * 2.3), so no two
    // libraries were ever the same shape: four tables gave a 50-unit room, twenty
    // gave a 253-unit one with the vault stretched to match. That is precisely why
    // none of this could be lightmapped — a baked lightmap is welded to specific
    // geometry at a specific scale, and this geometry was never the same twice.
    //
    // Fixing the span and growing the hall in whole bays makes every bay
    // geometrically identical, so one bay can be baked once and repeated. It is
    // also better architecture: a reading room is a long nave, not a circular
    // arena, and it removes the wide empty band of floor the old derivation left
    // between the furthest furniture and the walls.
    const roomWidth = HALL_WIDTH;
    const wallHeight = HALL_WALL_HEIGHT;

    // One shelf per bay, alternating walls, with three bays reserved: a vestibule
    // you arrive into, the desk bay behind it, and a closing bay at the far end.
    // Every shelf bay is then the same module: a shelf on one side, a window on
    // the other, mirrored bay to bay.
    //
    // The vestibule is its own bay rather than sharing one with the desk. Sharing
    // put the desk about four units from the door, so you spawned already on top
    // of it with nowhere to stand and no view down the hall.
    const bayCount = Math.max(5, tableCount + 3);
    const roomDepth = bayCount * BAY_DEPTH;

    // Constant now, which is the whole point — the vault's cross-section is
    // identical along the entire hall and identical between libraries.
    const vaultRadius = roomWidth / 2;
    const archHeight = vaultRadius * 0.45;

    const frontZ = roomDepth / 2;
    const bayCenterZ = k => frontZ - (k + 0.5) * BAY_DEPTH;

    // Shelf slots, one per table, computed here rather than in build3DLibrary.
    // Both this file and that one used to derive shelf positions from separately
    // written copies of the same formula, which is a standing invitation for them
    // to drift apart; the clutter placement then needed a third copy to avoid
    // them. Now there is one list and everything reads it.
    shelfSlots = [];
    for (let i = 0; i < tableCount; i++) {
        const side = (i % 2 === 0) ? -1 : 1;   // alternate walls down the hall
        shelfSlots.push({
            x: side * (roomWidth / 2 - SHELF_WALL_INSET),
            z: bayCenterZ(i + 2),              // bays 0 and 1 are vestibule and desk
            side
        });
    }

    // Bay 1: one clear bay back from the entrance.
    const deskZ = bayCenterZ(1);

    roomBounds = { width: roomWidth, depth: roomDepth };
    // The room's footprint is only known here, and the skylight's shadow frustum
    // has to be fitted to it (see fitSkylightShadow in sceneSetup.js).
    fitSkylightShadow(roomWidth, roomDepth);
    obstacles = [];

    // Furniture-scale wood, kept for the desk and the smaller props.
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE, roughness: 0.5 });
    // Pale plaster shell. The walls and vault are the largest surfaces in the room
    // and were sharing the furniture's wood, which is what made the hall read as
    // the inside of a barrel. Plaster also bounces the sconce light instead of
    // swallowing it, so the bays now show a pool rather than a dim smudge.
    const sideWallMat = makeSurfaceMaterial('plaster', roomDepth, wallHeight);
    const endWallMat = makeSurfaceMaterial('plaster', roomWidth, wallHeight);
    const vaultMat = makeSurfaceMaterial('plaster', roomWidth, roomDepth, { side: THREE.DoubleSide });
    // Masonry for the structure, so the columns read as holding the room up.
    const columnMat = makeSurfaceMaterial('stone', 1.2, wallHeight);
    const darkBeamMat = new THREE.MeshStandardMaterial({ color: 0x241609, roughness: 0.7 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.2 });

    // Side walls
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1, wallHeight, roomDepth), sideWallMat);
    leftWall.position.set(-roomWidth / 2, wallHeight / 2, 0);
    libraryRoomGroup.add(leftWall);

    const rightWall = leftWall.clone();
    rightWall.position.set(roomWidth / 2, wallHeight / 2, 0);
    libraryRoomGroup.add(rightWall);

    // Front/back walls
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(roomWidth, wallHeight, 1), endWallMat);
    backWall.position.set(0, wallHeight / 2, -roomDepth / 2);
    libraryRoomGroup.add(backWall);

    const frontWall = backWall.clone();
    frontWall.position.set(0, wallHeight / 2, roomDepth / 2);
    libraryRoomGroup.add(frontWall);

    // Barrel vault ceiling
    const archShapeGeo = new THREE.Shape();
    archShapeGeo.moveTo(-vaultRadius, 0);
    archShapeGeo.quadraticCurveTo(0, archHeight, vaultRadius, 0);
    archShapeGeo.lineTo(vaultRadius, -0.3);
    archShapeGeo.quadraticCurveTo(0, archHeight - 0.3, -vaultRadius, -0.3);
    archShapeGeo.closePath();

    const extrudeSettings = { steps: 1, depth: roomDepth, bevelEnabled: false };
    const vaultGeo = new THREE.ExtrudeGeometry(archShapeGeo, extrudeSettings);
    const vaultCeiling = new THREE.Mesh(vaultGeo, vaultMat);
    vaultCeiling.position.set(0, wallHeight, -roomDepth / 2);
    vaultCeiling.receiveShadow = true;
    libraryRoomGroup.add(vaultCeiling);

    // End-cap arch fillers
    const capShape = new THREE.Shape();
    capShape.moveTo(-vaultRadius, 0);
    capShape.quadraticCurveTo(0, archHeight, vaultRadius, 0);
    capShape.lineTo(-vaultRadius, 0);
    const capGeo = new THREE.ShapeGeometry(capShape);

    const backCap = new THREE.Mesh(capGeo, endWallMat);
    backCap.position.set(0, wallHeight, -roomDepth / 2);
    libraryRoomGroup.add(backCap);

    const frontCap = backCap.clone();
    frontCap.rotation.y = Math.PI;
    frontCap.position.set(0, wallHeight, roomDepth / 2);
    libraryRoomGroup.add(frontCap);

    // Founder's portrait, centered on the back wall
    const portraitFrame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 2.6, 0.12), brassMat);
    portraitFrame.position.set(0, wallHeight * 0.55, -roomDepth / 2 + 0.55);
    libraryRoomGroup.add(portraitFrame);

    const portraitMat = new THREE.MeshStandardMaterial({ map: createPortraitTexture(), roughness: 0.7 });
    const portrait = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 2.2), portraitMat);
    portrait.position.set(0, wallHeight * 0.55, -roomDepth / 2 + 0.62);
    libraryRoomGroup.add(portrait);

    const portraitLight = new THREE.SpotLight(0xffcf9e, legacyToCandela(1.4, 9, 2.5), 9, Math.PI / 7, 0.6, 2);
    portraitLight.position.set(0, wallHeight * 0.55 + 2.2, -roomDepth / 2 + 3);
    portraitLight.target = portrait;
    libraryRoomGroup.add(portraitLight);
    libraryRoomGroup.add(portraitLight.target);

    // --- Bay structure ----------------------------------------------------
    //
    // Columns stand on every bay boundary, so a bay is bounded by a pair of them
    // on each wall. Everything below is placed from the bay index rather than by
    // stepping a raw z cursor, which is what keeps each bay an exact repeat of
    // the last — the property the whole bake pipeline depends on.
    for (let k = 0; k <= bayCount; k++) {
        const z = frontZ - k * BAY_DEPTH;
        const colGeo = new THREE.BoxGeometry(1.2, wallHeight, 1.2);

        const leftCol = new THREE.Mesh(colGeo, columnMat);
        leftCol.position.set(-roomWidth / 2 + 0.6, wallHeight / 2, z);
        libraryRoomGroup.add(leftCol);
        obstacles.push({ x: leftCol.position.x, z: leftCol.position.z, radius: 0.9 });

        const rightCol = leftCol.clone();
        rightCol.position.set(roomWidth / 2 - 0.6, wallHeight / 2, z);
        libraryRoomGroup.add(rightCol);
        obstacles.push({ x: rightCol.position.x, z: rightCol.position.z, radius: 0.9 });
    }

    const daytime = new Date().getHours() >= 6 && new Date().getHours() < 19;
    // Keep the room's own lighting in step with what the windows show.
    applyTimeOfDay(daytime);
    const dayWindowTexture = createWindowViewTexture(daytime);

    // Which wall each bay's shelf is on, so the decor knows which side is free.
    const shelfSideByBay = new Map();
    shelfSlots.forEach((slot, i) => shelfSideByBay.set(i + 2, slot.side));

    // The bulletin board goes on a free wall in the entrance bay, where a reader
    // actually walks past it.
    let boardPlaced = false;

    // How often a fixture carries a real light, as opposed to just glowing.
    //
    // Every bay gets its fixtures, but the number that are actually *lit* has to
    // stay bounded, because a forward renderer prices every light against every
    // lit fragment — and this hall's length now grows with the schema. Lighting
    // a fixed fraction of bays would mean a 30-table database paid for roughly
    // three times the per-fragment cost of a 10-table one, purely for lights too
    // far down the nave to be told apart.
    //
    // Deriving a stride from the bay count instead keeps the lit-fixture budget
    // roughly constant however long the hall gets. The unlit fixtures still read
    // as lit: their emissive glass is what the eye actually picks up.
    const sconceStride = Math.max(2, Math.ceil(bayCount / LIT_SCONCE_BUDGET));
    const windowStride = Math.max(2, Math.ceil(bayCount / LIT_WINDOW_BUDGET));
    const chandelierStride = Math.max(CHANDELIER_BAY_INTERVAL,
                                      Math.ceil(bayCount / CHANDELIER_BUDGET));
    let windowIndex = 0;

    for (let k = 0; k < bayCount; k++) {
        const z = bayCenterZ(k);
        const shelfSide = shelfSideByBay.has(k) ? shelfSideByBay.get(k) : 0;

        // Sconces sit below the window band on both walls of every bay.
        const lit = (k % sconceStride) === 0;
        addWallSconce(libraryRoomGroup, -roomWidth / 2, SCONCE_Y, z, 1, lit);
        addWallSconce(libraryRoomGroup, roomWidth / 2, SCONCE_Y, z, -1, lit);

        // A window on whichever wall this bay's shelf does not occupy. Bays with
        // no shelf (the entrance and the closing bay) get one on both walls.
        [-1, 1].forEach(side => {
            if (side === shelfSide) return;
            const wallX = side * (roomWidth / 2);
            const facing = -side;

            if (!boardPlaced && k === 0 && side === -1) {
                addBulletinBoard(libraryRoomGroup, wallX, WINDOW_SILL_Y + 1.2, z, facing);
                boardPlaced = true;
                return;
            }

            const windowLit = (windowIndex++ % windowStride) === 0;
            addWindow(libraryRoomGroup, wallX, WINDOW_SILL_Y, z, facing,
                      dayWindowTexture, daytime, windowLit);
            addCurtains(libraryRoomGroup, wallX, WINDOW_SILL_Y, z, facing);
            // Shafts only on the windows that actually carry a light, so the
            // visible beam and the illumination agree with each other.
            if (windowLit) {
                addWindowLightShaft(libraryRoomGroup, wallX, WINDOW_SILL_Y, z, facing, daytime);
            }
        });
    }

    // A chandelier every few bays down the centre line, instead of one lonely
    // fixture that used to hang over the middle of a room of any size.
    for (let k = 1; k < bayCount; k += chandelierStride) {
        placeChandelier(libraryRoomGroup, 0, wallHeight + 1.5, bayCenterZ(k));
    }

    // Front reception desk
    const deskGroup = new THREE.Group();
    // Darker, redder timber than the shelves, so the desk reads as its own piece
    // of furniture rather than as an extrusion of the floor.
    const deskMat = makeSurfaceMaterial('wood', 8, 3, { color: 0x6b3a22, roughness: 0.45 });
    const deskTop = new THREE.Mesh(new THREE.BoxGeometry(8, 0.3, 3), deskMat);
    deskTop.position.set(0, 1.2, 0);
    deskTop.castShadow = true;
    deskGroup.add(deskTop);

    const deskBase = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.2, 2.6), new THREE.MeshStandardMaterial({ color: 0x3a1d10, roughness: 0.6 }));
    deskBase.position.set(0, 0.6, 0);
    deskBase.castShadow = true;
    deskGroup.add(deskBase);

    deskGroup.position.set(0, 0, deskZ);
    libraryRoomGroup.add(deskGroup);
    addContactShadow(libraryRoomGroup, 0, deskZ, 5.5);

    // Front-desk exclusion collider, sized close to the desk's actual footprint
    // (deskTop is 8x3, deskBase 7.6x2.6) so the player can walk right up to it
    // instead of being stopped several units away.
    obstacles.push({ x: 0, z: deskZ, halfW: 4.3, halfD: 1.9 });

    // Librarian, standing behind the desk facing the entrance — placed a bit
    // further back from the desk than the model's default stance.
    placeLibrarian(libraryRoomGroup, 0, deskZ - 2.3);

    const deskLedger = createRealisticBookMesh(0.35, 0.06, 0.5, '#5c2318');
    deskLedger.rotation.x = -Math.PI / 2;
    deskLedger.rotation.z = 0.15;
    deskLedger.position.set(1.2, 1.39, 0.3);
    deskGroup.add(deskLedger);

    // Terminal — click it (while walking, crosshair on it) to open the computer GUI.
    // Scaled up from its modeled size so the monitor reads clearly on the desk;
    // the group's local origin sits at the base, so scaling grows it upward in place.
    const { group: computerGroup, hitMesh: computerHitMesh } = createComputerProp();
    computerGroup.position.set(-2.6, 1.35, -0.3);
    computerGroup.scale.setScalar(1.9);
    deskGroup.add(computerGroup);
    interactiveMeshes.push(computerHitMesh);

    // Entrance door on the front wall, aligned with the desk so visitors face it head-on
    addEntranceDoor(libraryRoomGroup, 0, roomDepth / 2 - 0.5, -1);

    // Reception rug, so the entry point doesn't feel like bare, evenly-lit floor
    const rugMat = new THREE.MeshStandardMaterial({ color: 0x5c1f1f, roughness: 0.95 });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(6.5, 32), rugMat);
    rug.rotation.x = -Math.PI / 2;
    rug.position.set(0, 0.012, deskZ);
    rug.receiveShadow = true;
    libraryRoomGroup.add(rug);
    const rugBorder = new THREE.Mesh(new THREE.RingGeometry(6.0, 6.5, 32), new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.7, metalness: 0.2 }));
    rugBorder.rotation.x = -Math.PI / 2;
    rugBorder.position.set(0, 0.013, deskZ);
    libraryRoomGroup.add(rugBorder);

    // shelfSlots is already the authoritative list of shelf positions, so the
    // clutter placement reads it directly instead of re-deriving them.
    addSceneClutter(libraryRoomGroup, { width: roomWidth, depth: roomDepth, deskZ }, shelfSlots);

    // Put the reader in the vestibule, facing down the hall.
    //
    // The spawn used to be a hardcoded z of 18 in state.js, chosen when the room
    // was a fixed-ish square centred on the origin. Now that the hall's length
    // follows the schema, a constant z means something different in every
    // library — usually somewhere out in the middle of the nave, past the desk.
    // Deriving it from the entrance bay puts you at the door in all of them.
    player.position.set(0, 0, frontZ - 4);
    yaw = 0;      // yaw 0 looks toward -Z, which is down the hall
    pitch = 0;
    avatarMesh.position.set(player.position.x, 0, player.position.z);
    camera.position.set(player.position.x, player.height, player.position.z);

    scene.add(libraryRoomGroup);
}

function createPortraitTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 320;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1a120a';
    ctx.fillRect(0, 0, 256, 320);

    // Shoulders/collar so the silhouette reads as a bust, not a blob
    ctx.fillStyle = '#241a10';
    ctx.beginPath();
    ctx.moveTo(50, 320);
    ctx.quadraticCurveTo(70, 220, 128, 205);
    ctx.quadraticCurveTo(186, 220, 206, 320);
    ctx.closePath();
    ctx.fill();

    const bodyGrad = ctx.createRadialGradient(128, 150, 10, 128, 150, 160);
    bodyGrad.addColorStop(0, '#7a5a42');
    bodyGrad.addColorStop(0.5, '#3a2a1e');
    bodyGrad.addColorStop(1, '#120b06');
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(128, 170, 75, 110, 0, 0, Math.PI * 2);
    ctx.fill();

    const faceGrad = ctx.createRadialGradient(128, 110, 6, 128, 110, 45);
    faceGrad.addColorStop(0, 'rgba(215, 185, 155, 0.65)');
    faceGrad.addColorStop(1, 'rgba(215, 185, 155, 0)');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(128, 108, 34, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rim-light highlight on one side, as if lit by a single window/candle
    const rimGrad = ctx.createLinearGradient(160, 60, 220, 160);
    rimGrad.addColorStop(0, 'rgba(255, 224, 180, 0.35)');
    rimGrad.addColorStop(1, 'rgba(255, 224, 180, 0)');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.ellipse(128, 108, 34, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(128, 170, 75, 110, 0, 0, Math.PI * 2);
    ctx.fill();

    // Fine varnish-crack noise so it reads as an old oil painting, not a flat vector blob
    for (let i = 0; i < 500; i++) {
        ctx.fillStyle = `rgba(0, 0, 0, ${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * 256, Math.random() * 320, 1, 1 + Math.random());
    }

    const vignette = ctx.createRadialGradient(128, 160, 90, 128, 160, 200);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, 256, 320);

    return colorCanvasTexture(canvas);
}

// A handful of varied small paintings (bust / emblem / landscape) so the walls
// don't all repeat the same single portrait.
function createGenericPaintingTexture(variant) {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 280;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#150f09';
    ctx.fillRect(0, 0, 220, 280);

    if (variant === 0) {
        const bodyGrad = ctx.createRadialGradient(110, 150, 10, 110, 150, 140);
        bodyGrad.addColorStop(0, '#4a5a6a');
        bodyGrad.addColorStop(0.5, '#26313c');
        bodyGrad.addColorStop(1, '#0a0e12');
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.ellipse(110, 165, 65, 100, 0, 0, Math.PI * 2);
        ctx.fill();
        const faceGrad = ctx.createRadialGradient(110, 100, 5, 110, 100, 38);
        faceGrad.addColorStop(0, 'rgba(200,175,150,0.6)');
        faceGrad.addColorStop(1, 'rgba(200,175,150,0)');
        ctx.fillStyle = faceGrad;
        ctx.beginPath();
        ctx.ellipse(110, 98, 30, 36, 0, 0, Math.PI * 2);
        ctx.fill();
    } else if (variant === 1) {
        ctx.strokeStyle = '#d4af37';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(110, 130, 70, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(110, 130, 55, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#d4af37';
        ctx.font = 'bold 56px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('§', 110, 134);
        for (let i = 0; i < 12; i++) {
            const a = (i / 12) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(110 + Math.cos(a) * 75, 130 + Math.sin(a) * 75);
            ctx.lineTo(110 + Math.cos(a) * 90, 130 + Math.sin(a) * 90);
            ctx.stroke();
        }
    } else {
        const sky = ctx.createLinearGradient(0, 0, 0, 200);
        sky.addColorStop(0, '#2a3a4a');
        sky.addColorStop(1, '#4a5a5a');
        ctx.fillStyle = sky;
        ctx.fillRect(10, 20, 200, 180);
        ctx.fillStyle = 'rgba(255,240,210,0.8)';
        ctx.beginPath();
        ctx.arc(160, 60, 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1c2a24';
        ctx.beginPath();
        ctx.moveTo(10, 200);
        ctx.quadraticCurveTo(70, 140, 130, 190);
        ctx.quadraticCurveTo(180, 150, 210, 200);
        ctx.lineTo(210, 220);
        ctx.lineTo(10, 220);
        ctx.closePath();
        ctx.fill();
    }

    for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * 220, Math.random() * 280, 1, 1 + Math.random());
    }
    const vign = ctx.createRadialGradient(110, 140, 80, 110, 140, 180);
    vign.addColorStop(0, 'rgba(0,0,0,0)');
    vign.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vign;
    ctx.fillRect(0, 0, 220, 280);

    return colorCanvasTexture(canvas);
}

// Only 3 painting variants exist, and every placement is a fresh canvas draw
// (~10-20ms each) — cache by variant so a room with many bays doesn't redo the
// same artwork over and over.
const paintingTextureCache = {};
function getPaintingTexture(variant) {
    if (!paintingTextureCache[variant]) paintingTextureCache[variant] = createGenericPaintingTexture(variant);
    return paintingTextureCache[variant];
}

// Side walls are BoxGeometry(1, ...) centered on wallX, so their inner (room-facing)
// face sits half a unit out from center — anything mounted with a smaller offset than
// that ends up buried inside the solid wall and never renders.
const WALL_HALF_THICKNESS = 0.5;

// Wall sconce: a brass bracket and a glowing glass globe mounted on a side wall.
//
// Previously these were bare PointLights floating in mid-air with no fixture, two
// per structural bay. In a hall sized for a dozen tables that came to roughly two
// dozen point lights on the side walls alone, and three.js's forward renderer
// prices every light against every lit fragment — which is a large part of why so
// little in the room could afford to cast a shadow.
//
// The fix is to separate what you *see* from what actually lights the room. Every
// bay gets the fixture, including the emissive globe that bloom picks up, so the
// wall still reads as evenly lit. Only alternate bays get a real PointLight, at
// roughly double the old reach so the coverage stays continuous. Halving the
// count is invisible in the render and halves the per-fragment cost.
function addWallSconce(group, wallX, y, z, facingSign, lit) {
    const inner = wallX + facingSign * WALL_HALF_THICKNESS;

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.8, roughness: 0.35 });

    const backPlate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.28), brassMat);
    backPlate.position.set(inner + facingSign * 0.04, y, z);
    group.add(backPlate);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.45, 8), brassMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(inner + facingSign * 0.26, y + 0.12, z);
    group.add(arm);

    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.07, 0.14, 12), brassMat);
    cup.position.set(inner + facingSign * 0.46, y + 0.2, z);
    group.add(cup);

    // Emissive, not lit — this is the part the eye reads as "there is a lamp here",
    // and it costs nothing per fragment. emissiveIntensity is set above the bloom
    // pass's threshold so the globe blooms like the chandelier's candles do.
    const globeMat = new THREE.MeshStandardMaterial({
        color: 0xffdcb0,
        emissive: 0xffb26a,
        emissiveIntensity: 2.6,
        roughness: 0.4,
        transparent: true,
        opacity: 0.9
    });
    const globe = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 12), globeMat);
    globe.position.set(inner + facingSign * 0.46, y + 0.33, z);
    group.add(globe);

    if (!lit) return;

    // Intensity/reach jitter, kept from the original: identical evenly-spaced
    // lights read as artificial, and real flames never match each other exactly.
    // Reach is deliberately short. A long-range light this close to a large flat
    // wall paints an enormous, near-uniform disc across it, which is what made
    // the bays read as glowing blobs rather than as lit fixtures. Pulling the
    // range in concentrates the falloff into a pool around the fixture and lets
    // the wall fall off into dark between bays, which is what a real sconce does.
    const sconce = new THREE.PointLight(
        0xffb26a,
        legacyToCandela(1.6 + Math.random() * 0.7, 12, 2.0),
        11 + Math.random() * 3,
        2
    );
    sconce.position.set(inner + facingSign * 1.1, y + 0.35, z);
    group.add(sconce);
}

// Mounts a framed painting flush against a side wall, facing into the room.
function addWallPainting(group, wallX, y, z, facingSign, variant) {
    const inner = wallX + facingSign * WALL_HALF_THICKNESS;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.7, roughness: 0.3 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.6, 2.9), frameMat);
    frame.position.set(inner + facingSign * 0.06, y, z);
    group.add(frame);

    const paintMat = new THREE.MeshStandardMaterial({ map: getPaintingTexture(variant), roughness: 0.75 });
    const paint = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.25), paintMat);
    paint.position.set(inner + facingSign * 0.11, y, z);
    paint.rotation.y = facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(paint);
}

// Corkboard with pinned "notices" — a bit of found-detail near the front desk.
function createBulletinBoardTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#8a6a4a';
    ctx.fillRect(0, 0, 256, 192);

    for (let i = 0; i < 1200; i++) {
        const shade = 60 + Math.random() * 40;
        ctx.fillStyle = `rgba(${shade}, ${shade * 0.7}, ${shade * 0.4}, ${Math.random() * 0.4})`;
        ctx.fillRect(Math.random() * 256, Math.random() * 192, 2, 2);
    }

    const notices = [
        { x: 20, y: 15, w: 70, h: 50, color: '#f2ebd9' },
        { x: 110, y: 25, w: 60, h: 45, color: '#e8d9b0' },
        { x: 30, y: 90, w: 65, h: 55, color: '#f0e6cf' },
        { x: 130, y: 100, w: 80, h: 60, color: '#e2d4a8' },
        { x: 185, y: 20, w: 50, h: 65, color: '#f2ebd9' }
    ];
    notices.forEach(n => {
        ctx.save();
        ctx.translate(n.x + n.w / 2, n.y + n.h / 2);
        ctx.rotate((Math.random() - 0.5) * 0.25);
        ctx.fillStyle = n.color;
        ctx.fillRect(-n.w / 2, -n.h / 2, n.w, n.h);
        ctx.strokeStyle = 'rgba(0,0,0,0.15)';
        ctx.lineWidth = 1;
        ctx.strokeRect(-n.w / 2, -n.h / 2, n.w, n.h);
        ctx.strokeStyle = 'rgba(40,30,20,0.5)';
        for (let l = 0; l < 4; l++) {
            ctx.beginPath();
            ctx.moveTo(-n.w / 2 + 6, -n.h / 2 + 10 + l * 10);
            ctx.lineTo(n.w / 2 - 6 - Math.random() * 15, -n.h / 2 + 10 + l * 10);
            ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#c0392b';
        ctx.beginPath();
        ctx.arc(n.x + n.w / 2, n.y + 4, 3, 0, Math.PI * 2);
        ctx.fill();
    });

    ctx.strokeStyle = '#3a2418';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, 248, 184);

    return colorCanvasTexture(canvas);
}

function addBulletinBoard(group, wallX, y, z, facingSign) {
    const inner = wallX + facingSign * WALL_HALF_THICKNESS;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.7 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 1.85), frameMat);
    frame.position.set(inner + facingSign * 0.07, y, z);
    group.add(frame);

    const boardMat = new THREE.MeshStandardMaterial({ map: createBulletinBoardTexture(), roughness: 0.85 });
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.75, 1.35), boardMat);
    board.position.set(inner + facingSign * 0.13, y, z);
    board.rotation.y = facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;
    group.add(board);
}

// Procedural sky + layered mountain silhouettes for the window views, switching
// between a day and night look based on the real system clock. `haze` fades the
// ridge toward the sky color as distance increases, the way real atmosphere does.
function drawMountainRidge(ctx, w, baseY, color, peaks, jitter, haze) {
    ctx.save();
    if (haze) {
        ctx.globalAlpha = 1 - haze;
    }
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 100);
    ctx.lineTo(0, baseY);
    const segW = w / peaks;
    let x = 0;
    for (let i = 0; i < peaks; i++) {
        const peakX = x + segW * (0.3 + Math.random() * 0.4);
        const peakY = baseY - (50 + Math.random() * 130) * jitter;
        ctx.quadraticCurveTo(peakX, peakY, x + segW, baseY - Math.random() * 35 * jitter);
        x += segW;
    }
    ctx.lineTo(w, baseY + 100);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
}

function createWindowViewTexture(daytime) {
    const size = 768;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    const sky = ctx.createLinearGradient(0, 0, 0, size);
    if (daytime) {
        sky.addColorStop(0, '#3f8dc4');
        sky.addColorStop(0.4, '#79bfdd');
        sky.addColorStop(0.7, '#bfe0d8');
        sky.addColorStop(1, '#e9f2df');
    } else {
        sky.addColorStop(0, '#02040c');
        sky.addColorStop(0.45, '#0a1330');
        sky.addColorStop(0.75, '#152047');
        sky.addColorStop(1, '#212e56');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, size, size);

    if (daytime) {
        const sunGrad = ctx.createRadialGradient(560, 160, 0, 560, 160, 190);
        sunGrad.addColorStop(0, 'rgba(255,253,235,1)');
        sunGrad.addColorStop(0.25, 'rgba(255,250,220,0.75)');
        sunGrad.addColorStop(1, 'rgba(255,250,220,0)');
        ctx.fillStyle = sunGrad;
        ctx.fillRect(370, -30, 380, 380);
        ctx.fillStyle = '#fffdf2';
        ctx.beginPath();
        ctx.arc(560, 160, 42, 0, Math.PI * 2);
        ctx.fill();

        for (let i = 0; i < 7; i++) {
            const cx = Math.random() * size;
            const cy = 90 + Math.random() * 280;
            const cw = 90 + Math.random() * 140;
            const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, cw);
            cloud.addColorStop(0, 'rgba(255,255,255,0.5)');
            cloud.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.fillStyle = cloud;
            ctx.fillRect(cx - cw, cy - cw * 0.45, cw * 2, cw * 0.9);
        }
    } else {
        const moonGrad = ctx.createRadialGradient(560, 160, 0, 560, 160, 140);
        moonGrad.addColorStop(0, 'rgba(235,242,255,0.95)');
        moonGrad.addColorStop(0.4, 'rgba(220,232,255,0.35)');
        moonGrad.addColorStop(1, 'rgba(220,232,255,0)');
        ctx.fillStyle = moonGrad;
        ctx.fillRect(420, 20, 280, 280);
        ctx.fillStyle = '#eef4ff';
        ctx.beginPath();
        ctx.arc(560, 160, 62, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(180,195,220,0.35)';
        [[545, 145, 8], [575, 172, 6], [552, 180, 5]].forEach(([cx, cy, r]) => {
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
        });

        for (let i = 0; i < 220; i++) {
            const x = Math.random() * size;
            const y = Math.random() * (size * 0.6);
            const r = Math.random() * 1.5;
            ctx.globalAlpha = 0.35 + Math.random() * 0.65;
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.globalAlpha = 1;
    }

    // Layered mountains with atmospheric haze — farther ridges are paler & bluer
    drawMountainRidge(ctx, size, size * 0.5, daytime ? '#b6cdd6' : '#222d4c', 6, 0.55, 0.35);
    drawMountainRidge(ctx, size, size * 0.58, daytime ? '#87a596' : '#161f38', 5, 0.75, 0.15);
    drawMountainRidge(ctx, size, size * 0.68, daytime ? '#526e5c' : '#0c1120', 4, 1.0, 0);

    const mist = ctx.createLinearGradient(0, size * 0.55, 0, size * 0.66);
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(0.5, daytime ? 'rgba(255,255,255,0.3)' : 'rgba(170,185,220,0.14)');
    mist.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, size * 0.52, size, size * 0.16);

    // Foreground treeline silhouette closest to the glass
    ctx.fillStyle = daytime ? '#28371f' : '#04070a';
    ctx.beginPath();
    ctx.moveTo(0, size);
    ctx.lineTo(0, size * 0.86);
    for (let x = 0; x <= size; x += 28) {
        ctx.lineTo(x + 14, size * 0.86 - Math.random() * 40);
        ctx.lineTo(x + 28, size * 0.86);
    }
    ctx.lineTo(size, size);
    ctx.closePath();
    ctx.fill();

    return colorCanvasTexture(canvas);
}

// Shared Gothic-arch outline: a rectangular body topped with a rounded arch,
// rising from local y=0 (its base) — used for both the entrance door and windows.
function archShape(width, straightH, archH) {
    const halfW = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(-halfW, straightH);
    shape.quadraticCurveTo(-halfW, straightH + archH, 0, straightH + archH);
    shape.quadraticCurveTo(halfW, straightH + archH, halfW, straightH);
    shape.lineTo(halfW, 0);
    shape.closePath();
    return shape;
}

// ShapeGeometry/ExtrudeGeometry map UVs straight from local x/y coordinates
// instead of normalizing to 0-1 like PlaneGeometry does, so any mapped texture
// (e.g. the window view) samples wildly out-of-range UVs and clamps to a single
// edge pixel. Rewrite the UVs to span 0-1 across the geometry's own bounds.
function normalizeShapeUVs(geometry) {
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const rangeX = max.x - min.x || 1;
    const rangeY = max.y - min.y || 1;
    const pos = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (pos.getX(i) - min.x) / rangeX, (pos.getY(i) - min.y) / rangeY);
    }
    uv.needsUpdate = true;
}

function addWindow(group, wallX, y, z, facingSign, viewTexture, daytime, lit = true) {
    const inner = wallX + facingSign * WALL_HALF_THICKNESS;
    const winWidth = 2.3, straightH = 2.7, archH = 1.15;
    const rotY = facingSign > 0 ? Math.PI / 2 : -Math.PI / 2;

    const stoneMat = new THREE.MeshStandardMaterial({
        map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE,
        color: 0x2e2015, roughness: 0.75
    });

    // Surround/reveal: rotating (not scaling) an unrotated +Z extrusion means it
    // naturally lands on the correct side for either wall, no direction flip needed.
    // The outer arch needs a hole matching the pane's opening cut into it, otherwise
    // it's a solid slab that buries the glass pane inside its depth and hides it entirely.
    const surroundOuter = archShape(winWidth + 0.5, straightH + 0.15, archH + 0.25);
    surroundOuter.holes.push(archShape(winWidth, straightH, archH));
    const surroundGeo = new THREE.ExtrudeGeometry(surroundOuter, { depth: 0.35, bevelEnabled: false });
    const surround = new THREE.Mesh(surroundGeo, stoneMat);
    surround.rotation.y = rotY;
    surround.position.set(inner + facingSign * 0.02, y, z);
    surround.castShadow = true;
    group.add(surround);

    // Glass pane, arch-shaped to match the opening instead of a plain rectangle
    const paneMat = new THREE.MeshStandardMaterial({
        map: viewTexture,
        roughness: 0.15,
        metalness: 0.05,
        emissive: 0xffffff,
        emissiveMap: viewTexture,
        emissiveIntensity: daytime ? 0.4 : 0.18,
        side: THREE.DoubleSide
    });
    const paneGeo = new THREE.ShapeGeometry(archShape(winWidth, straightH, archH));
    normalizeShapeUVs(paneGeo);
    const pane = new THREE.Mesh(paneGeo, paneMat);
    pane.rotation.y = rotY;
    pane.position.set(inner + facingSign * 0.3, y, z);
    group.add(pane);

    // Mullions: a 3x3 grid across the rectangular lower section (the arch stays clear)
    const mullionMat = new THREE.MeshStandardMaterial({ color: 0x1b0e07, roughness: 0.7 });
    [-winWidth / 6, winWidth / 6].forEach(offset => {
        const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, straightH, 0.045), mullionMat);
        vBar.position.set(inner + facingSign * 0.31, y + straightH / 2, z + offset);
        group.add(vBar);
    });
    [straightH * 0.33, straightH * 0.66].forEach(hy => {
        const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, winWidth), mullionMat);
        hBar.position.set(inner + facingSign * 0.31, y + hy, z);
        group.add(hBar);
    });

    const sill = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, winWidth + 0.5), stoneMat);
    sill.position.set(inner + facingSign * 0.28, y - 0.07, z);
    sill.castShadow = true;
    group.add(sill);

    // Doubled in strength and reach to cover for the unlit windows between these.
    if (lit) {
        const winLight = new THREE.PointLight(
            daytime ? 0xbfe3ff : 0x30407a,
            legacyToCandela(daytime ? 1.2 : 0.7, 16, 2.0),
            16,
            2
        );
        winLight.position.set(inner + facingSign * 2, y + straightH * 0.6, z);
        group.add(winLight);
    }
}

// Light shafts through the windows.
//
// This is the one item on the "bake it in Blender" list that cannot be baked.
// A volumetric in Cycles or EEVEE is raymarched through a volume; there is no
// such thing in glTF, so nothing survives the export. Every real-time renderer
// fakes it the same way, and has for twenty years: build the shaft as actual
// geometry and make it look like light.
//
// Three details do the work here:
//
//  * Additive blending with depthWrite off. Light adds to what is behind it and
//    never occludes it, and the slabs must not fight each other in the depth
//    buffer.
//  * A gradient that fades at BOTH ends. A shaft that stops abruptly reads as a
//    solid object; real airborne dust scatters less the further it gets from
//    the window, and the mouth of the beam has to dissolve into the glass.
//  * FrontSide, not DoubleSide. Seeing the far wall of the box from inside it
//    is what makes this kind of effect look like cellophane.
//
// The shaft is a flattened box rather than a cone because these windows are tall
// rectangles with mullions: the light that comes through is a slab, not a cone.
function createLightShaftTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');

    // U runs along the shaft, away from the window.
    const grad = ctx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0.00, 'rgba(255, 244, 214, 0.00)');  // dissolve into the glass
    grad.addColorStop(0.12, 'rgba(255, 244, 214, 0.85)');
    grad.addColorStop(0.45, 'rgba(255, 236, 196, 0.42)');
    grad.addColorStop(1.00, 'rgba(255, 228, 180, 0.00)');  // scatter out into the room
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    // Soften the long edges so the slab has no hard boundary.
    const edge = ctx.createLinearGradient(0, 0, 0, 64);
    edge.addColorStop(0.00, 'rgba(0, 0, 0, 1)');
    edge.addColorStop(0.22, 'rgba(0, 0, 0, 0)');
    edge.addColorStop(0.78, 'rgba(0, 0, 0, 0)');
    edge.addColorStop(1.00, 'rgba(0, 0, 0, 1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, 64, 64);
    ctx.globalCompositeOperation = 'source-over';

    return colorCanvasTexture(canvas);
}

let lightShaftTexture = null;

// Adds a shaft angling down into the room from a window at (wallX, y, z).
// `facingSign` points into the room, matching addWindow's convention.
function addWindowLightShaft(group, wallX, y, z, facingSign, daytime) {
    if (!lightShaftTexture) lightShaftTexture = createLightShaftTexture();

    const length = daytime ? 16 : 11;
    const width = 2.6;      // a little wider than the glass, as scattered light is
    const height = 3.4;

    const material = new THREE.MeshBasicMaterial({
        map: lightShaftTexture,
        color: daytime ? 0xdcecff : 0x5a6ea8,
        transparent: true,
        opacity: daytime ? 0.5 : 0.22,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
        fog: false
    });

    // Three slabs at slightly different angles rather than one. A single plane
    // vanishes when viewed edge-on, and crossing them keeps the shaft readable
    // from anywhere in the aisle without needing a camera-facing billboard.
    const shaft = new THREE.Group();
    const slabGeo = new THREE.PlaneGeometry(length, height);

    [-0.28, 0, 0.28].forEach((roll, i) => {
        const slab = new THREE.Mesh(slabGeo, material);
        // The plane's +X becomes the direction of travel into the room.
        slab.rotation.z = roll;
        slab.renderOrder = 10 + i;
        shaft.add(slab);
    });

    // A horizontal slab too, so the shaft has thickness looked at from below.
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(length, width), material);
    flat.rotation.x = Math.PI / 2;
    flat.renderOrder = 13;
    shaft.add(flat);

    // Aim it: out from the wall, angled down toward the floor of the aisle.
    shaft.position.set(wallX + facingSign * 0.6, y + height * 0.55, z);
    shaft.rotation.y = facingSign > 0 ? 0 : Math.PI;
    // Tilt so the far end of the shaft lands on the floor rather than hanging
    // level in mid-air, which is the giveaway that it is a flat card.
    shaft.rotation.z = -0.42;
    shaft.scale.x = facingSign > 0 ? 1 : 1;

    group.add(shaft);
    return shaft;
}

// Curtains hung open at the sides of a window (dimensions must match addWindow's
// winWidth/straightH/archH) — drawn back rather than drawn across, so the arched
// glass and its view stay fully visible instead of being covered.
function addCurtains(group, wallX, y, z, facingSign) {
    const winWidth = 2.3, straightH = 2.7, archH = 1.15;
    const inner = wallX + facingSign * WALL_HALF_THICKNESS;
    const rodMat = new THREE.MeshStandardMaterial({ color: 0x7a6a45, metalness: 0.75, roughness: 0.3 });
    const fabricMat = new THREE.MeshStandardMaterial({ color: 0x6b1f2a, roughness: 0.88, side: THREE.DoubleSide });

    const totalH = straightH + archH;
    const rodY = y + totalH + 0.3;
    const curtainTopY = rodY - 0.1;
    const curtainBottomY = y - 0.1;
    const curtainH = curtainTopY - curtainBottomY;
    const curtainMidY = (curtainTopY + curtainBottomY) / 2;
    const curtainX = inner + facingSign * 0.5;

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, winWidth + 1.1, 8), rodMat);
    rod.rotation.x = Math.PI / 2;
    rod.position.set(curtainX - facingSign * 0.05, rodY, z);
    group.add(rod);

    [-1, 1].forEach(side => {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), rodMat);
        finial.position.set(curtainX - facingSign * 0.05, rodY, z + side * (winWidth / 2 + 0.55));
        group.add(finial);

        // Gathered panel: a few depth-offset slats instead of one flat plane,
        // so it reads as bunched fabric rather than a board.
        const panelGroup = new THREE.Group();
        const panelWidth = 0.5;
        const pleats = 3;
        for (let p = 0; p < pleats; p++) {
            const pleatW = panelWidth / pleats;
            const slat = new THREE.Mesh(new THREE.BoxGeometry(0.07, curtainH, pleatW * 0.85), fabricMat);
            slat.position.set(p % 2 === 0 ? 0.025 : -0.025, 0, -panelWidth / 2 + pleatW / 2 + p * pleatW);
            slat.castShadow = true;
            panelGroup.add(slat);
        }
        panelGroup.position.set(curtainX, curtainMidY, z + side * (winWidth / 2 + panelWidth / 2 - 0.1));
        group.add(panelGroup);
    });

    const tieMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.6, roughness: 0.4 });
    [-1, 1].forEach(side => {
        const tie = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.02, 6, 12), tieMat);
        tie.rotation.x = Math.PI / 2;
        tie.position.set(curtainX, curtainBottomY + curtainH * 0.35, z + side * (winWidth / 2 + 0.4 - 0.1));
        group.add(tie);
    });
}

// Decorative (non-walkable) entrance door mounted on the front wall, facing the desk.
function addEntranceDoor(group, x, wallInnerZ, intoRoomDir) {
    const doorWidth = 2.6;
    const straightHeight = 2.6;
    const archHeight = 1.3;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b0e07, roughness: 0.6 });
    const doorMat = new THREE.MeshStandardMaterial({
        map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE,
        color: 0x4a2f1a, roughness: 0.55
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.25 });

    // Extrudes along local +Z by default; flip via intoRoomDir so the slab always
    // ends up on the room side of the wall, whichever wall this is mounted on.
    function archMesh(width, straightH, archH, depth, material) {
        const geo = new THREE.ExtrudeGeometry(archShape(width, straightH, archH), { depth, bevelEnabled: false });
        geo.scale(1, 1, intoRoomDir);
        return new THREE.Mesh(geo, material);
    }

    const surround = archMesh(doorWidth + 0.5, straightHeight + 0.15, archHeight + 0.25, 0.25, frameMat);
    surround.position.set(x, 0, wallInnerZ + intoRoomDir * 0.05);
    group.add(surround);

    const doorPanel = archMesh(doorWidth, straightHeight, archHeight, 0.12, doorMat);
    doorPanel.position.set(x, 0, wallInnerZ + intoRoomDir * 0.3);
    doorPanel.castShadow = true;
    group.add(doorPanel);

    // Raised rectangular panel insets on the lower (straight) part of the door
    [0.62, 0.22].forEach(frac => {
        const inset = new THREE.Mesh(new THREE.BoxGeometry(doorWidth * 0.7, straightHeight * 0.32, 0.03), frameMat);
        inset.position.set(x, straightHeight * frac, wallInnerZ + intoRoomDir * 0.37);
        group.add(inset);
    });

    const keystone = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.1), brassMat);
    keystone.position.set(x, straightHeight + archHeight - 0.08, wallInnerZ + intoRoomDir * 0.42);
    group.add(keystone);

    const handle = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 10), brassMat);
    handle.position.set(x + doorWidth * 0.32, straightHeight * 0.42, wallInnerZ + intoRoomDir * 0.37);
    group.add(handle);
}

function createDetailedTable(tableMat) {
    const group = new THREE.Group();

    const top = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.15, 1.8), tableMat);
    top.position.y = 1.0;
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);

    const legGeo = new THREE.CylinderGeometry(0.07, 0.045, 0.92, 12);
    const legPositions = [[-1.6, -0.75], [1.6, -0.75], [-1.6, 0.75], [1.6, 0.75]];

    legPositions.forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, tableMat);
        leg.position.set(lx, 0.46, lz);
        leg.castShadow = true;
        group.add(leg);
    });

    return group;
}

function createDetailedChair(chairMat) {
    const group = new THREE.Group();

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.08, 0.8), chairMat);
    seat.position.y = 0.55;
    seat.castShadow = true;
    group.add(seat);

    const backFrame = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.06), chairMat);
    backFrame.position.set(0, 0.92, -0.37);
    backFrame.castShadow = true;
    group.add(backFrame);

    const chairLegGeo = new THREE.CylinderGeometry(0.04, 0.028, 0.51, 8);
    const legPositions = [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]];

    legPositions.forEach(([cx, cz]) => {
        const leg = new THREE.Mesh(chairLegGeo, chairMat);
        leg.position.set(cx, 0.255, cz);
        leg.castShadow = true;
        group.add(leg);
    });

    return group;
}

// Chesterfield-style sofa segment, built to match the reading tables'
// warm-leather palette. Local origin is at floor level, centered, backrest on
// the -Z side. `width` lets it stretch into a long bench-style sofa — the
// seat/backrest cushion count scales with it (~1 per 0.9 units) so a wide
// segment still reads as a real multi-seat sofa instead of one stretched slab.
// A buttoned leather Chesterfield, which is what a reading room of this period
// actually had, rather than the flat slab-and-seams sofa that was here before.
//
// Three things carry the style, and none of them are the silhouette:
//
//  * Rolled arms and a rolled back. Every edge on the old one was a hard 90°
//    box corner, so nothing ever caught a highlight; cylinders along the arm
//    tops and back give the leather a continuous lit edge, which is most of
//    what makes leather read as leather.
//  * Deep buttoning. The diamond of sunken buttons is the single most
//    recognisable thing about this kind of furniture — done here as small dark
//    spheres set into the back, on a staggered grid.
//  * Turned feet and a brass nail line. The studs along the arm fronts pick up
//    the same brass as the sconces and the picture frames, so the sofa belongs
//    to the same room as everything else.
function createSofa(width = 2.2) {
    const group = new THREE.Group();

    // Deep oxblood, not the brighter tan it started as. Every light in this hall
    // is warm, so a red-orange leather gets pushed the rest of the way to
    // terracotta by the lighting and ends up the loudest thing in the room. The
    // colour has to be picked against the light it will sit under, not in
    // isolation.
    const leatherMat = new THREE.MeshStandardMaterial({
        color: 0x47201a,
        roughness: 0.46,      // aged leather is soft-sheened, not matte
        metalness: 0.0
    });
    const deepLeatherMat = new THREE.MeshStandardMaterial({
        color: 0x2e1410,      // the shaded creases between buttons
        roughness: 0.55
    });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.85, roughness: 0.3 });
    const woodFootMat = new THREE.MeshStandardMaterial({ color: 0x2b1810, roughness: 0.55 });

    const seatWidth = width;
    const seatDepth = 1.05;
    const seatHeight = 0.42;
    const footHeight = 0.16;
    const seatY = footHeight + seatHeight / 2;
    const armHeight = 0.62;
    const backHeight = 0.86;

    // --- Seat -------------------------------------------------------------
    const armThickness = 0.26;
    const innerWidth = seatWidth - armThickness * 2;

    const base = new THREE.Mesh(new THREE.BoxGeometry(seatWidth, seatHeight, seatDepth), leatherMat);
    base.position.y = seatY;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    // Seat cushions as separate rounded pads, so the seat is not one long slab.
    const cushionCount = Math.max(1, Math.round(innerWidth / 0.78));
    const cushionSpacing = innerWidth / cushionCount;
    for (let i = 0; i < cushionCount; i++) {
        const cx = -innerWidth / 2 + cushionSpacing * (i + 0.5);
        // Pads all but meet: a hairline seam reads as separate cushions, whereas
        // the visible slot the earlier gap left just showed the frame underneath.
        const pad = new THREE.Mesh(
            new THREE.BoxGeometry(cushionSpacing - 0.03, 0.14, seatDepth * 0.86),
            leatherMat
        );
        pad.position.set(cx, seatY + seatHeight / 2 + 0.05, 0.02);
        pad.castShadow = true;
        group.add(pad);

        // The rolled front lip of each cushion, tucked against the pad rather
        // than standing proud of it.
        const lip = new THREE.Mesh(
            new THREE.CylinderGeometry(0.065, 0.065, cushionSpacing - 0.03, 12),
            leatherMat
        );
        lip.rotation.z = Math.PI / 2;
        lip.position.set(cx, seatY + seatHeight / 2 + 0.035, seatDepth * 0.43 - 0.01);
        group.add(lip);
    }

    // --- Back -------------------------------------------------------------
    const backZ = -seatDepth / 2 + 0.14;
    const backY = seatY + seatHeight / 2 + backHeight / 2;

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(innerWidth, backHeight, 0.26), deepLeatherMat);
    backrest.position.set(0, backY, backZ);
    backrest.castShadow = true;
    group.add(backrest);

    // Rolled top rail — the lit edge along the whole back.
    const backRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, innerWidth, 12), leatherMat);
    backRoll.rotation.z = Math.PI / 2;
    backRoll.position.set(0, backY + backHeight / 2, backZ + 0.02);
    backRoll.castShadow = true;
    group.add(backRoll);

    // Deep buttoning, on a staggered diamond grid.
    const buttonGeo = new THREE.SphereGeometry(0.032, 8, 8);
    const buttonRows = 2;
    const buttonCols = Math.max(2, Math.round(innerWidth / 0.42));
    for (let r = 0; r < buttonRows; r++) {
        const stagger = (r % 2) * 0.5;
        const rowY = backY - backHeight * 0.22 + r * (backHeight * 0.42);
        for (let c = 0; c < buttonCols; c++) {
            const t = (c + 0.5 + stagger) / buttonCols;
            if (t <= 0.02 || t >= 0.98) continue;
            const button = new THREE.Mesh(buttonGeo, deepLeatherMat);
            button.position.set(-innerWidth / 2 + t * innerWidth, rowY, backZ + 0.13);
            group.add(button);
        }
    }

    // --- Rolled arms ------------------------------------------------------
    [-1, 1].forEach(side => {
        const armX = side * (seatWidth / 2 - armThickness / 2);

        const armBody = new THREE.Mesh(
            new THREE.BoxGeometry(armThickness, armHeight, seatDepth),
            leatherMat
        );
        armBody.position.set(armX, seatY + armHeight / 2 - 0.04, 0);
        armBody.castShadow = true;
        group.add(armBody);

        // The roll along the top of the arm, running front to back.
        const roll = new THREE.Mesh(
            new THREE.CylinderGeometry(armThickness / 2, armThickness / 2, seatDepth, 12),
            leatherMat
        );
        roll.rotation.x = Math.PI / 2;
        roll.position.set(armX, seatY + armHeight - 0.04, 0);
        roll.castShadow = true;
        group.add(roll);

        // Brass nail heads along the arm front — the detail that ties the sofa
        // to the brass elsewhere in the room.
        for (let i = 0; i < 5; i++) {
            const stud = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 6), brassMat);
            stud.position.set(armX, seatY + 0.04 + i * 0.13, seatDepth / 2 + 0.005);
            group.add(stud);
        }
    });

    // --- Turned feet ------------------------------------------------------
    const footInsetX = Math.min(0.18, seatWidth / 2 - 0.05);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
        const foot = new THREE.Mesh(
            new THREE.CylinderGeometry(0.055, 0.038, footHeight, 10),
            woodFootMat
        );
        foot.position.set(sx * (seatWidth / 2 - footInsetX), footHeight / 2, sz * (seatDepth / 2 - 0.16));
        group.add(foot);

        // Brass ferrule at the base, as the period furniture had.
        const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.03, 10), brassMat);
        ferrule.position.set(foot.position.x, 0.015, foot.position.z);
        group.add(ferrule);
    });

    return { group, width: seatWidth, depth: seatDepth };
}

function isNearAnyShelf(x, z, shelfPositions, minDist) {
    for (const sp of shelfPositions) {
        const dx = x - sp.x, dz = z - sp.z;
        if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
}

// `hall` is { width, depth, deskZ }; `shelfSlots` is the authoritative shelf list
// from buildLibraryEnvironment.
function addSceneClutter(group, hall, shelfSlots = []) {
    const tableMat = new THREE.MeshStandardMaterial({ map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE, color: 0x6b4a30, roughness: 0.55, metalness: 0.05 });
    const chairMat = new THREE.MeshStandardMaterial({ map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE, color: 0x5a3a24, roughness: 0.6, metalness: 0.05 });

    // Reading tables run down the centre of the nave, squared to the hall.
    //
    // They used to be scattered at random angles and distances inside the shelf
    // ring, rejected by trial and error until they happened not to overlap — up
    // to 400 attempts, and the result read as furniture dropped from a height.
    // Real reading rooms line their tables up along the axis, and now that the
    // hall has an axis they can simply be placed on it.
    const firstTableZ = hall.deskZ - BAY_DEPTH * 1.5;
    const lastTableZ = -hall.depth / 2 + BAY_DEPTH;
    const tableCount = Math.max(1, Math.min(6, Math.floor((firstTableZ - lastTableZ) / TABLE_SPACING)));

    for (let i = 0; i < tableCount; i++) {
        const tz = firstTableZ - i * TABLE_SPACING;
        if (tz < lastTableZ) break;

        const tableGroup = createDetailedTable(tableMat);

        // Only 0.8 units above the tabletop — the case the blanket scale blew out.
        const tableLamp = new THREE.PointLight(0xffcf9e, legacyToCandela(0.65, 8, 0.8), 8, 2);
        tableLamp.position.set(0, 1.4, 0);
        tableGroup.add(tableLamp);

        const chairOffsets = [
            { x: -1.0, z: 1.3, rot: Math.PI },
            { x: 1.0, z: 1.3, rot: Math.PI },
            { x: -1.0, z: -1.3, rot: 0 },
            { x: 1.0, z: -1.3, rot: 0 }
        ];
        chairOffsets.forEach(off => {
            const chair = createDetailedChair(chairMat);
            chair.position.set(off.x, 0, off.z);
            chair.rotation.y = off.rot;
            tableGroup.add(chair);
        });

        tableGroup.position.set(0, 0, tz);
        group.add(tableGroup);
        addContactShadow(group, 0, tz, 2.3);
        obstacles.push({ x: 0, z: tz, halfW: 2.2, halfD: 2.6 });
    }

    // Floor book stacks, left where a reader would set them down: in the aisle
    // strip between the tables and the shelves, not out in the middle of the
    // walking line.
    let placedPiles = 0;
    let attempts = 0;
    const bookColors = ['#5c2318', '#2f4a34', '#2c2a4a', '#5c4420', '#24303f', '#3a2418'];
    const aisleHalf = hall.width / 2 - SHELF_WALL_INSET - 3.2;

    while (placedPiles < 8 && attempts < 150) {
        attempts++;
        const px = (Math.random() - 0.5) * 2 * aisleHalf;
        const pz = hall.deskZ - BAY_DEPTH - Math.random() * (hall.depth - BAY_DEPTH * 2.5);

        if (Math.abs(px) < 3.0) continue;                       // keep the centre line clear
        if (isNearAnyShelf(px, pz, shelfSlots, 4.0)) continue;

        const pileGroup = new THREE.Group();
        const bookCount = 2 + Math.floor(Math.random() * 4);
        let stackY = 0;

        for (let b = 0; b < bookCount; b++) {
            const bw = 0.35 + Math.random() * 0.15;
            const bh = 0.08 + Math.random() * 0.06;
            const bd = 0.5 + Math.random() * 0.2;
            const color = bookColors[Math.floor(Math.random() * bookColors.length)];

            const book = createRealisticBookMesh(bw, bh, bd, color);
            book.rotation.y = (Math.random() - 0.5) * 0.4;
            book.position.set((Math.random() - 0.5) * 0.08, stackY + bh / 2, (Math.random() - 0.5) * 0.08);
            pileGroup.add(book);
            stackY += bh;
        }

        pileGroup.position.set(px, 0, pz);
        group.add(pileGroup);
        placedPiles++;
    }

    // A row of sofas against the back wall, at the far end of the nave.
    //
    // These used to be stretched to fill the wall exactly — the width was
    // whatever was left after dividing the span — which produced sofas nearly
    // five metres long. Nothing about the modelling could survive that: the
    // cushions, the arms and the buttoning were all sized for furniture, and at
    // that width the whole thing read as a bench with studs on it.
    //
    // Furniture is a fixed size. Fit as many as the wall takes, space them
    // evenly, and let the leftover fall into the gaps where it belongs.
    const backZ = -hall.depth / 2;
    const wallMargin = 2.0;   // clearance from the corner columns
    const minGap = 0.6;
    const availableWidth = hall.width - wallMargin * 2;
    const sofaCount = Math.max(1, Math.min(4, Math.floor((availableWidth + minGap) / (SOFA_WIDTH + minGap))));
    const spacing = sofaCount > 1
        ? (availableWidth - SOFA_WIDTH) / (sofaCount - 1)
        : 0;
    const rowStartX = sofaCount > 1 ? -(availableWidth - SOFA_WIDTH) / 2 : 0;
    const sofaWidth = SOFA_WIDTH;

    for (let i = 0; i < sofaCount; i++) {
        const { group: sofaGroup, width: sofaW, depth: sofaD } = createSofa(sofaWidth);
        const sx = rowStartX + i * spacing;
        const sz = backZ + sofaD / 2 + 1.2;
        sofaGroup.position.set(sx, 0, sz);
        group.add(sofaGroup);
        addContactShadow(group, sx, sz, Math.max(sofaW, sofaD) * 0.65);
        obstacles.push({ x: sx, z: sz, halfW: sofaW / 2 + 0.2, halfD: sofaD / 2 + 0.2 });
    }
}
