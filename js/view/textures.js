// Procedural canvas texture generators shared across the scene: wood, book
// covers/spines/pages, sky, dust motes, and a soft contact-shadow blob.

// Every canvas in this file is painted with sRGB colour values, but three.js
// assumes LinearEncoding unless told otherwise — so an undeclared texture gets
// treated as if its midtones were already linear, which is what washed the
// whole scene out. Colour maps go through here; normal maps must NOT, since
// their RGB channels encode a vector, not a colour.
// Anisotropy is set here too: it is a per-texture property, and without it any
// tiled surface viewed at a grazing angle (the floor, above all) shimmers.
// This file runs before sceneSetup.js creates the renderer, so the hardware's
// max anisotropy isn't known yet at the point the shared wood/page textures are
// built. Colour textures are therefore registered here and back-filled by
// applyMaxAnisotropy() once the renderer exists.
let maxAnisotropy = 1;
const colorTextures = [];

function colorCanvasTexture(canvas) {
    const tex = new THREE.CanvasTexture(canvas);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = maxAnisotropy;
    colorTextures.push(tex);
    return tex;
}

function applyMaxAnisotropy(value) {
    maxAnisotropy = value;
    colorTextures.forEach(tex => {
        tex.anisotropy = value;
        tex.needsUpdate = true;
    });
}

// Derives a tangent-space normal map from a canvas's luminance, so flat procedural
// textures (wood grain, grime) actually catch light instead of looking painted-on.
// `wrap` uses toroidal edge lookup for seamlessly-tiled textures (the wood); `outScale`
// downsamples the canvas BEFORE reading pixels — getImageData readback (not the gradient
// math) is the expensive part, so this is what actually keeps per-book texture cost low.
function canvasToNormalMap(sourceCanvas, strength = 1.6, { wrap = false, outScale = 1 } = {}) {
    const w = Math.max(2, Math.round(sourceCanvas.width * outScale));
    const h = Math.max(2, Math.round(sourceCanvas.height * outScale));

    let sampleCanvas = sourceCanvas;
    if (outScale !== 1) {
        sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = w;
        sampleCanvas.height = h;
        sampleCanvas.getContext('2d').drawImage(sourceCanvas, 0, 0, w, h);
    }
    const srcData = sampleCanvas.getContext('2d').getImageData(0, 0, w, h).data;

    const normalCanvas = document.createElement('canvas');
    normalCanvas.width = w;
    normalCanvas.height = h;
    const nCtx = normalCanvas.getContext('2d');
    const outImg = nCtx.createImageData(w, h);
    const out = outImg.data;

    function clampOrWrap(v, max) {
        if (wrap) return ((v % max) + max) % max;
        return v < 0 ? 0 : (v >= max ? max - 1 : v);
    }

    for (let y = 0; y < h; y++) {
        const yU = clampOrWrap(y - 1, h), yD = clampOrWrap(y + 1, h);
        for (let x = 0; x < w; x++) {
            const xL = clampOrWrap(x - 1, w), xR = clampOrWrap(x + 1, w);

            const iL = (y * w + xL) * 4, iR = (y * w + xR) * 4;
            const iU = (yU * w + x) * 4, iD = (yD * w + x) * 4;

            const hL = srcData[iL] * 0.299 + srcData[iL + 1] * 0.587 + srcData[iL + 2] * 0.114;
            const hR = srcData[iR] * 0.299 + srcData[iR + 1] * 0.587 + srcData[iR + 2] * 0.114;
            const hU = srcData[iU] * 0.299 + srcData[iU + 1] * 0.587 + srcData[iU + 2] * 0.114;
            const hD = srcData[iD] * 0.299 + srcData[iD + 1] * 0.587 + srcData[iD + 2] * 0.114;

            const dx = (hL - hR) / 255 * strength;
            const dy = (hU - hD) / 255 * strength;
            const len = Math.sqrt(dx * dx + dy * dy + 1);

            const oi = (y * w + x) * 4;
            out[oi] = ((dx / len) * 0.5 + 0.5) * 255;
            out[oi + 1] = ((dy / len) * 0.5 + 0.5) * 255;
            out[oi + 2] = ((1 / len) * 0.5 + 0.5) * 255;
            out[oi + 3] = 255;
        }
    }
    nCtx.putImageData(outImg, 0, 0);
    return new THREE.CanvasTexture(normalCanvas);
}

