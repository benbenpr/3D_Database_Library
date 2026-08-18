// Notes tab: textarea persistence and the .txt/.pdf download buttons.

const notesTextarea = document.getElementById('notes-textarea');

// Pulls the saved notes in once the vault is open. Called at load (a no-op while
// still locked) and again by refreshVaultBackedViews() the moment it opens.
async function loadNotesIntoTextarea() {
    if (!notesTextarea || !vaultIsUnlocked()) return;
    try {
        notesTextarea.value = await loadNotesText();
    } catch (e) {
        console.warn('Could not load saved notes:', e);
    }
}

if (notesTextarea) {
    loadNotesIntoTextarea();

    // Notes are the one thing a user creates directly here rather than uploading,
    // so this is the other honest moment to ask for a passphrase. Asked once per
    // session and only on a real edit — never on load, and never per keystroke.
    let notesVaultPrompted = false;
    notesTextarea.addEventListener('input', async () => {
        if (!vaultIsUnlocked()) {
            if (notesVaultPrompted) return;
            notesVaultPrompted = true;
            // Declining leaves the notes working for this session, unsaved.
            if (!await ensureVaultOpen('write')) return;
        }
        try {
            await saveNotesText(notesTextarea.value);
        } catch (e) {
            console.warn('Could not save notes:', e);
        }
    });
}

const notesDownloadTxtBtn = document.getElementById('notes-download-txt');
if (notesDownloadTxtBtn) {
    notesDownloadTxtBtn.addEventListener('click', () => {
        const text = notesTextarea.value;
        if (!text.trim()) return;
        downloadBlob(new Blob([text], { type: 'text/plain' }), 'library-notes.txt');
    });
}

const notesDownloadPdfBtn = document.getElementById('notes-download-pdf');
if (notesDownloadPdfBtn) {
    notesDownloadPdfBtn.addEventListener('click', () => {
        const text = notesTextarea.value;
        if (!text.trim()) return;
        if (!window.jspdf) {
            alert('PDF export isn\'t available right now — the jsPDF library failed to load.');
            return;
        }
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF();
        const margin = 15;
        const usableWidth = doc.internal.pageSize.getWidth() - margin * 2;
        const pageHeight = doc.internal.pageSize.getHeight();
        const lineHeight = 7;

        doc.setFontSize(14);
        doc.text('Library Notes', margin, margin);
        doc.setFontSize(11);

        const lines = doc.splitTextToSize(text, usableWidth);
        let y = margin + 12;
        lines.forEach(line => {
            if (y > pageHeight - margin) {
                doc.addPage();
                y = margin;
            }
            doc.text(line, margin, y);
            y += lineHeight;
        });

        doc.save('library-notes.pdf');
    });
}
