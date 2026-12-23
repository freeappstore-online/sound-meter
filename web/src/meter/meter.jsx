import React, { useEffect, useMemo, useRef, useState } from "react";
import "./meter.css";
import { pwa } from "../fas-capabilities/pwa";
import SoundLevelChart from "./SoundLevelChart.jsx";
import { appendWavePoint, waveCoordinates, waveY, formatTime, WAVE_WINDOW_MS } from "./measurement.js";

const RED_START_DB = 90;
const FULL_RED_DB = 120;
const SAMPLE_MS = 50;
const DISPLAY_MS = 200;
const MIC_SETTLE_SECONDS = 0.3;
const WIDTH = 600;
const HEIGHT = 430;
const CENTER_X = 300;
const CENTER_Y = 274;
const LABEL_RADIUS = 240;
const VIEW_BOX = `0 0 ${WIDTH} ${HEIGHT}`;
// Keep the original 2 dB ticks and 20 dB labels, with an exact end mark
// even when the selected range is odd (for example, 137 dB).
function makeScale(maxDb) {
  const ticks = [];
  const labels = [];
  for (let db = 0; db < maxDb; db += 2) {
    ticks.push(db);
    if (db % 20 === 0 && maxDb - db >= 16) labels.push(db);
  }
  ticks.push(maxDb);
  labels.push(maxDb);
  return { ticks, labels };
}

function angleFor(db, maxDb) {
  return -120 + 240 * db / maxDb;
}

function labelPosition(db, maxDb) {
  const radians = angleFor(db, maxDb) * Math.PI / 180;
  return {
    left: `${100 * (CENTER_X + LABEL_RADIUS * Math.sin(radians)) / WIDTH}%`,
    top: `${100 * (CENTER_Y - LABEL_RADIUS * Math.cos(radians)) / HEIGHT}%`,
  };
}

function closeSession(session) {
  if (!session) return;
  clearInterval(session.timer);
  clearInterval(session.displayTimer);
  session.source?.disconnect();
  session.stream?.getTracks().forEach((track) => track.stop());
  if (session.context && session.context.state !== "closed") {
    session.context.close().catch(() => {});
  }
}

function micError(error) {
  if (error.name === "OverconstrainedError") return MIC_PROCESSING_ERROR;
  if (error.name === "NotAllowedError") return "Unable to access the microphone. Please check your browser's microphone permissions.";
  if (error.name === "NotFoundError") return "No microphone found. Please connect one and try again.";
  return "Unable to start the microphone. Please check your device and try again.";
}

const EMPTY_STATS = { min: null, mean: null, max: null };
const MIC_PROCESSING_ERROR = "This microphone cannot turn off automatic gain control or noise suppression. Try a different microphone or browser.";

function powerToDb(power, offset) {
  if (power === null) return null;
  return power > 0 ? Math.max(0, 10 * Math.log10(power) + offset) : 0;
}

function formatDb(value) {
  return value === null ? "-" : Math.round(value);
}

const EMPTY_WAVE = { points: [], elapsed: 0, startedAt: null };
const HISTORY_KEY = "sound-meter:history";

function readHistory() {
  try {
    const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter((item) =>
      Number.isFinite(item.start) && Number.isFinite(item.end) &&
      [item.min, item.mean, item.max].every((value) => value === null || Number.isFinite(value))
    ) : [];
  } catch {
    return [];
  }
}

