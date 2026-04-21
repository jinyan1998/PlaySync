let video: HTMLVideoElement | null = null;
let extensionValid = true;
let suppressEventsUntil = 0;
let suppressTimer: number | null = null;

type ControlMessage = {
  type: string;
  currentTime?: number;
  peerTime?: number;
  peerPlaying?: boolean;
  threshold?: number;
};

function isExtensionValid(): boolean {
  try {
    return chrome.runtime?.id != null;
  } catch {
    return false;
  }
}

function safeSendMessage(message: object, callback?: () => void) {
  if (!isExtensionValid()) {
    extensionValid = false;
    console.log('[CONTENT] Extension context invalid, skipping message');
    return;
  }

  try {
    chrome.runtime.sendMessage(message, () => {
      if (chrome.runtime.lastError) {
        console.log('[CONTENT] Message failed:', chrome.runtime.lastError.message);
        if (chrome.runtime.lastError.message.includes('Extension context')) {
          extensionValid = false;
        }
      } else if (callback) {
        callback();
      }
    });
  } catch (error) {
    console.log('[CONTENT] Send message exception:', error);
    extensionValid = false;
  }
}

function suppressLocalEvents(durationMs = 800) {
  suppressEventsUntil = Date.now() + durationMs;

  if (suppressTimer !== null) {
    window.clearTimeout(suppressTimer);
  }

  suppressTimer = window.setTimeout(() => {
    suppressEventsUntil = 0;
    suppressTimer = null;
  }, durationMs);
}

function shouldIgnoreLocalEvents(): boolean {
  return Date.now() < suppressEventsUntil;
}

function scoreVideo(candidate: HTMLVideoElement): number {
  const rect = candidate.getBoundingClientRect();
  const area = Math.max(rect.width, 0) * Math.max(rect.height, 0);
  const playingBonus = !candidate.paused && !candidate.ended ? 1_000_000 : 0;
  const readyBonus = candidate.readyState >= 2 ? 10_000 : 0;
  return playingBonus + readyBonus + area;
}

function findVideo(): HTMLVideoElement | null {
  const candidates = Array.from(document.querySelectorAll('video'));
  if (candidates.length === 0) {
    return null;
  }

  return candidates.sort((a, b) => scoreVideo(b) - scoreVideo(a))[0] ?? null;
}

function onPlay() {
  if (!video || shouldIgnoreLocalEvents()) {
    return;
  }

  safeSendMessage({
    type: 'play',
    currentTime: video.currentTime,
  });
}

function onPause() {
  if (!video || shouldIgnoreLocalEvents()) {
    return;
  }

  safeSendMessage({ type: 'pause' });
}

function onSeeking() {
  if (!video || shouldIgnoreLocalEvents()) {
    return;
  }

  safeSendMessage({
    type: 'seek',
    currentTime: video.currentTime,
  });
}

function attachVideo(nextVideo: HTMLVideoElement | null) {
  if (video === nextVideo) {
    return;
  }

  if (video) {
    video.removeEventListener('play', onPlay);
    video.removeEventListener('pause', onPause);
    video.removeEventListener('seeking', onSeeking);
  }

  video = nextVideo;

  if (video) {
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.addEventListener('seeking', onSeeking);
    console.log('[CONTENT] Attached to video element');
  }
}

function refreshVideoTarget() {
  const nextVideo = findVideo();
  if (!video || !video.isConnected || nextVideo !== video) {
    attachVideo(nextVideo);
  }
}

function handleCommand(message: ControlMessage) {
  refreshVideoTarget();

  if (!video) {
    return;
  }

  switch (message.type) {
    case 'play':
      suppressLocalEvents();
      video.currentTime = message.currentTime ?? video.currentTime;
      if (video.paused) {
        video.play().catch(() => {});
      }
      break;

    case 'pause':
      suppressLocalEvents();
      video.pause();
      break;

    case 'seek':
      suppressLocalEvents();
      video.currentTime = message.currentTime ?? video.currentTime;
      break;

    case 'check-sync': {
      const peerTime = message.peerTime ?? 0;
      const peerPlaying = message.peerPlaying ?? false;
      const threshold = message.threshold ?? 1;
      const timeDiff = Math.abs(video.currentTime - peerTime);
      const playbackMismatch = peerPlaying === video.paused;

      if (timeDiff <= threshold && !playbackMismatch) {
        break;
      }

      suppressLocalEvents();

      if (timeDiff > threshold) {
        video.currentTime = peerTime;
      }

      if (peerPlaying && video.paused) {
        video.play().catch(() => {});
      } else if (!peerPlaying && !video.paused) {
        video.pause();
      }
      break;
    }
  }
}

function init() {
  refreshVideoTarget();

  const observer = new MutationObserver(() => {
    refreshVideoTarget();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    try {
      if (message.type === 'get-video-state') {
        refreshVideoTarget();
        sendResponse({
          currentTime: video?.currentTime ?? 0,
          playing: video ? !video.paused : false,
        });
        return true;
      }

      handleCommand(message);
    } catch (error) {
      console.log('[CONTENT] Message handler error:', error);
    }

    return true;
  });
}

init();
