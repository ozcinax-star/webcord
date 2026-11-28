export async function getMic() {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
  } catch {
    return null;
  }
}

// One context for every meter: browsers cap how many may run at once (about 6 in Chrome),
// and a 5-person room plus your own mic already reaches that. Playback stays on <audio>
// elements, because routing remote audio through WebAudio breaks Chrome's echo cancellation.
let shared = null;

// Call it from a click first, so the context starts running instead of suspended (Safari).
export function audioContext() {
  shared ??= new (window.AudioContext || window.webkitAudioContext)();
  if (shared.state === 'suspended') shared.resume().catch(() => {});
  return shared;
}

const THRESHOLD = 0.02;

export function watchSpeaking(stream, onChange) {
  const ctx = audioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const buf = new Uint8Array(analyser.fftSize);
  let speaking = false;
  let quietSince = 0;
  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(buf);
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
    const now = performance.now();
    if (peak > THRESHOLD) {
      quietSince = now;
      if (!speaking) onChange((speaking = true));
    } else if (speaking && now - quietSince > 300) {
      onChange((speaking = false));
    }
  }, 100);
  return () => {
    clearInterval(timer);
    source.disconnect(); // only this meter's nodes; the shared context stays open
  };
}
