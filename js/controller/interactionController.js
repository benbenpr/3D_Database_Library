// Raycasting/click dispatch, entering & leaving shelf inspection, opening &
// closing books, the info panel's populate-on-select flow, camera transitions,
// and the on-demand shelf highlight.

const raycaster = new THREE.Raycaster();
const screenCenter = new THREE.Vector2(0, 0);

let focusedTableName = null;
let activeBookMeshes = [];
let currentOpenBook = null;
let camTransition = null;
let bookAnim = null;

window.addEventListener('click', (event) => {
    // Ignore clicks that originate from UI panels/buttons
    if (event.target.closest('#info-panel, #book-hint, #shelf-hint, #faq-modal, #computer-gui, #librarian-bubble, #ingame-help-btn')) return;

    if (viewMode === 'walking') {
        if (!isPointerLocked) return;

        raycaster.setFromCamera(screenCenter, camera);
        const intersects = raycaster.intersectObjects(interactiveMeshes);

        if (intersects.length > 0) {
            const hit = intersects[0].object;
            if (hit.userData.isComputer) {
                openComputerGUI();
            } else {
                enterShelfView(hit.userData, camera.position.clone(), raycaster.ray.direction.clone(), intersects[0].distance);
            }
        }
    } else if (viewMode === 'shelf') {
        raycaster.setFromCamera(mouseNDC, camera);
        const intersects = raycaster.intersectObjects(activeBookMeshes);

        if (intersects.length > 0) {
            openBook(intersects[0].object);
        }
    }
});

