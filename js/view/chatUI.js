// Chat-bubble rendering for the per-table chat/quiz, the SQL Console's AI
// Assist, and the whole-database quiz/chat.

// Assistant replies (not user messages, not the "Thinking…" placeholder) get a
// small save button that appends the reply to the Notes tab — `contextLabel` is
// the note's header (e.g. a table name, or "Whole Database").
function createChatBubbleEl(turn, contextLabel, isTyping = false) {
    const bubble = document.createElement('div');
    bubble.className = `ai-chat-bubble ${turn.role === 'user' ? 'ai-chat-user' : 'ai-chat-assistant'}${isTyping ? ' ai-chat-typing' : ''}`;

    const textSpan = document.createElement('span');
    textSpan.className = 'ai-chat-bubble-text';
    textSpan.textContent = turn.content;
    bubble.appendChild(textSpan);

    if (turn.role === 'assistant' && !isTyping) {
        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'ai-chat-save-btn';
        saveBtn.title = 'Save this answer to Notes';
        const icon = document.createElement('img');
        icon.src = '/objects/icons_svg/book-write-svgrepo-com.svg';
        icon.alt = '';
        saveBtn.appendChild(icon);
        saveBtn.addEventListener('click', () => {
            saveTextToNotes(turn.content, contextLabel);
            saveBtn.classList.add('saved');
            setTimeout(() => saveBtn.classList.remove('saved'), 1400);
        });
        bubble.appendChild(saveBtn);
    }

    return bubble;
}

function renderChatMessages() {
    const container = document.getElementById('ai-chat-messages');
    if (!container) return;
    container.innerHTML = '';

    if (chatHistory.length === 0 && !chatPending) {
        const hint = document.createElement('div');
        hint.className = 'ai-chat-hint';
        if (!currentSelectedTable) {
            hint.textContent = 'Select a table to start chatting.';
        } else if (chatMode === 'quiz') {
            hint.textContent = `Quiz mode — press "🎯 Quiz Me" to get your first question about "${currentSelectedTable.name}".`;
        } else {
            hint.textContent = `Ask a question about "${currentSelectedTable.name}" — e.g. "what is this table for?"`;
        }
        container.appendChild(hint);
    }

    const contextLabel = currentSelectedTable ? currentSelectedTable.name : 'Table chat';
    chatHistory.forEach(turn => {
        container.appendChild(createChatBubbleEl(turn, contextLabel));
    });

    if (chatPending) {
        container.appendChild(createChatBubbleEl({ role: 'assistant', content: 'Thinking…' }, contextLabel, true));
    }

    container.scrollTop = container.scrollHeight;

    const sendBtn = document.getElementById('ai-chat-send');
    const input = document.getElementById('ai-chat-input');
    if (sendBtn) sendBtn.disabled = chatPending;
    if (input) input.disabled = chatPending;
}

// Swaps the per-table quiz button between its "target" (start quiz) and "chat
// bubble" (exit quiz, back to Q&A) icon states — shared by every place that
// resets or toggles this button.
function setAiQuizBtnLabel(btn, isQuizMode) {
    btn.innerHTML = isQuizMode
        ? '<img class="svg-icon" src="/objects/icons_svg/chat-chat-svgrepo-com.svg" alt="">Exit Quiz'
        : '<img class="svg-icon" src="/objects/icons_svg/target-svgrepo-com.svg" alt="">Quiz Me';
}

function extractSqlFromReply(text) {
    const match = text.match(/```sql\s*([\s\S]*?)```/i) || text.match(/```\s*([\s\S]*?)```/);
    return match ? match[1].trim() : null;
}

function createSqlAiBubbleEl(turn, isTyping = false) {
    const bubble = createChatBubbleEl(turn, 'SQL Assist', isTyping);
    if (turn.role === 'assistant' && !isTyping) {
        const sql = extractSqlFromReply(turn.content);
        if (sql) {
            const useBtn = document.createElement('button');
            useBtn.type = 'button';
            useBtn.className = 'ai-chat-save-btn';
            useBtn.title = 'Insert this query into the console';
            const icon = document.createElement('img');
            icon.src = '/objects/kenney_ui-pack/PNG/Extra/Default/icon_play_light.png';
            icon.alt = '';
            useBtn.appendChild(icon);
            useBtn.addEventListener('click', () => {
                document.getElementById('sql-console-input').value = sql;
                useBtn.classList.add('saved');
                setTimeout(() => useBtn.classList.remove('saved'), 1400);
            });
            bubble.appendChild(useBtn);
        }
    }
    return bubble;
}

