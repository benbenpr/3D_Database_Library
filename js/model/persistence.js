// localStorage-backed persistence: the uploaded schema itself, the Notes
// scratchpad, and the SQL query history.

// Keeps the last successfully uploaded schema (parsed tables + transpiled
// SQLite statements) so reloading the page restores the library instead of
// forcing a re-upload. Saved once per successful upload; a later upload just
// overwrites it.
const SCHEMA_STORAGE_KEY = 'db3dview_schema';

function saveSchemaToStorage(data) {
    try {
        localStorage.setItem(SCHEMA_STORAGE_KEY, JSON.stringify(data));
    } catch (e) {
        console.warn('Could not save the schema for next time (it may be too large for localStorage):', e);
    }
}

function loadSchemaFromStorage() {
    try {
        const raw = localStorage.getItem(SCHEMA_STORAGE_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        console.warn('Could not read the saved schema:', e);
        return null;
    }
}

function clearSavedSchema() {
    try {
        localStorage.removeItem(SCHEMA_STORAGE_KEY);
    } catch (e) {
        console.warn('Could not clear the saved schema:', e);
    }
}

const NOTES_STORAGE_KEY = 'db3dview_notes';

// Appends an Ollama chat reply (or any text) to the persisted notes, with a
// small header noting where it came from, and saves immediately.
function saveTextToNotes(text, contextLabel) {
    const notesTextarea = document.getElementById('notes-textarea');
    if (!notesTextarea) return;
    const stamp = new Date().toLocaleString();
    const header = `— ${contextLabel} (${stamp}) —`;
    const sep = notesTextarea.value.trim() ? '\n\n' : '';
    notesTextarea.value += `${sep}${header}\n${text}`;
    try {
        localStorage.setItem(NOTES_STORAGE_KEY, notesTextarea.value);
    } catch (e) {
        console.warn('Could not save notes:', e);
    }
}

// SQL query history: records the query text and a short result summary (not
// the full result set, to keep localStorage lean) each time one is run.
const SQL_HISTORY_STORAGE_KEY = 'db3dview_sql_history';
let sqlQueryHistory = [];
try {
    sqlQueryHistory = JSON.parse(localStorage.getItem(SQL_HISTORY_STORAGE_KEY) || '[]');
} catch (e) {
    sqlQueryHistory = [];
}

function saveSqlHistoryEntry(entry) {
    sqlQueryHistory.unshift(entry);
    if (sqlQueryHistory.length > 50) sqlQueryHistory.length = 50;
    try {
        localStorage.setItem(SQL_HISTORY_STORAGE_KEY, JSON.stringify(sqlQueryHistory));
    } catch (e) {
        console.warn('Could not save SQL history:', e);
    }
}