function showTableDetails(tableData) {
    currentSelectedTable = tableData;
    document.getElementById('panel-title').innerText = `Table: ${tableData.name}`;

    const colList = document.getElementById('panel-columns');
    colList.innerHTML = '';

    tableData.columns.forEach(col => {
        const li = document.createElement('li');

        const topRow = document.createElement('div');
        topRow.className = 'col-row-top';
        const nameSpan = document.createElement('span');
        nameSpan.className = col.is_pk ? 'pk' : '';
        nameSpan.textContent = col.name;
        const typeSmall = document.createElement('small');
        const { friendly } = describeColumnType(col.type);
        typeSmall.textContent = ` — ${friendly}`;
        typeSmall.title = col.type;
        topRow.appendChild(nameSpan);
        topRow.appendChild(typeSmall);
        li.appendChild(topRow);

        const badgeRow = document.createElement('div');
        badgeRow.className = 'col-row-badges';
        badgeRow.appendChild(buildColumnBadges(col));
        if (col.default !== undefined && col.default !== null) {
            const def = document.createElement('span');
            def.className = 'col-default';
            def.textContent = `defaults to ${col.default}`;
            badgeRow.appendChild(def);
        }
        if (badgeRow.childNodes.length > 0) li.appendChild(badgeRow);

        colList.appendChild(li);
    });

    const relList = document.getElementById('panel-relations');
    const outgoing = tableData.relations || [];
    const incoming = incomingRelationsIndex[tableData.name] || [];
    renderRelationRows(relList, outgoing, incoming);

    // Relations live on their own tab now, so the count goes on the tab button —
    // otherwise there is nothing to tell you whether opening it is worthwhile.
    const relationsCount = document.getElementById('relations-count');
    if (relationsCount) {
        const total = outgoing.length + incoming.length;
        relationsCount.textContent = total > 0 ? ` ${total}` : '';
    }

    renderPanelIndexes(tableData.name);
    renderPanelTriggers(tableData.name);

    // Reset to the Overview tab (the Data tab renders lazily when clicked,
    // since it wasn't loaded for whatever table was last selected).
    document.querySelectorAll('.panel-tab-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.panelTab === 'overview'));
    document.querySelectorAll('.panel-tab-content').forEach(el => el.classList.toggle('active', el.id === 'panel-tab-overview'));

    document.getElementById('info-panel').style.display = 'block';
    chatHistory = [];
    chatPending = false;
    chatMode = 'chat';
    const quizBtn = document.getElementById('ai-quiz-btn');
    if (quizBtn) {
        setAiQuizBtnLabel(quizBtn, false);
        quizBtn.classList.remove('active');
    }
    renderChatMessages();
}

function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function startCameraTransition(toPos, toQuat, duration, onDone, toFogDensity) {
    camTransition = {
        fromPos: camera.position.clone(),
        toPos: toPos,
        fromQuat: camera.quaternion.clone(),
        toQuat: toQuat,
        fromFog: scene.fog.density,
        toFog: toFogDensity !== undefined ? toFogDensity : scene.fog.density,
        elapsed: 0,
        duration: duration,
        onDone: onDone || null
    };
}

function updateCameraTransition(delta) {
    if (!camTransition) return;
    camTransition.elapsed += delta;
    const t = Math.min(1, camTransition.elapsed / camTransition.duration);
    const e = easeInOutCubic(t);

    camera.position.lerpVectors(camTransition.fromPos, camTransition.toPos, e);
    camera.quaternion.slerpQuaternions(camTransition.fromQuat, camTransition.toQuat, e);
    scene.fog.density = THREE.MathUtils.lerp(camTransition.fromFog, camTransition.toFog, e);

    if (t >= 1) {
        const onDone = camTransition.onDone;
        camTransition = null;
        if (onDone) onDone();
    }
}

// THREE.Object3D.lookAt() orients plain objects to face the target with +Z (mesh
// convention), but orients Camera/Light instances to face it with -Z instead.
// Since this helper precomputes an orientation that gets copied onto the real
// (perspective camera) `camera`, it must use the camera-convention branch too,
// or the resulting quaternion ends up rotated 180° from what the camera needs.
const lookAtHelper = new THREE.Object3D();
lookAtHelper.isCamera = true;
function cameraLookAtQuaternion(fromPos, target) {
    lookAtHelper.position.copy(fromPos);
    lookAtHelper.lookAt(target);
    return lookAtHelper.quaternion.clone();
}

// Computes how far the camera must stand from a rectangular object of the given
// size so that it fills roughly `fillFraction` of the viewport.
function computeShelfViewDistance(width, height, fillFraction = 0.78) {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    const distForHeight = (height / 2) / (fillFraction * Math.tan(vFov / 2));
    const distForWidth = (width / 2) / (fillFraction * Math.tan(hFov / 2));
    return Math.max(distForHeight, distForWidth);
}

function enterShelfView(tableData, fromPos, direction, hitDistance) {
    if (viewMode !== 'walking') return;

    viewMode = 'transitioning';
    focusedTableName = tableData.name;
    activeBookMeshes = tableObjects[tableData.name].books;
    document.exitPointerLock();

    const tableEntry = tableObjects[tableData.name];
    const shelfHeight = tableEntry.topPosition.y - 0.5;
    // Distance from the shelf's face needed for it (plus its floating label) to fill most of the screen
    const fitDistance = computeShelfViewDistance(SHELF_WIDTH, shelfHeight + 1.6);
    const finalDistanceToShelf = Math.max(3.5, fitDistance);
    const stopDistance = Math.max(0, Math.min(hitDistance - finalDistanceToShelf, hitDistance - 1.0));
    const targetPos = fromPos.clone().addScaledVector(direction, stopDistance);
    targetPos.y = Math.max(1.2, Math.min(targetPos.y, tableEntry.topPosition.y - 0.5));

    const lookTarget = tableEntry.group.position.clone();
    lookTarget.y = Math.min(tableEntry.topPosition.y * 0.5, 3.2);

    const toQuat = cameraLookAtQuaternion(targetPos, lookTarget);

    startCameraTransition(targetPos, toQuat, 0.7, () => {
        viewMode = 'shelf';
        showTableDetails(tableData);
        document.getElementById('shelf-hint').style.display = 'flex';
    }, SHELF_FOG_DENSITY);
}

function exitShelfView() {
    if (viewMode !== 'shelf' && viewMode !== 'book') return;

    // Instantly snap any open/animating book back to the shelf (no time for a full close animation here)
    if (currentOpenBook || bookAnim) {
        const book = currentOpenBook || (bookAnim && bookAnim.book);
        if (book && focusedTableName && tableObjects[focusedTableName]) {
            const shelfGroup = tableObjects[focusedTableName].group;
            if (book.userData.openMesh) {
                book.userData.openMesh.visible = false;
                shelfGroup.attach(book.userData.openMesh);
            }
            book.visible = true;
            shelfGroup.attach(book);
            book.position.copy(book.userData.homeLocalPos);
            book.quaternion.identity();
        }
        currentOpenBook = null;
        bookAnim = null;
    }

    document.getElementById('info-panel').style.display = 'none';
    document.getElementById('book-hint').style.display = 'none';
    document.getElementById('book-detail-overlay').style.display = 'none';
    document.getElementById('shelf-hint').style.display = 'none';
    focusedTableName = null;
    activeBookMeshes = [];

    const targetPos = new THREE.Vector3(player.position.x, player.height, player.position.z);
    const lookTarget = new THREE.Vector3(
        player.position.x - Math.sin(yaw) * Math.cos(pitch),
        player.height + Math.sin(pitch),
        player.position.z - Math.cos(yaw) * Math.cos(pitch)
    );
    const toQuat = cameraLookAtQuaternion(targetPos, lookTarget);

    viewMode = 'transitioning';
    startCameraTransition(targetPos, toQuat, 0.5, () => {
        viewMode = 'walking';
        renderer.domElement.requestPointerLock();
    }, BASE_FOG_DENSITY);
}

function openBook(bookMesh) {
    if (bookAnim) return;

    // Draw this book's page spread if it has not been read before. Doing it here
    // rather than at library-build time is what keeps build3DLibrary fast on
    // large schemas; the draw is a few milliseconds and happens under the
    // open animation, so it is not visible.
    ensureBookPageTexture(bookMesh);

    viewMode = 'book';
    document.getElementById('shelf-hint').style.display = 'none';

    scene.attach(bookMesh); // reparent to scene root, preserving current world transform
    // The open-page mesh's position gets copied from bookMesh's (now world-space) transform
    // below, so it must live in the same space or that copy lands in the wrong spot.
    scene.attach(bookMesh.userData.openMesh);

    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    // Held lower like a real book in hand, not floating dead-center at eye level.
    // Distance/offset are tuned so the full open-page height still fits in a 60deg-fov view.
    const targetPos = camera.position.clone()
        .addScaledVector(dir, 1.6)
        .addScaledVector(camUp, -0.2);

    const dummy = new THREE.Object3D();
    dummy.position.copy(targetPos);
    dummy.quaternion.copy(camera.quaternion);
    // Tip the top edge away from the viewer, like tilting a book down to read it.
    // (No extra Y-flip here: the open page's front face is the same local +Z this
    // quaternion already points at the camera; flipping it mirrors the page text.)
    dummy.rotateX(-0.18);

    bookAnim = {
        book: bookMesh,
        openMesh: bookMesh.userData.openMesh,
        phase: 'flyOut',
        fromPos: bookMesh.position.clone(),
        toPos: targetPos,
        fromQuat: bookMesh.quaternion.clone(),
        toQuat: dummy.quaternion.clone(),
        elapsed: 0,
        duration: 0.45
    };
}

function closeBook() {
    if (!currentOpenBook || bookAnim) return;

    document.getElementById('book-hint').style.display = 'none';
    document.getElementById('book-detail-overlay').style.display = 'none';

    bookAnim = {
        book: currentOpenBook,
        openMesh: currentOpenBook.userData.openMesh,
        phase: 'closing',
        fromScale: 1,
        toScale: 0.04,
        elapsed: 0,
        duration: 0.2
    };
    currentOpenBook = null;
}

function advanceBookPhase() {
    if (bookAnim.phase === 'flyOut') {
        const openMesh = bookAnim.openMesh;
        bookAnim.book.visible = false;
        openMesh.position.copy(bookAnim.book.position);
        openMesh.quaternion.copy(bookAnim.book.quaternion);
        openMesh.scale.set(1, 0.04, 1);
        openMesh.visible = true;

        bookAnim.phase = 'opening';
        bookAnim.fromScale = 0.04;
        bookAnim.toScale = 1;
        bookAnim.elapsed = 0;
        bookAnim.duration = 0.28;
    } else if (bookAnim.phase === 'opening') {
        showBookDetails(bookAnim.book);
        bookAnim = null;
    } else if (bookAnim.phase === 'closing') {
        bookAnim.openMesh.visible = false;
        bookAnim.book.visible = true;

        const shelfGroup = tableObjects[focusedTableName].group;
        const homeWorldPos = shelfGroup.localToWorld(bookAnim.book.userData.homeLocalPos.clone());
        const homeWorldQuat = new THREE.Quaternion();
        shelfGroup.getWorldQuaternion(homeWorldQuat);

        bookAnim.phase = 'flyBack';
        bookAnim.fromPos = bookAnim.book.position.clone();
        bookAnim.toPos = homeWorldPos;
        bookAnim.fromQuat = bookAnim.book.quaternion.clone();
        bookAnim.toQuat = homeWorldQuat;
        bookAnim.elapsed = 0;
        bookAnim.duration = 0.4;
    } else if (bookAnim.phase === 'flyBack') {
        const shelfGroup = tableObjects[focusedTableName].group;
        shelfGroup.attach(bookAnim.book);
        shelfGroup.attach(bookAnim.openMesh);
        bookAnim.book.position.copy(bookAnim.book.userData.homeLocalPos);
        bookAnim.book.quaternion.identity();
        bookAnim = null;

        if (viewMode === 'book') {
            viewMode = 'shelf';
            document.getElementById('shelf-hint').style.display = 'flex';
        }
    }
}

function updateBookAnim(delta) {
    if (!bookAnim) return;
    bookAnim.elapsed += delta;
    const t = Math.min(1, bookAnim.elapsed / bookAnim.duration);
    const e = easeInOutCubic(t);

    if (bookAnim.phase === 'flyOut' || bookAnim.phase === 'flyBack') {
        bookAnim.book.position.lerpVectors(bookAnim.fromPos, bookAnim.toPos, e);
        bookAnim.book.quaternion.slerpQuaternions(bookAnim.fromQuat, bookAnim.toQuat, e);
    } else if (bookAnim.phase === 'opening' || bookAnim.phase === 'closing') {
        bookAnim.openMesh.scale.y = THREE.MathUtils.lerp(bookAnim.fromScale, bookAnim.toScale, e);
    }

    if (t >= 1) advanceBookPhase();
}

function showBookDetails(book) {
    currentOpenBook = book;
    const { table, column, relation } = book.userData;

    document.getElementById('book-detail-title').innerText = column.name;
    document.getElementById('book-detail-table').innerText = `from ${table}`;

    // Built as DOM nodes, not an innerHTML string.
    //
    // `raw` and `detail` come straight out of the uploaded .sql file — `raw` is
    // the column's declared type verbatim — so interpolating them into innerHTML
    // let a crafted schema inject markup and run script on this origin. That is a
    // real escalation and not a theoretical one: everything this app persists
    // (the schema, the transpiled INSERT statements with their row data, the
    // notes, the SQL history) lives in localStorage on the same origin, so script
    // running here can read all of it.
    const { friendly, detail, raw } = describeColumnType(column.type);
    const typeEl = document.getElementById('book-detail-type');
    typeEl.textContent = `${friendly}${detail ? ' · ' + detail : ''} `;
    const rawEl = document.createElement('span');
    rawEl.className = 'type-raw';
    rawEl.textContent = `(${raw})`;
    typeEl.appendChild(rawEl);

    const badgesEl = document.getElementById('book-detail-badges');
    badgesEl.innerHTML = '';
    badgesEl.appendChild(buildColumnBadges(column));

    const defaultRow = document.getElementById('book-detail-default-row');
    if (column.default !== undefined && column.default !== null) {
        defaultRow.style.display = 'flex';
        document.getElementById('book-detail-default').innerText = column.default;
    } else {
        defaultRow.style.display = 'none';
    }

    const relEl = document.getElementById('book-detail-relation');
    if (relation) {
        relEl.style.display = 'flex';
        relEl.innerHTML = '';
        const relIcon = document.createElement('img');
        relIcon.className = 'svg-icon';
        relIcon.src = '/objects/icons_svg/link-svgrepo-com.svg';
        relIcon.alt = '';
        relEl.appendChild(relIcon);
        relEl.appendChild(document.createTextNode(`Links to "${relation.target_table}" through this column`));
        const highlightBtn = document.createElement('button');
        highlightBtn.type = 'button';
        highlightBtn.className = 'relation-highlight-btn';
        highlightBtn.title = `Highlight the "${relation.target_table}" shelf`;
        const targetIcon = document.createElement('img');
        targetIcon.src = '/objects/icons_svg/target-svgrepo-com.svg';
        targetIcon.alt = '';
        highlightBtn.appendChild(targetIcon);
        highlightBtn.appendChild(document.createTextNode('Highlight'));
        highlightBtn.addEventListener('click', () => highlightShelf(relation.target_table));
        relEl.appendChild(highlightBtn);
    } else {
        relEl.style.display = 'none';
    }

    renderBookDetailExamples(table, column.name);

    document.getElementById('book-detail-overlay').style.display = 'block';
    document.getElementById('book-hint').style.display = 'flex';
}

// Shelf highlight: triggered from a table's relation list. Rather than
// overriding the shelf's own materials (which washed the whole thing out to
// white, hiding the wood/book detail), this adds a separate glowing ring +
// soft beam next to it, leaving the shelf itself untouched. Only one shelf is
// highlighted at a time; the pulse animation is driven from the animate loop.
let activeShelfHighlight = null; // { marker, ring }
let shelfHighlightTimer = null;

function clearShelfHighlight() {
    clearTimeout(shelfHighlightTimer);
    if (!activeShelfHighlight) return;
    const { marker } = activeShelfHighlight;
    if (marker.parent) marker.parent.remove(marker);
    activeShelfHighlight = null;
}

function highlightShelf(tableName) {
    clearShelfHighlight();
    const entry = tableObjects[tableName];
    if (!entry) return;
    const group = entry.group;
    const height = entry.height || 3;

    const marker = new THREE.Group();

    const ringMat = new THREE.MeshStandardMaterial({
        color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.0,
        transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.5, 40), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    marker.add(ring);

    const beamMat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false
    });
    const beamHeight = height + 1.5;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, beamHeight, 24, 1, true), beamMat);
    beam.position.y = beamHeight / 2;
    marker.add(beam);

    // A gentle fill light — enough to make the shelf read as "lit up" without
    // washing out its own materials the way a full-emissive swap would.
    const light = new THREE.PointLight(0xffffff, legacyToCandela(1.6, 10, 2.0), 10, 2);
    light.position.set(0, height * 0.5, 1.5);
    marker.add(light);

    group.add(marker);
    activeShelfHighlight = { marker, ring };
    shelfHighlightTimer = setTimeout(clearShelfHighlight, 6000);
}

