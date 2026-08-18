// "Stored on this computer" panel.
//
// Everything this app persists lives in localStorage: the uploaded schema
// (including the transpiled INSERT statements, so real rows from the user's
// database), the notes, and the SQL history. None of it is encrypted, none of it
// expires, and until now nothing in the interface said so or offered a way to
// remove it. That is not a vulnerability — localStorage is origin-scoped and
// never leaves the machine — but it is data retention the user never agreed to
// and could not undo, which matters on a shared computer.
//
// The keys are listed here rather than looked up by prefix so that adding a new
// one is a deliberate act: a key that is not in this list will not be shown to
// the user and will not be cleared.
const STORED_DATA_KEYS = [
    { key: SCHEMA_STORAGE_KEY, label: 'Uploaded schema and its data' },
    { key: NOTES_STORAGE_KEY, label: 'Notes' },
    { key: SQL_HISTORY_STORAGE_KEY, label: 'SQL query history' }
];

function formatStoredSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

// Shows what is actually held right now, with sizes, so the claim above is
// checkable rather than something the user has to take on trust.
function renderStoredDataList() {
    const list = document.getElementById('stored-data-list');
    if (!list) return;
    list.innerHTML = '';

    // Name the origin. localStorage is partitioned by scheme+host+port, so
    // http://127.0.0.1:8000 and http://localhost:8000 are different stores even
    // though they are the same server on the same machine — and the README tells
    // people to use the first while a dev preview may well use the second. That
    // makes it entirely possible to have two saved libraries and clear only one,
    // so the panel has to say which one it is talking about.
    const originEl = document.getElementById('stored-data-origin');
    if (originEl) originEl.textContent = window.location.origin;

    let anything = false;
    STORED_DATA_KEYS.forEach(({ key, label }) => {
        let value = null;
        try {
            value = localStorage.getItem(key);
        } catch (e) {
            value = null;
        }

        const li = document.createElement('li');
        if (value === null) {
            li.className = 'stored-empty';
            li.textContent = `${label} — nothing stored`;
        } else {
            anything = true;
            // UTF-16 code units are close enough for an at-a-glance figure.
            li.textContent = `${label} — ${formatStoredSize(value.length * 2)}`;
        }
        list.appendChild(li);
    });

    const btn = document.getElementById('forget-data-btn');
    if (btn) btn.disabled = !anything;
}

function forgetStoredData() {
    let removed = 0;
    STORED_DATA_KEYS.forEach(({ key }) => {
        try {
            if (localStorage.getItem(key) !== null) {
                localStorage.removeItem(key);
                removed++;
            }
        } catch (e) {
            console.warn('Could not clear stored data for', key, e);
        }
    });

    // Clear the in-memory copies too, or the next save would write them straight
    // back and the button would appear to do nothing.
    sqlQueryHistory.length = 0;
    const notesTextarea = document.getElementById('notes-textarea');
    if (notesTextarea) notesTextarea.value = '';

    renderStoredDataList();

    const result = document.getElementById('forget-data-result');
    if (result) {
        result.textContent = removed > 0
            ? `Cleared for ${window.location.origin}. The library on screen stays until you reload.`
            : `Nothing was stored for ${window.location.origin}.`;
    }
}

const forgetDataBtn = document.getElementById('forget-data-btn');
// Captured from the markup so the label has one source of truth — it was
// hardcoded twice here and silently drifted from the button in index.html.
const FORGET_BTN_LABEL = forgetDataBtn ? forgetDataBtn.textContent.trim() : 'Forget everything stored here';
if (forgetDataBtn) {
    forgetDataBtn.addEventListener('click', () => {
        // Deliberately a two-step: this throws away notes the user may have
        // written by hand, and there is no undo.
        if (forgetDataBtn.dataset.confirming === 'true') {
            forgetDataBtn.dataset.confirming = 'false';
            forgetDataBtn.textContent = FORGET_BTN_LABEL;
            forgetStoredData();
            return;
        }
        forgetDataBtn.dataset.confirming = 'true';
        forgetDataBtn.textContent = 'Click again to confirm — this cannot be undone';
        setTimeout(() => {
            if (forgetDataBtn.dataset.confirming !== 'true') return;
            forgetDataBtn.dataset.confirming = 'false';
            forgetDataBtn.textContent = FORGET_BTN_LABEL;
        }, 5000);
    });
}

renderStoredDataList();
