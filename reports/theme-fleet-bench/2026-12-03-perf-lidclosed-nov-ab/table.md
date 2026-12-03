# Step 0 A/B: ed2c3ee5 (A) against 0f789ca3d (B), High, uncapped (2026-12-03)

Medians of the two rounds (ab-table.mjs takes the lower of two).

| Theme | Rest fps A -> B | Worst storm fps A -> B | Rest frame ms A -> B | runs |
|---|---:|---:|---:|---|
| black-hole | 1290 -> 1270 (-1.6%) | 1202 -> 1137 (-5.4%) | 0.78 -> 0.79 | A 1305/1290 B 1270/1282 |
| blood-moon | 2191 -> 2844 (29.8%) | 1548 -> 2037 (31.5%) | 0.46 -> 0.35 | A 2191/2191 B 2844/2844 |
| cosmic-noir | 634 -> 943 (48.7%) | 424 -> 730 (72.3%) | 1.58 -> 1.06 | A 635/634 B 945/943 |
| crystal-cave | 420 -> 482 (14.7%) | 409 -> 471 (15.2%) | 2.38 -> 2.07 | A 420/424 B 485/482 |
| fall | 697 -> 631 (-9.5%) | 600 -> 548 (-8.8%) | 1.43 -> 1.58 | A 697/714 B 633/631 |
| fluid-dreams | 823 -> 694 (-15.7%) | 409 -> 282 (-31.0%) | 1.22 -> 1.44 | A 823/849 B 694/695 |
| galaxy | 900 -> 809 (-10.2%) | 778 -> 672 (-13.7%) | 1.11 -> 1.24 | A 900/909 B 810/809 |
| geode | 1239 -> 1104 (-10.9%) | 1029 -> 878 (-14.7%) | 0.81 -> 0.91 | A 1239/1239 B 1104/1121 |
| ice-temple | 988 -> 949 (-4.0%) | 808 -> 768 (-5.0%) | 1.01 -> 1.05 | A 993/988 B 949/973 |
| koi-pond | 564 -> 852 (51.1%) | 580 -> 715 (23.3%) | 1.77 -> 1.17 | A 564/761 B 879/852 |
| luminous-tides | 849 -> 708 (-16.7%) | 640 -> 450 (-29.6%) | 1.18 -> 1.41 | A 849/852 B 708/710 |
| nebula-flow | 979 -> 835 (-14.7%) | 675 -> 572 (-15.3%) | 1.02 -> 1.20 | A 988/979 B 840/835 |
| nimbus-veil | 650 -> 547 (-15.8%) | 641 -> 534 (-16.6%) | 1.54 -> 1.83 | A 655/650 B 547/555 |
| ocean | 839 -> 752 (-10.3%) | 766 -> 736 (-3.9%) | 1.19 -> 1.33 | A 839/846 B 752/788 |
| painted-ages | 720 -> 638 (-11.5%) | 576 -> 538 (-6.6%) | 1.39 -> 1.57 | A 720/727 B 638/644 |
| parhelion | 1280 -> 1259 (-1.6%) | 1232 -> 1156 (-6.2%) | 0.78 -> 0.79 | A 1323/1280 B 1268/1259 |
| shifting-sands | 1140 -> 1012 (-11.2%) | 1098 -> 891 (-18.8%) | 0.88 -> 0.99 | A 1140/1151 B 1024/1012 |
| solar-eclipse | 1296 -> 1299 (0.2%) | 1207 -> 1098 (-9.0%) | 0.77 -> 0.77 | A 1296/1306 B 1299/1320 |
| stellar-velocity | 682 -> 786 (15.1%) | 642 -> 622 (-3.2%) | 1.47 -> 1.27 | A 682/871 B 786/789 |
| stillwater | 795 -> 767 (-3.5%) | 671 -> 618 (-7.9%) | 1.26 -> 1.30 | A 795/796 B 775/767 |
| sunbraid | 445 -> 366 (-17.8%) | 437 -> 337 (-23.0%) | 2.25 -> 2.73 | A 448/445 B 366/366 |
| sunfall | 384 -> 376 (-1.9%) | 378 -> 349 (-7.6%) | 2.61 -> 2.66 | A 384/385 B 376/380 |
| sunset | 1009 -> 646 (-35.9%) | 913 -> 641 (-29.7%) | 0.99 -> 1.55 | A 1045/1009 B 646/853 |
| supernova | 1189 -> 1080 (-9.2%) | 898 -> 744 (-17.2%) | 0.84 -> 0.93 | A 1189/1199 B 1080/1083 |
| synthwave-sunset | 825 -> 805 (-2.4%) | 816 -> 752 (-7.9%) | 1.21 -> 1.24 | A 825/844 B 837/805 |
| void-ember | 1150 -> 990 (-13.9%) | 784 -> 633 (-19.3%) | 0.87 -> 1.01 | A 1150/1173 B 994/990 |
| waves | 790 -> 633 (-19.9%) | 676 -> 523 (-22.6%) | 1.27 -> 1.58 | A 790/791 B 674/633 |

