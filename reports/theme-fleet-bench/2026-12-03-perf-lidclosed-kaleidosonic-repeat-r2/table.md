| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| kaleidosonic | 500 | 329 | 3.30 / 5.40 | 1.60 / 2.60 | 1.90 (95) / 2.94 (97) | ok | 15 | 0.96 / 3.08 | 20 | - | - |
| serenity-warp | 1116 | 1028 | 2.60 / 2.20 | 0.50 / 0.60 | 0.65 (73) / 0.83 (85) | ok | 26 | 0.98 / 3.10 | 19 | - | - |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
