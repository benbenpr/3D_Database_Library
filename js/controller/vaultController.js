// The passphrase dialog, and the decision of when to show it.
//
// Two situations, deliberately kept distinct because they carry different risks:
//
//   * UNLOCK — a vault already exists. The user is asked for the passphrase they
//     set before. Getting it wrong is recoverable; they can try again or start
//     over, and starting over is spelled out as destroying the old data.
//   * CREATE — the user is about to persist something for the first time. They
//     choose a passphrase, confirm it, and are told plainly that it cannot be
//     recovered. There is no reset link, because there is no reset: the data is
//     encrypted under a key derived from that passphrase and nothing else.
//
// Declining either is allowed. The app then runs perfectly well without
// persistence for the session, which is a better outcome than nagging or than
// quietly writing the data out in the clear.

let vaultUiResolve = null;
let vaultUiMode = 'unlock';

function vaultDialogEl(id) { return document.getElementById(id); }

// Anything that reads from the vault has to be re-read when it opens, since at
// load time there was nothing readable. Kept in one place so a new vault-backed
// view has one obvious spot to register itself.
async function refreshVaultBackedViews() {
    if (!vaultIsUnlocked()) return;
    try {
        await loadSqlHistory();
        if (typeof loadNotesIntoTextarea === 'function') await loadNotesIntoTextarea();
        if (typeof renderStoredDataList === 'function') renderStoredDataList();
    } catch (e) {
        console.warn('Could not refresh views after unlocking:', e);
    }
}

function closeVaultDialog(result) {
    const overlay = vaultDialogEl('vault-modal');
    if (overlay) overlay.style.display = 'none';
    const input = vaultDialogEl('vault-passphrase');
    const confirmInput = vaultDialogEl('vault-passphrase-confirm');
    // Do not leave the passphrase sitting in a DOM node after we are done with it.
    if (input) input.value = '';
    if (confirmInput) confirmInput.value = '';
    const resolve = vaultUiResolve;
    vaultUiResolve = null;
    if (result) refreshVaultBackedViews();
    if (resolve) resolve(result);
}

function setVaultError(message) {
    const el = vaultDialogEl('vault-error');
    if (el) el.textContent = message || '';
}

// Opens the dialog in the given mode and resolves true once the vault is open,
// false if the user declined.
function openVaultDialog(mode) {
    vaultUiMode = mode;
    const overlay = vaultDialogEl('vault-modal');
    if (!overlay) return Promise.resolve(false);

    vaultDialogEl('vault-title').textContent =
        mode === 'create' ? 'Choose a passphrase' : 'Unlock your library';
    // The unlock copy says nothing about how much is stored here, deliberately.
    // A count — even just singular versus plural — tells whoever is sitting at
    // this machine whether anyone else uses it, which is the thing a person on a
    // shared computer is trying not to broadcast. The message is identical
    // whether this browser holds one library or ten.
    vaultDialogEl('vault-explain').textContent = mode === 'create'
        ? 'Your uploaded schema, its data, your notes and your query history are encrypted before they are written to this computer. Nobody can read them without this passphrase — including you, if you lose it. It cannot be reset or recovered.'
        : 'Enter your passphrase to open your library. If you do not have one, start a new session from scratch instead.';
    vaultDialogEl('vault-confirm-row').style.display = mode === 'create' ? 'block' : 'none';
    vaultDialogEl('vault-new-row').style.display = mode === 'create' ? 'none' : 'block';
    vaultDialogEl('vault-submit').textContent = mode === 'create' ? 'Encrypt and continue' : 'Unlock';
    setVaultError('');
    overlay.style.display = 'flex';
    setTimeout(() => { const i = vaultDialogEl('vault-passphrase'); if (i) i.focus(); }, 40);

    return new Promise(resolve => { vaultUiResolve = resolve; });
}

async function submitVaultDialog() {
    const passphrase = vaultDialogEl('vault-passphrase').value;
    if (!passphrase) { setVaultError('Enter a passphrase.'); return; }

    const submit = vaultDialogEl('vault-submit');
    submit.disabled = true;
    // 600k PBKDF2 iterations take a moment; say so rather than appearing hung.
    submit.textContent = 'Working…';

    try {
        if (vaultUiMode === 'create') {
            const confirmValue = vaultDialogEl('vault-passphrase-confirm').value;
            if (passphrase !== confirmValue) { setVaultError('The two passphrases do not match.'); return; }
            if (passphrase.length < 8) { setVaultError('Use at least 8 characters.'); return; }
            await vaultCreate(passphrase);
            closeVaultDialog(true);
        } else {
            const ok = await vaultUnlock(passphrase);
            if (!ok) { setVaultError('That passphrase did not open the library.'); return; }
            closeVaultDialog(true);
        }
    } catch (e) {
        console.error('Vault operation failed:', e);
        setVaultError('Something went wrong opening the vault.');
    } finally {
        submit.disabled = false;
        submit.textContent = vaultUiMode === 'create' ? 'Encrypt and continue' : 'Unlock';
    }
}

// Ensures the vault is open, prompting only if it is not. `intent` is 'read'
// (there is stored data we want back) or 'write' (we are about to store
// something). A 'read' with no vault is a no-op — nothing to unlock.
async function ensureVaultOpen(intent) {
    if (!vaultSupported()) return false;
    if (vaultIsUnlocked()) return true;

    // 'open' is a deliberate user action — the button that says "open my saved
    // library". It must show the dialog whether or not any vault exists here,
    // because doing nothing when the machine is empty would answer the question
    // "has anyone stored something on this computer?" just as loudly as a count
    // would. With no vaults the unlock simply fails, which is the same outcome,
    // and the same message, as a wrong passphrase.
    if (intent === 'open') return openVaultDialog('unlock');

    if (vaultExists()) return openVaultDialog('unlock');
    if (intent === 'write') return openVaultDialog('create');
    return false;
}

document.addEventListener('DOMContentLoaded', () => {
    const form = vaultDialogEl('vault-form');
    if (form) form.addEventListener('submit', e => { e.preventDefault(); submitVaultDialog(); });

    const skip = vaultDialogEl('vault-skip');
    if (skip) skip.addEventListener('click', () => closeVaultDialog(false));

    const makeNew = vaultDialogEl('vault-new');
    if (makeNew) {
        // Additive, never destructive. The previous version of this button
        // deleted the stored library when someone could not open it — which on a
        // shared machine meant the only way for a second person to use the app
        // was to destroy the first person's data. Creating a slot alongside is
        // strictly better and removes that path entirely. A library can now only
        // be deleted from inside itself, once unlocked.
        makeNew.addEventListener('click', () => {
            vaultUiMode = 'create';
            openVaultDialog('create');
        });
    }
});
