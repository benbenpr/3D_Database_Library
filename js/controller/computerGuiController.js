// Wiring for the computer GUI's app icons, window controls, and taskbar pill.

document.querySelectorAll('.app-icon').forEach(icon => {
    icon.addEventListener('click', () => openComputerApp(icon.dataset.tab, icon.dataset.label));
});

const computerHomeBtn = document.getElementById('computer-home-btn');
if (computerHomeBtn) computerHomeBtn.addEventListener('click', showComputerHome);

const closeComputerGuiBtn = document.getElementById('close-computer-gui');
if (closeComputerGuiBtn) closeComputerGuiBtn.addEventListener('click', closeComputerGUI);

const minimizeComputerGuiBtn = document.getElementById('minimize-computer-gui');
if (minimizeComputerGuiBtn) minimizeComputerGuiBtn.addEventListener('click', minimizeComputerGUI);

const maximizeComputerGuiBtn = document.getElementById('maximize-computer-gui');
if (maximizeComputerGuiBtn) maximizeComputerGuiBtn.addEventListener('click', toggleMaximizeComputerGUI);

const computerTaskbarRestoreBtn = document.getElementById('computer-taskbar-restore');
if (computerTaskbarRestoreBtn) computerTaskbarRestoreBtn.addEventListener('click', openComputerGUI);

const schemaMapDownloadBtn = document.getElementById('schema-map-download');
if (schemaMapDownloadBtn) schemaMapDownloadBtn.addEventListener('click', downloadSchemaMapPng);