# Merged High runs of the session (fleet runs, A/B arms, repeats)

## Fleet at High, uncapped (main 0f789ca3d): 63/63 pass 240 on the median of quiet runs; 63 pass in every quiet run
frames over 4.17 ms (240 Hz budget) in the worst window: 10/63 themes under 0.5 %, 22 at 1 % or more; worst-window p99 over 4.17 ms in 20
| # | Theme | Worst window fps (median) | Rest fps | Frames > 4.17 ms (worst window) | p99 ms (worst window) | Runs (worst window fps) | Spread | 240 avg | October worst (median) | Nov / Oct |
|---:|---|---:|---:|---:|---:|---|---:|:-:|---:|---:|
| 1 | thermal-bloom | 258 | 372 | 18.01 % | 6.40 | run1 259, run2 258 | 0 % | pass | 267 | 0.97 |
| 2 | grainfields | 284 | 307 | 14.07 % | 6.20 | run1 270, run2 284 | 5 % | pass | 274 | 1.04 |
| 3 | fluid-dreams | 285 | 694 | 19.62 % | 5.60 | run1 309, run2 323, ab1 285, ab2 282 | 14 % | pass | 410 | 0.69 |
| 4 | verdant-hills | 307 | 326 | 4.00 % | 4.80 | run1 296, run2 307 | 4 % | pass | 313 | 0.98 |
| 5 | kaleidosonic | 325 | 506 | 2.43 % | 5.40 | run1 302, run2 317, rep1 325, rep2 329 | 9 % | pass | 338 | 0.96 |
| 6 | summer | 332 | 346 | 14.02 % | 5.60 | run1 318, run2 332 | 5 % | pass | 360 | 0.92 |
| 7 | sunbraid | 337 | 366 | 1.79 % | 6.00 | run1 325, run2 336, ab1 337, ab2 338 | 4 % | pass | 437 | 0.77 |
| 8 | moonlit-greenhouse | 339 | 413 | 3.18 % | 6.90 | run1 338, run2 339 | 0 % | pass | 348 | 0.97 |
| 9 | sunfall | 349 | 376 | 1.26 % | 4.40 | run1 350, run2 343, ab1 349, ab2 354 | 3 % | pass | 378 | 0.92 |
| 10 | spring | 351 | 380 | 4.63 % | 5.30 | run1 341, run2 351 | 3 % | pass | 345 | 1.02 |
| 11 | murmuration | 380 | 461 | 1.65 % | 6.10 | run1 370, run2 380 | 3 % | pass | 391 | 0.97 |
| 12 | high-coast | 387 | 403 | 2.52 % | 6.40 | run1 376, run2 387 | 3 % | pass | 368 | 1.05 |
| 13 | neon-district | 432 | 455 | 1.66 % | 6.50 | run1 430, run2 432 | 0 % | pass | 455 | 0.95 |
| 14 | bioluminescence | 453 | 514 | 1.56 % | 6.10 | run1 423, run2 453 | 7 % | pass | 484 | 0.94 |
| 15 | luminous-tides | 456 | 708 | 0.73 % | 3.00 | run1 450, run2 460, ab1 450, ab2 456 | 2 % | pass | 640 | 0.71 |
| 16 | forest | 468 | 590 | 1.64 % | 6.60 | run1 481, run2 468 | 3 % | pass | 459 | 1.02 |
| 17 | crystal-cave | 471 | 482 | 1.40 % | 5.90 | run1 467, run2 462, ab1 471, ab2 472 | 2 % | pass | 409 | 1.15 |
| 18 | sakura-twilight | 501 | 612 | 1.35 % | 5.50 | run1 482, run2 501 | 4 % | pass | 500 | 1.00 |
| 19 | waves | 523 | 674 | 1.01 % | 3.90 | run1 500, run2 519, ab1 523, ab2 533 | 6 % | pass | 676 | 0.77 |
| 20 | rainbow-terraces | 524 | 542 | 0.24 % | 3.30 | run1 529, run2 524 | 1 % | pass | 534 | 0.98 |
| 21 | nimbus-veil | 534 | 552 | 0.82 % | 3.20 | run1 423, run2 533, ab1 534, ab2 539 | 27 % | pass | 641 | 0.83 |
| 22 | painted-ages | 538 | 638 | 1.17 % | 4.60 | run1 528, run2 530, ab1 538, ab2 538 | 2 % | pass | 587 | 0.92 |
| 23 | fall | 549 | 633 | 1.13 % | 5.10 | run1 575, run2 556, ab1 548, ab2 549 | 5 % | pass | 600 | 0.91 |
| 24 | golden-forest | 573 | 649 | 0.81 % | 3.30 | run1 525, run2 573 | 9 % | pass | 570 | 1.01 |
| 25 | nebula-flow | 573 | 835 | 0.84 % | 3.00 | run1 565, run2 583, ab1 572, ab2 573 | 3 % | pass | 684 | 0.84 |
| 26 | rainbark | 606 | 678 | 0.99 % | 3.80 | run1 564, run2 606 | 7 % | pass | 628 | 0.96 |
| 27 | pyrestorm | 607 | 763 | 0.67 % | 2.80 | run1 605, run2 607 | 0 % | pass | 670 | 0.91 |
| 28 | winter | 613 | 747 | 1.25 % | 5.90 | run1 588, run2 613 | 4 % | pass | 664 | 0.92 |
| 29 | stillwater | 626 | 775 | 0.77 % | 3.10 | run1 613, run2 628, ab1 626, ab2 618 | 3 % | pass | 690 | 0.91 |
| 30 | stellar-velocity | 628 | 786 | 0.58 % | 2.80 | run1 642, run2 653, ab1 628, ab2 622 | 5 % | pass | 742 | 0.85 |
| 31 | void-ember | 637 | 994 | 1.02 % | 4.10 | run1 611, run2 637, ab1 633, ab2 641 | 5 % | pass | 784 | 0.81 |
| 32 | galaxy | 672 | 809 | 0.76 % | 2.60 | run1 628, run2 666, ab1 672, ab2 672 | 7 % | pass | 778 | 0.86 |
| 33 | starlight | 725 | 1252 | 0.49 % | 2.60 | run1 674, run2 725 | 8 % | pass | 773 | 0.94 |
| 34 | koi-pond | 732 | 863 | 0.91 % | 3.60 | run1 702, run2 732, ab1 733, ab2 715 | 4 % | pass | 753 | 0.97 |
| 35 | sunset | 733 | 853 | 0.71 % | 3.60 | run1 706, run2 734, ab1 641, ab2 733 | 14 % | pass | 919 | 0.80 |
| 36 | cosmic-noir | 735 | 943 | 0.19 % | 2.60 | run1 719, run2 737, ab1 735, ab2 730 | 2 % | pass | 424 | 1.73 |
| 37 | ocean | 736 | 752 | 0.83 % | 3.10 | run1 686, run2 735, ab1 747, ab2 736 | 9 % | pass | 766 | 0.96 |
| 38 | supernova | 744 | 1080 | 0.52 % | 2.50 | run1 691, run2 724, ab1 744, ab2 746 | 8 % | pass | 898 | 0.83 |
| 39 | synthwave-sunset | 761 | 814 | 0.75 % | 3.60 | run1 251, run2 765, ab1 761, ab2 752 | 205 % | pass | 818 | 0.93 |
| 40 | ice-temple | 768 | 949 | 0.94 % | 3.40 | run1 752, run2 573, ab1 770, ab2 768 | 34 % | pass | 808 | 0.95 |
| 41 | halcyon-apex | 804 | 882 | 0.96 % | 3.10 | run1 778, run2 804 | 3 % | pass | 827 | 0.97 |
| 42 | chiral-gold | 820 | 830 | 0.57 % | 2.80 | run1 674, run2 820 | 22 % | pass | 835 | 0.98 |
| 43 | himalayan-peak | 864 | 882 | 0.79 % | 2.80 | run1 832, run2 864 | 4 % | pass | 880 | 0.98 |
| 44 | voltage-storm | 870 | 1096 | 0.82 % | 2.70 | run1 837, run2 870 | 4 % | pass | 878 | 0.99 |
| 45 | vesper-chrysalis | 871 | 871 | 0.86 % | 2.90 | run1 881, run2 871 | 1 % | pass | 860 | 1.01 |
| 46 | geode | 878 | 1104 | 0.52 % | 2.60 | run1 858, run2 874, ab1 878, ab2 890 | 4 % | pass | 1039 | 0.84 |
| 47 | shifting-sands | 897 | 1020 | 0.47 % | 2.30 | run1 862, run2 921, ab1 897, ab2 891 | 7 % | pass | 1098 | 0.82 |
| 48 | cinder-drift | 905 | 1113 | 0.58 % | 2.70 | run1 740, run2 905 | 22 % | pass | 943 | 0.96 |
| 49 | lunara | 913 | 980 | 0.48 % | 2.60 | run1 820, run2 913 | 11 % | pass | 942 | 0.97 |
| 50 | neon-dusk | 920 | 1018 | 0.57 % | 2.50 | run1 863, run2 920 | 7 % | pass | 1020 | 0.90 |
| 51 | aurora | 941 | 995 | 0.53 % | 2.40 | run1 906, run2 941 | 4 % | pass | 1021 | 0.92 |
| 52 | serenity-warp | 1027 | 1116 | 0.63 % | 2.50 | run1 947, run2 1014, rep1 1027, rep2 1028 | 9 % | pass | 1068 | 0.96 |
| 53 | wolfhour | 1046 | 1144 | 0.39 % | 2.20 | run1 954, run2 1046 | 10 % | pass | 970 | 1.08 |
| 54 | aether-tides | 1077 | 1099 | 0.65 % | 2.40 | run1 996, run2 1077 | 8 % | pass | 1068 | 1.01 |
| 55 | solar-eclipse | 1098 | 1320 | 0.44 % | 2.20 | run1 1034, run2 1073, ab1 1099, ab2 1098 | 6 % | pass | 1207 | 0.91 |
| 56 | tornado | 1103 | 1199 | 0.54 % | 2.20 | run1 991, run2 1103 | 11 % | pass | 1169 | 0.94 |
| 57 | astral-weave | 1115 | 1147 | 0.94 % | 3.40 | run1 1159, run2 1115 | 4 % | pass | 1183 | 0.94 |
| 58 | black-hole | 1137 | 1270 | 0.55 % | 2.20 | run1 1077, run2 1084, ab1 1137, ab2 1138 | 6 % | pass | 1202 | 0.95 |
| 59 | chromatic-impasto | 1149 | 1235 | 0.48 % | 2.20 | run1 1122, run2 1149 | 2 % | pass | 1093 | 1.05 |
| 60 | parhelion | 1161 | 1268 | 0.52 % | 2.20 | run1 1149, run2 1163, ab1 1161, ab2 1156 | 1 % | pass | 1232 | 0.94 |
| 61 | chromadelic-highway | 1175 | 1175 | 0.62 % | 2.40 | run1 1170, run2 1175 | 0 % | pass | 1260 | 0.93 |
| 62 | stellar-drift | 1226 | 1240 | 0.38 % | 2.10 | run1 1221, run2 1226 | 0 % | pass | 1204 | 1.02 |
| 63 | blood-moon | 2049 | 2844 | 0.37 % | 1.30 | run1 2051, run2 2049, ab1 2037, ab2 2054 | 1 % | pass | 1549 | 1.32 |

