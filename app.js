import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';

// ============================================================================
// 1. PROCEDURAL WOOD PBR TEXTURES
// ============================================================================
function makeWoodTexture(baseHex, grainHex, vertical = false) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = grainHex;
  for (let i = 0; i < 64; i++) {
    ctx.globalAlpha = 0.08 + (i % 5) * 0.03;
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    for (let t = 0; t <= 256; t += 16) {
      const wave = Math.sin(t * 0.035 + i * 0.6) * 5;
      const x = vertical ? (i * 4 + wave) : t;
      const y = vertical ? t : (i * 4 + wave);
      if (t === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const MATERIALS_LIB = {
  rovere: { label: 'Rovere Naturale', color: '#c49a6c', grain: '#7c5329', rough: 0.55 },
  noce: { label: 'Noce Canaletto', color: '#734a2e', grain: '#3e2312', rough: 0.50 },
  betulla: { label: 'Betulla Multistrato', color: '#dec7a0', grain: '#a88c5d', rough: 0.58 },
  abete: { label: 'Abete Chiaro', color: '#e6c999', grain: '#b8945e', rough: 0.62 },
  bianco: { label: 'Laccato Bianco', color: '#f1f5f9', grain: '#e2e8f0', rough: 0.35 },
  antracite: { label: 'Laccato Antracite', color: '#334155', grain: '#1e293b', rough: 0.38 },
  alluminio: { label: 'Alluminio Satinato', color: '#cbd5e1', grain: '#94a3b8', rough: 0.25, metal: 0.75 },
};

const materialCache = {};
function getMaterial(key, mode) {
  const k = `${key}_${mode}`;
  if (materialCache[k]) return materialCache[k];
  const cfg = MATERIALS_LIB[key] || MATERIALS_LIB.rovere;
  const tex = makeWoodTexture(cfg.color, cfg.grain, false);
  const mat = new THREE.MeshStandardMaterial({
    map: cfg.metal ? null : tex,
    color: cfg.metal ? new THREE.Color(cfg.color) : new THREE.Color('#ffffff'),
    roughness: cfg.rough,
    metalness: cfg.metal || 0.04,
    transparent: mode === 'xray',
    opacity: mode === 'xray' ? 0.26 : 1.0,
    wireframe: mode === 'wireframe',
    depthWrite: mode !== 'xray',
    clippingPlanes: [],
  });
  materialCache[k] = mat;
  return mat;
}

const dowelMat = new THREE.MeshStandardMaterial({ color: '#d97706', roughness: 0.55 });
const boreMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 });
const edgeLineMat = new THREE.LineBasicMaterial({ color: 0x1e293b, transparent: true, opacity: 0.48 });
const selEdgeMat = new THREE.LineBasicMaterial({ color: 0x10b981, linewidth: 2 });

// ============================================================================
// 2. STATE & PARAMETRIC SOLID DATA MODEL (Y-UP, UNITS = MM)
// ============================================================================
const state = {
  params: { L: 900, H: 2100, P: 580, S: 18, Hp: 80 },
  preset: 'armadio',
  mode: 'solid',
  projection: 'persp',
  doorDeg: 30,
  explode: 0,
  clipPct: 100,
  dims: { ingombro: true, selected: true, tasselli: true },
  exportMirrorMode: (() => { try { return localStorage.getItem('fusionwood_mirror_v2') || 'mirror_x'; } catch { return 'mirror_x'; } })(),
  selectedId: null,
  gizmoActive: false,
  measureMode: false,
  measurePts: [],
  solids: [], // { id, name, kind: 'box'|'cylinder'|'extrude', x,y,z, w,h,d, mat, role, doorSide?, shapePts?, visible }
  dowels: [], // auto-detected or manual { hostId, mateId, axis:'x'|'y'|'z', start:[x,y,z], end:[x,y,z], diam, len, hostPen, matePen }
  safetyIssues: [],
  collidingPairs: [],
};

let nextId = 1;
const uid = (prefix) => `${prefix}_${nextId++}`;

function buildPreset(presetName) {
  state.preset = presetName;
  state.solids = [];
  state.selectedId = null;
  const { L, H, P, S, Hp } = state.params;

  if (presetName === 'vuoto') {
    state.solids.push({ id: uid('s'), name: 'Blocco Base', kind: 'box', x: 0, y: 150, z: 0, w: 400, h: 300, d: 250, mat: 'rovere', role: 'custom', visible: true });
    rebuildAutoDowels();
    return;
  }

  if (presetName === 'scrivania') {
    const deskH = Math.min(H, 760);
    const deskL = Math.max(L, 1200);
    const deskP = Math.min(P, 680);
    const legH = deskH - S;
    state.solids.push(
      { id: uid('s'), name: 'Piano Scrivania', kind: 'box', x: 0, y: deskH - S / 2, z: 0, w: deskL, h: S, d: deskP, mat: 'rovere', role: 'top', visible: true },
      { id: uid('s'), name: 'Gamba Sinistra', kind: 'box', x: -(deskL / 2 - S / 2), y: legH / 2, z: 0, w: S, h: legH, d: deskP - 40, mat: 'noce', role: 'sideL', visible: true },
      { id: uid('s'), name: 'Gamba Destra', kind: 'box', x: (deskL / 2 - S / 2), y: legH / 2, z: 0, w: S, h: legH, d: deskP - 40, mat: 'noce', role: 'sideR', visible: true },
      { id: uid('s'), name: 'Traversa Posteriore', kind: 'box', x: 0, y: deskH - S - 120, z: -(deskP / 2 - 40), w: deskL - 2 * S, h: 240, d: S, mat: 'noce', role: 'back', visible: true }
    );
    rebuildAutoDowels();
    return;
  }

  if (presetName === 'base_cucina') {
    const h = 720, zoccolo = 100, d = Math.min(Math.max(P, 500), 620), w = Math.min(Math.max(L, 450), 1200);
    const innerW = w - 2 * S;
    const sideH = h - S;
    const doorH = h - 4;
    const doorW = w / 2 - 3;
    state.solids.push(
      { id: uid('s'), name: 'Base Cucina Passante', kind: 'box', x: 0, y: zoccolo + S / 2, z: 0, w, h: S, d, mat: 'bianco', role: 'base', visible: true },
      { id: uid('s'), name: 'Fianco Sinistro', kind: 'box', x: -(w / 2 - S / 2), y: zoccolo + S + sideH / 2, z: 0, w: S, h: sideH, d, mat: 'bianco', role: 'sideL', visible: true },
      { id: uid('s'), name: 'Fianco Destro', kind: 'box', x: (w / 2 - S / 2), y: zoccolo + S + sideH / 2, z: 0, w: S, h: sideH, d, mat: 'bianco', role: 'sideR', visible: true },
      { id: uid('s'), name: 'Traverso Ant. Sup.', kind: 'box', x: 0, y: zoccolo + h - S / 2, z: d / 2 - 40, w: innerW, h: S, d: 80, mat: 'bianco', role: 'top', visible: true },
      { id: uid('s'), name: 'Traverso Post. Sup.', kind: 'box', x: 0, y: zoccolo + h - S / 2, z: -(d / 2 - 40), w: innerW, h: S, d: 80, mat: 'bianco', role: 'top', visible: true },
      { id: uid('s'), name: 'Ripiano Interno', kind: 'box', x: 0, y: zoccolo + h / 2, z: 8, w: innerW, h: S, d: d - 40, mat: 'bianco', role: 'shelf', visible: true },
      { id: uid('s'), name: 'Schienale HDF 6mm', kind: 'box', x: 0, y: zoccolo + S + sideH / 2, z: -(d / 2 - 12), w: innerW, h: sideH - 2, d: 6, mat: 'betulla', role: 'back', visible: true },
      { id: uid('s'), name: 'Anta Cucina SX', kind: 'box', x: -(w / 4), y: zoccolo + h / 2, z: d / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'rovere', role: 'doorL', doorSide: -1, visible: true },
      { id: uid('s'), name: 'Anta Cucina DX', kind: 'box', x: (w / 4), y: zoccolo + h / 2, z: d / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'rovere', role: 'doorR', doorSide: 1, visible: true }
    );
    rebuildAutoDowels();
    return;
  }

  if (presetName === 'pensile_cucina') {
    const h = 720, yBase = 1400, d = 340, w = Math.min(Math.max(L, 450), 1200);
    const innerW = w - 2 * S;
    const sideH = h - 2 * S;
    const doorH = h - 4;
    const doorW = w / 2 - 3;
    state.solids.push(
      { id: uid('s'), name: 'Base Pensile', kind: 'box', x: 0, y: yBase + S / 2, z: 0, w, h: S, d, mat: 'bianco', role: 'base', visible: true },
      { id: uid('s'), name: 'Cappello Pensile', kind: 'box', x: 0, y: yBase + h - S / 2, z: 0, w, h: S, d, mat: 'bianco', role: 'top', visible: true },
      { id: uid('s'), name: 'Fianco SX', kind: 'box', x: -(w / 2 - S / 2), y: yBase + h / 2, z: 0, w: S, h: sideH, d, mat: 'bianco', role: 'sideL', visible: true },
      { id: uid('s'), name: 'Fianco DX', kind: 'box', x: (w / 2 - S / 2), y: yBase + h / 2, z: 0, w: S, h: sideH, d, mat: 'bianco', role: 'sideR', visible: true },
      { id: uid('s'), name: 'Ripiano Inf.', kind: 'box', x: 0, y: yBase + h * 0.34, z: 8, w: innerW, h: S, d: d - 28, mat: 'bianco', role: 'shelf', visible: true },
      { id: uid('s'), name: 'Ripiano Sup.', kind: 'box', x: 0, y: yBase + h * 0.67, z: 8, w: innerW, h: S, d: d - 28, mat: 'bianco', role: 'shelf', visible: true },
      { id: uid('s'), name: 'Schienale HDF 6mm', kind: 'box', x: 0, y: yBase + h / 2, z: -(d / 2 - 12), w: innerW, h: sideH - 2, d: 6, mat: 'betulla', role: 'back', visible: true },
      { id: uid('s'), name: 'Anta Pensile SX', kind: 'box', x: -(w / 4), y: yBase + h / 2, z: d / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'rovere', role: 'doorL', doorSide: -1, visible: true },
      { id: uid('s'), name: 'Anta Pensile DX', kind: 'box', x: (w / 4), y: yBase + h / 2, z: d / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'rovere', role: 'doorR', doorSide: 1, visible: true }
    );
    rebuildAutoDowels();
    return;
  }

  if (presetName === 'mobile') {
    const h = Math.min(H, 820);
    const innerW = L - 2 * S;
    const sideH = h - 2 * S;
    state.solids.push(
      { id: uid('s'), name: 'Base Passante', kind: 'box', x: 0, y: S / 2, z: 0, w: L, h: S, d: P, mat: 'rovere', role: 'base', visible: true },
      { id: uid('s'), name: 'Cappello Passante', kind: 'box', x: 0, y: h - S / 2, z: 0, w: L, h: S, d: P, mat: 'rovere', role: 'top', visible: true },
      { id: uid('s'), name: 'Fianco Sinistro', kind: 'box', x: -(L / 2 - S / 2), y: S + sideH / 2, z: 0, w: S, h: sideH, d: P, mat: 'rovere', role: 'sideL', visible: true },
      { id: uid('s'), name: 'Fianco Destro', kind: 'box', x: (L / 2 - S / 2), y: S + sideH / 2, z: 0, w: S, h: sideH, d: P, mat: 'rovere', role: 'sideR', visible: true },
      { id: uid('s'), name: 'Ripiano Centrale', kind: 'box', x: 0, y: h / 2, z: 6, w: innerW, h: S, d: P - 20, mat: 'rovere', role: 'shelf', visible: true },
      { id: uid('s'), name: 'Schienale HDF 6mm', kind: 'box', x: 0, y: S + sideH / 2, z: -(P / 2 - 9), w: innerW, h: sideH, d: 6, mat: 'betulla', role: 'back', visible: true }
    );
    rebuildAutoDowels();
    return;
  }

  // Default: Armadio 2 Ante Standard (Base Passante)
  const innerW = L - 2 * S;
  const sideH = H - Hp - S;
  const doorH = H - Hp - 4;
  const doorW = L / 2 - 3;
  state.solids.push(
    { id: uid('s'), name: 'Base Passante', kind: 'box', x: 0, y: Hp + S / 2, z: 0, w: L, h: S, d: P, mat: 'rovere', role: 'base', visible: true },
    { id: uid('s'), name: 'Fianco Sinistro', kind: 'box', x: -(L / 2 - S / 2), y: Hp + S + sideH / 2, z: 0, w: S, h: sideH, d: P, mat: 'rovere', role: 'sideL', visible: true },
    { id: uid('s'), name: 'Fianco Destro', kind: 'box', x: (L / 2 - S / 2), y: Hp + S + sideH / 2, z: 0, w: S, h: sideH, d: P, mat: 'rovere', role: 'sideR', visible: true },
    { id: uid('s'), name: 'Cappello Interno', kind: 'box', x: 0, y: H - S / 2, z: 0, w: innerW, h: S, d: P, mat: 'rovere', role: 'top', visible: true },
    { id: uid('s'), name: 'Ripiano Superiore', kind: 'box', x: 0, y: H - S - 360, z: 7, w: innerW, h: S, d: P - 18, mat: 'rovere', role: 'shelf', visible: true },
    { id: uid('s'), name: 'Ripiano Inferiore', kind: 'box', x: 0, y: Hp + S + 450, z: 7, w: innerW, h: S, d: P - 18, mat: 'rovere', role: 'shelf', visible: true },
    { id: uid('s'), name: 'Schienale HDF', kind: 'box', x: 0, y: Hp + S + sideH / 2, z: -(P / 2 - 10), w: innerW, h: sideH - 4, d: 6, mat: 'betulla', role: 'back', visible: true },
    { id: uid('s'), name: 'Anta Sinistra', kind: 'box', x: -(L / 4), y: Hp + doorH / 2 + 2, z: P / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'bianco', role: 'doorL', doorSide: -1, visible: true },
    { id: uid('s'), name: 'Anta Destra', kind: 'box', x: (L / 4), y: Hp + doorH / 2 + 2, z: P / 2 + S / 2 + 2, w: doorW, h: doorH, d: S, mat: 'bianco', role: 'doorR', doorSide: 1, visible: true }
  );
  rebuildAutoDowels();
}

// ============================================================================
// 3. EXACT CONTACT-PLANE AUTO-DOWEL ENGINE (ZERO WRONG ORIENTATION / ZERO POKING!)
// ============================================================================
function solidAABB(s) {
  return {
    min: [s.x - s.w / 2, s.y - s.h / 2, s.z - s.d / 2],
    max: [s.x + s.w / 2, s.y + s.h / 2, s.z + s.d / 2],
    size: [s.w, s.h, s.d],
  };
}

function detectContactBetween(a, b) {
  const ba = solidAABB(a);
  const bb = solidAABB(b);
  let best = null;

  for (let axis = 0; axis < 3; axis++) {
    const o1 = (axis + 1) % 3;
    const o2 = (axis + 2) % 3;
    const ov1Min = Math.max(ba.min[o1], bb.min[o1]);
    const ov1Max = Math.min(ba.max[o1], bb.max[o1]);
    const ov2Min = Math.max(ba.min[o2], bb.min[o2]);
    const ov2Max = Math.min(ba.max[o2], bb.max[o2]);
    const ov1 = ov1Max - ov1Min;
    const ov2 = ov2Max - ov2Min;
    if (ov1 < 10 || ov2 < 10) continue; // need real contact area >= 10x10 mm

    const gapPos = Math.abs(bb.min[axis] - ba.max[axis]); // b on +axis side of a
    const gapNeg = Math.abs(ba.min[axis] - bb.max[axis]); // b on -axis side of a
    const gap = Math.min(gapPos, gapNeg);
    if (gap > 2.0) continue; // must actually touch within 2 mm

    const sign = gapPos <= gapNeg ? 1 : -1;
    const planeCoord = sign === 1 ? ba.max[axis] : ba.min[axis];
    if (!best || gap < best.gap) {
      best = {
        gap, axis, sign, planeCoord,
        aThick: ba.size[axis], bThick: bb.size[axis],
        o1, o2, ov1: [ov1Min, ov1Max], ov2: [ov2Min, ov2Max],
      };
    }
  }
  return best;
}

function rebuildAutoDowels() {
  state.dowels = [];
  state.collidingPairs = [];
  const structSolids = state.solids.filter(s => s.visible && s.kind === 'box' && s.role !== 'doorL' && s.role !== 'doorR' && s.role !== 'back' && Math.min(s.w, s.h, s.d) >= 12);
  const axisNames = ['x', 'y', 'z'];

  for (let i = 0; i < structSolids.length; i++) {
    for (let j = i + 1; j < structSolids.length; j++) {
      const a = structSolids[i];
      const b = structSolids[j];
      const ba = solidAABB(a), bb = solidAABB(b);
      // Rileva compenetrazioni vere (> 2.5 mm su tutti e 3 gli assi -> errore logico!)
      const ovX = Math.min(ba.max[0], bb.max[0]) - Math.max(ba.min[0], bb.min[0]);
      const ovY = Math.min(ba.max[1], bb.max[1]) - Math.max(ba.min[1], bb.min[1]);
      const ovZ = Math.min(ba.max[2], bb.max[2]) - Math.max(ba.min[2], bb.min[2]);
      if (ovX > 2.5 && ovY > 2.5 && ovZ > 2.5) {
        state.collidingPairs.push(`${a.name} ∩ ${b.name}`);
        continue;
      }

      const cp = detectContactBetween(a, b);
      if (!cp) continue;

      const span1 = cp.ov1[1] - cp.ov1[0];
      const span2 = cp.ov2[1] - cp.ov2[0];
      const spanAxis = span1 >= span2 ? cp.o1 : cp.o2;
      const spanRange = span1 >= span2 ? cp.ov1 : cp.ov2;
      const thickAxis = span1 >= span2 ? cp.o2 : cp.o1;
      const thickCenter = span1 >= span2 ? (cp.ov2[0] + cp.ov2[1]) / 2 : (cp.ov1[0] + cp.ov1[1]) / 2;
      const spanLen = spanRange[1] - spanRange[0];

      // Regola falegnameria sana: lascia ALMENO 5 mm di pelle sana su pannelli da 18 mm (11 mm faccia + 24 mm bordo = 35 mm!)
      const aIsThinFace = cp.aThick <= 30 && cp.bThick > 30;
      const bIsThinFace = cp.bThick <= 30 && cp.aThick > 30;
      const maxInA = Math.max(4, cp.aThick - 5.0);
      const maxInB = Math.max(4, cp.bThick - 5.0);
      const targetLen = 35;
      let penA = aIsThinFace ? Math.min(11, maxInA) : Math.min(24, maxInA);
      let penB = bIsThinFace ? Math.min(11, maxInB) : Math.min(targetLen - penA, maxInB);
      if (penA + penB < targetLen) {
        if (!aIsThinFace && maxInA > penA) penA = Math.min(targetLen - penB, maxInA);
        else if (!bIsThinFace && maxInB > penB) penB = Math.min(targetLen - penA, maxInB);
      }
      const actualLen = penA + penB;
      const count = spanLen < 60 ? 1 : Math.max(2, Math.min(8, Math.floor((spanLen - 60) / 180) + 1));
      const margin = Math.min(45, spanLen * 0.2);

      for (let k = 0; k < count; k++) {
        const t = count === 1 ? 0.5 : k / (count - 1);
        const sCoord = (spanRange[0] + margin) + (spanLen - 2 * margin) * t;
        const start = [0, 0, 0];
        const end = [0, 0, 0];
        start[cp.axis] = cp.planeCoord - cp.sign * penA;
        end[cp.axis] = cp.planeCoord + cp.sign * penB;
        start[spanAxis] = end[spanAxis] = sCoord;
        start[thickAxis] = end[thickAxis] = thickCenter;

        // Deduplica spine troppo vicine (< 22 mm) sulla stessa coppia di solidi
        const mid = [(start[0] + end[0]) * 0.5, (start[1] + end[1]) * 0.5, (start[2] + end[2]) * 0.5];
        const dup = state.dowels.some(dw => {
          const dm = [(dw.start[0] + dw.end[0]) * 0.5, (dw.start[1] + dw.end[1]) * 0.5, (dw.start[2] + dw.end[2]) * 0.5];
          return Math.hypot(dm[0] - mid[0], dm[1] - mid[1], dm[2] - mid[2]) < 22;
        });
        if (dup) continue;

        state.dowels.push({
          hostId: a.id, mateId: b.id,
          hostName: a.name, mateName: b.name,
          axis: axisNames[cp.axis],
          orientLabel: cp.axis === 1 ? 'Verticale (Y)' : `Orizzontale (${axisNames[cp.axis].toUpperCase()})`,
          start, end, diam: 8, len: actualLen, hostPen: penA, matePen: penB,
        });
      }
    }
  }
  updateSafetyAudit();
}

function getPanelAxes(panel) {
  const dims = [panel.w, panel.h, panel.d];
  let thickAxis = 1;
  if (dims[0] <= dims[1] && dims[0] <= dims[2]) thickAxis = 0;
  else if (dims[2] <= dims[0] && dims[2] <= dims[1]) thickAxis = 2;
  const faceAxes = [0, 1, 2].filter(a => a !== thickAxis);
  const xAxis = dims[faceAxes[0]] >= dims[faceAxes[1]] ? faceAxes[0] : faceAxes[1];
  const yAxis = faceAxes[0] === xAxis ? faceAxes[1] : faceAxes[0];
  return { thickAxis, xAxis, yAxis, DX: dims[xAxis], DY: dims[yAxis], DZ: dims[thickAxis] };
}

function updateSafetyAudit() {
  const errs = [];
  const warns = [];
  if (state.collidingPairs.length > 0) {
    errs.push(`Compenetrazioni: ${state.collidingPairs.slice(0, 2).join(', ')}${state.collidingPairs.length > 2 ? '…' : ''}`);
  }
  const flipY = state.exportMirrorMode === 'mirror_y' || state.exportMirrorMode === 'mirror_xy';
  for (const s of state.solids.filter(p => p.visible && p.kind === 'box')) {
    const { DX, DY, DZ, xAxis, yAxis, thickAxis } = getPanelAxes(s);
    if (DY > 923) errs.push(`${s.name}: DY=${DY} > 923 mm (max Cyflex!)`);
    if (DX > 2500) errs.push(`${s.name}: DX=${DX} > 2500 mm`);
    else if (DX > 1250) warns.push(`${s.name}: DX=${DX} > 1250 mm (scarico / PUSH_OFF)`);
    if ((s.role === 'doorL' || s.role === 'doorR') && s.w > 650) {
      warns.push(`${s.name}: anta larga ${s.w} mm (valuta 3 ante / montante)`);
    }
    const b = solidAABB(s);
    const axisIdx = { x: 0, y: 1, z: 2 };
    const rel = state.dowels.filter(dw => dw.hostId === s.id || dw.mateId === s.id);
    const f1Clamp = rel.filter(dw => {
      if (axisIdx[dw.axis] !== thickAxis) return false;
      const ly = Math.max(0, Math.min(DY, (dw.start[yAxis] + dw.end[yAxis]) * 0.5 - b.min[yAxis]));
      const expY = flipY ? DY - ly : ly;
      return expY - 4 < 64;
    }).length;
    if (f1Clamp > 0) warns.push(`${s.name}: ${f1Clamp} fori F=1 vicino pinza (Y<64 mm)`);
    if (DZ < 12 && rel.length > 0) warns.push(`${s.name}: spessore ${DZ} mm troppo fine per spine Ø8`);
    const deepDowel = rel.some(dw => (dw.hostId === s.id ? dw.hostPen : dw.matePen) > 28);
    if (deepDowel) warns.push(`${s.name}: foro Ø8 > 28 mm (Z/D>3.5: rischio surriscaldamento/trucioli!)`);
  }
  state.safetyIssues = [...errs.map(t => ({ lv: 'err', t })), ...warns.map(t => ({ lv: 'warn', t }))];
  const box = document.getElementById('safety-box');
  if (!box) return;
  if (!errs.length && !warns.length) {
    box.className = 'leading-snug text-emerald-300';
    box.textContent = '✓ Tutto logico e compatibile SCM Cyflex F900 (DY≤923, spine interne ≥5 mm pelle).';
  } else {
    box.className = 'leading-snug space-y-1';
    box.innerHTML = [
      ...errs.map(t => `<div class="text-rose-400">✗ ${t}</div>`),
      ...warns.map(t => `<div class="text-amber-300">⚠ ${t}</div>`),
    ].join('');
  }
}

// ============================================================================
// 4. THREE.JS SCENE, LIGHTS, ORBIT & TRANSFORM CONTROLS
// ============================================================================
const container = document.getElementById('viewport-container');
const labelsLayer = document.getElementById('labels-layer');

const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
container.appendChild(renderer.domElement);

const perspCam = new THREE.PerspectiveCamera(40, 1, 10, 25000);
const orthoCam = new THREE.OrthographicCamera(-1000, 1000, 1000, -1000, 10, 25000);
let camera = perspCam;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;

const transformControls = new TransformControls(camera, renderer.domElement);
transformControls.setTranslationSnap(1); // 1 mm snap
transformControls.addEventListener('dragging-changed', e => { controls.enabled = !e.value; });
transformControls.addEventListener('objectChange', () => {
  if (!state.selectedId) return;
  const s = state.solids.find(x => x.id === state.selectedId);
  const obj = transformControls.object;
  if (!s || !obj) return;
  s.x = Math.round(obj.position.x);
  s.y = Math.round(obj.position.y);
  s.z = Math.round(obj.position.z);
  rebuildAutoDowels();
  rebuildDowelsAndDimsOnly();
  renderInspector();
});
scene.add(transformControls);

// Lighting
scene.add(new THREE.AmbientLight(0xffffff, 0.72));
const sun = new THREE.DirectionalLight(0xffffff, 0.95);
sun.position.set(1600, 2600, 1800);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xdbeafe, 0.42);
fill.position.set(-1400, 1100, -1200);
scene.add(fill);

