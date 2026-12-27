(() => {
  const dialog = document.getElementById('characterMovie');
  const video = dialog.querySelector('video');
  document.getElementById('watchCharacter').addEventListener('click', () => {
    dialog.showModal();
    video.play().catch(() => video.focus());
  });
  dialog.addEventListener('keydown', event => event.stopPropagation());
  dialog.addEventListener('close', () => {
    video.pause();
    video.currentTime = 0;
  });
})();
