type Playback = {
  pause: () => void;
  resume: () => void;
  shouldResume: () => boolean;
  onVisibility: (hidden: boolean) => void;
  isPlaying?: () => boolean;
};

export function bindMusicVisibility(playback: Playback) {
  let leaving = false;
  let hidden = document.hidden;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const cancelRetry = () => { clearTimeout(retry); retry = undefined; };
  const recover = () => {
    cancelRetry();
    if (hidden || !playback.shouldResume()) return;
    const delays = [300, 700, 1500];
    const attempt = (index: number) => {
      if (hidden || !playback.shouldResume()) return;
      if (!playback.isPlaying?.()) playback.resume();
      // Mobile media sessions may still be waking up at visibilitychange.
      if (index < delays.length) retry = setTimeout(() => attempt(index + 1), delays[index]);
    };
    attempt(0);
  };
  const notify = () => {
    const next = leaving || document.hidden;
    if (next === hidden) {
      if (!hidden) recover();
      return;
    }
    hidden = next;
    playback.onVisibility(hidden);
    if (hidden) { cancelRetry(); playback.pause(); }
    else recover();
  };
  const onVisibilityChange = () => {
    if (!document.hidden) leaving = false;
    notify();
  };
  const onHide = () => { leaving = true; notify(); };
  const onShow = () => { leaving = false; notify(); };
  const onFocus = () => {
    if (!document.hidden) {
      leaving = false;
      if (hidden) { notify(); return; }
    }
    if (!hidden && playback.shouldResume() && !playback.isPlaying?.()) recover();
  };
  const onInteraction = () => {
    if (!document.hidden && hidden) { leaving = false; notify(); return; }
    if (!hidden && playback.shouldResume() && !playback.isPlaying?.()) recover();
  };
  playback.onVisibility(hidden);
  if (hidden) playback.pause();
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onHide);
  window.addEventListener('pageshow', onShow);
  window.addEventListener('focus', onFocus);
  document.addEventListener('pointerup', onInteraction, true);
  document.addEventListener('touchend', onInteraction, true);
  document.addEventListener('click', onInteraction, true);
  document.addEventListener('keydown', onInteraction, true);
  return () => {
    cancelRetry();
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('pagehide', onHide);
    window.removeEventListener('pageshow', onShow);
    window.removeEventListener('focus', onFocus);
    document.removeEventListener('pointerup', onInteraction, true);
    document.removeEventListener('touchend', onInteraction, true);
    document.removeEventListener('click', onInteraction, true);
    document.removeEventListener('keydown', onInteraction, true);
  };
}
