const CLIP_START_SEC = 135; // 2:15
const CLIP_END_SEC = 165;   // 2:45
const CLIP_DURATION = CLIP_END_SEC - CLIP_START_SEC; // 30s

function formatTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/**
 * Initializes the glass audio deck locked exclusively to the 2:15–2:45 clip.
 */
export function initAudioDeck() {
  const deck = document.getElementById('music-deck');
  const audio = document.getElementById('bg-audio');
  const toggleBtn = document.getElementById('deck-toggle');
  const iconPlay = document.getElementById('icon-play');
  const iconPause = document.getElementById('icon-pause');
  const track = document.getElementById('deck-track');
  const fill = document.getElementById('deck-fill');
  const currentEl = document.getElementById('deck-current');
  const durationEl = document.getElementById('deck-duration');

  if (!deck || !audio || !toggleBtn) return () => {};

  let isSeeking = false;
  let rafId = 0;

  // Prevent pointer interactions on the glass deck from orbiting/zooming the 3D canvas underneath
  const stopCanvasEvent = (e) => e.stopPropagation();
  deck.addEventListener('pointerdown', stopCanvasEvent);
  deck.addEventListener('wheel', stopCanvasEvent, { passive: true });

  function clampToClipWindow() {
    if (!Number.isFinite(audio.duration) || audio.duration <= CLIP_START_SEC) return;
    if (audio.currentTime < CLIP_START_SEC || audio.currentTime >= CLIP_END_SEC) {
      audio.currentTime = CLIP_START_SEC;
    }
  }

  function syncPlayState() {
    const playing = !audio.paused && !audio.ended;
    deck.classList.toggle('is-playing', playing);
    toggleBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
    toggleBtn.setAttribute('aria-label', playing ? 'Pause song' : 'Play song');
    iconPlay.hidden = playing;
    iconPause.hidden = !playing;

    if (playing && !rafId) {
      rafId = requestAnimationFrame(tickPlayback);
    } else if (!playing && rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function syncTime() {
    const rel = clamp((audio.currentTime || CLIP_START_SEC) - CLIP_START_SEC, 0, CLIP_DURATION);
    const pct = (rel / CLIP_DURATION) * 100;

    fill.style.width = `${pct}%`;
    track.setAttribute('aria-valuenow', Math.round(pct).toString());
    currentEl.textContent = formatTime(rel);
    durationEl.textContent = formatTime(CLIP_DURATION);
  }

  function tickPlayback() {
    rafId = 0;
    if (audio.paused || audio.ended) return;

    if (!isSeeking) {
      if (audio.currentTime < CLIP_START_SEC) {
        audio.currentTime = CLIP_START_SEC;
      } else if (audio.currentTime >= CLIP_END_SEC) {
        audio.currentTime = CLIP_START_SEC;
      }

      // Smooth 0.3s micro-fade at clip boundaries for seamless looping
      const rel = audio.currentTime - CLIP_START_SEC;
      const fadeIn = clamp(rel / 0.3, 0, 1);
      const fadeOut = clamp((CLIP_DURATION - rel) / 0.3, 0, 1);
      audio.volume = Math.min(fadeIn, fadeOut);

      syncTime();
    }

    rafId = requestAnimationFrame(tickPlayback);
  }

  async function togglePlayback() {
    if (audio.paused) {
      try {
        clampToClipWindow();
        await audio.play();
      } catch {
        // Ignore browser autoplay/decode rejection if interrupted
      }
    } else {
      audio.pause();
    }
    syncPlayState();
  }

  function seekToClientX(clientX) {
    const rect = track.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = clamp((clientX - rect.left) / rect.width, 0, 0.999);
    audio.currentTime = CLIP_START_SEC + ratio * CLIP_DURATION;
    syncTime();
  }

  const onTrackPointerDown = (e) => {
    e.stopPropagation();
    isSeeking = true;
    track.classList.add('is-seeking');
    track.setPointerCapture(e.pointerId);
    seekToClientX(e.clientX);
  };

  const onTrackPointerMove = (e) => {
    if (!isSeeking) return;
    seekToClientX(e.clientX);
  };

  const onTrackPointerUp = (e) => {
    if (!isSeeking) return;
    isSeeking = false;
    track.classList.remove('is-seeking');
    if (track.hasPointerCapture(e.pointerId)) {
      track.releasePointerCapture(e.pointerId);
    }
  };

  const onTrackKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = clamp(audio.currentTime + 3, CLIP_START_SEC, CLIP_END_SEC - 0.1);
      audio.currentTime = next;
      syncTime();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = clamp(audio.currentTime - 3, CLIP_START_SEC, CLIP_END_SEC - 0.1);
      audio.currentTime = prev;
      syncTime();
    }
  };

  const onLoadedMetadata = () => {
    clampToClipWindow();
    syncTime();
  };

  toggleBtn.addEventListener('click', togglePlayback);
  track.addEventListener('pointerdown', onTrackPointerDown);
  track.addEventListener('pointermove', onTrackPointerMove);
  track.addEventListener('pointerup', onTrackPointerUp);
  track.addEventListener('pointercancel', onTrackPointerUp);
  track.addEventListener('keydown', onTrackKeyDown);

  audio.addEventListener('loadedmetadata', onLoadedMetadata);
  audio.addEventListener('play', syncPlayState);
  audio.addEventListener('pause', syncPlayState);
  audio.addEventListener('ended', syncPlayState);

  syncPlayState();
  syncTime();

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    deck.removeEventListener('pointerdown', stopCanvasEvent);
    deck.removeEventListener('wheel', stopCanvasEvent);
    toggleBtn.removeEventListener('click', togglePlayback);
    track.removeEventListener('pointerdown', onTrackPointerDown);
    track.removeEventListener('pointermove', onTrackPointerMove);
    track.removeEventListener('pointerup', onTrackPointerUp);
    track.removeEventListener('pointercancel', onTrackPointerUp);
    track.removeEventListener('keydown', onTrackKeyDown);
    audio.removeEventListener('loadedmetadata', onLoadedMetadata);
  };
}
