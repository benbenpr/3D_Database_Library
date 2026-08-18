// Bootstrap: builds the default (empty) library, wires the resize handler,
// and starts the render/game loop. Loaded last, after every model/view/controller file.

const clock = new THREE.Clock();

window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();
    updateAdaptiveResolution(delta);

    const homeScreen = document.getElementById('home-screen');
    if (homeScreen && homeScreen.style.visibility === 'hidden') {
        if (viewMode === 'walking') {
            updatePlayer(delta);
            updateShelfLights(player.position.x, player.position.z);
        } else {
            updateCameraTransition(delta);
            updateBookAnim(delta);
        }
        updateDust(delta, clock.elapsedTime);
        updateLibrarianBubble();
        updateShelfHighlightPulse(clock.elapsedTime);
    }

    if (composer) {
        composer.render();
    } else {
        renderer.render(scene, camera);
    }
}

buildLibraryEnvironment(4);
animate();