// Slow pulse on the highlight ring's opacity/scale — called every frame from
// animate() while a shelf is highlighted.
function updateShelfHighlightPulse(elapsedTime) {
    if (!activeShelfHighlight) return;
    const { ring } = activeShelfHighlight;
    const pulse = 0.5 + 0.5 * Math.sin(elapsedTime * 3);
    ring.material.opacity = 0.55 + pulse * 0.35;
    ring.scale.setScalar(1 + pulse * 0.06);
}

// The info panel can be opened two ways: walking up to a shelf (enterShelfView
// puts us in viewMode 'shelf'/'book', so closing needs the full camera-return +
// pointer-lock dance that exitShelfView does) or clicking a table box on the
// schema map (showTableDetails() is called directly, viewMode never leaves
// 'walking', so exitShelfView's mode guard would just no-op and the panel would
// never close). Route to the right one based on current viewMode.
function closeInfoPanel() {
    if (viewMode === 'shelf' || viewMode === 'book') {
        exitShelfView();
    } else {
        document.getElementById('info-panel').style.display = 'none';
    }
}

const closeInfoPanelBtn = document.getElementById('close-info-panel');
if (closeInfoPanelBtn) closeInfoPanelBtn.addEventListener('click', closeInfoPanel);

const backToLibraryBtn = document.getElementById('back-to-library-btn');
if (backToLibraryBtn) backToLibraryBtn.addEventListener('click', exitShelfView);