// Floor Grid (mm)
const grid = new THREE.GridHelper(3200, 32, 0x64748b, 0x94a3b8);
grid.material.opacity = 0.32;
grid.material.transparent = true;
scene.add(grid);

const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 10000);
const solidsGroup = new THREE.Group();
const dowelsGroup = new THREE.Group();
const dimsGroup = new THREE.Group();
const measureGroup = new THREE.Group();
scene.add(solidsGroup, dowelsGroup, dimsGroup, measureGroup);

let solidMeshes = new Map();
let projectedLabels = [];

// ============================================================================
// 5. 3D DIMENSION BUILDER (LINES + ARROWS + PROJECTED LABELS)
// ============================================================================
function clearGroup(g) {
  while (g.children.length > 0) {
    const ch = g.children[0];
    g.remove(ch);
    if (ch.geometry) ch.geometry.dispose();
  }
}

function addDimension3D(p1, p2, offset, text, cssClass, hexColor, targetGroup = dimsGroup) {
  const a = p1.clone().add(offset);
  const b = p2.clone().add(offset);
  const lineMat = new THREE.LineBasicMaterial({ color: hexColor });
  const extMat = new THREE.LineBasicMaterial({ color: hexColor, transparent: true, opacity: 0.45 });

  // Main dimension line + 2 extension lines
  const mainGeo = new THREE.BufferGeometry().setFromPoints([a, b]);
  targetGroup.add(new THREE.Line(mainGeo, lineMat));
  targetGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p1, a]), extMat));
  targetGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p2, b]), extMat));

  // Arrowheads
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len > 15) {
    dir.normalize();
    const coneGeo = new THREE.ConeGeometry(7, 22, 8);
    const coneMat = new THREE.MeshBasicMaterial({ color: hexColor });
    const c1 = new THREE.Mesh(coneGeo, coneMat);
    c1.position.copy(b).addScaledVector(dir, -11);
    c1.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const c2 = new THREE.Mesh(coneGeo, coneMat);
    c2.position.copy(a).addScaledVector(dir, 11);
    c2.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    targetGroup.add(c1, c2);
  }

  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  projectedLabels.push({ pos: mid, text, cssClass });
}

