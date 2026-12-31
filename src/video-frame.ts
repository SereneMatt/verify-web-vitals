async (data: string, at: string, timeoutMs: number): Promise<{ width: number; height: number }> => {
  const element = document.querySelector('video');
  if (!element) {
    throw new Error('no video element to seek');
  }
  const next = (event: string, action: () => void) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`video did not fire ${event} within ${timeoutMs}ms`)), timeoutMs);
      element.addEventListener(
        event,
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
      element.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Chromium could not decode the video'));
      };
      action();
    });
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  await next('loadeddata', () => (element.src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))));
  // MediaRecorder-style WebM files can report an infinite duration until the end has been seeked once.
  if (!Number.isFinite(element.duration)) {
    await next('durationchange', () => (element.currentTime = 1e9));
  }
  const target = at === 'end' ? Math.max(0, element.duration - 0.05) : Math.min(Number(at), element.duration);
  await next('seeked', () => (element.currentTime = target));
  return { width: element.videoWidth, height: element.videoHeight };
};