const closeBookHintBtn = document.getElementById('close-book-hint-btn');
if (closeBookHintBtn) closeBookHintBtn.addEventListener('click', () => closeBook());

const infoPanelToggle = document.getElementById('info-panel-toggle');
if (infoPanelToggle) {
    const infoPanelToggleIcon = infoPanelToggle.querySelector('img');
    infoPanelToggle.addEventListener('click', () => {
        const collapsed = document.getElementById('info-panel').classList.toggle('collapsed');
        if (infoPanelToggleIcon) {
            infoPanelToggleIcon.src = collapsed
                ? '/objects/kenney_ui-pack/PNG/Grey/Default/arrow_basic_w.png'
                : '/objects/kenney_ui-pack/PNG/Grey/Default/arrow_basic_e.png';
        }
        infoPanelToggle.title = collapsed ? 'Expand table info' : 'Minimize table info';
    });
}

document.querySelectorAll('.panel-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.panelTab;
        document.querySelectorAll('.panel-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.panel-tab-content').forEach(el => el.classList.toggle('active', el.id === `panel-tab-${tab}`));
        if (tab === 'data' && currentSelectedTable) renderPanelDataTab(currentSelectedTable.name);
    });
});

// Draggable book attribute overlay
function makeDraggable(el, handle) {
    let dragging = false;
    let startX = 0, startY = 0, startLeft = 0, startTop = 0;

    handle.addEventListener('mousedown', (e) => {
        dragging = true;
        const rect = el.getBoundingClientRect();
        el.style.left = rect.left + 'px';
        el.style.top = rect.top + 'px';
        el.style.transform = 'none';
        startX = e.clientX;
        startY = e.clientY;
        startLeft = rect.left;
        startTop = rect.top;
        el.classList.add('dragging');
        e.preventDefault();
    });

    window.addEventListener('mousemove', (e) => {
        if (!dragging) return;
        const newLeft = Math.max(0, Math.min(window.innerWidth - el.offsetWidth, startLeft + (e.clientX - startX)));
        const newTop = Math.max(0, Math.min(window.innerHeight - el.offsetHeight, startTop + (e.clientY - startY)));
        el.style.left = newLeft + 'px';
        el.style.top = newTop + 'px';
    });

    window.addEventListener('mouseup', () => {
        if (dragging) {
            dragging = false;
            el.classList.remove('dragging');
        }
    });
}

const bookDetailOverlay = document.getElementById('book-detail-overlay');
const bookDetailDragHandle = document.getElementById('book-detail-drag-handle');
if (bookDetailOverlay && bookDetailDragHandle) makeDraggable(bookDetailOverlay, bookDetailDragHandle);
