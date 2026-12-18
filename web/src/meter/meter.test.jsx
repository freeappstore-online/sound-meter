// @vitest-environment happy-dom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import App from "../App";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  window.history.replaceState(null, "", "/");
});

it("keeps a measurement across SDK pages, freezes its waveform and saves new records after clearing", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const track = { muted: false, readyState: "live", addEventListener: vi.fn(), stop: vi.fn() };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia }, onLine: true });
  let amplitude = 0.01;
  class MockAudioContext {
    state = "running";
    get currentTime() { return 1 + performance.now() / 1000; }
    sampleRate = 48000;
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() {
      return { fftSize: 2048, getFloatTimeDomainData: (samples) => samples.fill(amplitude) };
    }
  }
  vi.stubGlobal("AudioContext", MockAudioContext);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  try {
    await act(async () => root.render(<App />));
    const navigate = async (path) => {
      await act(async () => { host.querySelector(`nav a[href="${path}"]`).click(); });
      expect(window.location.pathname).toBe(path);
    };
    expect(host.querySelector(".waveframe")).toBeNull();
    expect(host.querySelector(".meter-history")).toBeNull();
    const button = () => host.querySelector(".db-meter__controls button");
    await act(async () => { button().click(); });
    expect(button().textContent).toBe("Stop Measurement");
    await act(async () => { vi.advanceTimersByTime(1000); });
    await navigate("/waveform");
    expect(host.querySelector(".db-meter")).toBeNull();
    expect(host.querySelector(".waveframe polyline").getAttribute("points")).not.toBe("");
    expect(host.querySelector(".waveframe__average-line").getAttribute("y1")).toBe("140");
    amplitude = 0.1;
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(host.querySelector(".waveframe__average").textContent).toContain("97 dB");
    expect(Number(host.querySelector(".waveframe__average-line").getAttribute("y1"))).toBeCloseTo(41.54, 1);
    const frozen = host.querySelector(".waveframe").innerHTML;
    await navigate("/");
    expect(button().textContent).toBe("Stop Measurement");
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await act(async () => { button().click(); });
    await navigate("/history");
    expect(host.querySelector(".meter-history details")).toBeNull();
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(1);
    expect(host.querySelector(".meter-history li").textContent).toContain("Average: 97 dB");
    await navigate("/waveform");
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(host.querySelector(".waveframe").innerHTML).toBe(frozen);
    await navigate("/");
    await act(async () => { button().click(); });
    await navigate("/waveform");
    expect(host.querySelector(".waveframe polyline").getAttribute("points")).toBe("");
    expect(host.querySelector(".waveframe__average-line")).toBeNull();
    await navigate("/");
    await act(async () => { button().click(); });
    await navigate("/history");
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(2);
    const clear = host.querySelector(".meter-history__clear");
    await act(async () => { clear.click(); });
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(0);
    expect(JSON.parse(localStorage.getItem("sound-meter:history"))).toEqual([]);
    expect(clear.disabled).toBe(true);

    await navigate("/");
    await act(async () => { button().click(); });
    await act(async () => { vi.advanceTimersByTime(1000); });
    await act(async () => { button().click(); });
    await navigate("/history");
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("sound-meter:history"))).toHaveLength(1);
    expect(host.querySelector(".meter-history__clear").disabled).toBe(false);
  } finally {
    await act(async () => root.unmount());
    host.remove();
  }
});
