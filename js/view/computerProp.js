// Terminal on the reception desk: clicking it opens the computer GUI (schema map,
// SQL console, upload, notes, quiz) instead of walking up to a bookshelf.

// The model itself is a .max file Three.js can't load, but its brushed-aluminum
// and desktop screenshots work fine as plain textures on the procedural monitor below.
const monitorAluTexture = new THREE.TextureLoader().load(
    encodeURI("/objects/24-inch-led-cinema-display_max/RenderStuff_Apple_Mac_24'_monitor_alu.jpg")
);
monitorAluTexture.wrapS = THREE.RepeatWrapping;
monitorAluTexture.wrapT = THREE.RepeatWrapping;
// Photographic JPEGs are sRGB; left undeclared they get read as linear and the
// monitor's brushed metal comes out milky against the rest of the scene.
monitorAluTexture.encoding = THREE.sRGBEncoding;
const monitorDesktopTexture = new THREE.TextureLoader().load(
    encodeURI("/objects/24-inch-led-cinema-display_max/RenderStuff_Apple_Mac_24'_monitor_desktop.jpg")
);
monitorDesktopTexture.encoding = THREE.sRGBEncoding;

// Returns both the group (to place in the scene) and an invisible, generously-sized
// hitbox mesh (so it's easy to click from across the desk, like the bookshelf hitboxes).
function createComputerProp() {
    const group = new THREE.Group();

    const metalMat = new THREE.MeshStandardMaterial({
        map: monitorAluTexture, color: 0x9aa0a6, roughness: 0.45, metalness: 0.75
    });
    const screenMat = new THREE.MeshStandardMaterial({
        map: monitorDesktopTexture,
        color: 0xffffff,
        emissive: 0xffffff,
        emissiveMap: monitorDesktopTexture,
        emissiveIntensity: 0.15,
        roughness: 0.3
    });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.04, 16), metalMat);
    base.position.y = 0.02;
    base.castShadow = true;
    group.add(base);

    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.06), metalMat);
    stand.position.y = 0.15;
    group.add(stand);

    const screenFrame = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.34, 0.03), metalMat);
    screenFrame.position.y = 0.42;
    screenFrame.castShadow = true;
    group.add(screenFrame);

    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.28), screenMat);
    screen.position.set(0, 0.42, 0.017);
    group.add(screen);

    // 0.3 units from the screen it spills off; at room scale this read ~900x too hot.
    const screenGlow = new THREE.PointLight(0x1fb6ff, legacyToCandela(0.6, 2.2, 0.4), 2.2, 2);
    screenGlow.position.set(0, 0.42, 0.3);
    group.add(screenGlow);

    const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.16), metalMat);
    keyboard.position.set(0, 0.03, 0.32);
    keyboard.castShadow = true;
    group.add(keyboard);

    // Oversized invisible hitbox, well beyond the thin monitor's real bounds, so it's
    // easy to aim at with the crosshair from normal desk-approach distance.
    const hitGeo = new THREE.BoxGeometry(0.7, 0.9, 0.7);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, 0.4, 0.1);
    hitMesh.userData = { isComputer: true };
    group.add(hitMesh);

    return { group, hitMesh };
}
