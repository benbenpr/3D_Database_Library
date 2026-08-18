// Computer GUI shell: behaves like a small desktop OS — a wallpapered home
// screen of app icons, tapping one "launches" it (brief loading spinner)
// full-screen with a back button to return home, and the window itself can be
// minimized (to a restore pill floating over the 3D scene), maximized, or closed.

let computerMinimized = false;
let computerAppLoadTimer = null;

function showComputerAppLoading(label) {
    const overlay = document.getElementById('computer-app-loading');
    const labelEl = document.getElementById('computer-app-loading-label');
    if (labelEl) labelEl.textContent = `Opening ${label}…`;
    if (overlay) overlay.classList.add('visible');
}

function hideComputerAppLoading() {
    const overlay = document.getElementById('computer-app-loading');
    if (overlay) overlay.classList.remove('visible');
}

function openComputerApp(tabName, label) {
    document.getElementById('computer-home-screen').style.display = 'none';
    document.getElementById('computer-gui-body').style.display = 'none';
    document.querySelectorAll('.computer-tab-panel').forEach(panel => panel.classList.remove('active'));
    document.getElementById('computer-home-btn').style.display = 'inline-flex';
    document.getElementById('computer-gui-title-text').textContent = label;

    showComputerAppLoading(label);
    clearTimeout(computerAppLoadTimer);
    computerAppLoadTimer = setTimeout(() => {
        hideComputerAppLoading();
        document.getElementById('computer-gui-body').style.display = 'block';
        document.querySelectorAll('.computer-tab-panel').forEach(panel => panel.classList.toggle('active', panel.id === `tab-${tabName}`));
        if (tabName === 'schema-map') renderSchemaMap();
        else if (tabName === 'quiz') renderDbQuizMessages();
        else if (tabName === 'db-chat') renderDbChatMessages();
    }, 450);
}

function showComputerHome() {
    clearTimeout(computerAppLoadTimer);
    hideComputerAppLoading();
    document.getElementById('computer-home-screen').style.display = 'grid';
    document.getElementById('computer-gui-body').style.display = 'none';
    document.querySelectorAll('.computer-tab-panel').forEach(panel => panel.classList.remove('active'));
    document.getElementById('computer-home-btn').style.display = 'none';
    document.getElementById('computer-gui-title-text').textContent = 'Library Terminal';
}

// Brief "waking up" animation played each time the terminal is opened fresh
// (not when restoring from a minimize) — a progress bar filling in, like a
// monitor booting.
function playComputerBootAnimation() {
    const boot = document.getElementById('computer-boot-screen');
    const fill = document.getElementById('computer-boot-bar-fill');
    if (!boot || !fill) return;
    fill.style.transition = 'none';
    fill.style.width = '0%';
    boot.classList.add('visible');
    requestAnimationFrame(() => {
        requestAnimationFrame(() => {
            fill.style.transition = 'width 0.75s ease';
            fill.style.width = '100%';
        });
    });
    setTimeout(() => boot.classList.remove('visible'), 820);
}

function showComputerTaskbar() {
    const bar = document.getElementById('computer-taskbar');
    if (bar) bar.classList.add('visible');
}

function hideComputerTaskbar() {
    const bar = document.getElementById('computer-taskbar');
    if (bar) bar.classList.remove('visible');
}

function openComputerGUI() {
    document.exitPointerLock();
    const guiEl = document.getElementById('computer-gui');
    guiEl.classList.add('open');

    if (computerMinimized) {
        // Resume exactly where the terminal was left, no reboot/home reset.
        computerMinimized = false;
        hideComputerTaskbar();
        return;
    }

    showComputerHome();
    playComputerBootAnimation();
}

function closeComputerGUI() {
    const guiEl = document.getElementById('computer-gui');
    guiEl.classList.remove('open');
    guiEl.classList.remove('minimized');
    computerMinimized = false;
    hideComputerTaskbar();
    clearTimeout(computerAppLoadTimer);
    hideComputerAppLoading();
}

function minimizeComputerGUI() {
    const guiEl = document.getElementById('computer-gui');
    guiEl.classList.remove('open');
    computerMinimized = true;
    showComputerTaskbar();
}

function toggleMaximizeComputerGUI() {
    document.getElementById('computer-gui-content').classList.toggle('maximized');
}
