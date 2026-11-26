[![make.fun](https://make.fun/badge/best-flight-game-20261126-0057.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![rank](https://make.fun/badge/best-flight-game-20261126-0057/riefz86/makefun-best-flight-game-20261126-0057/rank.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)
[![reward](https://make.fun/badge/best-flight-game-20261126-0057/riefz86/makefun-best-flight-game-20261126-0057/reward.svg)](https://make.fun/bounty/best-flight-game-20261126-0057)

# Sky Courier — Archipelago Run

Game penerbangan 3D orisinal (HTML5/WebGL, tanpa library eksternal, tanpa
network request) untuk bounty make.fun **"Make the best flight game"**.
Terbang dengan pesawat kurir kecil di atas kepulauan tropis dan selesaikan
tiga misi dalam satu sorti:

1. **Lewati ring** — terbang melewati 5 ring bercahaya di sepanjang rute.
   Ring yang terlewat merusak lambung pesawat.
2. **Jatuhkan kargo** — tekan Spasi tepat di atas lingkaran target kuning
   di samping runway (3 peti, skor dari akurasi).
3. **Mendarat di runway** — turun pelan ke runway pulau utama
   (kecepatan < 48 m/s, hidung hampir datar, sink rate rendah).

Bahan bakar terbatas sehingga throttle harus diatur; kecepatan di bawah
26 m/s membuat pesawat stall dan jatuh. Skor akhir = ring + akurasi kargo
+ kualitas pendaratan + bonus waktu.

## Cara main

Buka `game/index.html` di desktop Chrome (atau `node serve.ts` lalu buka
http://localhost:8080). Semua file game ada di `game/` dan tidak butuh
build step maupun koneksi internet.

| Kontrol | Aksi |
| --- | --- |
| Panah / WASD | pitch & roll |
| Shift / Ctrl | throttle naik / turun |
| Spasi | jatuhkan kargo |
| P / Esc | jeda |
| R | ulang dari awal |
| Enter | mulai |
| M | suara on/off |
| Klik mouse | tombol menu |

HUD menampilkan altitude, speed (km/h), heading + kompas, artificial
horizon, bahan bakar, kondisi lambung, throttle, misi, skor, dan timer.
Suara mesin, angin, ring, dan pendaratan disintesis dengan WebAudio —
tanpa file audio.

## Struktur source

- `game/src/config.js` — semua konstanta tuning
- `game/src/random.js` — RNG seed + noise deterministik
- `game/src/world.js` — pulau, terrain, runway, ring, target kargo
- `game/src/physics.js` — model terbang: throttle, pitch, roll,
  lift/stall, bahan bakar, damage, misi, skor
- `game/src/render.js` — scene WebGL + HUD + instrumen
  (artificial horizon, kompas, altimeter, airspeed)
- `game/src/audio.js` — suara sintesis WebAudio
- `game/src/input.js` — keyboard + mouse
- `game/src/shots.js` — scene screenshot deterministik
  (`?shot=start|play|land|end`)
- `game/src/main.js` — loop, state, wiring

## Lisensi

MIT — lihat `LICENSE`.