function Waveframe({ wave, stats, offset }) {
  const min = powerToDb(stats.min, offset);
  const max = powerToDb(stats.max, offset);
  const mean = powerToDb(stats.mean, offset);
  const averageY = mean === null ? null : waveY(mean, min, max) * 280;
  const coords = waveCoordinates(wave.points, wave.elapsed, min, max);
  const line = coords.map(({ x, y }) => `${x * 600},${y * 280}`).join(" ");
  const right = wave.startedAt === null ? null : wave.startedAt + wave.elapsed;
  const left = wave.startedAt === null ? null : wave.startedAt + Math.max(0, wave.elapsed - WAVE_WINDOW_MS);
  return (
    <figure className="waveframe" aria-label="Decibel readings over the last 10 seconds">
      <figcaption className="waveframe__caption">
        <span>Last 10 seconds</span>
        <span className="waveframe__average">Session average · Leq <strong>{formatDb(mean)} dB</strong></span>
      </figcaption>
      <div className="waveframe__chart">
        <div className="waveframe__y">
          <span>{formatDb(max)} dB</span><span>{formatDb(min)} dB</span>
        </div>
        <div className="waveframe__plot">
          <svg viewBox="0 0 600 280" preserveAspectRatio="none" aria-hidden="true">
            {Array.from({ length: 10 }, (_, i) => (
              <line key={i} x1={(i + 1) * 60} x2={(i + 1) * 60} y1="0" y2="280" className="waveframe__grid" />
            ))}
            {coords.length === 1 ? <circle cx={coords[0].x * 600} cy={coords[0].y * 280} r="2" fill="currentColor" /> :
              <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />}
            {averageY !== null && (
              <line className="waveframe__average-line" x1="0" x2="600" y1={averageY} y2={averageY} />
            )}
          </svg>
        </div>
      </div>
      <div className="waveframe__times"><span>{formatTime(left)}</span><span>{formatTime(right)}</span></div>
    </figure>
  );
}