function getExplodeOffset(s) {
  const ex = state.explode / 100;
  if (ex <= 0.001) return new THREE.Vector3(0, 0, 0);
  switch (s.role) {
    case 'sideL': return new THREE.Vector3(-180 * ex, 0, 0);
    case 'sideR': return new THREE.Vector3(180 * ex, 0, 0);
    case 'top': return new THREE.Vector3(0, 150 * ex, 0);
    case 'base': return new THREE.Vector3(0, -110 * ex, 0);
    case 'back': return new THREE.Vector3(0, 0, -220 * ex);
    case 'doorL': case 'doorR': return new THREE.Vector3(0, 0, 220 * ex);
    default: return new THREE.Vector3(0, 0, 0);
  }
}

function rebuildScene() {
  clearGroup(solidsGroup);
  solidMeshes.clear();
  transformControls.detach();

  // Clipping plane update
  const activeClips = state.clipPct < 100 ? [clipPlane] : [];
  const { P } = state.params;
  clipPlane.constant = -P / 2 + (state.clipPct / 100) * (P + 120);

  for (const s of state.solids) {
    if (!s.visible) continue;
    let geo;
    if (s.kind === 'cylinder') {
      geo = new THREE.CylinderGeometry(s.w / 2, s.w / 2, s.h, 28);
    } else if (s.kind === 'extrude' && s.shapePts && s.shapePts.length >= 3) {
      const shape = new THREE.Shape();
      s.shapePts.forEach((pt, idx) => idx === 0 ? shape.moveTo(pt[0], pt[1]) : shape.lineTo(pt[0], pt[1]));
      shape.closePath();
      geo = new THREE.ExtrudeGeometry(shape, { depth: s.h, bevelEnabled: true, bevelThickness: 1.5, bevelSize: 1.5, bevelSegments: 2 });
      geo.rotateX(-Math.PI / 2);
      geo.center();
    } else {
      geo = new THREE.BoxGeometry(s.w, s.h, s.d);
    }

    const mat = getMaterial(s.mat, state.mode);
    mat.clippingPlanes = activeClips;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = state.mode === 'solid';
    mesh.receiveShadow = true;
    mesh.userData = { solidId: s.id };

    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), s.id === state.selectedId ? selEdgeMat : edgeLineMat);
    mesh.add(edges);

    const exOff = getExplodeOffset(s);

    // Door hinge kinematics
    if ((s.role === 'doorL' || s.role === 'doorR') && state.doorDeg > 0) {
      const side = s.doorSide || (s.role === 'doorL' ? -1 : 1);
      const pivot = new THREE.Group();
      const pivotX = s.x + side * (s.w / 2) + exOff.x;
      const pivotZ = s.z - s.d / 2 + exOff.z;
      pivot.position.set(pivotX, s.y + exOff.y, pivotZ);
      pivot.rotation.y = side * THREE.MathUtils.degToRad(state.doorDeg);
      mesh.position.set(-side * (s.w / 2), 0, s.d / 2);
      pivot.add(mesh);
      solidsGroup.add(pivot);
    } else {
      mesh.position.set(s.x + exOff.x, s.y + exOff.y, s.z + exOff.z);
      solidsGroup.add(mesh);
    }
    solidMeshes.set(s.id, mesh);
  }

  if (state.gizmoActive && state.selectedId && solidMeshes.has(state.selectedId)) {
    const target = solidMeshes.get(state.selectedId);
    if (target.parent === solidsGroup) transformControls.attach(target);
  }

  rebuildDowelsAndDimsOnly();
  renderSolidList();
  renderInspector();
  renderCutList();
  renderTimeline();
}

