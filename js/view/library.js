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

function createBookPageTexture(tableName, column, relation) {
    const canvas = document.createElement('canvas');
    canvas.width = 768;
    canvas.height = 384;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#efe3c8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 700; i++) {
        ctx.fillStyle = `rgba(120, 100, 70, ${Math.random() * 0.08})`;
        ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1.5, 1.5);
    }

    const spineGrad = ctx.createLinearGradient(canvas.width / 2 - 25, 0, canvas.width / 2 + 25, 0);
    spineGrad.addColorStop(0, 'rgba(0,0,0,0)');
    spineGrad.addColorStop(0.5, 'rgba(0,0,0,0.28)');
    spineGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = spineGrad;
    ctx.fillRect(canvas.width / 2 - 25, 0, 50, canvas.height);

    // Left page: table / "member of" context
    ctx.strokeStyle = 'rgba(120, 90, 40, 0.4)';
    ctx.lineWidth = 2;
    ctx.strokeRect(30, 30, canvas.width / 2 - 70, canvas.height - 60);

    ctx.fillStyle = '#8a6a30';
    ctx.font = 'italic 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('MEMBER OF', canvas.width / 4, 70);

    ctx.fillStyle = '#3a2c14';
    ctx.font = 'bold 42px Georgia, serif';
    wrapText(ctx, tableName.toUpperCase(), canvas.width / 4, canvas.height / 2, canvas.width / 2 - 110, 48);

    // Right page: column / member details
    const rx = 60 + canvas.width / 2;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#2a1c0c';
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(column.name, rx, 80, canvas.width / 2 - 100);

    const facts = [
        `Type: ${column.type}`,
        `Nullable: ${column.is_nullable === false ? 'No' : 'Yes'}`,
        `Primary Key: ${column.is_pk ? 'Yes' : 'No'}`
    ];
    if (column.is_unique) facts.push('Unique: Yes');
    if (column.is_auto_increment) facts.push('Auto Increment: Yes');
    if (column.default !== undefined && column.default !== null) facts.push(`Default: ${column.default}`);

    ctx.font = '22px Georgia, serif';
    ctx.fillStyle = '#4a3a20';
    let factY = 130;
    facts.forEach(line => {
        ctx.fillText(line, rx, factY);
        factY += 32;
    });

    if (relation) {
        ctx.fillStyle = '#0072ff';
        ctx.fillText(`References: ${relation.target_table}`, rx, factY);
    }

    ctx.strokeStyle = 'rgba(212, 175, 55, 0.6)';
    ctx.lineWidth = 2;
    ctx.strokeRect(canvas.width / 2 + 20, 30, canvas.width / 2 - 50, canvas.height - 60);

    return colorCanvasTexture(canvas);
}

// Facing: +Z (spine outwards towards viewer), +X/-X (side covers), -Z (paper pages edge)
function createRealisticBookMesh(width, height, depth, coverColorHex) {
    const cover = createBookCoverTexture(coverColorHex);
    const spine = createBookSpineTexture(coverColorHex);

    const coverMat = new THREE.MeshStandardMaterial({ map: cover.map, normalMap: cover.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.45, metalness: 0.1 });
    const spineMat = new THREE.MeshStandardMaterial({ map: spine.map, normalMap: spine.normalMap, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.4, metalness: 0.15 });
    const pagesMat = new THREE.MeshStandardMaterial({ map: pagesTexture, roughness: 0.85 });

    // Box face order: [+X right cover, -X left cover, +Y top pages, -Y bottom pages, +Z spine, -Z back pages]
    const materials = [coverMat, coverMat, pagesMat, pagesMat, spineMat, pagesMat];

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

        // Each book represents one "member" (column) of the table — build the
        // page spread that appears when the book is opened.
        const relation = (tableData.relations || []).find(r => r.foreign_key === col.name);
        const pageTexture = createBookPageTexture(tableData.name, col, relation);
        const openGeo = new THREE.PlaneGeometry(OPEN_BOOK_WIDTH, OPEN_BOOK_HEIGHT);
        const openMat = new THREE.MeshStandardMaterial({
            map: pageTexture,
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

    const shelfLight = new THREE.PointLight(0xffaa44, 1.6 * PUNCTUAL_INTENSITY_SCALE, 14, 2);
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

    const radius = Math.max(14, count * 5.5);

    tables.forEach((table, index) => {
        const angle = (index / count) * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;

        const shelfObj = createBookshelf(table);
        shelfObj.group.position.set(x, 0, z);
        shelfObj.group.lookAt(0, 0, 0);
        obstacles.push({ x, z, radius: 2.8 });

        scene.add(shelfObj.group);
        tableObjects[table.name] = {
            group: shelfObj.group,
            data: table,
            books: shelfObj.books,
            topPosition: new THREE.Vector3(x, shelfObj.height + 0.5, z)
        };
    });
}
