import { memo } from "react";

const levels = [
  ["0–20 dB", "Very quiet. Little background noise interferes with rest or sleep."],
  ["21–40 dB", "Quiet surroundings generally allow concentration and rest. Intermittent sounds may still wake a light sleeper."],
  ["41–60 dB", "Hearing damage is unlikely at these levels, but nighttime noise can disturb sleep."],
  ["61–70 dB", "Sustained noise can be tiring or make conversation harder to follow. Hearing damage is unlikely."],
  ["71–85 dB", "As levels approach 85 dBA, repeated exposure over a working day can contribute to permanent hearing loss."],
  ["86–100 dB", "Hearing risk rises with level and duration. At 100 dBA, 15 minutes reaches the NIOSH daily occupational exposure limit."],
  ["101–115 dB", "Even a few minutes can put hearing at risk. Ringing or muffled hearing can follow exposure."],
  ["116–130 dB", "Sound may be painful, and even brief exposure can permanently damage hearing."],
  ["131–140+ dB", "A single intense burst can cause immediate, permanent hearing loss. An explosive sound can also rupture the eardrum."],
];

export default memo(function SoundLevelChart() {
  return (
    <section className="meter-screen" aria-labelledby="sound-level-title">
      <h1 id="sound-level-title" className="text-xl font-bold">Sound Level Chart</h1>
      <p className="mt-2 text-sm text-muted">
        Effects depend on loudness and exposure time. Occupational limits use A-weighted decibels (dBA).
        This meter shows uncalibrated estimates in dB.
      </p>
      <table aria-labelledby="sound-level-title" className="mt-5 w-full border-collapse text-start">
        <thead className="border-b border-line-strong">
          <tr>
            <th scope="col" className="py-2 pe-4 text-start">Decibel range</th>
            <th scope="col" className="py-2 text-start">Impact on the human body</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {levels.map(([range, effect]) => (
            <tr key={range} className="align-top">
              <th scope="row" className="py-3 pe-4 text-start font-semibold tabular-nums">{range}</th>
              <td className="py-3">{effect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm text-muted">
        Learn more about{" "}
        <a className="text-accent underline" href="https://www.nidcd.nih.gov/health/noise-induced-hearing-loss">noise-induced hearing loss</a>
        {" "}and{" "}
        <a className="text-accent underline" href="https://www.cdc.gov/niosh/noise/prevent/understand.html">NIOSH exposure limits</a>.
      </p>
    </section>
  );
});
