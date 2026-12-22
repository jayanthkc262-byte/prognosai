# PrognosAI 4.0

[Open the public demo](https://prognosai-fleet.openoleander4.chatgpt.site/) · [Jayanth K C](https://github.com/jayanthkc262-byte) · [NASA C-MAPSS](https://data.nasa.gov/dataset/cmapss-jet-engine-simulated-data)

A fleet dashboard for investigating **707 simulated turbofan engines across 104,897 recorded cycles**. Follow a single engine, compare operating regimes and inspect why a model estimate changed. The replay uses the original team's GRU models. The independent XGBoost CSV tool runs entirely in your browser.

![Illustrative turbofan cutaway](dist/assets/engine.png)

## Verification

| Check | Evidence |
| --- | --- |
| Public dashboard | `node test.cjs` passed for all four datasets, 707 engines and 104,897 cycles. It checks alert thresholds, endpoint alignment, RMSE and CSV scoring. |
| Full local Python edition | **22 of 22 tests passed** on Windows with Python 3.12. Coverage includes GRU endpoint comparisons, telemetry, API responses, invalid inputs, request limits and downloads. The public edition omits that server and its private model bundles. |
| Manually confirmed on Windows | Dashboard, engine illustration and selection, all 21 channels, playback and all five local assistant topics. |
| Confirmed in the hosted preview | Warning and critical examples, bulk acknowledgement and summary CSV download. |
| Pending Windows checks | CSV upload, alert examples and acknowledgement, desktop notification delivery, review reminders, PDF and CSV exports, and theme switching. |

## Run the public edition

This repository contains the standalone browser version. It includes smoothed telemetry, precomputed GRU replay results, and the interactive XGBoost model. There are no API keys or build steps.

Run `python -m http.server 8504 --bind 127.0.0.1 --directory dist` in the repository root, then open [localhost](http://127.0.0.1:8504). For a static host, set the publish directory to `dist`.

Run `node test.cjs` to check all four bundles, the alert boundaries and the sample CSV workflow. The research scripts reproduce the original model conversion and independent benchmarks if you supply a compatible 3.0 data directory. The local Flask edition, original GRU weights and raw files are excluded from this browser release.

## Three-minute tour

- Open **Overview** at FD001 / ENG-004. Use Play to restart at cycle 1. Pause, drag the timeline, change speed or click the engine markers. The illustration is an orientation aid. Physical component locations are approximate.
- In **Fleet**, choose Critical. The lowest estimates appear first. Open an engine or schedule a personal review. Fleet tables always refer to the final cycle.
- Under **Sensors**, compare two channels in standard deviations, change the chart window and hover for readings. A flat baseline is treated as zero on the comparison chart. CSV exports include all cycles up to the current position.
- Under **Alerts**, open Warning example and then return to Alerts. Repeat with Critical example. In a fresh profile FD001 units 18 and 20 show 32.82 and 18.77 estimated cycles. Acknowledge events, reload, and choose Acknowledged. Download the log.
- Use **Settings → Enable notifications**, allow permission, then **Send test**. Verify delivery on your own system. Chrome or Edge on HTTPS or localhost is recommended. Audio requires a user interaction. Events remain in the app if the OS blocks external notifications.
- **Report** offers a summary CSV, cycle data and browser printing. Select Save as PDF in the print dialog. **Analytics** offers dataset metrics and a sample CSV. Download the sample and select that file to calculate an independent estimate.
- **Ask AI** answers a limited set of questions about the selected records with local rules and model results. Try “Which engine should I review first?” or “What was the top driver?”

## Results

One uncapped test target per engine, independently checked against the supplied RUL files. RMSE and MAE are in cycles. Critical means an estimated or observed life of 20 cycles or less. The warning range is above 20 through 50. The green band begins above 50. These are educational thresholds.

| Dataset | Engines | Cycles | GRU RMSE | MAE | Critical precision | Critical recall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| FD001 | 100 | 13,096 | 14.88 | 11.10 | 90.91% | 62.50% |
| FD002 | 259 | 33,991 | 27.61 | 18.14 | 96.00% | 90.57% |
| FD003 | 100 | 16,596 | 13.96 | 10.07 | 92.86% | 92.86% |
| FD004 | 248 | 41,214 | 28.56 | 20.38 | 92.11% | 87.50% |

For FD001 the model missed 6 of 16 critical endpoints. The model can overestimate remaining life. Sensor flags are exploratory deviations from a training baseline. No connected aircraft, certified diagnostics or operational maintenance guidance.

## What changed since 3.0

- Converted the saved GRUs to a small NumPy runtime. Recovered single and multi-regime preprocessing from training data. The release replays a causal model estimate at each cycle instead of applying an endpoint prediction to every cycle.
- Added instrument views, regime-aware comparisons, sensitivity analysis, persistent browser alerts, review scheduling, in-browser inference, reports and a fresh FD001 comparison experiment.
- Added input validation and automated regression checks. See [technical notes](TECHNICAL.md).

## Provenance and privacy

Jayanth K C and the original PrognosAI team provided the basis for this project. Version 4.0 was developed with AI assistance, including the illustrative engine rendering. Data credit: A. Saxena and K. Goebel, Turbofan Engine Degradation Simulation Data Set, NASA Ames Prognostics Data Repository. No NASA affiliation or endorsement. DM Sans and Lucide license notices are in dist/assets.

Only the front-end replay and independent browser scorer run on the public demo. Public readings are averaged over up to three trailing observations in the same operating regime. The public demo displays regime centers for the three settings. The local package uses the original test readings at float32 precision. Both views use the same GRU results computed from the original sequences. The public example CSV is derived from the smoothed view and can give a different result.

Alerts, sound preferences, acknowledgements and tasks are saved per browser and origin. Clearing site storage removes them. No background push, email service or multi-user synchronization. Only opened engines and replayed or selected positions generate events. Review reminders require the dashboard to be open.


## Reuse

See the [DM Sans license](dist/assets/DM-LICENSE.txt) and [Lucide notices](dist/assets/LUCIDE-LICENSE.txt). These cover their respective assets. No blanket license is granted for this repository. Check the original dataset terms and obtain permission from the relevant contributors before redistribution.
