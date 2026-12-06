| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| nimbus-veil | 238 | 240 | 4.30 / 4.30 | 0.80 / 0.80 | 2.05 (49) / 2.04 (49) | ok | 25 | 1.12 / 3.24 | 25 | 0.42 | 13 |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
