// Wiring for the Help/FAQ modal open buttons and the librarian bubble's dismiss button.

const landingHelpBtn = document.getElementById('help-btn');
if (landingHelpBtn) landingHelpBtn.addEventListener('click', openFaqModal);

const ingameHelpBtn = document.getElementById('ingame-help-btn');
if (ingameHelpBtn) ingameHelpBtn.addEventListener('click', openFaqModal);

const closeFaqBtn = document.getElementById('close-faq');
if (closeFaqBtn) closeFaqBtn.addEventListener('click', closeFaqModal);

const faqModalEl = document.getElementById('faq-modal');
if (faqModalEl) {
    faqModalEl.addEventListener('click', (e) => {
        if (e.target === faqModalEl) closeFaqModal();
    });
}

const librarianBubbleDismissBtn = document.getElementById('librarian-bubble-dismiss');
if (librarianBubbleDismissBtn) librarianBubbleDismissBtn.addEventListener('click', dismissLibrarianBubble);
