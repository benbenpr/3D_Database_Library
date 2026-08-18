// Bookshelf assembly: shelf label texture, the open-book "page" texture, the
// bookshelf mesh itself, and building the whole library from parsed schema data.

const OPEN_BOOK_WIDTH = 2.3;
const OPEN_BOOK_HEIGHT = 1.3;

function createTextTexture(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1e140a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 8;
    ctx.strokeRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#00d2ff';
    ctx.font = 'Bold 42px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.toUpperCase(), canvas.width / 2, canvas.height / 2);

    return colorCanvasTexture(canvas);
}

function wrapText(ctx, text, centerX, centerY, maxWidth, lineHeight) {
    const words = text.split(' ');
    const lines = [];
    let line = '';
    for (const word of words) {
        const test = line ? `${line} ${word}` : word;
        if (ctx.measureText(test).width > maxWidth && line) {
            lines.push(line);
            line = word;
        } else {
            line = test;
        }
    }
    if (line) lines.push(line);

    const startY = centerY - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((l, i) => ctx.fillText(l, centerX, startY + i * lineHeight));
}

// Truncates to fit a measured width, ending in an ellipsis. Canvas fillText's
// own maxWidth argument condenses the glyphs instead of cutting, which turned
// long column names into squashed, unreadable text rather than clipping cleanly.
function fitText(ctx, text, maxWidth) {
    if (ctx.measureText(text).width <= maxWidth) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(cut + '…').width > maxWidth) {
        cut = cut.slice(0, -1);
    }
    return cut + '…';
}

// Colours the illuminated initial by the column's role, so a glance at an open
// book tells you what kind of thing it is before you read a word of it.
function columnAccent(column) {
    if (column.is_pk) return { ink: '#8a6a12', wash: 'rgba(212, 175, 55, 0.16)' };
    const type = (column.type || '').toUpperCase();
    if (type.includes('INT') || type.includes('DEC') || type.includes('NUM') || type.includes('FLOAT')) {
        return { ink: '#2f5d3a', wash: 'rgba(70, 130, 90, 0.14)' };
    }
    if (type.includes('CHAR') || type.includes('TEXT')) {
        return { ink: '#8c2f22', wash: 'rgba(160, 70, 50, 0.13)' };
    }
    return { ink: '#2b4a6b', wash: 'rgba(60, 100, 150, 0.14)' };
}

