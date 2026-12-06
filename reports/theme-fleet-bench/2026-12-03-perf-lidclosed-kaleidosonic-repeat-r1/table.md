| Theme | Rest fps | Storm fps (worst) | Rest p99 / storm p99 ms | Main thread ms | GPU busy ms (util %) | Limit | Draws | Cold: shown / full s | Cold freeze ms | Warm: shown s | Warm freeze ms |
|---|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|---:|
| kaleidosonic | 506 | 325 | 2.50 / 5.30 | 1.60 / 2.60 | 1.88 (95) / 2.98 (97) | ok | 15 | 0.95 / 3.07 | 21 | - | - |
| serenity-warp | 1140 | 1027 | 2.30 / 2.50 | 0.50 / 0.60 | 0.65 (75) / 0.85 (87) | ok | 26 | 0.99 / 3.11 | 19 | - | - |

Frame budget 4.17 ms (240 fps). Main thread and GPU columns read rest / worst storm. GPU busy = nvidia-smi utilization x frame time. Limit: ok = holds the budget; gpu = GPU >= 90 % busy; main = page main thread fills the frame; other = GPU process / compositor. "Freeze" = the longest frame during the in-play switch.
