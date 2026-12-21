export function popupPosition(anchor: { x: number; y: number }, width: number, height: number, popupHeight: number, attributionHeight: number) {
  const popupWidth = Math.min(300, width - 16);
  return {
    left: Math.max(8, Math.min(width - popupWidth - 8, anchor.x - popupWidth / 2)),
    top: Math.max(attributionHeight + 8, Math.min(height - popupHeight - 8, anchor.y - popupHeight - 56)),
  };
}

/** Never scroll/focus an old place when a detail request finishes late. */
export function revealMapStory(doc: Pick<Document, 'getElementById'>, id: string, reducedMotion: boolean) {
  const target = doc.getElementById('map-selected-story');
  if (!target || target.dataset.poi !== id) return false;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  return true;
}
