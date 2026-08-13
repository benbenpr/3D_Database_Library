// Per-table chat ("Ask about this table") and its Quiz Me mode.

async function sendChatMessage(text) {
    if (!currentSelectedTable || !text.trim() || chatPending) return;

    const historyForRequest = chatHistory.slice();
    chatHistory.push({ role: 'user', content: text.trim() });
    chatPending = true;
    renderChatMessages();

    try {
        const reply = await chatTable({
            table_name: currentSelectedTable.name,
            columns: currentSelectedTable.columns,
            history: historyForRequest,
            message: text.trim(),
            mode: chatMode
        });
        chatHistory.push({ role: 'assistant', content: reply });
    } catch (err) {
        console.error(err);
        chatHistory.push({ role: 'assistant', content: 'Could not reach Ollama. Is the local server running?' });
    } finally {
        chatPending = false;
        renderChatMessages();
    }
}

async function startQuiz() {
    if (!currentSelectedTable || chatPending) return;

    chatMode = 'quiz';
    chatHistory = [];
    chatPending = true;
    renderChatMessages();

    try {
        const reply = await chatTable({
            table_name: currentSelectedTable.name,
            columns: currentSelectedTable.columns,
            history: [],
            message: 'Please start the quiz.',
            mode: 'quiz'
        });
        chatHistory.push({ role: 'assistant', content: reply });
    } catch (err) {
        console.error(err);
        chatHistory.push({ role: 'assistant', content: 'Could not reach Ollama. Is the local server running?' });
    } finally {
        chatPending = false;
        renderChatMessages();
    }
}

const aiQuizBtn = document.getElementById('ai-quiz-btn');
if (aiQuizBtn) {
    aiQuizBtn.addEventListener('click', () => {
        if (chatMode === 'quiz') {
            chatMode = 'chat';
            chatHistory = [];
            chatPending = false;
            setAiQuizBtnLabel(aiQuizBtn, false);
            aiQuizBtn.classList.remove('active');
            renderChatMessages();
        } else {
            setAiQuizBtnLabel(aiQuizBtn, true);
            aiQuizBtn.classList.add('active');
            startQuiz();
        }
    });
}

const aiChatForm = document.getElementById('ai-chat-form');
if (aiChatForm) {
    aiChatForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('ai-chat-input');
        const text = input.value;
        if (!text.trim() || chatPending) return;
        input.value = '';
        sendChatMessage(text);
    });
}
