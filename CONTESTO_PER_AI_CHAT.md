# Contesto Progetto — CAD/CAM Falegnameria & SCM Cyflex F900
*(File di riepilogo pronto da incollare o allegare in qualsiasi chat AI per continuare esattamente da dove siamo rimasti.)*

---

## 1. Chi sono e qual è l'obiettivo
Sto costruendo il mio software open-source personale in stile **Fusion 360** per modellazione solidi 3D, arredo su misura con **quote 3D visibili**, bassorilievi 2.5D e generazione di programmi CNC pronti per la mia **SCM Cyflex F900**.
**Vincolo prioritario assoluto:** **ZERO SCARTI**. Non posso permettermi errori di faccia, coordinate o utensili che rovinino pannelli in macchina.

---

## 2. Configurazione REALE della mia CNC SCM Cyflex F900
Verificata direttamente dai file di configurazione reali sul PC (`C:\Scm Group\Xilog Plus\Cfg\SPINDLES.CFG`, `C:\Scm Group\Xilog Plus\Job\def.tlg`) e da programmi reali già lavorati in macchina (`FONDO.pgm`, `FIANCO SX.pgm`, `FIANCHI.xxl`):

- **Elettromandrino fresatore (`Type="2"`):** **ASSENTE** (`EngineNumber="1"`, `FrqConv="0"`). La macchina **non** esegue fresature 3 assi o tasche con fresa a candela, ma solo **foratura multipla + lama integrata**.
- **Limite asse Y:** `DY <= 923 mm`.
- **Punte realmente montate in `def.tlg` (backup `04/03/2014`):**
  - **Testa verticale `F=1` (mandrini 1..12):** **Ø4.5 (`P`), Ø6 (`P`), Ø8 (`P`), Ø10 (`L` lancia passante), Ø14 (`P`)** *(nessuna Ø5, nessuna Ø35 e nessuna Ø4.5 L in `def.tlg` — Ø35 e Ø4.5 L stanno solo nel catalogo `Tools.cfg`)*.
  - **Teste orizzontali `F=2/F=3` (mandrini 60..63) e `F=4/F=5` (mandrini 58..59):** **SOLO Ø8 mm (`N="P"`, `L55`)**.
  - **Lama integrata (`Index 82`, `Type=3`):** `Disco integrata` (R=60 mm / Ø120, spessore `3.2 mm`, corona utile `12 mm`; usata via macro `LONG` o `T=101`).