const RecordingHistory = React.memo(function RecordingHistory({ entries, onClear }) {
  return (
    <section className="meter-history" aria-labelledby="history-title">
      <div className="meter-history__header">
        <h1 id="history-title">Recording History</h1>
        <button type="button" className="meter-history__clear" aria-label="Clear recording history"
          disabled={entries.length === 0} onClick={onClear}>
          clear
        </button>
      </div>
      {entries.length === 0 ? <p>No recordings yet.</p> : (
        <ol>
          {entries.map((entry, index) => (
            <li key={`${entry.start}-${index}`}>
              <span title={new Date(entry.start).toLocaleDateString()}>{formatTime(entry.start)} ~ {formatTime(entry.end)}</span>
              <span>Max: {formatDb(entry.max)} dB</span>
              <span>Min: {formatDb(entry.min)} dB</span>
              <span>Average: {formatDb(entry.mean)} dB</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
});

// calibrationOffset 是加到 RMS dBFS 上的设备偏移量。默认值仅用于估算。
export default function Meter({ path = "/", maxDb = 120, calibrationOffset = 120 }) {
  const [power, setPower] = useState(null);
  const [stats, setStats] = useState(EMPTY_STATS);
  const [status, setStatus] = useState("idle");
  const [message, setMessage] = useState("");
  const [wave, setWave] = useState(EMPTY_WAVE);
  const [showWave, setShowWave] = useState(false);
  const [history, setHistory] = useState(readHistory);
  const clearHistory = React.useCallback(() => setHistory([]), []);
  const active = useRef(null);

  useEffect(() => pwa.addBusyGuard(() => active.current !== null), []);

  useEffect(() => {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* Storage may be unavailable. */ }
  }, [history]);

  useEffect(() => () => {
    const session = active.current;
    active.current = null;
    closeSession(session);
  }, []);

  function stop(message = "") {
    const session = active.current;
    active.current = null;
    closeSession(session);
    if (session?.running) {
      // Include samples collected since the last display refresh.
      const { min, mean, max } = session.stats;
      setStats(session.stats);
      setHistory((entries) => [{
        start: session.startedAt,
        end: Date.now(),
        min: powerToDb(min, calibrationOffset),
        mean: powerToDb(mean, calibrationOffset),
        max: powerToDb(max, calibrationOffset),
      }, ...entries]);
    }
    setPower(null);
    setStatus("idle");
    setMessage(message);
  }

  async function start() {
    if (active.current) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextClass) {
      setMessage("Please open this page over HTTPS or localhost using a browser that supports microphones.");
      return;
    }

    const session = { startedAt: Date.now(), startedClock: performance.now() };
    active.current = session;
    setStatus("pending");
    setMessage("");
    try {
      session.context = new AudioContextClass();
      // 在点击事件中恢复音频，同时申请权限。即使授权晚于取消，也要释放流。
      const capture = navigator.mediaDevices.getUserMedia({
        audio: { autoGainControl: { exact: false }, noiseSuppression: { exact: false }, echoCancellation: false },
      }).then((stream) => {
        if (active.current === session) session.stream = stream;
        else stream.getTracks().forEach((track) => track.stop());
      });
      await Promise.all([capture, session.context.resume()]);
      if (active.current !== session) return;

      const track = session.stream.getAudioTracks()[0];
      const settings = track.getSettings?.();
      if (settings?.autoGainControl || settings?.noiseSuppression) {
        stop(MIC_PROCESSING_ERROR);
        return;
      }
      if (settings?.autoGainControl === undefined || settings?.noiseSuppression === undefined) {
        setMessage("This browser cannot confirm that automatic gain control and noise suppression are both off.");
      }
      track.addEventListener("ended", () => {
        if (active.current === session) stop("Microphone disconnected.");
      }, { once: true });
      if (track.readyState === "ended") {
        stop("Microphone disconnected.");
        return;
      }

      const analyser = session.context.createAnalyser();
      analyser.fftSize = 2048;
      session.source = session.context.createMediaStreamSource(session.stream);
      session.source.connect(analyser);
      const samples = new Float32Array(analyser.fftSize);

      // Every accepted window contains the same number of PCM samples.
      // Average their mean-square energies before converting to dB (sampled Leq).
      let windows = 0;
      let meanPower = 0;
      let minPower = Infinity;
      let maxPower = 0;
      const readyAt = session.context.currentTime + analyser.fftSize / session.context.sampleRate;
      let signalSince = null;

      function measure() {
        if (active.current !== session) return;
        if (track.muted || session.context.state !== "running") {
          session.power = null;
          signalSince = null;
          return;
        }
        const now = session.context.currentTime;
        if (now < readyAt) return;
        analyser.getFloatTimeDomainData(samples);
        let sumSquares = 0;
        for (const sample of samples) sumSquares += sample * sample;
        const framePower = sumSquares / samples.length;
        // A live track can still supply zero-filled buffers followed by a gain ramp.
        // Wait for the input to settle once, then count quiet frames normally.
        if (windows === 0) {
          if (framePower === 0) {
            signalSince = null;
            return;
          }
          signalSince ??= now;
          if (now < signalSince + MIC_SETTLE_SECONDS) return;
        }
        windows += 1;
        meanPower += (framePower - meanPower) / windows;
        minPower = Math.min(minPower, framePower);
        maxPower = Math.max(maxPower, framePower);
        session.power = framePower;
        session.stats = { min: minPower, mean: meanPower, max: maxPower };
      }

      setStatus("running");
      setStats(EMPTY_STATS);
      session.running = true;
      session.power = null;
      session.stats = EMPTY_STATS;
      session.points = [];
      setWave({ ...EMPTY_WAVE, startedAt: session.startedAt });
      session.timer = window.setInterval(measure, SAMPLE_MS);
      session.displayTimer = window.setInterval(() => {
        if (active.current !== session) return;
        setPower(session.power);
        setStats(session.stats);
        const elapsed = performance.now() - session.startedClock;
        if (session.power !== null) {
          session.points = appendWavePoint(session.points, elapsed, powerToDb(session.power, calibrationOffset));
        } else {
          session.points = session.points.filter((point) => point.time >= elapsed - WAVE_WINDOW_MS);
        }
        setWave({ points: session.points, elapsed, startedAt: session.startedAt });
      }, DISPLAY_MS);
    } catch (cause) {
      if (active.current === session) stop(micError(cause));
    }
  }

  if (path === "/sound-level-chart") return <SoundLevelChart />;
  if (path === "/history") {
    return (
      <div className="meter-screen">
        <RecordingHistory entries={history} onClear={clearHistory} />
      </div>
    );
  }

  const db = powerToDb(power, calibrationOffset);
  const redPercent = 100 * Math.max(0, Math.min(1, ((db ?? 0) - RED_START_DB) / (FULL_RED_DB - RED_START_DB)));
  const buttonText = { idle: "Start Measurement", pending: "Cancel", running: "Stop Measurement" }[status];

  return (
    <div className="meter-screen">
      <section className="db-meter" style={{ "--meter-red": `${redPercent}%` }} aria-label="Decibel meter">
        <div className="meter-carousel" role="group" aria-roledescription="carousel" aria-label="Measurement view">
          <div className="meter-carousel__slides">
            <div className="meter-carousel__slide" aria-hidden={showWave}>
              <Dial maxDb={maxDb} db={db} />
            </div>
            <div className="meter-carousel__slide" aria-hidden={!showWave}>
              <Waveframe wave={wave} stats={stats} offset={calibrationOffset} />
            </div>
          </div>
          <button className="meter-carousel__previous" type="button" aria-label="Show dial"
            disabled={!showWave} onClick={() => setShowWave(false)}>
            <svg width="24" height="32" viewBox="0 0 24 32" aria-hidden="true">
              <path d="M18 3 7 16l11 13" fill="none" stroke="currentColor" strokeWidth="4" />
            </svg>
          </button>
          <button className="meter-carousel__next" type="button" aria-label="Show waveform"
            disabled={showWave} onClick={() => setShowWave(true)}>
            <svg width="24" height="32" viewBox="0 0 24 32" aria-hidden="true">
              <path d="m6 3 11 13L6 29" fill="none" stroke="currentColor" strokeWidth="4" />
            </svg>
          </button>
        </div>
        <div className="meter-dots" aria-hidden="true">
          <span data-active={!showWave} />
          <span data-active={showWave} />
        </div>

        <div className="db-meter__controls">
          <button type="button" onClick={status === "idle" ? start : () => stop()}>
            {buttonText}
          </button>
          <p className="db-meter__message" role="status">
            {message || (status === "pending" ? "Requesting microphone permission..." : "")}
          </p>
        </div>

        <div className="db-meter__stats" role="group">
          <dl>
            <div>
              <dt>MIN</dt>
              <dd>{formatDb(powerToDb(stats.min, calibrationOffset))}</dd>
            </div>
            <div>
              <dt>AVERAGE · Leq</dt>
              <dd>{formatDb(powerToDb(stats.mean, calibrationOffset))}</dd>
            </div>
            <div>
              <dt>MAX</dt>
              <dd>{formatDb(powerToDb(stats.max, calibrationOffset))}</dd>
            </div>
          </dl>
        </div>
      </section>
      <footer className="mx-auto mt-6 max-w-prose border-t border-line pt-3 text-center text-sm text-muted">
        Readings are uncalibrated estimates and cannot replace a professional sound level meter.
      </footer>
    </div>
  );
}

function Dial({ maxDb, db }) {
  const limit = Number.isFinite(maxDb) ? Math.min(180, Math.max(100, Math.round(maxDb))) : 120;
  const { ticks, labels } = useMemo(() => makeScale(limit), [limit]);
  const angle = angleFor(Math.min(db ?? 0, limit), limit);
  return (
    <div className="db-meter__dial">
      <div className="db-meter__face">
        <svg className="db-meter__layer" viewBox={VIEW_BOX} aria-hidden="true">
          {ticks.map((value) => {
            const major = value % 10 === 0 || value === limit;
            return (
              <line key={value} x1={CENTER_X} y1={CENTER_Y - 188} x2={CENTER_X} y2={CENTER_Y - (major ? 170 : 178)}
                stroke="currentColor" strokeWidth={major ? 4 : 2}
                transform={`rotate(${angleFor(value, limit)} ${CENTER_X} ${CENTER_Y})`} />
            );
          })}
        </svg>

        {labels.map((value) => (
          <span key={value} className="db-meter__label" style={labelPosition(value, limit)} aria-hidden="true">
            {value}
          </span>
        ))}

        <svg className="db-meter__layer" viewBox={VIEW_BOX} aria-hidden="true">
          <g transform={`translate(${CENTER_X} ${CENTER_Y})`}>
            <g transform={`rotate(${angle})`}>
              <path d="M 0 -157 L 6 0 A 6 6 0 0 1 -6 0 Z" fill="currentColor" />
            </g>
          </g>
        </svg>
      </div>

      <output className="db-meter__reading" aria-live="off">
        {formatDb(db)} dB
      </output>
    </div>
  );
}
