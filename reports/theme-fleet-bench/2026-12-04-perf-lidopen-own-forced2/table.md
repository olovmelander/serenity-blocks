| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| neon-district | 467 | 445 | 3.34 / 6.92 | 1.50 / 1.60 | 2.08 (97) / 2.17 (97) | ok | 82 | 1.60 / 3.72 | 80 | - | - |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
