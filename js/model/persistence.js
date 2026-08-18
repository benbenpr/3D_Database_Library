// localStorage-backed persistence: the uploaded schema itself, the Notes
// scratchpad, and the SQL query history.
//
// Everything here is encrypted at rest through the vault (see vault.js), so
// every read and write is asynchronous — WebCrypto has no synchronous form.
// That is why these functions return promises where they used to return values
// directly. Writes made while the vault is locked are dropped rather than
// silently written in the clear; that is the whole point.

// Record keys are per-vault. With one shared set of key names, a second person
// creating their own vault would encrypt over the first person's records — their
// data would be unreadable to both, since neither DEK opens the other's bytes.
// Suffixing by slot keeps each library's records entirely separate.
const SCHEMA_KEY_BASE = 'db3dview_schema';
const NOTES_KEY_BASE = 'db3dview_notes';
const SQL_HISTORY_KEY_BASE = 'db3dview_sql_history';

const RECORD_KEY_BASES = [SCHEMA_KEY_BASE, NOTES_KEY_BASE, SQL_HISTORY_KEY_BASE];

// Returns the storage key for a record in the currently open vault, or null when
// none is open — in which case there is nothing to read or write anyway.
function recordKey(base) {
    const slot = activeVaultSlot();
    return slot ? `${base}_${slot}` : null;
}

// Every record key belonging to a given slot, for cleanup.
function recordKeysForSlot(slot) {
    return RECORD_KEY_BASES.map(base => `${base}_${slot}`);
}

// Reads an encrypted record and returns its plaintext, or null if it is absent,
// unreadable, or the vault is locked.
async function readEncrypted(base) {
    if (!vaultIsUnlocked()) return null;
    const key = recordKey(base);
    if (!key) return null;
    let record;
    try {
        const raw = localStorage.getItem(key);
        if (!raw) return null;
        record = JSON.parse(raw);
    } catch (e) {
        console.warn('Could not read stored data for', key, e);
        return null;
    }
    try {
        return await vaultDecrypt(record);
    } catch (e) {
        // Wrong key or a damaged record. Leave it in place rather than deleting
        // it — a failed read is not proof the data is worthless.
        console.warn('Could not decrypt stored data for', key, e);
        return null;
    }
}

async function writeEncrypted(base, plaintext) {
    if (!vaultIsUnlocked()) return false;
    const key = recordKey(base);
    if (!key) return false;
    try {
        const record = await vaultEncrypt(plaintext);
        localStorage.setItem(key, JSON.stringify(record));
        return true;
    } catch (e) {
        console.warn('Could not save data for', key, '(it may be too large for localStorage):', e);
        return false;
    }
}

// Keeps the last successfully uploaded schema (parsed tables + transpiled
// SQLite statements) so reloading the page restores the library instead of
// forcing a re-upload. Saved once per successful upload; a later upload just
// overwrites it.
async function saveSchemaToStorage(data) {
    return writeEncrypted(SCHEMA_KEY_BASE, JSON.stringify(data));
}

async function loadSchemaFromStorage() {
    const plain = await readEncrypted(SCHEMA_KEY_BASE);
    if (!plain) return null;
    try {
        return JSON.parse(plain);
    } catch (e) {
        console.warn('The saved schema could not be parsed:', e);
        return null;
    }
}

function clearSavedSchema() {
    const key = recordKey(SCHEMA_KEY_BASE);
    if (!key) return;
    try {
        localStorage.removeItem(key);
    } catch (e) {
        console.warn('Could not clear the saved schema:', e);
    }
}

// Appends an Ollama chat reply (or any text) to the persisted notes, with a
// small header noting where it came from, and saves immediately.
async function saveTextToNotes(text, contextLabel) {
    const notesTextarea = document.getElementById('notes-textarea');
    if (!notesTextarea) return;
    const stamp = new Date().toLocaleString();
    const header = `— ${contextLabel} (${stamp}) —`;
    const sep = notesTextarea.value.trim() ? '\n\n' : '';
    notesTextarea.value += `${sep}${header}\n${text}`;
    await writeEncrypted(NOTES_KEY_BASE, notesTextarea.value);
}

async function saveNotesText(value) {
    return writeEncrypted(NOTES_KEY_BASE, value);
}

async function loadNotesText() {
    return (await readEncrypted(NOTES_KEY_BASE)) || '';
}

// SQL query history: records the query text and a short result summary (not
// the full result set, to keep localStorage lean) each time one is run.
//
// Populated by loadSqlHistory() once the vault is open, rather than at load
// time as it used to be — there is nothing readable before then.
let sqlQueryHistory = [];

async function loadSqlHistory() {
    const plain = await readEncrypted(SQL_HISTORY_KEY_BASE);
    if (!plain) { sqlQueryHistory = []; return sqlQueryHistory; }
    try {
        sqlQueryHistory = JSON.parse(plain);
    } catch (e) {
        sqlQueryHistory = [];
    }
    return sqlQueryHistory;
}

async function saveSqlHistoryEntry(entry) {
    sqlQueryHistory.unshift(entry);
    if (sqlQueryHistory.length > 50) sqlQueryHistory.length = 50;
    return writeEncrypted(SQL_HISTORY_KEY_BASE, JSON.stringify(sqlQueryHistory));
}
