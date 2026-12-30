/**
 * Generatore ZIP minimalista (STORE, zero dipendenze) per FusionWood CAD:
 * esporta in un solo clic TUTTI i pannelli strutturali del mobile (.xxl),
 * la DISTINTA_TAGLIO.csv, REPORT_MOBILE.txt e COMPILA_TUTTI_IN_PGM.bat (XP/7/10/11).
 */
window.FusionZipExport = (function () {
  "use strict";

  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    CRC_TABLE[i] = c >>> 0;
  }
  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function u16(v, o, x) { v.setUint16(o, x & 0xffff, true); }
  function u32(v, o, x) { v.setUint32(o, x >>> 0, true); }

  function buildZipBlob(entries) {
    const now = new Date();
    const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | (Math.floor(now.getSeconds() / 2) & 0x1f);
    const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0x0f) << 5) | (now.getDate() & 0x1f);
    const enc = new TextEncoder();
    const locals = [];
    const centrals = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name.replace(/\\/g, "/"));
      const dataBytes = entry.content instanceof Uint8Array ? entry.content : enc.encode(String(entry.content));
      const crc = crc32(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      u32(lv, 0, 0x04034b50); u16(lv, 4, 20); u16(lv, 6, 0x0800); u16(lv, 8, 0);
      u16(lv, 10, dosTime); u16(lv, 12, dosDate); u32(lv, 14, crc);
      u32(lv, 18, dataBytes.length); u32(lv, 22, dataBytes.length);
      u16(lv, 26, nameBytes.length); u16(lv, 28, 0);
      lh.set(nameBytes, 30);
      locals.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      u32(cv, 0, 0x02014b50); u16(cv, 4, 20); u16(cv, 6, 20); u16(cv, 8, 0x0800); u16(cv, 10, 0);
      u16(cv, 12, dosTime); u16(cv, 14, dosDate); u32(cv, 16, crc);
      u32(cv, 20, dataBytes.length); u32(cv, 24, dataBytes.length);
      u16(cv, 28, nameBytes.length); u32(cv, 42, offset);
      ch.set(nameBytes, 46);
      centrals.push(ch);
      offset += lh.length + dataBytes.length;
    }

    const centralSize = centrals.reduce((acc, b) => acc + b.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    u32(ev, 0, 0x06054b50); u16(ev, 8, entries.length); u16(ev, 10, entries.length);
    u32(ev, 12, centralSize); u32(ev, 16, offset);
    return new Blob([...locals, ...centrals, eocd], { type: "application/zip" });
  }

  function buildCompileBat() {
    return [
      "@echo off",
      'set "BIN=C:\\Scm Group\\Xilog Plus\\Bin"',
      'set "WINXISO=%BIN%\\WinXiso.exe"',
      'if not exist "%WINXISO%" (',
      "    echo ERRORE: WinXiso.exe non trovato in %WINXISO%",
      "    echo Estrai questa cartella sul PC con Xilog Plus installato.",
      "    pause",
      "    exit /b 1",
      ")",
      "echo =========================================================",
      "echo  Compilazione automatica pannelli mobile .XXL -> .PGM",
      "echo =========================================================",
      'for %%f in ("%~dp0*.xxl") do (',
      "    echo   Compilo %%~nxf ...",
      '    pushd "%BIN%"',
      '    "%WINXISO%" "%%~ff" -s',
      "    popd",
      ")",
      "echo.",
      "echo Fatto! I file .pgm sono pronti in questa stessa cartella.",
      "pause",
      "",
    ].join("\r\n");
  }

  return { buildZipBlob, buildCompileBat };
})();
