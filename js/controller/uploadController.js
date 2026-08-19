// Uploading a .sql file (landing page and the computer GUI's Upload tab) and
// the "Enter Library" transition.

const loadingContainer = document.getElementById('loading-container');
const loadingText = document.getElementById('loading-text');
const enterBtn = document.getElementById('enter-btn');
const uploadLabel = document.getElementById('upload-label');
const sampleBtn = document.getElementById('sample-library-btn');

// `persist` is what separates a real deposit from the sample library: a real
// upload is something the reader may want back tomorrow, the sample is not.
async function handleFileUpload(file, { persist = true } = {}) {
    if (!file) return;

    if (uploadLabel) uploadLabel.style.display = 'none';
    if (sampleBtn) sampleBtn.style.display = 'none';
    if (enterBtn) enterBtn.style.display = 'none';
    if (loadingText) loadingText.textContent = 'Creating library...';
    if (loadingContainer) loadingContainer.style.display = 'flex';

    try {
        const data = await parseSqlFile(file);
        await buildSqlDatabase(data.sqlite_statements);
        build3DLibrary(data);

        // Ask for a passphrase only now — at the point where there is actually
        // something to protect. Prompting at load, before the user has uploaded
        // anything, would be asking them to secure an empty room. Declining is
        // fine: the library works for this session, it just is not written down.
        if (persist && await ensureVaultOpen('write')) {
            await saveSchemaToStorage(data);
        }

        if (loadingContainer) loadingContainer.style.display = 'none';
        if (enterBtn) enterBtn.style.display = 'inline-block';

    } catch (err) {
        console.error(err);
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (uploadLabel) uploadLabel.style.display = 'inline-block';
        if (sampleBtn) sampleBtn.style.display = 'inline-block';
        alert("Error parsing .SQL file.");
    }
}

// Opens a previously stored library. Explicit, never automatic.
//
// This used to run on page load: if a vault existed the passphrase dialog
// appeared by itself. That made the app's behaviour at startup depend on whether
// anything was stored, which told anyone opening it on a shared machine that
// somebody had used it before — the same inference the vault count used to give
// away, just made with a different signal.
//
// So the app now always starts empty and identical, and a saved library is
// something you go and fetch. The trade is that returning users take one extra
// click; the gain is that a fresh install and a machine holding five libraries
// are indistinguishable until someone proves they hold a key.
async function openSavedLibrary() {
    if (!await ensureVaultOpen('open')) return false;

    const saved = await loadSchemaFromStorage();
    if (!saved) {
        // The vault opened but held no schema — a library whose upload was never
        // saved, or one that was cleared. Notes and history may still be there.
        await loadSqlHistory();
        if (loadingText) loadingText.textContent = 'That library has no saved schema.';
        return false;
    }

    if (uploadLabel) uploadLabel.style.display = 'none';
    if (loadingText) loadingText.textContent = 'Restoring your library...';
    if (loadingContainer) loadingContainer.style.display = 'flex';

    try {
        await buildSqlDatabase(saved.sqlite_statements);
        build3DLibrary(saved);
        // The history only becomes readable once the vault is open.
        await loadSqlHistory();
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (enterBtn) enterBtn.style.display = 'inline-block';
        return true;
    } catch (err) {
        console.error('Could not restore the saved library:', err);
        clearSavedSchema();
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (uploadLabel) uploadLabel.style.display = 'inline-block';
        return false;
    }
}

// Both entry points: the card on the way in, and the terminal once inside.
['open-library-btn', 'open-library-btn-terminal'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) btn.addEventListener('click', () => openSavedLibrary());
});

// The sample library.
//
// The whole app was gated on a .sql export the arrival had to already own, which
// almost nobody meeting it for the first time does — they got the entrance card
// and no way past it. This is the way in for them.
//
// It goes through handleFileUpload rather than a path of its own, so the sample
// is uploaded, parsed, transpiled and built by exactly the same code as a real
// file. There is no second code path to keep in step, and no way for the sample
// to keep working while real uploads are broken.
//
// Not persisted, deliberately: being asked to invent a passphrase before seeing
// a single shelf is exactly the friction the sample exists to remove, and a
// throwaway demo is not worth protecting. A reader who then deposits a file of
// their own still gets the prompt, at the point where there is something to keep.
if (sampleBtn) {
    sampleBtn.addEventListener('click', async () => {
        try {
            const res = await fetch('/samples/example.sql');
            if (!res.ok) throw new Error(`Sample fetch failed with ${res.status}`);
            const sql = await res.text();
            const file = new File([sql], 'example.sql', { type: 'application/sql' });
            await handleFileUpload(file, { persist: false });
        } catch (err) {
            console.error('Could not load the sample library:', err);
            if (uploadLabel) uploadLabel.style.display = 'inline-block';
            if (sampleBtn) sampleBtn.style.display = 'inline-block';
            alert('Could not load the sample library.');
        }
    });
}

const sqlFileInput = document.getElementById('sql-file');
if (sqlFileInput) sqlFileInput.addEventListener('change', (e) => handleFileUpload(e.target.files[0]));

const sqlFileReloadInput = document.getElementById('sql-file-reload');
if (sqlFileReloadInput) sqlFileReloadInput.addEventListener('change', (e) => handleFileUpload(e.target.files[0]));

if (enterBtn) {
    enterBtn.addEventListener('click', () => {
        const homeScreen = document.getElementById('home-screen');
        if (homeScreen) {
            homeScreen.style.opacity = '0';
            setTimeout(() => {
                homeScreen.style.visibility = 'hidden';
                // Don't lock the pointer yet — the librarian's welcome bubble needs a
                // normal, visible cursor to click its "Got it" button. The mouse only
                // takes over the camera once that's dismissed (see dismissLibrarianBubble),
                // or the player clicks the scene directly, which the existing canvas
                // click handler already turns into a pointer-lock request on its own.
                const helpBtnHud = document.getElementById('ingame-help-btn');
                if (helpBtnHud) helpBtnHud.style.display = 'flex';
                showLibrarianBubble();
            }, 800);
        }
    });
}