// The open book's two-page spread.
//
// Rendered at 2x the old resolution because this fills most of the screen when a
// book is open, and the previous 768x384 left the body text visibly soft. It is
// only ever built for a book you actually open (see ensureBookPageTexture), so
// the extra cost is paid once per read rather than once per column at load.
function createBookPageTexture(tableName, column, relation) {
    const W = 1536, H = 768;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    const accent = columnAccent(column);

    const midX = W / 2;
    const pageInset = 54;

    // --- Paper -----------------------------------------------------------
    ctx.fillStyle = '#f0e6cd';
    ctx.fillRect(0, 0, W, H);

    // Paper yellows where it meets air, so age the outer edges, not the gutter.
    let grad = ctx.createLinearGradient(0, 0, 260, 0);
    grad.addColorStop(0, 'rgba(176, 148, 96, 0.34)');
    grad.addColorStop(1, 'rgba(176, 148, 96, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 260, H);

    grad = ctx.createLinearGradient(W, 0, W - 260, 0);
    grad.addColorStop(0, 'rgba(176, 148, 96, 0.34)');
    grad.addColorStop(1, 'rgba(176, 148, 96, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(W - 260, 0, 260, H);

    grad = ctx.createLinearGradient(0, 0, 0, 150);
    grad.addColorStop(0, 'rgba(176, 148, 96, 0.28)');
    grad.addColorStop(1, 'rgba(176, 148, 96, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, 150);

    grad = ctx.createLinearGradient(0, H, 0, H - 150);
    grad.addColorStop(0, 'rgba(176, 148, 96, 0.28)');
    grad.addColorStop(1, 'rgba(176, 148, 96, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, H - 150, W, 150);

    // Foxing: the small rust-coloured blooms old paper develops.
    for (let i = 0; i < 34; i++) {
        const fx = Math.random() * W, fy = Math.random() * H;
        const fr = 6 + Math.random() * 26;
        const spot = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
        spot.addColorStop(0, 'rgba(150, 110, 60, ' + (0.05 + Math.random() * 0.07) + ')');
        spot.addColorStop(1, 'rgba(150, 110, 60, 0)');
        ctx.fillStyle = spot;
        ctx.fillRect(fx - fr, fy - fr, fr * 2, fr * 2);
    }

    // Fibre grain.
    for (let i = 0; i < 2600; i++) {
        ctx.fillStyle = 'rgba(120, 100, 70, ' + (Math.random() * 0.05) + ')';
        ctx.fillRect(Math.random() * W, Math.random() * H, 1.6, 1.2);
    }

    // --- Gutter ----------------------------------------------------------
    const gutter = ctx.createLinearGradient(midX - 62, 0, midX + 62, 0);
    gutter.addColorStop(0.00, 'rgba(90, 70, 40, 0)');
    gutter.addColorStop(0.34, 'rgba(90, 70, 40, 0.16)');
    gutter.addColorStop(0.50, 'rgba(62, 46, 24, 0.42)');
    gutter.addColorStop(0.66, 'rgba(90, 70, 40, 0.16)');
    gutter.addColorStop(1.00, 'rgba(90, 70, 40, 0)');
    ctx.fillStyle = gutter;
    ctx.fillRect(midX - 62, 0, 124, H);

    // --- LEFT PAGE: the volume's plate ------------------------------------
    ctx.save();
    ctx.textAlign = 'center';
    const lcx = midX / 2;

    ctx.strokeStyle = 'rgba(138, 106, 48, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(pageInset, pageInset, midX - pageInset * 1.6, H - pageInset * 2);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(pageInset + 9, pageInset + 9, midX - pageInset * 1.6 - 18, H - pageInset * 2 - 18);

    ctx.fillStyle = '#8a6a30';
    ctx.font = 'italic 30px Georgia, serif';
    ctx.fillText('from the shelf of', lcx, 168);

    ctx.fillStyle = '#33260f';
    ctx.font = 'bold 74px Georgia, serif';
    wrapText(ctx, tableName.toUpperCase(), lcx, H / 2 - 26, midX - pageInset * 2.4, 82);

    // Ornamental rule and fleuron under the table name.
    ctx.strokeStyle = 'rgba(138, 106, 48, 0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(lcx - 116, H / 2 + 74);
    ctx.lineTo(lcx + 116, H / 2 + 74);
    ctx.stroke();
    ctx.fillStyle = '#8a6a30';
    ctx.font = '26px Georgia, serif';
    ctx.fillText('❦', lcx, H / 2 + 112);

    ctx.fillStyle = '#6b5836';
    ctx.font = 'italic 25px Georgia, serif';
    ctx.fillText('one volume of this collection', lcx, H - 132);
    ctx.restore();

    // --- RIGHT PAGE: the column itself ------------------------------------
    ctx.save();
    const rx = midX + pageInset + 26;
    const rRight = W - pageInset - 20;
    const rWidth = rRight - rx;

    // Illuminated initial, tinted by the column's role.
    const initial = (column.name || '?').charAt(0).toUpperCase();
    ctx.fillStyle = accent.wash;
    ctx.fillRect(rx, 96, 92, 92);
    ctx.strokeStyle = accent.ink;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(rx, 96, 92, 92);
    ctx.fillStyle = accent.ink;
    ctx.font = 'bold 68px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, rx + 46, 144);

    // Column name — truncated, never condensed.
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#241a0c';
    ctx.font = 'bold 52px Georgia, serif';
    ctx.fillText(fitText(ctx, column.name, rWidth - 112), rx + 112, 158);

    ctx.fillStyle = '#8a6a30';
    ctx.font = 'italic 26px Georgia, serif';
    ctx.fillText(column.type || 'unknown type', rx + 112, 194);

    ctx.strokeStyle = 'rgba(138, 106, 48, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(rx, 232);
    ctx.lineTo(rRight, 232);
    ctx.stroke();

    // Properties, set as a ruled ledger with leader dots rather than a bare list.
    const facts = [
        ['Nullable', column.is_nullable === false ? 'No' : 'Yes'],
        ['Primary key', column.is_pk ? 'Yes' : 'No']
    ];
    if (column.is_unique) facts.push(['Unique', 'Yes']);
    if (column.is_auto_increment) facts.push(['Auto increment', 'Yes']);
    if (column.default !== undefined && column.default !== null) {
        facts.push(['Default', String(column.default)]);
    }

    let y = 288;
    facts.forEach(function (entry) {
        const term = entry[0];
        const value = entry[1];

        ctx.fillStyle = '#6b5836';
        ctx.font = '27px Georgia, serif';
        ctx.fillText(term, rx, y);
        const termWidth = ctx.measureText(term).width;

        ctx.fillStyle = '#2a1c0c';
        ctx.font = 'bold 27px Georgia, serif';
        const shown = fitText(ctx, value, rWidth * 0.5);
        const valueWidth = ctx.measureText(shown).width;
        ctx.fillText(shown, rRight - valueWidth, y);

        ctx.strokeStyle = 'rgba(138, 106, 48, 0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        ctx.moveTo(rx + termWidth + 16, y - 8);
        ctx.lineTo(rRight - valueWidth - 16, y - 8);
        ctx.stroke();
        ctx.setLineDash([]);

        y += 50;
    });

    // Relation, set apart as a marginal annotation with a rule down its edge.
    if (relation) {
        y += 14;
        ctx.fillStyle = 'rgba(60, 100, 150, 0.10)';
        ctx.fillRect(rx - 14, y - 34, rWidth + 28, 66);
        ctx.strokeStyle = '#2b4a6b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(rx - 14, y - 34);
        ctx.lineTo(rx - 14, y + 32);
        ctx.stroke();

        ctx.fillStyle = '#2b4a6b';
        ctx.font = 'italic 24px Georgia, serif';
        ctx.fillText('refers to the volume', rx + 6, y - 6);
        ctx.font = 'bold 30px Georgia, serif';
        ctx.fillText(fitText(ctx, relation.target_table, rWidth - 20), rx + 6, y + 24);
    }

    // Folio line, the way a real book names its running head.
    ctx.textAlign = 'center';
    ctx.fillStyle = '#8a6a30';
    ctx.font = 'italic 23px Georgia, serif';
    ctx.fillText(tableName.toLowerCase() + ' · ' + column.name.toLowerCase(), midX + midX / 2, H - 76);
    ctx.restore();

    return colorCanvasTexture(canvas);
}

// Builds the page spread the first time a given book is actually opened.
//
// These used to be generated eagerly for every column at library-build time — a
// full canvas draw per book, which is what made build3DLibrary take well over a
// second even for a two-table schema, and allocated a large texture per column
// that most sessions never look at. Deferring it moves the cost to the moment a
// book is opened, where a single draw is imperceptible.
function ensureBookPageTexture(bookMesh) {
    const data = bookMesh.userData;
    if (!data || data.pageTextureReady) return;

    const material = data.openMesh.material;
    material.map = createBookPageTexture(data.table, data.column, data.relation);
    material.needsUpdate = true;
    data.pageTextureReady = true;
}

// Facing: +Z (spine outwards towards viewer), +X/-X (side covers), -Z (paper pages edge)
// Materials are pooled alongside the textures they carry. Nothing mutates a
// book's material per instance, so books sharing a colour bucket can share the
// material objects outright — which also keeps the paper material a singleton
// instead of one identical copy per book.
const bookMaterialCache = new Map();
let sharedPagesMaterial = null;

function getBookMaterials(coverColorHex) {
    const surface = getBookSurface(coverColorHex);
    if (!sharedPagesMaterial) {
        sharedPagesMaterial = new THREE.MeshStandardMaterial({ map: pagesTexture, roughness: 0.85 });
    }

    let entry = bookMaterialCache.get(surface.cover.map.uuid);
    if (!entry) {
        entry = {
            cover: new THREE.MeshStandardMaterial({
                map: surface.cover.map, normalMap: surface.cover.normalMap,
                normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.45, metalness: 0.1
            }),
            spine: new THREE.MeshStandardMaterial({
                map: surface.spine.map, normalMap: surface.spine.normalMap,
                normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.4, metalness: 0.15
            })
        };
        bookMaterialCache.set(surface.cover.map.uuid, entry);
    }
    return entry;
}

function createRealisticBookMesh(width, height, depth, coverColorHex) {
    const mats = getBookMaterials(coverColorHex);

    // Box face order: [+X right cover, -X left cover, +Y top pages, -Y bottom pages, +Z spine, -Z back pages]
    const materials = [mats.cover, mats.cover, sharedPagesMaterial, sharedPagesMaterial, mats.spine, sharedPagesMaterial];

    const bookGeo = new THREE.BoxGeometry(width, height, depth);
    const bookMesh = new THREE.Mesh(bookGeo, materials);
    bookMesh.castShadow = true;
    bookMesh.receiveShadow = true;
    return bookMesh;
}

function createBookshelf(tableData) {
    const group = new THREE.Group();
    const columnsCount = tableData.columns.length;

    const width = 4.5;
    const depth = 2.0;
    const shelfHeight = 1.2;
    // Enough vertical shelf tiers to fit every column, at up to 8 books per shelf
    const maxBooksPerShelf = 8;
    const totalShelves = Math.ceil(columnsCount / maxBooksPerShelf) + 1;
    const height = totalShelves * shelfHeight + 0.8;

    const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture, normalMap: woodNormalMap, normalScale: WOOD_NORMAL_SCALE, roughness: 0.6 });
    const darkWoodMat = new THREE.MeshStandardMaterial({ color: 0x1b0e07, roughness: 0.8 });

    const sideGeo = new THREE.BoxGeometry(0.2, height, depth);
    const leftSide = new THREE.Mesh(sideGeo, woodMat);
    leftSide.position.set(-width / 2, height / 2, 0);
    leftSide.castShadow = true;
    group.add(leftSide);

    const rightSide = new THREE.Mesh(sideGeo, woodMat);
    rightSide.position.set(width / 2, height / 2, 0);
    rightSide.castShadow = true;
    group.add(rightSide);

    const backGeo = new THREE.BoxGeometry(width, height, 0.1);
    const backPanel = new THREE.Mesh(backGeo, darkWoodMat);
    backPanel.position.set(0, height / 2, -depth / 2 + 0.05);
    group.add(backPanel);

    for (let i = 0; i <= totalShelves; i++) {
        const shelfGeo = new THREE.BoxGeometry(width, 0.15, depth);
        const shelf = new THREE.Mesh(shelfGeo, woodMat);
        shelf.position.set(0, i * shelfHeight + 0.4, 0);
        shelf.castShadow = true;
        group.add(shelf);
    }

    const shelfBooks = [];

    tableData.columns.forEach((col, idx) => {
        const shelfIndex = Math.floor(idx / maxBooksPerShelf);
        const colInShelf = idx % maxBooksPerShelf;

        const bookThickness = 0.18 + Math.random() * 0.04;
        const bookHeight = 0.7 + Math.random() * 0.15;
        const bookDepth = 0.55 + Math.random() * 0.1;

        let bookColorHex = '#3498db';
        if (col.is_pk) bookColorHex = '#f1c40f';
        else if (col.type.includes('INT')) bookColorHex = '#2ecc71';
        else if (col.type.includes('VARCHAR') || col.type.includes('TEXT')) bookColorHex = '#e74c3c';
        bookColorHex = jitterColor(bookColorHex);

        const book = createRealisticBookMesh(bookThickness, bookHeight, bookDepth, bookColorHex);

        // Tighter horizontal spacing (0.38 interval) to keep books close together
        const xPos = -width / 2 + 0.5 + colInShelf * 0.38;
        const yPos = shelfIndex * shelfHeight + 0.4 + bookHeight / 2 + 0.08;
        const zPos = 0.2;

        book.position.set(xPos, yPos, zPos);
        group.add(book);

        // Each book represents one "member" (column) of the table. The page
        // spread it opens to is NOT drawn here — ensureBookPageTexture builds it
        // on first open, so a large schema does not pay for hundreds of canvases
        // and textures describing pages nobody has looked at yet.
        const relation = (tableData.relations || []).find(r => r.foreign_key === col.name);
        const openGeo = new THREE.PlaneGeometry(OPEN_BOOK_WIDTH, OPEN_BOOK_HEIGHT);
        const openMat = new THREE.MeshStandardMaterial({
            color: 0xf0e6cd,
            roughness: 0.85,
            side: THREE.DoubleSide,
            transparent: true
        });
        const openMesh = new THREE.Mesh(openGeo, openMat);
        openMesh.visible = false;
        openMesh.position.copy(book.position);
        group.add(openMesh);

        book.userData = {
            isBook: true,
            table: tableData.name,
            column: col,
            relation: relation || null,
            openMesh: openMesh,
            homeLocalPos: book.position.clone()
        };

        shelfBooks.push(book);
    });

    const labelGeo = new THREE.BoxGeometry(3.5, 0.9, 0.1);
    const labelMat = new THREE.MeshStandardMaterial({ map: createTextTexture(tableData.name) });
    const labelMesh = new THREE.Mesh(labelGeo, labelMat);
    labelMesh.position.set(0, height + 0.6, 0);
    group.add(labelMesh);

    const shelfLight = new THREE.PointLight(0xffaa44, legacyToCandela(1.6, 14, 2.5), 14, 2);
    shelfLight.position.set(0, height + 1.2, 1.5);
    group.add(shelfLight);

    addContactShadow(group, 0, 0, width * 0.65);

    const hitGeo = new THREE.BoxGeometry(width + 0.5, height + 1, depth + 0.5);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const hitMesh = new THREE.Mesh(hitGeo, hitMat);
    hitMesh.position.set(0, height / 2, 0);
    hitMesh.userData = tableData;
    group.add(hitMesh);
    interactiveMeshes.push(hitMesh);

    return { group, height, books: shelfBooks };
}

function build3DLibrary(schemaData) {
    Object.values(tableObjects).forEach(obj => scene.remove(obj.group));
    interactiveMeshes.length = 0;
    dbQuizHistory = [];
    dbQuizPending = false;

    const tables = schemaData.tables;
    const count = tables.length;

    incomingRelationsIndex = {};
    tables.forEach(table => {
        (table.relations || []).forEach(rel => {
            if (!incomingRelationsIndex[rel.target_table]) incomingRelationsIndex[rel.target_table] = [];
            incomingRelationsIndex[rel.target_table].push({ from_table: table.name, foreign_key: rel.foreign_key });
        });
    });

    buildLibraryEnvironment(count);

    // Positions come from shelfSlots, which buildLibraryEnvironment (called just
    // above) fills from the bay layout. This used to re-derive a ring here with
    // its own copy of the radius formula, which had to be kept in step by hand
    // with two other copies elsewhere in the codebase.
    tables.forEach((table, index) => {
        const slot = shelfSlots[index];
        if (!slot) return;
        const { x, z, side } = slot;

        const shelfObj = createBookshelf(table);
        shelfObj.group.position.set(x, 0, z);
        // Face across the aisle. Aiming at the centre line at this shelf's own z
        // squares it to the wall behind it, rather than fanning it toward a
        // single point the way the old ring did.
        shelfObj.group.lookAt(0, 0, z);

        // Shelves are axis-aligned now, so a box collider fits far better than the
        // circle did: the shelf is 4.5 wide along z and 2.0 deep along x.
        obstacles.push({ x: x + side * 0.4, z, halfW: 1.6, halfD: 2.7 });

        scene.add(shelfObj.group);
        tableObjects[table.name] = {
            group: shelfObj.group,
            data: table,
            books: shelfObj.books,
            topPosition: new THREE.Vector3(x, shelfObj.height + 0.5, z)
        };
    });
}
