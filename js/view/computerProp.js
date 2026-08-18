// Terminal on the reception desk: clicking it opens the computer GUI (schema map,
// SQL console, upload, notes, quiz) instead of walking up to a bookshelf.

// The reception terminal: a brass-and-walnut cabinet with an amber phosphor
// screen, rather than the Apple Cinema Display that used to sit on the desk.
//
// The old prop was a modern aluminium monitor textured with photographs of a
// real one, which made it the single most out-of-place object in a candlelit
// Victorian hall — a bright grey rectangle in a room of oiled wood and brass.
// The point is not to hide that there is a computer here; it is that the
// library should look like it *built* one, so the housing borrows from the
// scientific instruments of the period: a turned walnut case, a heavy brass
// bezel with visible screws, and a curved glass showing amber phosphor.
//
// Amber over green deliberately: the room's whole palette is warm, and green
// phosphor would fight every other light in it.

// The screen's face, drawn rather than photographed. Scanlines and a vignette
// do most of the work of reading as a CRT.
function createPhosphorScreenTexture() {
    const W = 256, H = 160;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#140b04';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#ffb648';
    ctx.font = 'bold 13px "Courier New", monospace';
    ctx.fillText('THE SCHEMA LIBRARY', 12, 24);
    ctx.fillStyle = '#c97f28';
    ctx.font = '11px "Courier New", monospace';
    ctx.fillText('CATALOGUE TERMINAL', 12, 40);

    ctx.strokeStyle = 'rgba(255, 182, 72, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(12, 50);
    ctx.lineTo(W - 12, 50);
    ctx.stroke();

    // A few lines of plausible output, so the screen reads as in use.
    ctx.fillStyle = '#e0913a';
    ctx.font = '10px "Courier New", monospace';
    ['> catalogue --ready', '> tables indexed', '> awaiting reader…'].forEach((line, i) => {
        ctx.fillText(line, 12, 68 + i * 15);
    });

    // Block cursor.
    ctx.fillStyle = '#ffc86a';
    ctx.fillRect(12, 105, 7, 11);

    // Scanlines.
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (let y = 0; y < H; y += 2) ctx.fillRect(0, y, W, 1);

    // Corner vignette, as a curved tube darkens toward its edges.
    const vign = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.8);
    vign.addColorStop(0, 'rgba(0,0,0,0)');
    vign.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vign;
    ctx.fillRect(0, 0, W, H);

    return colorCanvasTexture(canvas);
}

let phosphorScreenTexture = null;

// Returns both the group (to place in the scene) and an invisible, generously-sized
// hitbox mesh (so it's easy to click from across the desk, like the bookshelf hitboxes).
function createComputerProp() {
    const group = new THREE.Group();

    if (!phosphorScreenTexture) phosphorScreenTexture = createPhosphorScreenTexture();

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.85, roughness: 0.28 });
    const darkBrassMat = new THREE.MeshStandardMaterial({ color: 0x6e5518, metalness: 0.8, roughness: 0.45 });
    const walnutMat = new THREE.MeshStandardMaterial({ color: 0x4a2a18, roughness: 0.5, metalness: 0.0 });
    const screenMat = new THREE.MeshStandardMaterial({
        map: phosphorScreenTexture,
        emissive: 0xffa53a,
        emissiveMap: phosphorScreenTexture,
        emissiveIntensity: 0.9,
        roughness: 0.22
    });

    // --- Walnut case ------------------------------------------------------
    const caseW = 0.56, caseH = 0.44, caseD = 0.34;

    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(caseW, caseH, caseD), walnutMat);
    cabinet.position.set(0, 0.06 + caseH / 2, 0);
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    group.add(cabinet);

    // Plinth it sits on, so it does not look dropped onto the desk.
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(caseW + 0.08, 0.06, caseD + 0.08), darkBrassMat);
    plinth.position.set(0, 0.03, 0);
    plinth.castShadow = true;
    group.add(plinth);

    // Brass corner posts down the front edges.
    [-1, 1].forEach(side => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, caseH, 8), brassMat);
        post.position.set(side * (caseW / 2 - 0.012), 0.06 + caseH / 2, caseD / 2 - 0.012);
        group.add(post);
    });

    // --- Screen and bezel -------------------------------------------------
    const screenW = 0.40, screenH = 0.26;
    const faceZ = caseD / 2 + 0.001;
    const screenY = 0.06 + caseH / 2 + 0.03;

    const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(screenW + 0.09, screenH + 0.09, 0.035),
        brassMat
    );
    bezel.position.set(0, screenY, faceZ + 0.016);
    bezel.castShadow = true;
    group.add(bezel);

    // Recessed dark surround, so the glass reads as set into the bezel.
    const surround = new THREE.Mesh(
        new THREE.BoxGeometry(screenW + 0.03, screenH + 0.03, 0.01),
        new THREE.MeshStandardMaterial({ color: 0x1a0f06, roughness: 0.6 })
    );
    surround.position.set(0, screenY, faceZ + 0.033);
    group.add(surround);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(screenW, screenH), screenMat);
    screen.position.set(0, screenY, faceZ + 0.039);
    group.add(screen);

    // Bezel screws, one per corner.
    const screwGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.006, 6);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy]) => {
        const screw = new THREE.Mesh(screwGeo, darkBrassMat);
        screw.rotation.x = Math.PI / 2;
        screw.position.set(sx * (screenW / 2 + 0.028), screenY + sy * (screenH / 2 + 0.028), faceZ + 0.034);
        group.add(screw);
    });

    // --- Controls ---------------------------------------------------------
    // Two turned brass dials below the screen, as an instrument of the period
    // would carry, plus an engraved plaque between them.
    [-1, 1].forEach(side => {
        const dial = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.022, 12), brassMat);
        dial.rotation.x = Math.PI / 2;
        dial.position.set(side * 0.17, 0.06 + 0.07, faceZ + 0.014);
        group.add(dial);

        const pointer = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.022, 0.004), darkBrassMat);
        pointer.position.set(side * 0.17, 0.06 + 0.084, faceZ + 0.026);
        group.add(pointer);
    });

    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.045, 0.006), darkBrassMat);
    plaque.position.set(0, 0.06 + 0.07, faceZ + 0.006);
    group.add(plaque);

    // --- Keyboard ---------------------------------------------------------
    // A sloped walnut keyboard with a brass strip, angled toward the reader.
    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.03, 0.18), walnutMat);
    keyboard.rotation.x = -0.12;
    keyboard.position.set(0, 0.035, caseD / 2 + 0.17);
    keyboard.castShadow = true;
    group.add(keyboard);

    const keyStrip = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.008, 0.13), darkBrassMat);
    keyStrip.rotation.x = -0.12;
    keyStrip.position.set(0, 0.053, caseD / 2 + 0.168);
    group.add(keyStrip);

    // Warm spill from the phosphor onto the desk. Converted against its real
    // working distance — this light sits a fraction of a unit from what it lights,
    // where a room-scale intensity would read hundreds of times too hot.
    const screenGlow = new THREE.PointLight(0xffa53a, legacyToCandela(0.6, 2.2, 0.4), 2.2, 2);
    screenGlow.position.set(0, screenY, faceZ + 0.3);
    group.add(screenGlow);

    // Oversized invisible hitbox, well beyond the cabinet's real bounds, so it's
    // easy to aim at with the crosshair from normal desk-approach distance.
    const hitGeo = new THREE.BoxGeometry(0.8, 0.9, 0.9);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, 0.4, 0.15);
    hitMesh.userData = { isComputer: true };
    group.add(hitMesh);

    return { group, hitMesh };
}
