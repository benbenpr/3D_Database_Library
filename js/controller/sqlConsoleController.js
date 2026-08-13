// SQL Console: running queries against the live database, the AI Assist
// side panel, and the query history side panel.

function runSqlConsoleQuery() {
    const input = document.getElementById('sql-console-input');
    const statusEl = document.getElementById('sql-console-status');
    const resultsEl = document.getElementById('sql-console-results');
    const sql = input.value.trim();
    if (!sql) return;

    resultsEl.innerHTML = '';

    if (!sqlDb) {
        statusEl.textContent = 'No live database yet — upload a SQL file first.';
        statusEl.className = 'sql-console-error';
        return;
    }

    try {
        const start = performance.now();
        const results = sqlDb.exec(sql);
        const ms = (performance.now() - start).toFixed(1);

        if (results.length === 0) {
            statusEl.textContent = `Query OK (${ms}ms) — no rows returned`;
            statusEl.className = 'sql-console-ok';
            saveSqlHistoryEntry({ query: sql, ok: true, summary: 'OK — no rows returned', time: new Date().toLocaleTimeString() });
            return;
        }

        results.forEach(res => renderSqlResultTable(resultsEl, res.columns, res.values));
        const totalRows = results.reduce((sum, r) => sum + r.values.length, 0);
        statusEl.textContent = `${totalRows} row(s) in ${ms}ms`;
        statusEl.className = 'sql-console-ok';
        saveSqlHistoryEntry({ query: sql, ok: true, summary: `${totalRows} row(s)`, time: new Date().toLocaleTimeString() });
    } catch (e) {
        statusEl.textContent = e.message;
        statusEl.className = 'sql-console-error';
        saveSqlHistoryEntry({ query: sql, ok: false, summary: e.message, time: new Date().toLocaleTimeString() });
    }
}

const sqlConsoleRunBtn = document.getElementById('sql-console-run');
if (sqlConsoleRunBtn) sqlConsoleRunBtn.addEventListener('click', runSqlConsoleQuery);

const sqlConsoleInput = document.getElementById('sql-console-input');
if (sqlConsoleInput) {
    sqlConsoleInput.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            runSqlConsoleQuery();
        }
    });
}

async function sendSqlAiMessage(text) {
    if (!text.trim() || sqlAiPending || !sqlDb) return;
    const tables = Object.values(tableObjects).map(o => o.data);
    const historyForRequest = sqlAiHistory.slice();
    sqlAiHistory.push({ role: 'user', content: text.trim() });
    sqlAiPending = true;
    renderSqlAiMessages();

    try {
        const reply = await chatTable({ tables, history: historyForRequest, message: text.trim(), mode: 'sql' });
        sqlAiHistory.push({ role: 'assistant', content: reply });
    } catch (err) {
        console.error(err);
        sqlAiHistory.push({ role: 'assistant', content: 'Could not reach Ollama. Is the local server running?' });
    } finally {
        sqlAiPending = false;
        renderSqlAiMessages();
    }
}

const sqlAiForm = document.getElementById('sql-ai-form');
if (sqlAiForm) {
    sqlAiForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = document.getElementById('sql-ai-input');
        const text = input.value;
        if (!text.trim()) return;
        input.value = '';
        sendSqlAiMessage(text);
    });
}

// Only one of the AI Assist / History side panels is open at a time, to
// keep the console tab's limited vertical space usable.
function toggleSqlPanel(panelId) {
    ['sql-ai-panel', 'sql-history-panel'].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle('visible', id === panelId ? !el.classList.contains('visible') : false);
    });
}

const sqlAiToggleBtn = document.getElementById('sql-ai-toggle');
if (sqlAiToggleBtn) {
    sqlAiToggleBtn.addEventListener('click', () => {
        toggleSqlPanel('sql-ai-panel');
        if (document.getElementById('sql-ai-panel').classList.contains('visible')) renderSqlAiMessages();
    });
}

const sqlHistoryToggleBtn = document.getElementById('sql-history-toggle');
if (sqlHistoryToggleBtn) {
    sqlHistoryToggleBtn.addEventListener('click', () => {
        toggleSqlPanel('sql-history-panel');
        if (document.getElementById('sql-history-panel').classList.contains('visible')) renderSqlHistoryList();
    });
}
