// Notes tab: textarea persistence and the .txt/.pdf download buttons.

const notesTextarea = document.getElementById('notes-textarea');
if (notesTextarea) {
    try {
        notesTextarea.value = localStorage.getItem(NOTES_STORAGE_KEY) || '';
    } catch (e) {
        console.warn('Could not load saved notes:', e);
    }
    notesTextarea.addEventListener('input', () => {
        try {
            localStorage.setItem(NOTES_STORAGE_KEY, notesTextarea.value);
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
