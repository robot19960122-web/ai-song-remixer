# Creator workflow checks, 28 December 2026

This run used the local Next development server in headless Google Chrome via Playwright. Authentication, billing access and the event sink were intercepted in the browser. The fixture had Studio access. All external requests were blocked. These checks cover the real editor, local audio processing and downloaded files. They do not demonstrate a production subscription or a successful payment.

## Output checks

The input was a three-second, 44.1 kHz mono 50 Hz diagnostic sine signal. Each tool opened in the same browser tab. Each received a fresh input and used its default settings except for the explicit pitch and clip tests below. Chrome downloads were decoded to PCM with FFmpeg. Frequency was estimated from ascending zero crossings after trimming 10,000 samples from both ends. MP3 durations include encoder padding.

| Tool | Setting | MP3 duration | Measured frequency |
| --- | --- | ---: | ---: |
| Audio Speed Changer | 100%, keep pitch | 3.030 s | 50.00 Hz |
| Bass Booster | +6 dB, 100% | 3.030 s | 50.00 Hz |
| Nightcore Maker | 127%, pitch follows speed | 2.403 s | 63.50 Hz |
| Nightcore Maker | 127%, keep pitch selected | 2.403 s | 50.18 Hz |
| Slowed and Reverb Maker | 82%, keep pitch | 3.709 s | 50.09 Hz |
| Sped Up Song Maker | 115%, keep pitch | 2.638 s | 50.51 Hz |
| Song Clip Maker | Custom target of 1.5 s | 1.541 s | 50.00 Hz |

Bass Booster raised RMS level at 50 Hz by 5.82 dB against the Audio Speed Changer baseline. This test only checks behavior at one low frequency. Pitch preservation is approximate. It does not establish perceptual quality across source material.

## Workflow checks

- Make three versions switched A to 127% and B to 82%. The clip target of 1.5 seconds at 127% selected 1.905 source seconds.
- Saved a local template and applied it to a different recording. Restored the previous pitch setting from recent edits. The active edit survived reload.
- Moved to Song Clip Maker without reapplying the previous tool's settings. The built-in example loaded with a 15-second selection.
- Applied a 127% Nightcore edit to two separate three-second test signals at 50 Hz and 70 Hz. The downloaded ZIP contained two independently named MP3s, each mono at 44.1 kHz and 2.403 seconds. The decoded frequencies were 63.50 Hz and 88.90 Hz.
- Document width matched client width at 1440×900 and 390×844. No uncaught page exceptions appeared. A development console style warning on simulated account state change was reported separately.

Real mobile devices, large workloads, persistence across browsers, and production payment fulfillment were outside this run.
