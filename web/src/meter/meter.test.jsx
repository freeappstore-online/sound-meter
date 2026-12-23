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

async function mountMeter() {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const track = {
    muted: false, readyState: "live", addEventListener: vi.fn(), stop: vi.fn(),
    getSettings: vi.fn(() => ({ autoGainControl: false, noiseSuppression: false })),
  };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const getUserMedia = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia }, onLine: true });
  const input = { amplitude: 0 };
  class MockAudioContext {
    state = "running";
    get currentTime() { return 1 + performance.now() / 1000; }
    sampleRate = 48000;
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createAnalyser() {
      return { fftSize: 2048, getFloatTimeDomainData: (samples) => samples.fill(input.amplitude) };
    }
  }
  vi.stubGlobal("AudioContext", MockAudioContext);
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => root.render(<App />));
  return {
    host, input, getUserMedia, track,
    button: () => host.querySelector(".db-meter__controls button"),
    async advance(ms) {
      await act(async () => { vi.advanceTimersByTime(ms); });
    },
    async cleanup() {
      await act(async () => root.unmount());
      host.remove();
    },
  };
}

it("skips startup silence and gain ramp, then displays even quiet readings at 200 ms intervals", async () => {
  const { host, button, input, advance, cleanup } = await mountMeter();
  const reading = () => host.querySelector(".db-meter__reading").textContent;
  const stats = () => Array.from(host.querySelectorAll(".db-meter__stats dd"), (dd) => dd.textContent);
  try {
    await act(async () => { button().click(); });
    await advance(500);
    input.amplitude = 0.000002;
    await advance(200);
    input.amplitude = 0.01;
    await advance(100);
    expect(stats()).toEqual(["-", "-", "-"]);
    expect(host.querySelector(".waveframe__average-line")).toBeNull();
    await advance(200);
    expect(stats()).toEqual(["80", "80", "80"]);
    input.amplitude = 0.001;
    await advance(199);
    expect(reading()).toBe("80 dB");
    expect(stats()[0]).toBe("80");
    await advance(1);
    expect(reading()).toBe("60 dB");
    expect(stats()[0]).toBe("60");
    input.amplitude = 0;
    await advance(200);
    expect(stats()[0]).toBe("0");
  } finally {
    await cleanup();
  }
});

it.each(["autoGainControl", "noiseSuppression"])("releases the microphone if %s is still enabled", async (setting) => {
  const { host, button, getUserMedia, track, cleanup } = await mountMeter();
  try {
    track.getSettings.mockReturnValue({ [setting]: true });
    await act(async () => { button().click(); });
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { autoGainControl: { exact: false }, noiseSuppression: { exact: false }, echoCancellation: false },
    });
    expect(track.stop).toHaveBeenCalledOnce();
    expect(button().textContent).toBe("Start Measurement");
    expect(host.querySelector(".db-meter__message").textContent).toContain("Try a different microphone");
    expect(JSON.parse(localStorage.getItem("sound-meter:history"))).toEqual([]);
  } finally {
    await cleanup();
  }
});

it("shares a measurement across slides, History and the chart, freezes the wave and records after clearing", async () => {
  const { host, button, getUserMedia, input, advance, cleanup } = await mountMeter();
  try {
    const navigate = async (path) => {
      await act(async () => { host.querySelector(`nav a[href="${path}"]`).click(); });
      expect(window.location.pathname).toBe(path);
    };
    expect(host.querySelector('nav a[href="/waveform"]')).toBeNull();
    expect(host.querySelector(".meter-screen footer").textContent).toContain("uncalibrated estimates");
    expect(host.querySelector(".meter-history")).toBeNull();
    const previous = host.querySelector(".meter-carousel__previous");
    const next = host.querySelector(".meter-carousel__next");
    expect(previous.disabled).toBe(true);
    expect(next.disabled).toBe(false);
    const toggle = button();
    await act(async () => { button().click(); });
    expect(button().textContent).toBe("Stop Measurement");
    await advance(100);
    input.amplitude = 0.01;
    await advance(1300);
    await act(async () => { next.click(); });
    expect(window.location.pathname).toBe("/");
    expect(previous.disabled).toBe(false);
    expect(next.disabled).toBe(true);
    expect(host.querySelector('[aria-hidden="false"] .waveframe')).toBeTruthy();
    expect(button()).toBe(toggle);
    expect(host.querySelector(".waveframe polyline").getAttribute("points")).not.toBe("");
    expect(host.querySelector(".waveframe__average-line").getAttribute("y1")).toBe("140");
    input.amplitude = 0.1;
    await advance(1000);
    expect(host.querySelector(".waveframe__average").textContent).toContain("97 dB");
    expect(Number(host.querySelector(".waveframe__average-line").getAttribute("y1"))).toBeCloseTo(41.54, 1);
    const frozen = host.querySelector(".waveframe").innerHTML;
    await act(async () => { previous.click(); });
    expect(host.querySelector('[aria-hidden="false"] .db-meter__dial')).toBeTruthy();
    await act(async () => { next.click(); });
    await navigate("/history");
    await navigate("/sound-level-chart");
    expect(host.querySelectorAll("tbody th[scope=row]")).toHaveLength(9);
    expect(host.querySelector(".meter-screen footer")).toBeNull();
    await navigate("/");
    expect(button().textContent).toBe("Stop Measurement");
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    await act(async () => { button().click(); });
    await navigate("/history");
    expect(host.querySelector(".meter-history details")).toBeNull();
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(1);
    expect(host.querySelector(".meter-history li").textContent).toContain("Average: 97 dB");
    await navigate("/");
    expect(host.querySelector('[aria-hidden="false"] .waveframe')).toBeTruthy();
    await advance(1000);
    expect(host.querySelector(".waveframe").innerHTML).toBe(frozen);
    await act(async () => { button().click(); });
    expect(host.querySelector(".waveframe polyline").getAttribute("points")).toBe("");
    expect(host.querySelector(".waveframe__average-line")).toBeNull();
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
    await advance(1000);
    await act(async () => { button().click(); });
    await navigate("/history");
    expect(host.querySelectorAll(".meter-history li")).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem("sound-meter:history"))).toHaveLength(1);
    expect(host.querySelector(".meter-history__clear").disabled).toBe(false);
  } finally {
    await cleanup();
  }
});