function rebuildDowelsAndDimsOnly() {
  clearGroup(dowelsGroup);
  clearGroup(dimsGroup);
  projectedLabels = [];

  // 1. Dowel 3D meshes (oriented strictly along true start->end vector!)
  for (const d of state.dowels) {
    const pA = new THREE.Vector3(...d.start);
    const pB = new THREE.Vector3(...d.end);
    const dir = new THREE.Vector3().subVectors(pB, pA);
    const len = dir.length();
    if (len < 2) continue;

    const geo = new THREE.CylinderGeometry(d.diam / 2, d.diam / 2, len, 14);
    const mesh = new THREE.Mesh(geo, dowelMat);
    mesh.position.addVectors(pA, pB).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    dowelsGroup.add(mesh);

    // Subtle dark bore rings at ends
    const bGeo = new THREE.CylinderGeometry(d.diam / 2 + 0.4, d.diam / 2 + 0.4, 2, 12);
    const bMesh = new THREE.Mesh(bGeo, boreMat);
    bMesh.position.copy(pA).addScaledVector(dir.clone().normalize(), d.hostPen);
    bMesh.quaternion.copy(mesh.quaternion);
    dowelsGroup.add(bMesh);
  }

  // 2. Overall bounding box 3D dimensions (Ingombro)
  const box = new THREE.Box3();
  for (const s of state.solids) {
    if (!s.visible) continue;
    const b = solidAABB(s);
    box.expandByPoint(new THREE.Vector3(...b.min));
    box.expandByPoint(new THREE.Vector3(...b.max));
  }
  if (!box.isEmpty() && state.dims.ingombro) {
    const mn = box.min, mx = box.max;
    const W = Math.round(mx.x - mn.x);
    const H = Math.round(mx.y - mn.y);
    const D = Math.round(mx.z - mn.z);
    addDimension3D(new THREE.Vector3(mn.x, mn.y, mx.z), new THREE.Vector3(mx.x, mn.y, mx.z), new THREE.Vector3(0, 0, 120), `L = ${W} mm`, 'dim-ingombro', 0x2563eb);
    addDimension3D(new THREE.Vector3(mx.x, mn.y, mx.z), new THREE.Vector3(mx.x, mx.y, mx.z), new THREE.Vector3(120, 0, 0), `H = ${H} mm`, 'dim-ingombro', 0x2563eb);
    addDimension3D(new THREE.Vector3(mn.x, mn.y, mn.z), new THREE.Vector3(mn.x, mn.y, mx.z), new THREE.Vector3(-120, 0, 0), `P = ${D} mm`, 'dim-ingombro', 0x2563eb);
  }

  // 3. Selected Solid 3D dimensions
  if (state.dims.selected && state.selectedId) {
    const s = state.solids.find(x => x.id === state.selectedId && x.visible);
    if (s) {
      const b = solidAABB(s);
      const mn = new THREE.Vector3(...b.min), mx = new THREE.Vector3(...b.max);
      addDimension3D(new THREE.Vector3(mn.x, mx.y, mx.z), new THREE.Vector3(mx.x, mx.y, mx.z), new THREE.Vector3(0, 55, 0), `${s.w} mm`, 'dim-selected', 0x10b981);
      addDimension3D(new THREE.Vector3(mx.x, mn.y, mn.z), new THREE.Vector3(mx.x, mx.y, mn.z), new THREE.Vector3(55, 0, 0), `${s.h} mm`, 'dim-selected', 0x10b981);
      addDimension3D(new THREE.Vector3(mx.x, mx.y, mn.z), new THREE.Vector3(mx.x, mx.y, mx.z), new THREE.Vector3(55, 0, 0), `${s.d} mm`, 'dim-selected', 0x10b981);
    }
  }

  // 4. Dowel 3D Dimension callouts (first horizontal & first vertical joint)
  if (state.dims.tasselli && state.dowels.length > 0) {
    const shownKeys = new Set();
    for (const d of state.dowels) {
      const key = `${d.hostId}_${d.mateId}`;
      if (shownKeys.has(key) || shownKeys.size >= 3) continue;
      shownKeys.add(key);
      const mid = new THREE.Vector3(...d.start).add(new THREE.Vector3(...d.end)).multiplyScalar(0.5);
      const off = d.axis === 'y' ? new THREE.Vector3(-90, 0, 70) : new THREE.Vector3(0, 70, 70);
      addDimension3D(mid, mid.clone().add(off), new THREE.Vector3(0, 0, 0), `Ø${d.diam}×${Math.round(d.len)} ${d.orientLabel}`, 'dim-tasselli', 0xea580c);
    }
  }

  // 5. Point-to-point 3D Measure
  clearGroup(measureGroup);
  if (state.measurePts.length === 2) {
    const [p1, p2] = state.measurePts;
    const dist = p1.distanceTo(p2).toFixed(1);
    addDimension3D(p1, p2, new THREE.Vector3(0, 35, 0), `Dist: ${dist} mm`, 'dim-measure', 0xef4444, measureGroup);
  }
  state.measurePts.forEach(pt => {
    const sp = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 12), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
    sp.position.copy(pt);
    measureGroup.add(sp);
  });

  document.getElementById('dowel-count').textContent = state.dowels.length;
  syncDomLabels();
}

