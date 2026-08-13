// Uploading a .sql file (landing page and the computer GUI's Upload tab) and
// the "Enter Library" transition.

const loadingContainer = document.getElementById('loading-container');
const loadingText = document.getElementById('loading-text');
const enterBtn = document.getElementById('enter-btn');
const uploadLabel = document.getElementById('upload-label');

async function handleFileUpload(file) {
    if (!file) return;

    if (uploadLabel) uploadLabel.style.display = 'none';
    if (enterBtn) enterBtn.style.display = 'none';
    if (loadingText) loadingText.textContent = 'Creating library...';
    if (loadingContainer) loadingContainer.style.display = 'flex';

    try {
        const data = await parseSqlFile(file);
        await buildSqlDatabase(data.sqlite_statements);
        build3DLibrary(data);
        saveSchemaToStorage(data);

        if (loadingContainer) loadingContainer.style.display = 'none';
        if (enterBtn) enterBtn.style.display = 'inline-block';

    } catch (err) {
        console.error(err);
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (uploadLabel) uploadLabel.style.display = 'inline-block';
        alert("Error parsing .SQL file.");
    }
}

// Restores the last successfully uploaded schema on page load, so refreshing
// (or coming back later) doesn't force a re-upload the way it used to —
// notes and SQL history already survived a reload, the schema itself didn't.
async function restoreSavedSchema() {
    const saved = loadSchemaFromStorage();
    if (!saved) return;

    if (uploadLabel) uploadLabel.style.display = 'none';
    if (loadingText) loadingText.textContent = 'Restoring your last session...';
    if (loadingContainer) loadingContainer.style.display = 'flex';

    try {
        await buildSqlDatabase(saved.sqlite_statements);
        build3DLibrary(saved);
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (enterBtn) enterBtn.style.display = 'inline-block';
    } catch (err) {
        console.error('Could not restore the saved schema:', err);
        clearSavedSchema();
        if (loadingContainer) loadingContainer.style.display = 'none';
        if (uploadLabel) uploadLabel.style.display = 'inline-block';
    }
}
restoreSavedSchema();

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