- **Compilatore ufficiale Xilog Plus disponibile senza aprire la GUI (che richiede chiave):**
  - `C:\Scm Group\Xilog Plus\Bin\WinXiso.exe "<file.xxl>" -s` (eseguito con cwd `Bin\`) compila `.xxl` → `.pgm`.
  - **Attenzione bug/limiti verificati:** max sicuro **`380` istruzioni `XBO`** per `.pgm` (limite binario XILK `64 KB`); **mai** usare punti `.` extra nel nome file (es. `D4_5`, non `D4.5`, perché `WinXiso.exe` tronca al primo `.`).

### Sintassi REALE `.XXL` accettata dalla mia Cyflex F900
```text
H DX=649 DY=580 DZ=25 -B C=0 V70 T=1073741824 R=1 *MM /"def.tlg"
```
- **Fori verticali (`F=1`):**
  `XBO X=<0..DX> Y=<0..DY> Z=<profondita> D=<4.5|6|8|10|14> R=1# x=0 y=0 N=<"P"|"L"> F=1 K=0 P=0` (`N="L"` SOLO per `D=10`).
- **Fori orizzontali su teste SX/DX (`F=2`, `F=3`):**
  `XBO X=<DZ/2> Y=<0..DY> Z=<profondita> D=8 R=1# x=0 y=0 N="P" F=<2|3> K=0 P=0`
- **Fori orizzontali su bordi ant/post (`F=4`, `F=5`):**
  `XBO X=<0..DX> Y=<DZ/2> Z=<profondita> D=8 R=1# x=0 y=0 N="P" F=<4|5> K=0 P=0`
- **CRITICO (verificato su `aimaretti FONDO.pgm`, `Aimaretti cassone Elemento 1.pgm`, `0LateraleTest.pgm`, `aimaretti CAPPELLO FIANCHI.pgm`):**
  - su **`F=2/F=3`**, **`X`** è la quota nello spessore (`DZ/2`) e **`Y`** scorre lungo `DY`!
  - su **`F=4/F=5`**, **`X`** scorre lungo `DX` e **`Y`** è la quota nello spessore (`DZ/2`)!
- **Tagli con lama integrata (`T=101`):**
  `G0 X=... Y=... Z=... T=101 V=1.5` seguito da `G1 X=... Y=... Z=...`.

---

## 3. Software già realizzati sul mio PC

### A) `H:\FusionWood_CAD\` — Modellatore Solidi 3D stile Fusion 360 (HTML5 + Three.js)
- **Avvio:** `H:\FusionWood_CAD\AVVIA_FUSION_CAD.bat` (apre `http://127.0.0.1:8765/index.html`).
- **File principali:** `index.html`, `app.js`, `VERIFICA_XXL.bat`, `verifica_xxl.ps1`.
- **Funzioni già implementate:**
  - Quote 3D visibili a livelli indipendenti: Ingombro Generale (`L/H/P`), Quote 3D del Solido Selezionato (verdi), Quote Spine & Giunzioni (`Ø8×35` con orientamento `Orizzontale`/`Verticale`), Misura 3D punto-punto.
  - Creazione solidi (`+ Pannello`, `+ Cilindro`, `Sketch 2D → Estrudi 3D`), preset (`Armadio 2 Ante`, `Mobile Base`, `Scrivania`, `Scena Vuota`), Gizmo `Muovi (G)` con snap 1 mm, Raggi X, Sezione Piano Z, Vista Esplosa, Apertura Ante, Timeline in basso, Distinta Taglio CSV, Export STL.
  - **Auto-Spine corrette:** rilevano il vero piano di contatto tra due pannelli, orientano la spina lungo la normale corretta (orizzontale per ripiani/fianchi, verticale per base/fianchi) e limitano la lunghezza dentro lo spessore (`spessore - 2.5 mm`) così nessuna spina fuoriesce mai.
  - **Export `.XXL` per singolo pannello selezionato** in coordinate locali `[0..DX, 0..DY]` con sintassi reale `-B`, `def.tlg`, `XBO`, e `Y = DZ/2` sui fori orizzontali `F=2..5`.
  - **Protocollo Zero-Scarti (`VERIFICA_XXL.bat`):** trascinando un `.xxl` sopra `VERIFICA_XXL.bat` esegue controllo punte contro `def.tlg`, controllo limiti `DY <= 923 mm` e `Y = DZ/2`, genera anteprima grafica 2D `.anteprima.svg` con quote, e compila il `.pgm` tramite `WinXiso.exe` ufficiale SCM.

### B) `H:\WoodCAD_Studio\` — Suite CAD/CAM & Bassorilievi 2.5D nativa in Rust
- **Avvio:** `H:\WoodCAD_Studio\AVVIA_WOODCAD.bat`.
- **Workspace 7 crate Rust (`wgpu 24` Reverse-Z + `eframe 0.31.1` + `egui_dock 0.16.0`):**
  `woodcad_core`, `woodcad_geom`, `woodcad_relief`, `woodcad_cam`, `woodcad_gpu`, `woodcad_cli`, `woodcad_app`.
- Include CAD parametrico (`f64` mm), Sketcher 2D, giunzioni legno (con bug orientamento spine risolto tramite `detect_contact_plane` e `make_cylinder_along_axis`), bassorilievi 2.5D (Weyrich + Poisson SOR, pennelli con tile undo), simulazione Z-Map, post-processor ISO `.nc` e SCM Cyflex F900 `.XXL` (`XBO` + `T=101`), nesting 2D MaxRects-BSSF. Tutti i test (`cargo test --workspace`) passano.

---

## 4. Dove siamo rimasti e prossimi passi possibili
1. **Testare un pannello reale esportato da `FusionWood CAD`** tramite `VERIFICA_XXL.bat`, controllare l'anteprima `.anteprima.svg` e verificare faccia di battuta `-B` e fori `F=1..5` prima della prova in macchina.
2. **Evolvere `FusionWood CAD`** verso un Fusion 360 ancora più completo:
   - Booleane CSG reali (tagliare fori, tasche e smussi direttamente nella mesh 3D con Manifold-3D WASM).
   - Quote 3D cliccabili/editabili direttamente nella viewport.
   - Export batch di **tutti i pannelli del mobile** in una cartella di file `.xxl` separati (uno per ogni pannello) + compilazione automatica `.pgm`.
3. *(Opzionale, discusso prima)* Generare uno script Python (`bpy`) per creare una libreria di materiali legno procedurali/PBR per Blender.

---
**Istruzione per l'AI che legge questo file:** Rispondi in italiano, in modo pratico e diretto. Tieni sempre a mente i vincoli reali della Cyflex F900 sopra elencati (niente elettromandrino `Type=2`, `DY <= 923 mm`, sole punte in `def.tlg`, `Y=DZ/2` sui fori orizzontali `F=2..5`) per garantire **zero scarti**.