function syncDomLabels() {
  labelsLayer.innerHTML = '';
  for (const item of projectedLabels) {
    const el = document.createElement('div');
    el.className = `dim-label ${item.cssClass}`;
    el.textContent = item.text;
    labelsLayer.appendChild(el);
    item.el = el;
  }
}

function updateProjectedLabels() {
  const w = container.clientWidth, h = container.clientHeight;
  for (const item of projectedLabels) {
    if (!item.el) continue;
    const v = item.pos.clone().project(camera);
    if (v.z > 1) {
      item.el.style.display = 'none';
      continue;
    }
    item.el.style.display = 'block';
    item.el.style.left = `${(v.x * 0.5 + 0.5) * w}px`;
    item.el.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
  }
}

// ============================================================================
// 6. UI RENDERERS (BROWSER, INSPECTOR, CUT LIST, TIMELINE)
// ============================================================================
function renderSolidList() {
  const el = document.getElementById('solid-list');
  document.getElementById('solid-count').textContent = state.solids.length;
  el.innerHTML = '';
  for (const s of state.solids) {
    const row = document.createElement('div');
    const active = s.id === state.selectedId;
    row.className = `flex items-center justify-between px-2 py-1 rounded cursor-pointer ${active ? 'bg-orange-600/30 border border-orange-500/70 text-white' : 'hover:bg-slate-800 text-slate-300'}`;
    row.innerHTML = `
      <span class="truncate">${s.visible ? '●' : '○'} ${s.name}</span>
      <span class="font-mono-cad text-[10px] text-slate-400">${s.w}×${s.h}×${s.d}</span>
    `;
    row.onclick = () => { state.selectedId = s.id; rebuildScene(); };
    el.appendChild(row);
  }
}

