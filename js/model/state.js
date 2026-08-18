// Shared mutable state read/written across multiple view/controller files.
// Feature-local state (used within a single file) lives next to the code that
// owns it instead of being duplicated in here.

const tableObjects = {};
const interactiveMeshes = [];
let incomingRelationsIndex = {}; // tableName -> [{ from_table, foreign_key }] (who references this table)

let libraryRoomGroup = null;
let roomBounds = { width: 300, depth: 300 };
let obstacles = []; // colliders: { x, z, radius } or { x, z, halfW, halfD }
// Where each table's bookshelf goes, one entry per table, in table order.
// Produced by buildLibraryEnvironment (which owns the bay layout) and consumed
// by build3DLibrary and the clutter placement, so the positions are derived once
// rather than by three separate copies of the same formula.
let shelfSlots = []; // { x, z, side }

// viewMode: 'walking' (free-roam) | 'transitioning' (camera animating) | 'shelf' (inspecting shelf, books clickable) | 'book' (a book is open)
let viewMode = 'walking';

const mouseNDC = new THREE.Vector2();

const player = {
    // Placeholder only. buildLibraryEnvironment moves the reader to the entrance
    // bay of whatever hall it just built — a fixed z here cannot be right, since
    // the hall's length now depends on the schema.
    position: new THREE.Vector3(0, 0, 18),
    velocity: new THREE.Vector3(),
    height: 1.7,
    speed: 12.0,
    isFirstPerson: true
};
let isPointerLocked = false;
let pitch = 0;
let yaw = 0;

// Selected-table info panel chat (Ask about this table / Quiz Me)
let currentSelectedTable = null;
let chatHistory = []; // [{ role: 'user'|'assistant', content }]
let chatPending = false;
let chatMode = 'chat'; // 'chat' | 'quiz'

// Whole-database quiz/chat (computer GUI tabs) — dbQuizHistory is reset from
// build3DLibrary() when a new schema is loaded, which is why it lives here
// rather than local to its controller.
let dbQuizHistory = [];
let dbQuizPending = false;
let dbChatHistory = [];
let dbChatPending = false;

// SQL Console AI Assist chat
let sqlAiHistory = [];
let sqlAiPending = false;