// Nudges a hex color's hue/saturation/lightness randomly, so repeated elements
// (books of the same "type category") don't all come out as identical flat swatches.
function jitterColor(hex) {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    hsl.h = (hsl.h + (Math.random() - 0.5) * 0.05 + 1) % 1;
    hsl.s = THREE.MathUtils.clamp(hsl.s + (Math.random() - 0.5) * 0.2, 0.15, 1);
    hsl.l = THREE.MathUtils.clamp(hsl.l + (Math.random() - 0.5) * 0.16, 0.14, 0.7);
    c.setHSL(hsl.h, hsl.s, hsl.l);
    return '#' + c.getHexString();
}

// Soft radial-gradient "blob" used as a cheap fake contact shadow under furniture,
// so objects feel grounded instead of floating on an evenly-lit floor.
function createSoftShadowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0.45)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return colorCanvasTexture(canvas);
}

let softShadowTexture = null;
function addContactShadow(group, x, z, radius) {
    if (!softShadowTexture) softShadowTexture = createSoftShadowTexture();
    const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(radius * 2, radius * 2),
        new THREE.MeshBasicMaterial({ map: softShadowTexture, transparent: true, depthWrite: false })
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.015, z);
    group.add(mesh);
}

function createWoodTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#2a170d';
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 400; i++) {
        ctx.fillStyle = `rgba(70, 42, 24, ${Math.random() * 0.18})`;
        const y = Math.random() * 512;
        ctx.fillRect(0, y, 512, 1 + Math.random() * 3);
    }

    for (let i = 0; i < 25; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const r = 15 + Math.random() * 40;
        const grime = ctx.createRadialGradient(x, y, 0, x, y, r);
        grime.addColorStop(0, 'rgba(5, 3, 2, 0.35)');
        grime.addColorStop(1, 'rgba(5, 3, 2, 0)');
        ctx.fillStyle = grime;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    const texture = colorCanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 4);

    const normalMap = canvasToNormalMap(canvas, 2.2, { wrap: true, outScale: 1 });
    normalMap.wrapS = THREE.RepeatWrapping;
    normalMap.wrapT = THREE.RepeatWrapping;
    normalMap.repeat.set(4, 4);

    return { map: texture, normalMap };
}

// Plaster, for the walls and vault.
//
// Everything in this room used to be the same wood texture — walls, vault,
// columns, floor and furniture alike — which is most of why the hall read as the
// inside of a barrel rather than as architecture. Real reading rooms get their
// character from the contrast between a pale, matte, light-bouncing shell and
// dark timber furniture inside it, so this is deliberately close to white: under
// the scene's warm candlelight it resolves to cream, and it gives the sconce
// pools something to actually show up against.
function createPlasterTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#d6cbb4';
    ctx.fillRect(0, 0, 512, 512);

    // Broad tonal drift only — deliberately almost invisible per-blotch.
    //
    // The first version of this used large, high-contrast blotches, which looked
    // fine as a flat swatch and terrible on a wall: any feature strong enough to
    // notice is also strong enough to be recognised when the texture repeats, so
    // the whole surface resolved into an obvious grid of identical stains. Broad
    // variation has to stay below the threshold where the eye can match one tile
    // against another. The detail budget goes into fine tooth instead, which is
    // too small to register as a repeating shape.
    for (let i = 0; i < 40; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const r = 90 + Math.random() * 150;
        const blotch = ctx.createRadialGradient(x, y, 0, x, y, r);
        blotch.addColorStop(0, Math.random() > 0.5
            ? 'rgba(226, 214, 190, 0.06)'
            : 'rgba(186, 174, 152, 0.055)');
        blotch.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = blotch;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine tooth: the trowel texture that actually catches the light. This is what
    // makes plaster read as plaster, and at this grain size it cannot tile visibly.
    for (let i = 0; i < 42000; i++) {
        ctx.fillStyle = Math.random() > 0.5
            ? 'rgba(255, 252, 244, 0.055)'
            : 'rgba(122, 110, 92, 0.05)';
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
    }

    // A sparse scatter of very faint pinholes, the small air pockets a floated
    // lime finish leaves behind. No cracks: at wall scale they read as dirt.
    for (let i = 0; i < 260; i++) {
        const x = Math.random() * 512;
        const y = Math.random() * 512;
        const r = 0.6 + Math.random() * 1.5;
        ctx.fillStyle = 'rgba(140, 128, 108, 0.16)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    const map = colorCanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    // Low strength to match: a strong normal map would reintroduce as shading
    // exactly the large-scale pattern the colour map just stopped showing.
    const normalMap = canvasToNormalMap(canvas, 0.7, { wrap: true });
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    return { map, normalMap };
}

// Cut stone, for the columns and window surrounds — the structural elements read
// as masonry holding the room up, rather than as more furniture.
function createStoneTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#8d8578';
    ctx.fillRect(0, 0, 512, 512);

    // Coursed blocks, offset row to row so the joints don't line up into a grid.
    const rows = 8;
    const rowH = 512 / rows;
    for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * (512 / 8);
        for (let c = -1; c < 5; c++) {
            const x = c * (512 / 4) + offset;
            const y = r * rowH;
            const shade = 118 + Math.random() * 34;
            ctx.fillStyle = `rgb(${shade}, ${shade - 6}, ${shade - 18})`;
            ctx.fillRect(x + 1.5, y + 1.5, 512 / 4 - 3, rowH - 3);

            // Weathering pooled toward the bottom of each block.
            const wear = ctx.createLinearGradient(0, y, 0, y + rowH);
            wear.addColorStop(0, 'rgba(0,0,0,0)');
            wear.addColorStop(1, 'rgba(40, 34, 26, 0.22)');
            ctx.fillStyle = wear;
            ctx.fillRect(x + 1.5, y + 1.5, 512 / 4 - 3, rowH - 3);
        }
    }

    for (let i = 0; i < 12000; i++) {
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.055)';
        ctx.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5);
    }

    const map = colorCanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const normalMap = canvasToNormalMap(canvas, 2.4, { wrap: true });
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    return { map, normalMap };
}

