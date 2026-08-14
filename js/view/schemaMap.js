// Top-down ER diagram (computer GUI's Schema Map tab) and its PNG export.

function edgePoint(center, halfW, halfH, dirX, dirY) {
    const scaleX = dirX !== 0 ? halfW / Math.abs(dirX) : Infinity;
    const scaleY = dirY !== 0 ? halfH / Math.abs(dirY) : Infinity;
    const scale = Math.min(scaleX, scaleY);
    return { x: center.x + dirX * scale, y: center.y + dirY * scale };
}

// Click-and-drag panning for the schema map canvas (in addition to its native
// scrollbars) — bound once per canvas element since renderSchemaMap() only
// clears/rebuilds the SVG inside it, not the div itself.
function bindSchemaMapPanning(canvas) {
    if (canvas.dataset.panBound) return;
    canvas.dataset.panBound = 'true';

    let dragging = false;
    let startX = 0, startY = 0, startScrollLeft = 0, startScrollTop = 0;

    canvas.addEventListener('mousedown', (event) => {
        // Let clicks on a table box (the <g> handlers) through untouched.
        if (event.target.closest('g')) return;
        dragging = true;
        canvas.classList.add('panning');
        startX = event.clientX;
        startY = event.clientY;
        startScrollLeft = canvas.scrollLeft;
        startScrollTop = canvas.scrollTop;
        event.preventDefault();
    });

    window.addEventListener('mousemove', (event) => {
        if (!dragging) return;
        canvas.scrollLeft = startScrollLeft - (event.clientX - startX);
        canvas.scrollTop = startScrollTop - (event.clientY - startY);
    });

    window.addEventListener('mouseup', () => {
        if (!dragging) return;
        dragging = false;
        canvas.classList.remove('panning');
    });
}

