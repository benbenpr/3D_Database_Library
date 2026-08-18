// Encrypted-at-rest storage for everything this app persists.
//
// DESIGN — envelope encryption with two non-extractable keys, one vault per person.
//
// A random 256-bit Data Encryption Key (DEK) encrypts the records. The DEK is
// itself wrapped by a Key Encryption Key (KEK) derived from a passphrase with
// PBKDF2, and only the *wrapped* DEK is written to disk. On unlock, the
// passphrase rebuilds the KEK, which unwraps the DEK into memory for the session
// and nothing more.
//
// Why not simply keep a usable key in IndexedDB, as a transparent scheme would:
// a key that can decrypt without the passphrase makes the passphrase decorative,
// because whoever holds the browser profile holds that key. The weakest layer
// decides. Wrapping is what lets both properties hold at once.
//
// What each layer buys:
//
//   * The passphrase protects the data at rest. Without it the wrapped DEK is
//     inert and the records are unreadable.
//   * Non-extractability protects the key material from JavaScript. Both keys
//     are created with extractable: false, so script on this origin can *use*
//     them while the page is open but cannot read their bytes out and carry them
//     off for offline decryption.
//
// MULTIPLE VAULTS — the shared machine.
//
// The first version of this held exactly one vault per origin, which quietly
// broke the case that motivated encrypting anything at all. Two people using the
// same computer would each meet the other's locked vault, and the only ways
// forward were to work without saving or to destroy the other's library. So a
// vault is now one slot among many: each has its own random id, its own salt,
// its own DEK, and its own set of records.
//
// A passphrase is the only identifier. There are no names or labels anywhere,
// because a list of names on the unlock screen would tell anyone who walks up
// who else uses this machine — which is exactly the thing a person on a shared
// computer is trying not to broadcast. Unlocking tries the passphrase against
// every slot and opens whichever one it fits; if it fits none, that is reported
// as "no library opened", not as "wrong password for Maria".
//
// The cost is one PBKDF2 derivation per slot per unlock attempt. At the measured
// ~90ms per derivation this is imperceptible for the handful of people who
// realistically share a machine, and MAX_UNLOCK_SLOTS caps the worst case.
//
// Threat model, stated plainly: this protects data at rest. It does not protect
// against someone who can make you type your passphrase, nor against script
// injected into the page while a vault is open.

const VAULT_SLOT_PREFIX = 'db3dview_vault_';
const VAULT_FORMAT_VERSION = 1;

// OWASP's 2023 floor for PBKDF2-HMAC-SHA256. Paid once per unlock, not per read.
const VAULT_PBKDF2_ITERATIONS = 600000;
const VAULT_CHECK_PLAINTEXT = 'db3dview-vault-ok';
// A stop against a profile stuffed with slots turning every unlock into a stall.
const MAX_UNLOCK_SLOTS = 24;

// The unwrapped DEK and the slot it belongs to, for this session only.
let vaultDek = null;
let vaultSlot = null;

const vaultCrypto = (window.crypto && window.crypto.subtle) ? window.crypto.subtle : null;

function vaultSupported() {
    // Browsers only expose SubtleCrypto in secure contexts. http://127.0.0.1 and
    // http://localhost count as secure origins precisely so local development
    // can use it; any other plain-http host will not.
    return !!vaultCrypto;
}

// --- byte/base64 helpers ------------------------------------------------
function bytesToBase64(bytes) {
    let binary = '';
    const view = new Uint8Array(bytes);
    const CHUNK = 0x8000;   // avoid blowing the argument limit on large records
    for (let i = 0; i < view.length; i += CHUNK) {
        binary += String.fromCharCode.apply(null, view.subarray(i, i + CHUNK));
    }
    return btoa(binary);
}

function base64ToBytes(b64) {
    const binary = atob(b64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
}

// --- slots --------------------------------------------------------------

// Scanned from localStorage rather than kept in an index, so there is no second
// list that can drift out of step with the records it claims to describe.
function listVaultSlots() {
    const slots = [];
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key && key.startsWith(VAULT_SLOT_PREFIX)) {
                slots.push(key.slice(VAULT_SLOT_PREFIX.length));
            }
        }
    } catch (e) {
        console.warn('Could not enumerate vaults:', e);
    }
    return slots.sort();
}

function vaultCount() {
    return listVaultSlots().length;
}

function vaultExists() {
    return vaultCount() > 0;
}

function vaultIsUnlocked() {
    return vaultDek !== null;
}

function activeVaultSlot() {
    return vaultSlot;
}

function vaultLock() {
    vaultDek = null;
    vaultSlot = null;
}

function readVaultRecord(slot) {
    try {
        const raw = localStorage.getItem(VAULT_SLOT_PREFIX + slot);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        console.warn('Could not read vault record', slot, e);
        return null;
    }
}

// --- key derivation -----------------------------------------------------

