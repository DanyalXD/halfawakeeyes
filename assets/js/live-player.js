(() => {
  // Keep direct video links usable without JavaScript or Firebase.
  const player = document.getElementById('live-player');
  const fallback = document.getElementById('video-fallback');
  const caption = document.getElementById('video-caption');
  const playlist = document.querySelector('.playlist');
  const cover = document.getElementById('play-cover');
  function play() {
    player.play().catch(error => {
      if (error.name !== 'AbortError') fallback.hidden = false;
    });
  }
  if (cover) {
    cover.hidden = false;
    player.controls = false;
    cover.addEventListener('click', play);
  }
  player.addEventListener('playing', () => {
    player.classList.add('started');
    player.controls = true;
    fallback.hidden = true;
    if (cover) {
      if (document.activeElement === cover) player.focus({ preventScroll: true });
      cover.hidden = true;
    }
  });
  player.addEventListener('error', () => {
    player.controls = true;
    if (cover) cover.hidden = true;
    fallback.hidden = false;
  });
  playlist.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!link.hasAttribute('aria-current')) {
      playlist.querySelector('[aria-current]').removeAttribute('aria-current');
      link.setAttribute('aria-current', 'true');
      player.pause();
      player.classList.remove('started');
      fallback.hidden = true;
      fallback.href = player.src = link.href;
      const title = link.querySelector('.track-name').textContent;
      const venue = link.querySelector('small').textContent + ', Glasgow';
      player.dataset.title = title;
      player.setAttribute('aria-label', title + ' live at ' + venue);
      caption.textContent = title + ' · ' + venue;
    }
    if (window.matchMedia('(max-width: 760px)').matches) {
      player.scrollIntoView({ block: 'nearest' });
    }
    if (cover) cover.setAttribute('aria-label', 'Play ' + caption.textContent);
    play();
  });
})();
