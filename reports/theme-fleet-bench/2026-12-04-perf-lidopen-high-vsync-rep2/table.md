| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| winter | 234 | 239 | 4.30 / 4.30 | 0.80 / 0.90 | 1.38 (32) / 1.64 (39) | other | 46 | 0.82 / 2.94 | 42 | 0.52 | 37 |
| sunset | 239 | 240 | 4.30 / 4.30 | 0.60 / 0.70 | 1.22 (29) / 1.39 (33) | ok | 22 | 0.75 / 2.87 | 33 | 0.41 | 25 |
| thermal-bloom | 239 | 237 | 4.30 / 8.10 | 0.50 / 0.90 | 2.57 (61) / 3.91 (93) | ok | 33 | 1.26 / 3.38 | 29 | 0.53 | 17 |
| fall | 240 | 235 | 4.30 / 4.50 | 1.10 / 1.70 | 1.56 (38) / 1.61 (38) | storm: other | 62 | 0.96 / 3.08 | 58 | 0.63 | 21 |
| fluid-dreams | 240 | 233 | 4.30 / 8.40 | 0.50 / 0.60 | 1.53 (37) / 3.74 (87) | storm: other | 17 | 0.97 / 3.09 | 21 | 0.40 | 13 |
| forest | 240 | 238 | 4.30 / 4.50 | 1.20 / 1.90 | 1.72 (41) / 1.81 (43) | ok | 66 | 0.99 / 3.11 | 59 | 0.67 | 21 |
| moonlit-greenhouse | 240 | 238 | 4.30 / 4.40 | 0.70 / 0.80 | 2.38 (57) / 2.83 (67) | ok | 52 | 1.31 / 3.43 | 21 | 0.85 | 17 |
| painted-ages | 240 | 238 | 4.30 / 4.30 | 0.60 / 0.70 | 1.58 (38) / 1.80 (43) | ok | 27 | 1.12 / 3.24 | 46 | 0.50 | 21 |
| pyrestorm | 240 | 240 | 4.30 / 4.30 | 0.60 / 0.60 | 1.39 (33) / 1.59 (38) | ok | 41 | 1.12 / 3.24 | 29 | 0.58 | 25 |
| verdant-hills | 240 | 238 | 4.40 / 4.40 | 1.20 / 2.00 | 2.86 (69) / 2.90 (69) | ok | 64 | 1.15 / 3.28 | 46 | 0.68 | 17 |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