function renderInspector() {
  const box = document.getElementById('inspector-box');
  const s = state.solids.find(x => x.id === state.selectedId);
  if (!s) {
    box.innerHTML = `<div class="text-slate-400 italic">Clicca un solido nella vista 3D o nel Browser per ispezionare e modificare dimensioni, posizione, materiale e spine.</div>`;
    return;
  }
  const relDowels = state.dowels.filter(d => d.hostId === s.id || d.mateId === s.id);
  const matOptions = Object.entries(MATERIALS_LIB).map(([k, v]) => `<option value="${k}" ${s.mat === k ? 'selected' : ''}>${v.label}</option>`).join('');

  box.innerHTML = `
    <div class="flex items-center justify-between gap-2">
      <input id="ed-name" class="cad-input flex-1 font-semibold" value="${s.name}">
      <button id="ed-vis" class="px-2 py-1 rounded bg-slate-700 hover:bg-slate-600 text-[11px]">${s.visible ? 'Nascondi' : 'Mostra'}</button>
    </div>
    <div class="grid grid-cols-3 gap-1.5">
      <label class="text-[10px] text-slate-400">W (X)<input id="ed-w" type="number" class="cad-input w-full mt-0.5" value="${s.w}"></label>
      <label class="text-[10px] text-slate-400">H (Y)<input id="ed-h" type="number" class="cad-input w-full mt-0.5" value="${s.h}"></label>
      <label class="text-[10px] text-slate-400">D (Z)<input id="ed-d" type="number" class="cad-input w-full mt-0.5" value="${s.d}"></label>
    </div>
    <div class="grid grid-cols-3 gap-1.5">
      <label class="text-[10px] text-slate-400">Pos X<input id="ed-x" type="number" class="cad-input w-full mt-0.5" value="${s.x}"></label>
      <label class="text-[10px] text-slate-400">Pos Y<input id="ed-y" type="number" class="cad-input w-full mt-0.5" value="${s.y}"></label>
      <label class="text-[10px] text-slate-400">Pos Z<input id="ed-z" type="number" class="cad-input w-full mt-0.5" value="${s.z}"></label>
    </div>
    <div>
      <label class="text-[10px] text-slate-400">Materiale / Essenza</label>
      <select id="ed-mat" class="cad-input w-full mt-0.5">${matOptions}</select>
    </div>
    <div class="pt-1 border-t border-slate-700/70 text-[11px] text-amber-300">
      Giunzioni rilevate: <b>${relDowels.length} spine Ø8</b> (orientamento automatico interno)
    </div>
    <div class="flex gap-1.5 pt-1">
      <button id="ed-dup" class="flex-1 py-1 rounded bg-slate-700 hover:bg-slate-600 text-slate-100">Duplica</button>
      <button id="ed-del" class="flex-1 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white">Elimina</button>
    </div>
  `;

  const bindNum = (id, field) => {
    document.getElementById(id).onchange = e => {
      const raw = Number(e.target.value) || 0;
      s[field] = (field === 'w' || field === 'h' || field === 'd') ? Math.max(4, raw) : raw;
      rebuildAutoDowels();
      rebuildScene();
    };
  };
  document.getElementById('ed-name').onchange = e => { s.name = e.target.value; renderSolidList(); renderCutList(); renderTimeline(); };
  document.getElementById('ed-vis').onclick = () => { s.visible = !s.visible; rebuildAutoDowels(); rebuildScene(); };
  document.getElementById('ed-mat').onchange = e => { s.mat = e.target.value; rebuildScene(); };
  bindNum('ed-w', 'w'); bindNum('ed-h', 'h'); bindNum('ed-d', 'd');
  bindNum('ed-x', 'x'); bindNum('ed-y', 'y'); bindNum('ed-z', 'z');
  document.getElementById('ed-dup').onclick = () => {
    const copy = { ...s, id: uid('s'), name: s.name + ' (Copia)', x: s.x + 80, role: 'custom' };
    state.solids.push(copy);
    state.selectedId = copy.id;
    rebuildAutoDowels();
    rebuildScene();
  };
  document.getElementById('ed-del').onclick = () => {
    state.solids = state.solids.filter(x => x.id !== s.id);
    state.selectedId = null;
    rebuildAutoDowels();
    rebuildScene();
  };
}

function renderCutList() {
  const el = document.getElementById('cutlist-box');
  el.innerHTML = state.solids.filter(s => s.visible).map(s =>
    `<div class="flex justify-between border-b border-slate-800 py-0.5"><span class="truncate pr-2 text-slate-200">${s.name}</span><span class="text-orange-300 shrink-0">${s.w}×${s.h}×${s.d}</span></div>`
  ).join('');
}

function renderTimeline() {
  const bar = document.getElementById('timeline-bar');
  bar.innerHTML = '';
  for (const s of state.solids) {
    const chip = document.createElement('button');
    const sel = s.id === state.selectedId;
    chip.className = `px-2 py-0.5 text-[11px] rounded border shrink-0 ${sel ? 'bg-orange-600 border-orange-400 text-white' : 'bg-[#1e232b] border-slate-700 text-slate-300 hover:border-slate-500'}`;
    chip.textContent = s.name;
    chip.onclick = () => { state.selectedId = s.id; rebuildScene(); };
    bar.appendChild(chip);
  }
}

// ============================================================================
// 7. CAMERA VIEWS, RAYCAST SELECTION & MEASURE TOOL
// ============================================================================
function setCameraView(view) {
  const target = new THREE.Vector3(0, state.params.H * 0.45, 0);
  const dist = Math.max(state.params.L, state.params.H) * 1.45;
  if (view === 'iso') camera.position.set(dist * 0.72, target.y + dist * 0.45, dist * 0.82);
  if (view === 'front') camera.position.set(0, target.y, dist);
  if (view === 'side') camera.position.set(dist, target.y, 0);
  if (view === 'top') camera.position.set(0, target.y + dist * 1.2, 10);
  controls.target.copy(target);
  controls.update();
}

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (ev.button !== 0) return;
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const meshes = Array.from(solidMeshes.values());
  const hits = raycaster.intersectObjects(meshes, false);
  if (hits.length === 0) return;

  if (state.measureMode) {
    const pt = hits[0].point.clone();
    if (state.measurePts.length >= 2) state.measurePts = [];
    state.measurePts.push(pt);
    rebuildDowelsAndDimsOnly();
    return;
  }

  const hitId = hits[0].object.userData.solidId;
  if (hitId && hitId !== state.selectedId) {
    state.selectedId = hitId;
    rebuildScene();
  }
});

// ============================================================================
// 8. INTERACTIVE 2D SKETCH -> EXTRUDE MODAL
// ============================================================================
const sketchModal = document.getElementById('sketch-modal');
const sketchCanvas = document.getElementById('sketch-canvas');
const sctx = sketchCanvas.getContext('2d');
let sketchPts = [];

function drawSketchCanvas() {
  const w = sketchCanvas.width, h = sketchCanvas.height;
  sctx.fillStyle = '#11151b';
  sctx.fillRect(0, 0, w, h);
  sctx.strokeStyle = '#1e293b';
  sctx.lineWidth = 1;
  for (let x = 0; x <= w; x += 20) { sctx.beginPath(); sctx.moveTo(x, 0); sctx.lineTo(x, h); sctx.stroke(); }
  for (let y = 0; y <= h; y += 20) { sctx.beginPath(); sctx.moveTo(0, y); sctx.lineTo(w, y); sctx.stroke(); }
  // Axes
  sctx.strokeStyle = '#475569';
  sctx.beginPath(); sctx.moveTo(w / 2, 0); sctx.lineTo(w / 2, h); sctx.moveTo(0, h / 2); sctx.lineTo(w, h / 2); sctx.stroke();

  if (sketchPts.length > 0) {
    sctx.strokeStyle = '#38bdf8';
    sctx.fillStyle = 'rgba(56,189,248,0.18)';
    sctx.lineWidth = 2;
    sctx.beginPath();
    sketchPts.forEach((p, i) => {
      const sx = w / 2 + p[0], sy = h / 2 - p[1];
      if (i === 0) sctx.moveTo(sx, sy); else sctx.lineTo(sx, sy);
    });
    if (sketchPts.length >= 3) { sctx.closePath(); sctx.fill(); }
    sctx.stroke();

    sctx.fillStyle = '#f97316';
    sketchPts.forEach(p => {
      sctx.beginPath();
      sctx.arc(w / 2 + p[0], h / 2 - p[1], 4, 0, Math.PI * 2);
      sctx.fill();
    });
  }
}

