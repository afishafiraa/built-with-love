export function bindSheetSwipeDismiss(sheet: HTMLElement, onDismiss: () => void) {
  let gesture: { x: number; y: number; distance: number; dragging: boolean } | null = null;
  let closingTimer: ReturnType<typeof setTimeout> | undefined;

  const reset = () => {
    gesture = null;
    sheet.classList.remove('is-dragging');
    sheet.style.removeProperty('--sheet-drag-y');
  };
  const start = (event: TouchEvent) => {
    if (closingTimer !== undefined) return;
    reset();
    if (event.touches.length !== 1 || sheet.scrollTop > 0) return;
    if (event.target instanceof Element && event.target.closest('a, button, input, textarea, select, [contenteditable]')) return;
    gesture = { x: event.touches[0].clientX, y: event.touches[0].clientY, distance: 0, dragging: false };
  };
  const move = (event: TouchEvent) => {
    if (!gesture) return;
    if (event.touches.length !== 1 || !event.cancelable || sheet.scrollTop > 0) { reset(); return; }
    const dx = event.touches[0].clientX - gesture.x;
    const dy = event.touches[0].clientY - gesture.y;
    if (!gesture.dragging) {
      if (dy < -8 || (Math.abs(dx) > 8 && Math.abs(dx) >= Math.abs(dy))) { reset(); return; }
      if (dy < 8 || dy <= Math.abs(dx) * 1.2) return;
      gesture.dragging = true;
      sheet.classList.add('is-dragging');
    }
    // Only a downward pull at the top takes over from the sheet's native scroll.
    event.preventDefault();
    gesture.distance = Math.max(0, dy);
    sheet.style.setProperty('--sheet-drag-y', `${gesture.distance * .85}px`);
  };
  const end = (event: TouchEvent) => {
    if (!gesture) return;
    const dismiss = event.touches.length === 0 && gesture.dragging && gesture.distance >= 96;
    if (!dismiss) { reset(); return; }
    gesture = null;
    sheet.classList.remove('is-dragging');
    sheet.classList.add('is-dismissing');
    sheet.style.setProperty('--sheet-drag-y', '100%');
    closingTimer = setTimeout(onDismiss, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220);
  };
  sheet.addEventListener('touchstart', start, { passive: true });
  sheet.addEventListener('touchmove', move, { passive: false });
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', reset);
  return () => {
    clearTimeout(closingTimer);
    sheet.removeEventListener('touchstart', start);
    sheet.removeEventListener('touchmove', move);
    sheet.removeEventListener('touchend', end);
    sheet.removeEventListener('touchcancel', reset);
    sheet.classList.remove('is-dismissing');
    reset();
  };
}