// Board flooring. The old floor shared the furniture's wood texture, which is a
// featureless grain smear with no direction to it — so the floor read as a brown
// void. Real boards give the eye a direction and a repeating seam to judge
// distance and scale against, which matters more for grounding a first-person
// camera than the colour does.
function createPlankFloorTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const PLANKS = 6;
    const plankH = 512 / PLANKS;

    for (let i = 0; i < PLANKS; i++) {
        const y = i * plankH;
        const base = 58 + Math.random() * 26;
        ctx.fillStyle = `rgb(${base}, ${base * 0.62}, ${base * 0.38})`;
        ctx.fillRect(0, y, 512, plankH);

        // Grain, running along the board.
        for (let g = 0; g < 90; g++) {
            const gy = y + Math.random() * plankH;
            ctx.strokeStyle = `rgba(${base * 0.55}, ${base * 0.34}, ${base * 0.2}, ${0.10 + Math.random() * 0.22})`;
            ctx.lineWidth = 0.5 + Math.random() * 1.4;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            for (let x = 0; x <= 512; x += 64) {
                ctx.lineTo(x, gy + (Math.random() - 0.5) * 2.2);
            }
            ctx.stroke();
        }

        // Butt joint somewhere along the board, staggered per row.
        const joint = Math.random() * 512;
        ctx.fillStyle = 'rgba(18, 11, 6, 0.55)';
        ctx.fillRect(joint, y, 2, plankH);

        // Bevelled edges: a dark seam with a lighter lip above it reads as a gap.
        ctx.fillStyle = 'rgba(14, 8, 4, 0.75)';
        ctx.fillRect(0, y + plankH - 2.5, 512, 2.5);
        ctx.fillStyle = 'rgba(255, 224, 180, 0.05)';
        ctx.fillRect(0, y, 512, 1.5);
    }

    const map = colorCanvasTexture(canvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const normalMap = canvasToNormalMap(canvas, 2.0, { wrap: true });
    normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
    return { map, normalMap };
}

function createBookCoverTexture(baseHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let i = 0; i < 8000; i++) {
        const x = Math.random() * 256;
        const y = Math.random() * 256;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, y, 1.5, 1.5);
    }

    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);

    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, 220, 220);

    // Worn corner darkening, so no two covers look machine-identical
    for (const [cx, cy] of [[0, 0], [256, 0], [0, 256], [256, 256]]) {
        const wear = ctx.createRadialGradient(cx, cy, 0, cx, cy, 70 + Math.random() * 30);
        wear.addColorStop(0, `rgba(0,0,0,${0.18 + Math.random() * 0.1})`);
        wear.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = wear;
        ctx.fillRect(cx - 100, cy - 100, 200, 200);
    }

    const map = colorCanvasTexture(canvas);
    const normalMap = canvasToNormalMap(canvas, 1.4, { outScale: 0.4 });
    return { map, normalMap };
}