function renderSqlAiMessages() {
    const container = document.getElementById('sql-ai-messages');
    if (!container) return;
    container.innerHTML = '';

    if (sqlAiHistory.length === 0 && !sqlAiPending) {
        const hint = document.createElement('div');
        hint.className = 'ai-chat-hint';
        hint.textContent = sqlDb
            ? 'Describe what you want to query, e.g. "show me the 5 newest orders".'
            : 'Upload a schema first to get query help.';
        container.appendChild(hint);
    }

    sqlAiHistory.forEach(turn => container.appendChild(createSqlAiBubbleEl(turn)));
    if (sqlAiPending) container.appendChild(createSqlAiBubbleEl({ role: 'assistant', content: 'Thinking…' }, true));
    container.scrollTop = container.scrollHeight;

    const input = document.getElementById('sql-ai-input');
    const sendBtn = document.getElementById('sql-ai-send');
    const ready = !!sqlDb;
    if (input) input.disabled = sqlAiPending || !ready;
    if (sendBtn) sendBtn.disabled = sqlAiPending || !ready;
}

function renderSqlHistoryList() {
    const container = document.getElementById('sql-history-list');
    if (!container) return;
    container.innerHTML = '';

    if (sqlQueryHistory.length === 0) {
        const hint = document.createElement('div');
        hint.className = 'ai-chat-hint';
        hint.textContent = 'No queries run yet.';
        container.appendChild(hint);
        return;
    }

    sqlQueryHistory.forEach(entry => {
        const item = document.createElement('div');
        item.className = 'sql-history-item';

        const head = document.createElement('div');
        head.className = 'sql-history-item-head';
        const statusDot = document.createElement('span');
        statusDot.className = `sql-history-status ${entry.ok ? 'ok' : 'error'}`;
        head.appendChild(statusDot);
        const summary = document.createElement('span');
        summary.className = 'sql-history-summary';
        summary.textContent = entry.summary;
        head.appendChild(summary);
        const time = document.createElement('span');
        time.className = 'sql-history-time';
        time.textContent = entry.time;
        head.appendChild(time);
        item.appendChild(head);

        const code = document.createElement('pre');
        code.className = 'sql-history-code';
        code.textContent = entry.query;
        item.appendChild(code);

        item.title = 'Click to load this query into the console';
        item.addEventListener('click', () => {
            document.getElementById('sql-console-input').value = entry.query;
        });
        container.appendChild(item);
    });
}

function renderDbQuizMessages() {
    const container = document.getElementById('db-quiz-messages');
    if (!container) return;
    container.innerHTML = '';

    if (dbQuizHistory.length === 0 && !dbQuizPending) {
        const hint = document.createElement('div');
        hint.className = 'ai-chat-hint';
        hint.textContent = Object.keys(tableObjects).length === 0
            ? 'Upload a schema first to start a quiz.'
            : 'Press "▶ Start Quiz" for a question about your whole database.';
        container.appendChild(hint);
    }

    dbQuizHistory.forEach(turn => {
        const bubble = document.createElement('div');
        bubble.className = `ai-chat-bubble ${turn.role === 'user' ? 'ai-chat-user' : 'ai-chat-assistant'}`;
        bubble.textContent = turn.content;
        container.appendChild(bubble);
    });

    if (dbQuizPending) {
        const bubble = document.createElement('div');
        bubble.className = 'ai-chat-bubble ai-chat-assistant ai-chat-typing';
        bubble.textContent = 'Thinking…';
        container.appendChild(bubble);
    }

    container.scrollTop = container.scrollHeight;

    const input = document.getElementById('db-quiz-input');
    const sendBtn = document.getElementById('db-quiz-send');
    const started = dbQuizHistory.length > 0;
    if (input) input.disabled = dbQuizPending || !started;
    if (sendBtn) sendBtn.disabled = dbQuizPending || !started;
}

function renderDbChatMessages() {
    const container = document.getElementById('db-chat-messages');
    if (!container) return;
    container.innerHTML = '';

    if (dbChatHistory.length === 0 && !dbChatPending) {
        const hint = document.createElement('div');
        hint.className = 'ai-chat-hint';
        hint.textContent = Object.keys(tableObjects).length === 0
            ? 'Upload a schema first to start chatting.'
            : 'Ask a question about your whole database — e.g. "how are these tables related?"';
        container.appendChild(hint);
    }

    dbChatHistory.forEach(turn => {
        container.appendChild(createChatBubbleEl(turn, 'Whole Database'));
    });

    if (dbChatPending) {
        container.appendChild(createChatBubbleEl({ role: 'assistant', content: 'Thinking…' }, 'Whole Database', true));
    }

    container.scrollTop = container.scrollHeight;

    const input = document.getElementById('db-chat-input');
    const sendBtn = document.getElementById('db-chat-send');
    const ready = Object.keys(tableObjects).length > 0;
    if (input) input.disabled = dbChatPending || !ready;
    if (sendBtn) sendBtn.disabled = dbChatPending || !ready;
}
