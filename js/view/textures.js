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
const WOOD_NORMAL_SCALE = new THREE.Vector2(0.65, 0.65);
const skyTexture = createSkyTexture();
const pagesTexture = createBookPagesTexture();
