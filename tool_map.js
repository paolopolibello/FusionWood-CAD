// Mappa Utensili Reale condivisa — SCM Cyflex F900 (SPINDLES.CFG + def.tlg + Tools.cfg)
(function () {
  "use strict";

  const PHOTO_URL = "https://paolopolibello.github.io/CyflexStipple-Studio/assets/testa_cyflex_reale.jpg";

  const HTML = `
    <div style="display:flex;flex-direction:column;gap:12px;font-family:Inter,'Segoe UI',Arial,sans-serif;font-size:12px;color:#e2e8f0;line-height:1.45;">
      <div style="background:#1e293b;border:1px solid #334155;border-radius:8px;padding:10px 12px;">
        <strong style="color:#fbbf24;">Perché ci sono più punte dello stesso diametro (Ø8 e Ø6)?</strong><br>
        Per la <strong>foratura multipla simultanea a passo 32 mm</strong> (fianchi mobili/armadi):
        <ul style="margin:6px 0 0 18px;padding:0;">
          <li><strong>3 punte Ø8 lungo Y</strong> (<code>T=2, 3, 4</code> a Y=32, 64, 96) + <strong>2 lungo X</strong> (<code>T=6, 7</code>): scendono tutte insieme in un solo colpo!</li>
          <li><strong>4 punte Ø6 lungo X</strong> (<code>T=9, 10, 11, 12</code> a X=128, 160, 192, 224): fanno 4 fori in una sola discesa!</li>
          <li><strong>6 punte Ø8 orizzontali</strong> (<code>T=58..63</code>, L=55 mm): servono per spine da 8 mm sui 4 bordi (F=2, 3, 4, 5).</li>
        </ul>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;align-items:start;">
        <div>
          <img src="${PHOTO_URL}" alt="Testa reale SCM Cyflex F900" style="width:100%;border-radius:8px;border:1px solid #334155;display:block;" />
          <div style="font-size:11px;color:#94a3b8;margin-top:4px;">Foto reale della testa SCM Cyflex F900 (T=1..12 verticali + T=58..63 orizzontali + lama T=82).</div>
        </div>
        <div style="overflow:auto;">
          <div style="font-weight:700;margin-bottom:4px;color:#f8fafc;">Verticali F=1 (Head 3, Engine 1)</div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:10px;">
            <tr style="background:#0f172a;color:#94a3b8;text-align:left;"><th style="padding:4px 6px;">T</th><th style="padding:4px 6px;">Offset X,Y</th><th style="padding:4px 6px;">Ø / Tipo</th><th style="padding:4px 6px;">L / UL</th></tr>
            <tr><td style="padding:3px 6px;"><b>T=1</b></td><td>0, 0</td><td>Ø10 L (lancia)</td><td>75 / <b>40</b></td></tr>
            <tr style="background:rgba(255,255,255,0.03);"><td style="padding:3px 6px;"><b>T=2..4</b></td><td>0, 32/64/96</td><td>Ø8 P (piatta)</td><td>73 / 30</td></tr>
            <tr><td style="padding:3px 6px;"><b>T=5</b></td><td>0, 128</td><td>Ø4.5 P</td><td>74 / 30</td></tr>
            <tr style="background:rgba(255,255,255,0.03);"><td style="padding:3px 6px;"><b>T=6..7</b></td><td>32/64, 32</td><td>Ø8 P (piatta)</td><td>73 / 30</td></tr>
            <tr><td style="padding:3px 6px;"><b>T=8</b></td><td>96, 32</td><td>Ø14 P</td><td>74 / 35</td></tr>
            <tr style="background:rgba(255,255,255,0.03);"><td style="padding:3px 6px;"><b>T=9..12</b></td><td>128..224, 32</td><td>Ø6 P (piatta)</td><td>74 / 30</td></tr>
          </table>

          <div style="font-weight:700;margin-bottom:4px;color:#f8fafc;">Orizzontali F=2..5 (tutte Ø8 P, L=55 / UL=30)</div>
          <div style="font-size:11px;color:#cbd5e1;margin-bottom:10px;">
            <code>T=58</code> (F4 ant) • <code>T=59</code> (F5 post) • <code>T=60, 62</code> (F2 SX) • <code>T=61, 63</code> (F3 DX)
          </div>

          <div style="font-weight:700;margin-bottom:4px;color:#f8fafc;">Lama Integrata (T=82 → nel programma T=182 / LONG)</div>
          <div style="font-size:11px;color:#cbd5e1;">
            Ø120 mm (R=60), spessore 3.2 mm, corona utile 12 mm, <code>PLC_Enable=37</code>.<br>
            <strong>Ø5 non esiste</strong> in <code>def.tlg</code>. <strong>Ø35</strong> è solo nel catalogo <code>Tools.cfg</code> (non montata).
          </div>
        </div>
      </div>
      <div style="font-size:11px;color:#fbbf24;">Dati da <code>SPINDLES.CFG</code> / <code>Tools.cfg</code> / <code>def.tlg</code> (backup 04/03/2014). Solo <code>Ø10 L</code> (<code>T=1</code>) è a lancia per fori passanti puliti.</div>
    </div>
  `;

  function openToolMap() {
    let overlay = document.getElementById("cyflexToolMapOverlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "cyflexToolMapOverlay";
      overlay.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,0.75);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px;";
      overlay.innerHTML = `
        <div style="background:#0f172a;border:1px solid #475569;border-radius:12px;max-width:860px;width:100%;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.6);">
          <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;background:#1e293b;border-bottom:1px solid #334155;">
            <strong style="color:#f8fafc;font-size:14px;">Mappa Utensili Reale — SCM Cyflex F900 (T1–T12, F2–F5, Lama T=82)</strong>
            <button id="cyflexToolMapClose" type="button" style="background:#334155;color:#fff;border:0;border-radius:6px;padding:5px 12px;cursor:pointer;font-size:12px;">Chiudi</button>
          </div>
          <div style="padding:14px 16px;overflow:auto;">${HTML}</div>
        </div>
      `;
      document.body.appendChild(overlay);
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay || e.target.id === "cyflexToolMapClose") overlay.style.display = "none";
      });
    }
    overlay.style.display = "flex";
  }

  window.openCyflexToolMap = openToolMap;
  document.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll("[data-open-toolmap]").forEach((btn) => {
      btn.addEventListener("click", openToolMap);
    });
  });
})();