sketchCanvas.addEventListener('click', (e) => {
  const r = sketchCanvas.getBoundingClientRect();
  const mx = e.clientX - r.left - sketchCanvas.width / 2;
  const my = sketchCanvas.height / 2 - (e.clientY - r.top);
  sketchPts.push([Math.round(mx / 10) * 10, Math.round(my / 10) * 10]);
  drawSketchCanvas();
});

document.getElementById('btn-open-sketch').onclick = () => {
  sketchPts = [[-120, -80], [120, -80], [140, 60], [0, 110], [-140, 60]];
  sketchModal.classList.remove('hidden');
  drawSketchCanvas();
};
document.getElementById('btn-close-sketch').onclick = () => sketchModal.classList.add('hidden');
document.getElementById('btn-sketch-clear').onclick = () => { sketchPts = []; drawSketchCanvas(); };
document.getElementById('btn-sketch-extrude').onclick = () => {
  if (sketchPts.length < 3) return;
  const extH = Number(document.getElementById('inp-extrude-h').value) || 40;
  const xs = sketchPts.map(p => p[0]), ys = sketchPts.map(p => p[1]);
  const w = Math.max(...xs) - Math.min(...xs);
  const d = Math.max(...ys) - Math.min(...ys);
  const s = {
    id: uid('s'), name: `Estrusione_${nextId}`, kind: 'extrude',
    x: 0, y: extH / 2 + 20, z: 420, w: Math.round(w), h: extH, d: Math.round(d),
    mat: 'noce', role: 'custom', shapePts: sketchPts.map(p => [...p]), visible: true,
  };
  state.solids.push(s);
  state.selectedId = s.id;
  sketchModal.classList.add('hidden');
  rebuildScene();
};

// ============================================================================
// 9. EXPORTS (STL, CSV, SCM CYFLEX F900 .XXL) & EVENT WIRING
// ============================================================================
function downloadText(filename, text, mime = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: mime }));
  a.download = filename;
  a.click();
}

document.getElementById('btn-export-stl').onclick = () => {
  const exporter = new STLExporter();
  const bin = exporter.parse(solidsGroup, { binary: true });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bin], { type: 'application/octet-stream' }));
  a.download = `fusionwood_${state.preset}.stl`;
  a.click();
};

document.getElementById('btn-export-csv').onclick = () => {
  const rows = ['Nome;Larghezza_mm;Altezza_mm;Profondita_mm;Materiale'];
  state.solids.filter(s => s.visible).forEach(s => rows.push(`${s.name};${s.w};${s.h};${s.d};${s.mat}`));
  downloadText('distinta_taglio.csv', rows.join('\n'), 'text/csv');
};

function buildPanelXxl(panel, mirrorMode) {
  const b = solidAABB(panel);
  const { thickAxis, xAxis, yAxis, DX, DY, DZ } = getPanelAxes(panel);
  const flipX = mirrorMode === 'mirror_x' || mirrorMode === 'mirror_xy';
  const flipY = mirrorMode === 'mirror_y' || mirrorMode === 'mirror_xy';
  const mx = (v) => (flipX ? DX - v : v);
  const my = (v) => (flipY ? DY - v : v);

  const lines = [
    `H DX=${DX.toFixed(2)} DY=${DY.toFixed(2)} DZ=${DZ.toFixed(2)} -B C=0 V70 T=1073741824 R=1 *MM /"def.tlg"`,
    `; Pannello: ${panel.name} (${DX}x${DY}x${DZ} mm) - Orientamento: ${mirrorMode} - SCM Cyflex F900`,
  ];
  if (DY > 923) lines.push(`; ATTENZIONE: DY=${DY.toFixed(1)} mm supera il limite Y=923 mm della Cyflex F900!`);
  if (DX > 1500) lines.push('PUSH_OFF');

  const axisIdx = { x: 0, y: 1, z: 2 };
  const realDefF1 = [4.5, 6, 8, 10, 14];
  const relDowels = state.dowels.filter(d => d.hostId === panel.id || d.mateId === panel.id);
  const seen = [];
  relDowels.forEach((d) => {
    const mid = [(d.start[0] + d.end[0]) * 0.5, (d.start[1] + d.end[1]) * 0.5, (d.start[2] + d.end[2]) * 0.5];
    const lx = mx(Math.max(0, Math.min(DX, mid[xAxis] - b.min[xAxis])));
    const ly = my(Math.max(0, Math.min(DY, mid[yAxis] - b.min[yAxis])));
    const depth = Math.max(2, Math.min(30, d.hostId === panel.id ? d.hostPen : d.matePen));
    const dAxis = axisIdx[d.axis];
    const diam = realDefF1.includes(Number(d.diam)) ? Number(d.diam) : 8;
    const diamStr = Number.isInteger(diam) ? String(diam) : diam.toFixed(1);
    const tipF1 = diam === 10 ? 'L' : 'P';
    const key = `${dAxis}_${lx.toFixed(1)}_${ly.toFixed(1)}`;
    if (seen.includes(key)) return;
    seen.push(key);

    if (dAxis === thickAxis) {
      lines.push(`XBO X=${lx.toFixed(2)} Y=${ly.toFixed(2)} Z=${Math.min(depth, Math.max(2, DZ - 3)).toFixed(1)} D=${diamStr} R=1# x=0 y=0 N="${tipF1}" F=1 K=0 P=0`);
    } else if (dAxis === xAxis) {
      const face = lx < DX * 0.5 ? 2 : 3;
      lines.push(`XBO X=${(DZ * 0.5).toFixed(1)} Y=${ly.toFixed(2)} Z=${depth.toFixed(1)} D=8 R=1# x=0 y=0 N="P" F=${face} K=0 P=0`);
    } else {
      const face = ly < DY * 0.5 ? 4 : 5;
      lines.push(`XBO X=${lx.toFixed(2)} Y=${(DZ * 0.5).toFixed(1)} Z=${depth.toFixed(1)} D=8 R=1# x=0 y=0 N="P" F=${face} K=0 P=0`);
    }
  });
  if (relDowels.length > 380) {
    lines.push(`; ATTENZIONE: ${relDowels.length} fori superano ~380 XBO (limite binario 64 KB di Xilog Plus)!`);
  }
  const safeName = panel.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'pannello';
  return { safeName, text: lines.join('\r\n') + '\r\n', holes: seen.length, DX, DY, DZ };
}

document.getElementById('btn-export-xxl').onclick = () => {
  const panel = state.solids.find(s => s.id === state.selectedId && s.visible)
    || state.solids.find(s => s.role === 'base' && s.visible)
    || state.solids[0];
  if (!panel) return;
  const out = buildPanelXxl(panel, state.exportMirrorMode);
  downloadText(`cyflex_${out.safeName}.xxl`, out.text);
};

