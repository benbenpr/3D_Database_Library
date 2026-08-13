// Thin wrappers around the FastAPI backend endpoints.

async function parseSqlFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/parse-sql', { method: 'POST', body: formData });
    if (!response.ok) throw new Error('Backend parsing error');
    return response.json();
}

// Shared by the per-table chat/quiz, the SQL console's AI Assist, and the
// whole-database chat/quiz — they all hit the same endpoint, only the payload
// shape (table_name+columns vs. tables) and mode differ.
async function chatTable(payload) {
    const res = await fetch('/api/chat-table', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Ollama request failed');
    const data = await res.json();
    return data.reply || 'No response from Ollama.';
}