// `iterations` is passed in rather than read from the constant, because an
// existing vault must be opened with the count it was created under. Reading the
// constant here would mean that raising it — which is a thing you want to be able
// to do as hardware gets faster — silently made every stored library unopenable.
async function deriveKek(passphrase, salt, iterations) {
    const material = await vaultCrypto.importKey(
        'raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']
    );
    return vaultCrypto.deriveKey(
        { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
        material,
        { name: 'AES-KW', length: 256 },
        false,                       // the KEK is non-extractable too
        ['wrapKey', 'unwrapKey']
    );
}

// --- creating and opening ----------------------------------------------

// Creates a NEW vault slot alongside any that already exist and opens it. This
// never touches another slot, so a second person on a shared machine can make
// their own library without being able to harm the first.
async function vaultCreate(passphrase) {
    if (!vaultSupported()) throw new Error('WebCrypto is unavailable');

    const slot = bytesToBase64(window.crypto.getRandomValues(new Uint8Array(9)))
        .replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);

    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const kek = await deriveKek(passphrase, salt, VAULT_PBKDF2_ITERATIONS);

    // The DEK has to be extractable for the single moment it is wrapped — that
    // is a requirement of wrapKey. It is then re-imported non-extractable for
    // actual use, and the extractable handle and its bytes are dropped.
    const dekBytes = window.crypto.getRandomValues(new Uint8Array(32));
    const wrappable = await vaultCrypto.importKey('raw', dekBytes, 'AES-GCM', true, ['encrypt', 'decrypt']);
    const wrapped = await vaultCrypto.wrapKey('raw', wrappable, kek, 'AES-KW');

    vaultDek = await vaultCrypto.importKey('raw', dekBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
    vaultSlot = slot;
    dekBytes.fill(0);

    // A known plaintext, encrypted under the DEK, so a wrong passphrase can be
    // reported as wrong instead of surfacing as corrupt data later on.
    const check = await vaultEncrypt(VAULT_CHECK_PLAINTEXT);

    localStorage.setItem(VAULT_SLOT_PREFIX + slot, JSON.stringify({
        v: VAULT_FORMAT_VERSION,
        kdf: 'PBKDF2-SHA256',
        iter: VAULT_PBKDF2_ITERATIONS,
        salt: bytesToBase64(salt),
        dek: bytesToBase64(wrapped),
        check
    }));
    return slot;
}

// Tries the passphrase against every stored slot and opens whichever it fits.
// Returns true on success. A failure is indistinguishable from "no vault of
// yours is here", deliberately.
async function vaultUnlock(passphrase) {
    if (!vaultSupported()) return false;

    const slots = listVaultSlots().slice(0, MAX_UNLOCK_SLOTS);
    for (const slot of slots) {
        const record = readVaultRecord(slot);
        if (!record || record.v !== VAULT_FORMAT_VERSION) continue;

        try {
            // The stored count, not the current constant.
            const iterations = Number(record.iter) || VAULT_PBKDF2_ITERATIONS;
            const kek = await deriveKek(passphrase, base64ToBytes(record.salt), iterations);
            const dek = await vaultCrypto.unwrapKey(
                'raw', base64ToBytes(record.dek), kek, 'AES-KW',
                { name: 'AES-GCM', length: 256 },
                false,               // unwrapped non-extractable: bytes stay out of JS
                ['encrypt', 'decrypt']
            );

            vaultDek = dek;
            vaultSlot = slot;

            // AES-KW authenticates, so a wrong passphrase normally fails at
            // unwrap. The check record covers the remaining case of a corrupted
            // vault whose wrap still verifies.
            const probe = await vaultDecrypt(record.check);
            if (probe === VAULT_CHECK_PLAINTEXT) return true;
            vaultLock();
        } catch (e) {
            // Wrong slot for this passphrase; keep trying the others.
            vaultLock();
        }
    }
    return false;
}

// Removes the vault the caller currently holds open, and nothing else. There is
// deliberately no way to delete a slot you cannot open: that is what stops one
// person wiping another's library.
function vaultDestroyActive() {
    if (!vaultSlot) return false;
    const slot = vaultSlot;
    try {
        localStorage.removeItem(VAULT_SLOT_PREFIX + slot);
    } catch (e) {
        console.warn('Could not remove the vault record:', e);
    }
    vaultLock();
    return slot;
}

// --- record encryption --------------------------------------------------

// A fresh IV per record: GCM's security collapses if an IV is ever reused under
// the same key, and these records are rewritten constantly.
async function vaultEncrypt(plaintext) {
    if (!vaultDek) throw new Error('The vault is locked');
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const ct = await vaultCrypto.encrypt(
        { name: 'AES-GCM', iv }, vaultDek, new TextEncoder().encode(plaintext)
    );
    return { iv: bytesToBase64(iv), ct: bytesToBase64(ct) };
}

async function vaultDecrypt(record) {
    if (!vaultDek) throw new Error('The vault is locked');
    if (!record || !record.iv || !record.ct) throw new Error('Malformed record');
    const plain = await vaultCrypto.decrypt(
        { name: 'AES-GCM', iv: base64ToBytes(record.iv) }, vaultDek, base64ToBytes(record.ct)
    );
    return new TextDecoder().decode(plain);
}
