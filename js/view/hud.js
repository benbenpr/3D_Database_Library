// Librarian welcome speech bubble and the Help/FAQ modal.

// Tracks her world position on screen (see the animate loop) so the bubble
// stays anchored above her head as the camera moves, and only computes
// anything while it's actually visible.
const LIBRARIAN_BUBBLE_ANCHOR = new THREE.Vector3(0, 2.4, 9.7);
let librarianBubbleVisible = false;

function showLibrarianBubble() {
    const bubble = document.getElementById('librarian-bubble');
    if (!bubble) return;
    librarianBubbleVisible = true;
    bubble.classList.add('visible');
    updateLibrarianBubble();
    clearTimeout(showLibrarianBubble._timer);
    showLibrarianBubble._timer = setTimeout(dismissLibrarianBubble, 15000);
}

function hideLibrarianBubble() {
    const bubble = document.getElementById('librarian-bubble');
    if (bubble) {
        bubble.classList.remove('visible');
        // updateLibrarianBubble() sets this inline every frame while visible,
        // which outranks the .visible class rule in specificity — removing
        // just the class doesn't actually hide it without also clearing this.
        bubble.style.display = 'none';
    }
    librarianBubbleVisible = false;
    clearTimeout(showLibrarianBubble._timer);
}

// Dismisses the bubble AND hands camera control back to the mouse — used by
// the "Got it" button and the auto-hide timeout, so the pointer only locks
// (and the cursor disappears) once the player is done with the bubble.
function dismissLibrarianBubble() {
    hideLibrarianBubble();
    if (viewMode === 'walking' && !isPointerLocked) {
        renderer.domElement.requestPointerLock();
    }
}

function updateLibrarianBubble() {
    if (!librarianBubbleVisible) return;
    const bubble = document.getElementById('librarian-bubble');
    if (!bubble) return;

    const projected = LIBRARIAN_BUBBLE_ANCHOR.clone().project(camera);
    if (projected.z > 1 || projected.z < -1) {
        bubble.style.display = 'none';
        return;
    }
    bubble.style.display = 'block';
    bubble.style.left = `${(projected.x * 0.5 + 0.5) * window.innerWidth}px`;
    bubble.style.top = `${(-projected.y * 0.5 + 0.5) * window.innerHeight}px`;
}

function openFaqModal() {
    const modal = document.getElementById('faq-modal');
    if (!modal) return;
    modal.style.display = 'flex';
    if (isPointerLocked) document.exitPointerLock();
}

function closeFaqModal() {
    const modal = document.getElementById('faq-modal');
    if (modal) modal.style.display = 'none';
}
