export const WAVE_WINDOW_MS = 10000;

export function appendWavePoint(points, time, db) {
  return [...points.filter((point) => point.time >= time - WAVE_WINDOW_MS), { time, db }];
}

export function waveY(db, min, max) {
  if (max === min) return 0.5;
  return 1 - Math.max(0, Math.min(1, (db - min) / (max - min)));
}

export function waveCoordinates(points, elapsed, min, max) {
  if (!points.length || min === null || max === null) return [];
  const left = Math.max(0, elapsed - WAVE_WINDOW_MS);
  return points.map(({ time, db }) => ({
    x: Math.max(0, Math.min(1, (time - left) / WAVE_WINDOW_MS)),
    y: waveY(db, min, max),
  }));
}

export function formatTime(timestamp) {
  if (timestamp === null) return "–";
  return new Date(timestamp).toLocaleTimeString("en-GB", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}