## November cost (worst window; A/B medians where the theme was in the A/B, else run 2 vs step 0)
| Theme | Oct worst -> Nov worst | Nov/Oct worst | Oct rest -> Nov rest | Nov/Oct rest | Frame ms added (worst) | Source | October runs |
|---|---:|---:|---:|---:|---:|---|---|
| fluid-dreams | 410 -> 285 | **0.69** | 824 -> 694 | 0.84 | 1.07 | A/B x2 + fleets | ref 410, ab1 412, ab2 409 |
| luminous-tides | 640 -> 456 | **0.71** | 849 -> 708 | 0.83 | 0.63 | A/B x2 + fleets | ref 629, ab1 640, ab2 642 |
| sunbraid | 437 -> 337 | **0.77** | 445 -> 366 | 0.82 | 0.68 | A/B x2 + fleets | ref 435, ab1 439, ab2 437 |
| waves | 676 -> 523 | **0.77** | 790 -> 674 | 0.85 | 0.43 | A/B x2 + fleets | ref 676, ab1 676, ab2 676 |
| sunset | 919 -> 733 | **0.80** | 1040 -> 853 | 0.82 | 0.28 | A/B x2 + fleets | ref 919, ab1 934, ab2 913 |
| void-ember | 784 -> 637 | **0.81** | 1151 -> 994 | 0.86 | 0.29 | A/B x2 + fleets | ref 784, ab1 784, ab2 786 |
| shifting-sands | 1098 -> 897 | **0.82** | 1140 -> 1020 | 0.89 | 0.20 | A/B x2 + fleets | ref 1084, ab1 1104, ab2 1098 |
| supernova | 898 -> 744 | **0.83** | 1199 -> 1080 | 0.90 | 0.23 | A/B x2 + fleets | ref 893, ab1 898, ab2 900 |
| nimbus-veil | 641 -> 534 | **0.83** | 655 -> 552 | 0.84 | 0.31 | A/B x2 + fleets | ref 638, ab1 641, ab2 650 |
| nebula-flow | 684 -> 573 | **0.84** | 980 -> 835 | 0.85 | 0.28 | A/B x2 + fleets | ref 698, ab1 684, ab2 675 |
| geode | 1039 -> 878 | **0.84** | 1239 -> 1104 | 0.89 | 0.18 | A/B x2 + fleets | ref 1039, ab1 1029, ab2 1061 |
| stellar-velocity | 742 -> 628 | **0.85** | 859 -> 786 | 0.91 | 0.24 | A/B x2 + fleets | ref 754, ab1 642, ab2 742 |
| galaxy | 778 -> 672 | **0.86** | 909 -> 809 | 0.89 | 0.20 | A/B x2 + fleets | ref 769, ab1 778, ab2 788 |
| neon-dusk | 1020 -> 920 | 0.90 | 1079 -> 1018 | 0.94 | 0.11 | fleets | ref 1020 |
| pyrestorm | 670 -> 607 | 0.91 | 801 -> 763 | 0.95 | 0.16 | fleets | ref 670 |
| stillwater | 690 -> 626 | 0.91 | 795 -> 775 | 0.97 | 0.15 | A/B x2 + fleets | ref 704, ab1 671, ab2 690 |
| solar-eclipse | 1207 -> 1098 | 0.91 | 1296 -> 1320 | 1.02 | 0.08 | A/B x2 + fleets | ref 817, ab1 1207, ab2 1212 |
| fall | 600 -> 549 | **0.91** | 714 -> 633 | 0.89 | 0.16 | A/B x2 + fleets | ref 595, ab1 600, ab2 607 |
| painted-ages | 587 -> 538 | **0.92** | 727 -> 638 | 0.88 | 0.16 | A/B x2 + fleets | ref 601, ab1 587, ab2 576 |
| summer | 360 -> 332 | 0.92 | 378 -> 346 | 0.92 | 0.24 | fleets | ref 360 |
| aurora | 1021 -> 941 | 0.92 | 1049 -> 995 | 0.95 | 0.08 | fleets | ref 1021 |
| winter | 664 -> 613 | 0.92 | 824 -> 747 | 0.91 | 0.13 | fleets | ref 664 |
| sunfall | 378 -> 349 | 0.92 | 385 -> 376 | 0.98 | 0.22 | A/B x2 + fleets | ref 386, ab1 378, ab2 378 |
| synthwave-sunset | 818 -> 761 | 0.93 | 844 -> 814 | 0.96 | 0.09 | A/B x2 + fleets | ref 825, ab1 818, ab2 816 |
| chromadelic-highway | 1260 -> 1175 | 0.93 | 1272 -> 1175 | 0.92 | 0.06 | fleets | ref 1260 |
| bioluminescence | 484 -> 453 | 0.94 | 519 -> 514 | 0.99 | 0.14 | fleets | ref 484 |
| starlight | 773 -> 725 | 0.94 | 1233 -> 1252 | 1.02 | 0.09 | fleets | ref 773 |
| astral-weave | 1183 -> 1115 | 0.94 | 1183 -> 1147 | 0.97 | 0.05 | fleets | ref 1183 |
| parhelion | 1232 -> 1161 | 0.94 | 1280 -> 1268 | 0.99 | 0.05 | A/B x2 + fleets | ref 755, ab1 1281, ab2 1232 |
| tornado | 1169 -> 1103 | 0.94 | 1249 -> 1199 | 0.96 | 0.05 | fleets | ref 1169 |
| black-hole | 1202 -> 1137 | 0.95 | 1290 -> 1270 | 0.98 | 0.05 | A/B x2 + fleets | ref 797, ab1 1214, ab2 1202 |
| neon-district | 455 -> 432 | 0.95 | 477 -> 455 | 0.95 | 0.12 | fleets | ref 455 |
| ice-temple | 808 -> 768 | 0.95 | 988 -> 949 | 0.96 | 0.06 | A/B x2 + fleets | ref 793, ab1 808, ab2 808 |
| cinder-drift | 943 -> 905 | 0.96 | 1108 -> 1113 | 1.00 | 0.04 | fleets | ref 943 |
| kaleidosonic | 338 -> 325 | 0.96 | 497 -> 506 | 1.02 | 0.12 | fleets | ref 338 |
| ocean | 766 -> 736 | **0.96** | 844 -> 752 | 0.89 | 0.05 | A/B x2 + fleets | ref 759, ab1 766, ab2 782 |
| serenity-warp | 1068 -> 1027 | 0.96 | 1099 -> 1116 | 1.02 | 0.04 | fleets | ref 1068 |
| rainbark | 628 -> 606 | 0.96 | 707 -> 678 | 0.96 | 0.06 | fleets | ref 628 |
| lunara | 942 -> 913 | 0.97 | 978 -> 980 | 1.00 | 0.03 | fleets | ref 942 |
| thermal-bloom | 267 -> 258 | 0.97 | 379 -> 372 | 0.98 | 0.12 | fleets | ref 267 |
| koi-pond | 753 -> 732 | **0.97** | 759 -> 863 | 1.14 | 0.04 | A/B x2 + fleets | ref 753, ab1 564, ab2 761 |
| halcyon-apex | 827 -> 804 | 0.97 | 930 -> 882 | 0.95 | 0.03 | fleets | ref 827 |
| murmuration | 391 -> 380 | 0.97 | 470 -> 461 | 0.98 | 0.07 | fleets | ref 391 |
| moonlit-greenhouse | 348 -> 339 | 0.97 | 418 -> 413 | 0.99 | 0.08 | fleets | ref 348 |
| verdant-hills | 313 -> 307 | 0.98 | 324 -> 326 | 1.01 | 0.06 | fleets | ref 313 |
| himalayan-peak | 880 -> 864 | 0.98 | 907 -> 882 | 0.97 | 0.02 | fleets | ref 880 |
| rainbow-terraces | 534 -> 524 | 0.98 | 560 -> 542 | 0.97 | 0.03 | fleets | ref 534 |
| chiral-gold | 835 -> 820 | 0.98 | 835 -> 830 | 0.99 | 0.02 | fleets | ref 835 |
| voltage-storm | 878 -> 870 | 0.99 | 1164 -> 1096 | 0.94 | 0.01 | fleets | ref 878 |
| sakura-twilight | 500 -> 501 | 1.00 | 575 -> 612 | 1.06 | -0.00 | fleets | ref 500 |
| golden-forest | 570 -> 573 | 1.01 | 707 -> 649 | 0.92 | -0.01 | fleets | ref 570 |
| aether-tides | 1068 -> 1077 | 1.01 | 1105 -> 1099 | 0.99 | -0.01 | fleets | ref 1068 |
| vesper-chrysalis | 860 -> 871 | 1.01 | 860 -> 871 | 1.01 | -0.02 | fleets | ref 860 |
| stellar-drift | 1204 -> 1226 | 1.02 | 1204 -> 1240 | 1.03 | -0.01 | fleets | ref 1204 |
| spring | 345 -> 351 | 1.02 | 371 -> 380 | 1.02 | -0.05 | fleets | ref 345 |
| forest | 459 -> 468 | 1.02 | 604 -> 590 | 0.98 | -0.04 | fleets | ref 459 |
| grainfields | 274 -> 284 | 1.04 | 316 -> 307 | 0.97 | -0.13 | fleets | ref 274 |
| chromatic-impasto | 1093 -> 1149 | 1.05 | 1152 -> 1235 | 1.07 | -0.04 | fleets | ref 1093 |
| high-coast | 368 -> 387 | 1.05 | 368 -> 403 | 1.09 | -0.13 | fleets | ref 368 |
| wolfhour | 970 -> 1046 | 1.08 | 1087 -> 1144 | 1.05 | -0.08 | fleets | ref 970 |
| crystal-cave | 409 -> 471 | **1.15** | 423 -> 482 | 1.14 | -0.32 | A/B x2 + fleets | ref 404, ab1 417, ab2 409 |
| blood-moon | 1549 -> 2049 | **1.32** | 2191 -> 2844 | 1.30 | -0.16 | A/B x2 + fleets | ref 1553, ab1 1549, ab2 1548 |
| cosmic-noir | 424 -> 735 | **1.73** | 635 -> 943 | 1.48 | -1.00 | A/B x2 + fleets | ref 437, ab1 424, ab2 424 |