function createBookSpineTexture(baseHex) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 512);

    for (let i = 0; i < 4000; i++) {
        const x = Math.random() * 128;
        const y = Math.random() * 512;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
        ctx.fillRect(x, y, 1.5, 1.5);
    }

    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 20, 112, 30);
    ctx.strokeRect(8, 460, 112, 30);

    ctx.fillStyle = '#d4af37';
    ctx.fillRect(15, 80, 98, 4);
    ctx.fillRect(15, 420, 98, 4);

    // Vertical crease shadows so the spine reads as a bound edge, not a flat sticker
    const creaseL = ctx.createLinearGradient(0, 0, 18, 0);
    creaseL.addColorStop(0, 'rgba(0,0,0,0.35)');
    creaseL.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = creaseL;
    ctx.fillRect(0, 0, 18, 512);
    const creaseR = ctx.createLinearGradient(128, 0, 110, 0);
    creaseR.addColorStop(0, 'rgba(0,0,0,0.35)');
    creaseR.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = creaseR;
    ctx.fillRect(110, 0, 18, 512);

    const map = colorCanvasTexture(canvas);
    const normalMap = canvasToNormalMap(canvas, 1.4, { outScale: 0.4 });
    return { map, normalMap };
}

// Shared cover/spine artwork, pooled by colour.
//
// Every book used to get its own pair of freshly drawn canvases plus two normal
// maps derived from them, and canvasToNormalMap has to read the pixels back —
// which is the expensive part. At roughly 55ms per book that is what dominated
// build3DLibrary: an 8-table schema with 80 columns spent over four seconds
// drawing artwork, and held 160 unique textures for it.
//
// jitterColor gives each book a slightly different shade, so nothing was ever
// reused. Quantising that shade into buckets keeps the variety — books still
// differ visibly along a shelf — while capping how many distinct pieces of
// artwork can ever exist. With four base colours and the current jitter range
// this settles at a few dozen buckets no matter how large the schema is.
const bookSurfaceCache = new Map();

// Rounds a colour to a bucket in HSL, which clusters far more sensibly than RGB
// does: hue is what the eye sorts books by along a shelf, so it keeps the most
// steps, while saturation and lightness are coarse.
function bookColorBucket(hex) {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    const h = Math.round(hsl.h * 24) / 24;
    const s = Math.round(hsl.s * 3) / 3;
    const l = Math.round(hsl.l * 4) / 4;
    const bucket = new THREE.Color();
    bucket.setHSL(h, s, l);
    return '#' + bucket.getHexString();
}

function getBookSurface(baseHex) {
    const key = bookColorBucket(baseHex);
    let entry = bookSurfaceCache.get(key);
    if (!entry) {
        entry = {
            cover: createBookCoverTexture(key),
            spine: createBookSpineTexture(key)
        };
        bookSurfaceCache.set(key, entry);
    }
    return entry;
}

function createBookPagesTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f2ebd9';
    ctx.fillRect(0, 0, 128, 128);

    ctx.fillStyle = 'rgba(120, 110, 95, 0.25)';
    for (let y = 0; y < 128; y += 2) {
        ctx.fillRect(0, y, 128, 1);
    }

    return colorCanvasTexture(canvas);
}

function createSkyTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');

    const gradient = ctx.createLinearGradient(0, 0, 0, 1024);
    gradient.addColorStop(0, '#0a1118');
    gradient.addColorStop(0.5, '#121f2d');
    gradient.addColorStop(1, '#1a2e40');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1024, 1024);

    const moonGrad = ctx.createRadialGradient(700, 250, 10, 700, 250, 200);
    moonGrad.addColorStop(0, 'rgba(230, 240, 255, 0.9)');
    moonGrad.addColorStop(0.2, 'rgba(200, 220, 255, 0.3)');
    moonGrad.addColorStop(1, 'rgba(200, 220, 255, 0)');
    ctx.fillStyle = moonGrad;
    ctx.fillRect(0, 0, 1024, 1024);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    for (let i = 0; i < 150; i++) {
        const x = Math.random() * 1024;
        const y = Math.random() * 1024;
        const r = Math.random() * 1.5;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
    }

    return colorCanvasTexture(canvas);
}

function createDustTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,244,214,0.9)');
    grad.addColorStop(0.4, 'rgba(255,224,180,0.45)');
    grad.addColorStop(1, 'rgba(255,224,180,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    return colorCanvasTexture(canvas);
}

const { map: woodTexture, normalMap: woodNormalMap } = createWoodTexture();
const { map: plasterTexture, normalMap: plasterNormalMap } = createPlasterTexture();
const { map: stoneTexture, normalMap: stoneNormalMap } = createStoneTexture();
const { map: plankTexture, normalMap: plankNormalMap } = createPlankFloorTexture();
const WOOD_NORMAL_SCALE = new THREE.Vector2(0.65, 0.65);
const skyTexture = createSkyTexture();
const pagesTexture = createBookPagesTexture();