function renderSchemaMap() {
    const canvas = document.getElementById('schema-map-canvas');
    bindSchemaMapPanning(canvas);
    canvas.innerHTML = '';

    const tableNames = Object.keys(tableObjects);
    if (tableNames.length === 0) return;

    const boxW = 200, boxH = 150, gapX = 260, gapY = 220, padding = 40;
    const cols = Math.max(1, Math.ceil(Math.sqrt(tableNames.length)));
    const rows = Math.ceil(tableNames.length / cols);

    const positions = {};
    tableNames.forEach((name, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        positions[name] = { x: padding + col * gapX, y: padding + row * gapY };
    });

    const canvasW = padding * 2 + boxW + (cols - 1) * gapX;
    const canvasH = padding * 2 + boxH + (rows - 1) * gapY;

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('width', canvasW);
    svg.setAttribute('height', canvasH);
    svg.style.position = 'absolute';
    svg.style.left = '0';
    svg.style.top = '0';
    svg.style.pointerEvents = 'none';

    const defs = document.createElementNS(svgNS, 'defs');
    const marker = document.createElementNS(svgNS, 'marker');
    marker.setAttribute('id', 'schema-map-arrow');
    marker.setAttribute('viewBox', '0 0 10 10');
    marker.setAttribute('refX', '8');
    marker.setAttribute('refY', '5');
    marker.setAttribute('markerWidth', '6');
    marker.setAttribute('markerHeight', '6');
    marker.setAttribute('orient', 'auto-start-reverse');
    const arrowPath = document.createElementNS(svgNS, 'path');
    arrowPath.setAttribute('d', 'M0,0 L10,5 L0,10 Z');
    arrowPath.setAttribute('fill', '#00d2ff');
    marker.appendChild(arrowPath);
    defs.appendChild(marker);
    svg.appendChild(defs);

    tableNames.forEach(name => {
        const tableData = tableObjects[name].data;
        (tableData.relations || []).forEach(rel => {
            if (!positions[rel.target_table]) return;
            const a = positions[name], b = positions[rel.target_table];
            const cA = { x: a.x + boxW / 2, y: a.y + boxH / 2 };
            const cB = { x: b.x + boxW / 2, y: b.y + boxH / 2 };
            let dx = cB.x - cA.x, dy = cB.y - cA.y;
            const len = Math.hypot(dx, dy) || 1;
            dx /= len; dy /= len;
            const p1 = edgePoint(cA, boxW / 2, boxH / 2, dx, dy);
            const p2 = edgePoint(cB, boxW / 2, boxH / 2, -dx, -dy);

            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('x1', p1.x);
            line.setAttribute('y1', p1.y);
            line.setAttribute('x2', p2.x);
            line.setAttribute('y2', p2.y);
            line.setAttribute('stroke', '#00d2ff');
            line.setAttribute('stroke-width', '2');
            line.setAttribute('stroke-opacity', '0.7');
            line.setAttribute('marker-end', 'url(#schema-map-arrow)');
            svg.appendChild(line);
        });
    });

    // Boxes are drawn as plain SVG (rect/text) rather than HTML divs so the same
    // markup shown on screen can be serialized straight into a downloadable PNG.
    function svgText(x, y, content, attrs = {}) {
        const t = document.createElementNS(svgNS, 'text');
        t.setAttribute('x', x);
        t.setAttribute('y', y);
        t.setAttribute('font-family', 'Segoe UI, Arial, sans-serif');
        Object.entries(attrs).forEach(([k, v]) => t.setAttribute(k, v));
        t.textContent = content;
        return t;
    }

    // Small downloaded pictogram (key/link) dropped in front of a PK/FK column
    // row. Uses a root-relative href (rather than emoji text) so it also
    // survives the schema map's serialize-to-PNG download.
    function svgIcon(href, x, y, size) {
        const img = document.createElementNS(svgNS, 'image');
        img.setAttribute('href', href);
        img.setAttribute('x', x);
        img.setAttribute('y', y);
        img.setAttribute('width', size);
        img.setAttribute('height', size);
        img.setAttribute('style', 'filter: invert(1)');
        return img;
    }

    tableNames.forEach(name => {
        const tableData = tableObjects[name].data;
        const pos = positions[name];
        const fkColumns = new Set((tableData.relations || []).map(r => r.foreign_key));

        const g = document.createElementNS(svgNS, 'g');
        g.style.cursor = 'pointer';
        // The svg itself has pointer-events:none so empty space falls through to the
        // pannable div beneath, but that's an inherited property — without this override
        // a table box couldn't be clicked either.
        g.style.pointerEvents = 'auto';

        const rect = document.createElementNS(svgNS, 'rect');
        rect.setAttribute('x', pos.x);
        rect.setAttribute('y', pos.y);
        rect.setAttribute('width', boxW);
        rect.setAttribute('height', boxH);
        rect.setAttribute('rx', 8);
        rect.setAttribute('fill', '#14100a');
        rect.setAttribute('fill-opacity', '0.95');
        rect.setAttribute('stroke', 'rgba(212,175,55,0.6)');
        rect.setAttribute('stroke-width', '1.5');
        g.appendChild(rect);

        g.appendChild(svgText(pos.x + 12, pos.y + 22, name, { fill: '#d4af37', 'font-size': 14, 'font-weight': 'bold' }));

        const divider = document.createElementNS(svgNS, 'line');
        divider.setAttribute('x1', pos.x + 10);
        divider.setAttribute('y1', pos.y + 30);
        divider.setAttribute('x2', pos.x + boxW - 10);
        divider.setAttribute('y2', pos.y + 30);
        divider.setAttribute('stroke', 'rgba(255,255,255,0.15)');
        g.appendChild(divider);

        const shownCols = tableData.columns.slice(0, 6);
        shownCols.forEach((col, i) => {
            const rowY = pos.y + 48 + i * 16;
            let textX = pos.x + 12;
            if (col.is_pk) {
                g.appendChild(svgIcon('/objects/icons_svg/key-password-svgrepo-com.svg', textX, rowY - 9, 10));
                textX += 14;
            } else if (fkColumns.has(col.name)) {
                g.appendChild(svgIcon('/objects/icons_svg/link-svgrepo-com.svg', textX, rowY - 9, 10));
                textX += 14;
            }
            let label = col.name;
            if (label.length > 22) label = label.slice(0, 21) + '…';
            g.appendChild(svgText(textX, rowY, label, { fill: '#ccc', 'font-size': 11 }));
        });
        if (tableData.columns.length > 6) {
            g.appendChild(svgText(
                pos.x + 12, pos.y + 48 + shownCols.length * 16,
                `+${tableData.columns.length - 6} more`, { fill: '#888', 'font-size': 10, 'font-style': 'italic' }
            ));
        }

        g.addEventListener('click', () => {
            showTableDetails(tableData);
            closeComputerGUI();
        });

        svg.appendChild(g);
    });

    canvas.appendChild(svg);
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
}

function downloadSchemaMapPng() {
    const svgEl = document.querySelector('#schema-map-canvas svg');
    if (!svgEl) return;

    const width = svgEl.getAttribute('width');
    const height = svgEl.getAttribute('height');

    // SVG itself has no page background, so paint one in behind everything to match
    // the app's theme instead of exporting a transparent (or browser-default-white) PNG.
    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const svgNS = 'http://www.w3.org/2000/svg';
    const bgRect = document.createElementNS(svgNS, 'rect');
    bgRect.setAttribute('x', 0);
    bgRect.setAttribute('y', 0);
    bgRect.setAttribute('width', width);
    bgRect.setAttribute('height', height);
    bgRect.setAttribute('fill', '#0d0a0e');
    clone.insertBefore(bgRect, clone.firstChild);

    const svgString = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
        const canvasEl = document.createElement('canvas');
        canvasEl.width = width;
        canvasEl.height = height;
        const ctx = canvasEl.getContext('2d');
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvasEl.toBlob(blob => downloadBlob(blob, 'database-schema.png'), 'image/png');
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        alert('Could not generate the PNG — try again after the schema map has fully loaded.');
    };
    img.src = url;
}