document.getElementById('btn-export-all-zip').onclick = () => {
  if (!window.FusionZipExport) return;
  const panels = state.solids.filter(s => s.visible && s.kind === 'box');
  if (!panels.length) return;
  const entries = [];
  const matsUsed = Array.from(new Set(panels.map(p => p.mat)));
  const hasHard = matsUsed.some(m => m === 'rovere' || m === 'noce' || m === 'antracite');
  const report = [
    'REPORT MOBILE - FUSIONWOOD CAD -> SCM CYFLEX F900',
    '=================================================',
    `Preset: ${state.preset} | Orientamento: ${state.exportMirrorMode}`,
    `Note termiche/utensili (${matsUsed.join(', ')}):`,
    hasHard
      ? '  - Materiale duro/rivestito: punte HM ben affilate, aspirazione al 100%, controlla Z/D <= 3.5.'
      : '  - Materiale standard: aspirazione al 100%, verifica battuta -B e assenza trucioli nei fori ciechi.',
    '',
  ];
  panels.forEach((p, idx) => {
    const out = buildPanelXxl(p, state.exportMirrorMode);
    const num = String(idx + 1).padStart(2, '0');
    const fn = `${num}_${out.safeName}.xxl`;
    entries.push({ name: fn, content: out.text });
    report.push(`- ${fn} | ${out.DX}x${out.DY}x${out.DZ} mm | ${out.holes} fori`);
  });
  const csvRows = ['Nome;Larghezza_mm;Altezza_mm;Profondita_mm;Materiale'];
  panels.forEach(s => csvRows.push(`${s.name};${s.w};${s.h};${s.d};${s.mat}`));
  entries.push({ name: 'DISTINTA_TAGLIO.csv', content: csvRows.join('\r\n') + '\r\n' });
  entries.push({ name: 'REPORT_MOBILE.txt', content: report.join('\r\n') + '\r\n' });
  entries.push({ name: 'COMPILA_TUTTI_IN_PGM.bat', content: window.FusionZipExport.buildCompileBat() });
  const blob = window.FusionZipExport.buildZipBlob(entries);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `fusionwood_${state.preset}_tutti_pannelli.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
};

  // Toolbar buttons
  document.getElementById('btn-add-box').onclick = () => {
    const s = { id: uid('s'), name: `Pannello_${nextId}`, kind: 'box', x: 0, y: 300, z: 380, w: 400, h: 18, d: 300, mat: 'rovere', role: 'custom', visible: true };
    state.solids.push(s); state.selectedId = s.id; rebuildAutoDowels(); rebuildScene();
  };
  document.getElementById('btn-add-cyl').onclick = () => {
    const s = { id: uid('s'), name: `Cilindro_${nextId}`, kind: 'cylinder', x: 260, y: 120, z: 380, w: 80, h: 240, d: 80, mat: 'alluminio', role: 'custom', visible: true };
    state.solids.push(s); state.selectedId = s.id; rebuildScene();
  };
  document.getElementById('btn-auto-dowels').onclick = () => { rebuildAutoDowels(); rebuildDowelsAndDimsOnly(); renderInspector(); };
  document.getElementById('btn-toggle-gizmo').onclick = () => {
    state.gizmoActive = !state.gizmoActive;
    document.getElementById('btn-toggle-gizmo').classList.toggle('bg-orange-600', state.gizmoActive);
    rebuildScene();
  };
  document.getElementById('sel-preset').onchange = e => { buildPreset(e.target.value); rebuildScene(); setCameraView('iso'); };
  const selMir = document.getElementById('sel-mirror');
  if (selMir) {
    selMir.value = state.exportMirrorMode;
    selMir.onchange = e => {
      state.exportMirrorMode = e.target.value;
      try { localStorage.setItem('fusionwood_mirror_v2', state.exportMirrorMode); } catch {}
      updateSafetyAudit();
    };
  }

  // Sliders
  ['L', 'H', 'P'].forEach(k => {
    const inp = document.getElementById(`inp-${k}`);
    inp.oninput = () => {
      state.params[k] = Number(inp.value);
      document.getElementById(`val-${k}`).textContent = inp.value;
      buildPreset(state.preset);
      rebuildScene();
    };
  });
  document.querySelectorAll('.s-btn').forEach(btn => {
    btn.onclick = () => {
      state.params.S = Number(btn.dataset.s);
      document.querySelectorAll('.s-btn').forEach(b => b.className = 's-btn px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono-cad text-[11px]');
      btn.className = 's-btn px-2 py-0.5 rounded bg-orange-500 text-white font-mono-cad text-[11px]';
      buildPreset(state.preset);
      rebuildScene();
    };
  });
  document.getElementById('btn-reset-params').onclick = () => {
    state.params = { L: 900, H: 2100, P: 580, S: 18, Hp: 80 };
    ['L', 'H', 'P'].forEach(k => { document.getElementById(`inp-${k}`).value = state.params[k]; document.getElementById(`val-${k}`).textContent = state.params[k]; });
    buildPreset(state.preset); rebuildScene(); setCameraView('iso');
  };
  document.getElementById('inp-door').oninput = e => { state.doorDeg = Number(e.target.value); document.getElementById('val-door').textContent = e.target.value; rebuildScene(); };
  document.getElementById('inp-explode').oninput = e => { state.explode = Number(e.target.value); document.getElementById('val-explode').textContent = e.target.value; rebuildScene(); };
  document.getElementById('inp-clip').oninput = e => {
    state.clipPct = Number(e.target.value);
    document.getElementById('val-clip').textContent = state.clipPct >= 100 ? 'Off' : `${state.clipPct}%`;
    rebuildScene();
  };

  // Dimension toggles
  ['ingombro', 'selected', 'tasselli'].forEach(k => {
    document.getElementById(`chk-dim-${k}`).onchange = e => { state.dims[k] = e.target.checked; rebuildDowelsAndDimsOnly(); };
  });

  // Display modes & Views
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.onclick = () => {
      state.mode = btn.dataset.mode;
      document.querySelectorAll('.mode-btn').forEach(b => b.className = 'mode-btn px-2 py-1 text-[11px] rounded text-slate-300 hover:bg-slate-700');
      btn.className = 'mode-btn px-2 py-1 text-[11px] rounded bg-sky-600 text-white';
      rebuildScene();
    };
  });
  document.querySelectorAll('.view-btn').forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll('.view-btn').forEach(b => b.className = 'view-btn px-2 py-1 text-[11px] rounded text-slate-300 hover:bg-slate-700');
      btn.className = 'view-btn px-2 py-1 text-[11px] rounded bg-orange-500 text-white';
      setCameraView(btn.dataset.view);
    };
  });
  document.getElementById('btn-projection').onclick = e => {
    state.projection = state.projection === 'persp' ? 'ortho' : 'persp';
    const prevPos = camera.position.clone();
    camera = state.projection === 'persp' ? perspCam : orthoCam;
    camera.position.copy(prevPos);
    controls.object = camera;
    transformControls.camera = camera;
    e.target.textContent = state.projection === 'persp' ? 'Prosp.' : 'Orto.';
    onResize();
  };
  document.getElementById('btn-measure').onclick = () => {
    state.measureMode = !state.measureMode;
    state.measurePts = [];
    document.getElementById('measure-banner').classList.toggle('hidden', !state.measureMode);
    rebuildDowelsAndDimsOnly();
  };
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && state.measureMode) {
      state.measureMode = false; state.measurePts = [];
      document.getElementById('measure-banner').classList.add('hidden');
      rebuildDowelsAndDimsOnly();
    }
    if (e.key.toLowerCase() === 'g' && document.activeElement.tagName !== 'INPUT') {
      document.getElementById('btn-toggle-gizmo').click();
    }
  });

  // Resize & Animation loop
  function onResize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h);
    perspCam.aspect = w / h;
    perspCam.updateProjectionMatrix();
    const frustum = 2600;
    orthoCam.left = -frustum * (w / h) / 2;
    orthoCam.right = frustum * (w / h) / 2;
    orthoCam.top = frustum / 2;
    orthoCam.bottom = -frustum / 2;
    orthoCam.updateProjectionMatrix();
  }
  window.addEventListener('resize', onResize);

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
    updateProjectedLabels();
  }

  // Init
  buildPreset('armadio');
  onResize();
  rebuildScene();
  setCameraView('iso');
  animate();
