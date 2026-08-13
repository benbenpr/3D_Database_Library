// Whole-database quiz and whole-database chat (computer GUI tabs) — same idea
// as the per-table versions, but scoped to every table + relation at once.

async function requestDbQuizTurn(history, message) {
    const tables = Object.values(tableObjects).map(o => o.data);
    dbQuizPending = true;
    renderDbQuizMessages();

    try {
        const reply = await chatTable({ tables, history, message, mode: 'quiz' });
        dbQuizHistory.push({ role: 'assistant', content: reply });
    } catch (err) {
        console.error(err);
        dbQuizHistory.push({ role: 'assistant', content: 'Could not reach Ollama. Is the local server running?' });
    } finally {
        dbQuizPending = false;
        renderDbQuizMessages();
    }
}

function startDbQuiz() {
    if (Object.keys(tableObjects).length === 0 || dbQuizPending) return;
    dbQuizHistory = [];
    requestDbQuizTurn([], 'Please start the quiz.');
}

function sendDbQuizMessage(text) {
    if (!text.trim() || dbQuizPending || dbQuizHistory.length === 0) return;
    const historyForRequest = dbQuizHistory.slice();
    dbQuizHistory.push({ role: 'user', content: text.trim() });
    requestDbQuizTurn(historyForRequest, text.trim());
}

const dbQuizStartBtn = document.getElementById('db-quiz-start');
if (dbQuizStartBtn) dbQuizStartBtn.addEventListener('click', startDbQuiz);

const dbQuizForm = document.getElementById('db-quiz-form');
if (dbQuizForm) {
    dbQuizForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('db-quiz-input');
        const text = input.value;
        if (!text.trim()) return;
        input.value = '';
        sendDbQuizMessage(text);
    });
}

async function sendDbChatMessage(text) {
    if (!text.trim() || dbChatPending || Object.keys(tableObjects).length === 0) return;
    const tables = Object.values(tableObjects).map(o => o.data);
    const historyForRequest = dbChatHistory.slice();
    dbChatHistory.push({ role: 'user', content: text.trim() });
    dbChatPending = true;
    renderDbChatMessages();

    try {
        const reply = await chatTable({ tables, history: historyForRequest, message: text.trim(), mode: 'chat' });
        dbChatHistory.push({ role: 'assistant', content: reply });
    } catch (err) {
        console.error(err);
        dbChatHistory.push({ role: 'assistant', content: 'Could not reach Ollama. Is the local server running?' });
    } finally {
        dbChatPending = false;
        renderDbChatMessages();
    }
}

const dbChatForm = document.getElementById('db-chat-form');
if (dbChatForm) {
    dbChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('db-chat-input');
        const text = input.value;
        if (!text.trim()) return;
        input.value = '';
        sendDbChatMessage(text);
    });
}
