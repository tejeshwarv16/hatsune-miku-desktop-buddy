// Where the window goes, in physical pixels. A saved spot counts only while a good part of
// the window is still on a connected monitor: an unplugged screen must not hide the character.
export function place(saved, size, monitors, primary) {
  const seen = (m) => {
    const w = Math.min(saved.x + size.width, m.x + m.width) - Math.max(saved.x, m.x);
    const h = Math.min(saved.y + size.height, m.y + m.height) - Math.max(saved.y, m.y);
    return Math.max(0, w) * Math.max(0, h);
  };
  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y) && monitors.some((m) => seen(m) > 0.3 * size.width * size.height)) {
    return { x: saved.x, y: saved.y };
  }
  return { x: primary.x + primary.width - size.width, y: primary.y + primary.height - size.height };
}
