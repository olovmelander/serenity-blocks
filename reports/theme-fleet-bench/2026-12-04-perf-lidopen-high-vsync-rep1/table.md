| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| winter | 233 | 239 | 4.30 / 4.30 | 0.90 / 1.00 | 1.38 (32) / 1.56 (37) | other | 49 | 0.85 / 2.97 | 50 | 0.51 | 33 |
| fluid-dreams | 239 | 235 | 4.30 / 8.30 | 0.50 / 0.60 | 1.56 (37) / 3.66 (86) | storm: other | 17 | 1.02 / 3.14 | 25 | 0.40 | 13 |
| fall | 240 | 238 | 4.30 / 4.40 | 1.10 / 1.60 | 1.58 (38) / 1.61 (38) | ok | 62 | 0.96 / 3.08 | 75 | 0.66 | 21 |
| forest | 240 | 238 | 4.30 / 4.50 | 1.20 / 1.90 | 1.73 (41) / 1.68 (40) | ok | 66 | 0.99 / 3.11 | 58 | 0.70 | 17 |
| moonlit-greenhouse | 240 | 238 | 4.30 / 4.40 | 0.70 / 0.80 | 2.37 (57) / 2.66 (63) | ok | 52 | 1.31 / 3.44 | 21 | 0.84 | 13 |
| painted-ages | 240 | 238 | 4.30 / 4.30 | 0.65 / 0.70 | 1.60 (38) / 1.89 (45) | ok | 27 | 1.12 / 3.24 | 42 | 0.49 | 13 |
| pyrestorm | 240 | 239 | 4.30 / 4.30 | 0.60 / 0.60 | 1.38 (33) / 1.61 (39) | ok | 41 | 1.10 / 3.22 | 50 | 0.63 | 21 |
| sunset | 240 | 238 | 4.30 / 4.30 | 0.60 / 0.70 | 1.23 (30) / 1.38 (33) | ok | 22 | 0.77 / 2.89 | 33 | 0.41 | 29 |
| thermal-bloom | 240 | 236 | 4.30 / 8.30 | 0.50 / 0.80 | 2.58 (62) / 4.00 (94) | ok | 33 | 1.30 / 3.42 | 29 | 0.54 | 17 |
| verdant-hills | 240 | 238 | 4.40 / 4.40 | 1.20 / 2.10 | 2.95 (71) / 3.13 (75) | ok | 64 | 1.14 / 3.26 | 50 | 0.68 | 17 |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
