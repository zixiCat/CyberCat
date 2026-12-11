/** Wait for a decoded frame before replacing the visible companion clip. */
export const waitForPetVideoFrame = (video: HTMLVideoElement, signal: AbortSignal): Promise<boolean> =>
  new Promise((resolve) => {
    if (signal.aborted) { resolve(false); return; }
    let frame: number | undefined;
    const hasVideoFrames = typeof video.requestVideoFrameCallback === 'function';
    const finish = (ready: boolean) => {
      signal.removeEventListener('abort', abort);
      video.removeEventListener('error', abort);
      if (frame !== undefined) {
        if (hasVideoFrames) video.cancelVideoFrameCallback(frame);
        else cancelAnimationFrame(frame);
      }
      resolve(ready);
    };
    const abort = () => finish(false);
    signal.addEventListener('abort', abort, { once: true });
    video.addEventListener('error', abort, { once: true });
    if (hasVideoFrames) frame = video.requestVideoFrameCallback(() => finish(video.readyState >= 2));
    // Older engines need a paint opportunity after play() has resolved.
    else frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => finish(video.readyState >= 2));
    });
  });
