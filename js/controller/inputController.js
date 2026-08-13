// Keyboard/mouse/pointer-lock input and per-frame player movement.

const moveKeys = { forward: false, backward: false, left: false, right: false };

renderer.domElement.addEventListener('click', () => {
    const homeScreen = document.getElementById('home-screen');
    if (viewMode === 'walking' && !isPointerLocked && homeScreen && homeScreen.style.visibility === 'hidden') {
        renderer.domElement.requestPointerLock();
    }
});

// Track free-mouse position (used for raycasting while inspecting a shelf, i.e. pointer unlocked)
window.addEventListener('mousemove', (event) => {
    mouseNDC.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouseNDC.y = -(event.clientY / window.innerHeight) * 2 + 1;
});

document.addEventListener('pointerlockchange', () => {
    isPointerLocked = (document.pointerLockElement === renderer.domElement);
    const crosshair = document.getElementById('crosshair');
    if (crosshair) crosshair.style.display = isPointerLocked ? 'block' : 'none';
    // Covers clicking the scene directly instead of the bubble's "Got it" button.
    if (isPointerLocked) hideLibrarianBubble();
});

document.addEventListener('mousemove', (event) => {
    if (!isPointerLocked) return;
    const sensitivity = 0.002;
    yaw -= event.movementX * sensitivity;
    pitch -= event.movementY * sensitivity;
    pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, pitch));
});

window.addEventListener('keydown', (e) => {
    // Don't hijack WASD/C/Escape as game controls while the user is typing
    // somewhere (chat box, SQL console, etc.) — "COUNT" or "CREATE" would
    // otherwise toggle the camera perspective on every keystroke.
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable) return;

    switch (e.code) {
        case 'KeyW': case 'ArrowUp': moveKeys.forward = true; break;
        case 'KeyS': case 'ArrowDown': moveKeys.backward = true; break;
        case 'KeyA': case 'ArrowLeft': moveKeys.left = true; break;
        case 'KeyD': case 'ArrowRight': moveKeys.right = true; break;
        case 'KeyC': toggleCameraPerspective(); break;
        case 'Escape':
            if (document.getElementById('computer-gui').classList.contains('open')) closeComputerGUI();
            else if (document.getElementById('faq-modal').style.display === 'flex') closeFaqModal();
            else if (viewMode === 'book') closeBook();
            else if (viewMode === 'shelf') exitShelfView();
            break;
    }
});

window.addEventListener('keyup', (e) => {
    switch (e.code) {
        case 'KeyW': case 'ArrowUp': moveKeys.forward = false; break;
        case 'KeyS': case 'ArrowDown': moveKeys.backward = false; break;
        case 'KeyA': case 'ArrowLeft': moveKeys.left = false; break;
        case 'KeyD': case 'ArrowRight': moveKeys.right = false; break;
    }
});

function toggleCameraPerspective() {
    player.isFirstPerson = !player.isFirstPerson;
    avatarMesh.visible = !player.isFirstPerson;
}

const playerRadius = 0.5;

function resolveCollisions(position) {
    const wallMargin = 2.5;
    const maxX = roomBounds.width / 2 - wallMargin;
    const maxZ = roomBounds.depth / 2 - wallMargin;
    position.x = Math.max(-maxX, Math.min(maxX, position.x));
    position.z = Math.max(-maxZ, Math.min(maxZ, position.z));

    for (let i = 0; i < obstacles.length; i++) {
        const obs = obstacles[i];

        if (obs.halfW !== undefined) {
            const minX = obs.x - obs.halfW - playerRadius;
            const maxOX = obs.x + obs.halfW + playerRadius;
            const minZ = obs.z - obs.halfD - playerRadius;
            const maxOZ = obs.z + obs.halfD + playerRadius;

            if (position.x > minX && position.x < maxOX && position.z > minZ && position.z < maxOZ) {
                const pushLeft = position.x - minX;
                const pushRight = maxOX - position.x;
                const pushDown = position.z - minZ;
                const pushUp = maxOZ - position.z;
                const minPush = Math.min(pushLeft, pushRight, pushDown, pushUp);

                if (minPush === pushLeft) position.x = minX;
                else if (minPush === pushRight) position.x = maxOX;
                else if (minPush === pushDown) position.z = minZ;
                else position.z = maxOZ;
            }
        } else {
            const dx = position.x - obs.x;
            const dz = position.z - obs.z;
            const minDist = obs.radius + playerRadius;
            const distSq = dx * dx + dz * dz;

            if (distSq < minDist * minDist) {
                const dist = Math.sqrt(distSq) || 0.001;
                position.x = obs.x + (dx / dist) * minDist;
                position.z = obs.z + (dz / dist) * minDist;
            }
        }
    }
}

function updatePlayer(delta) {
    const moveVector = new THREE.Vector3();

    if (moveKeys.forward) moveVector.z -= 1;
    if (moveKeys.backward) moveVector.z += 1;
    if (moveKeys.left) moveVector.x -= 1;
    if (moveKeys.right) moveVector.x += 1;

    moveVector.normalize();
    moveVector.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);

    const nextPosition = player.position.clone().addScaledVector(moveVector, player.speed * delta);
    resolveCollisions(nextPosition);
    player.position.copy(nextPosition);

    avatarMesh.position.set(player.position.x, 0, player.position.z);
    // The downloaded character model's front faces local +Z, but yaw=0 is world -Z
    // (see the first-person look-target math below) — the extra PI turns the model
    // to face the same way the player/camera do instead of walking backwards.
    avatarMesh.rotation.y = yaw + Math.PI;

    if (player.isFirstPerson) {
        camera.position.set(player.position.x, player.height, player.position.z);

        const target = new THREE.Vector3(
            player.position.x - Math.sin(yaw) * Math.cos(pitch),
            player.height + Math.sin(pitch),
            player.position.z - Math.cos(yaw) * Math.cos(pitch)
        );
        camera.lookAt(target);
    } else {
        const dist = 4.5;
        const camX = player.position.x + Math.sin(yaw) * dist * Math.cos(pitch);
        const camY = player.height + 1.2 - Math.sin(pitch) * dist;
        const camZ = player.position.z + Math.cos(yaw) * dist * Math.cos(pitch);

        camera.position.set(camX, Math.max(0.5, camY), camZ);
        camera.lookAt(player.position.x, player.height, player.position.z);
    }
}
