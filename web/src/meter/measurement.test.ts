import { describe, expect, it } from "vitest";
import { appendWavePoint, waveCoordinates, formatTime } from "./measurement.js";

describe("waveframe", () => {
  it("retains only the most recent ten seconds", () => {
    const points = appendWavePoint([{ time: 0, db: 20 }, { time: 200, db: 30 }], 10200, 40);
    expect(points).toEqual([{ time: 200, db: 30 }, { time: 10200, db: 40 }]);
  });

  it("leaves the right side empty before ten seconds and scrolls afterward", () => {
    expect(waveCoordinates([{ time: 2000, db: 25 }], 2000, 20, 30)).toEqual([{ x: 0.2, y: 0.5 }]);
    expect(waveCoordinates([{ time: 3000, db: 20 }, { time: 13000, db: 30 }], 13000, 20, 30))
      .toEqual([{ x: 0, y: 1 }, { x: 1, y: 0 }]);
  });

  it("centers a constant reading and handles empty data", () => {
    expect(waveCoordinates([{ time: 0, db: 30 }], 0, 30, 30)).toEqual([{ x: 0, y: 0.5 }]);
    expect(waveCoordinates([], 0, null, null)).toEqual([]);
    expect(formatTime(null)).toBe("–");
  });
});
