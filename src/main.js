import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const ARENA = 70;
const PLAYER_HEIGHT = 1.7;
const PLAYER_RADIUS = 0.5;
const PLAYER_SPEED = 8;
const SPRINT_MULT = 1.5;
const GRAVITY = 24;
const JUMP_SPEED = 8.5;
const BASE_FOV = 75;
const SPRINT_FOV = 82;
const ADS_FOV = 55;
const SNIPER_ADS_FOV = 28;
const REGEN_DELAY = 4;
const REGEN_RATE = 6;

const WEAPONS = [
  { name: 'SMG', damage: 16, headMult: 2, pellets: 1, rate: 0.09, spread: 0.022, adsSpread: 0.009, mag: 32, reload: 1.4, auto: true, range: 120, kick: 0.5, sound: 'smg' },
  { name: 'SHOTGUN', damage: 11, headMult: 1.5, pellets: 8, rate: 0.85, spread: 0.06, adsSpread: 0.045, mag: 6, reload: 2.2, auto: false, range: 45, kick: 2.4, sound: 'shotgun' },
  { name: 'SNIPER', damage: 95, headMult: 2, pellets: 1, rate: 1.3, spread: 0.01, adsSpread: 0.0004, mag: 5, reload: 2.6, auto: false, range: 300, kick: 3, sound: 'sniper' },
];

const Sfx = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  noise(dur) {
    const ctx = this.ctx;
    const buf = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur | 0), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  },
  burst(dur, freq, vol) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise(dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(80, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(ctx.destination);
    src.start(t);
  },
  tone(type, f0, f1, dur, vol) {
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  },
  play(kind) {
    if (!this.ensure()) return;
    if (kind === 'smg') { this.burst(0.09, 1400, 0.22); this.tone('triangle', 140, 50, 0.09, 0.3); }
    else if (kind === 'shotgun') { this.burst(0.24, 700, 0.5); this.tone('triangle', 110, 35, 0.18, 0.45); }
    else if (kind === 'sniper') { this.burst(0.3, 500, 0.55); this.tone('triangle', 90, 30, 0.25, 0.5); }
    else if (kind === 'botshot') { this.burst(0.07, 900, 0.12); }
    else if (kind === 'hit') { this.tone('square', 1100, 900, 0.05, 0.12); }
    else if (kind === 'headshot') { this.tone('square', 1600, 1200, 0.07, 0.16); }
    else if (kind === 'empty') { this.tone('square', 1800, 1600, 0.03, 0.08); }
    else if (kind === 'reload') { this.tone('square', 500, 400, 0.05, 0.12); setTimeout(() => this.ensure() && this.tone('square', 700, 550, 0.05, 0.12), 320); }
    else if (kind === 'hurt') { this.tone('sawtooth', 220, 90, 0.18, 0.25); }
    else if (kind === 'death') { this.tone('sawtooth', 320, 50, 0.4, 0.3); }
    else if (kind === 'switch') { this.tone('square', 600, 800, 0.05, 0.1); }
  },
};

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const groundTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#46583a';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? 'rgba(90,110,66,0.5)' : 'rgba(52,66,42,0.5)';
    g.fillRect(Math.random() * s, Math.random() * s, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
});
groundTex.repeat.set(48, 48);

const concreteTex = canvasTex(256, (g, s) => {
  g.fillStyle = '#7d7f82';
  g.fillRect(0, 0, s, s);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    g.fillRect(Math.random() * s, Math.random() * s, 2, 2);
  }
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 2;
  for (let y = 0; y <= s; y += 64) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(s, y); g.stroke();
  }
  for (let y = 20; y < s - 30; y += 64) {
    for (let x = 24; x < s - 24; x += 52) {
      g.fillStyle = Math.random() > 0.55 ? '#cfd8dc' : '#28323c';
      g.fillRect(x, y, 26, 22);
      g.strokeStyle = 'rgba(0,0,0,0.4)';
      g.strokeRect(x, y, 26, 22);
    }
  }
});

const crateTex = canvasTex(128, (g, s) => {
  g.fillStyle = '#8a5c2e';
  g.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 32) {
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, y, s, 3);
  }
  g.strokeStyle = '#5c3c1c';
  g.lineWidth = 6;
  g.strokeRect(3, 3, s - 6, s - 6);
});

const skyTex = canvasTex(512, (g, s) => {
  const grad = g.createLinearGradient(0, 0, 0, s);
  grad.addColorStop(0, '#1c2e4a');
  grad.addColorStop(0.55, '#4a6a8a');
  grad.addColorStop(0.8, '#c9a06a');
  grad.addColorStop(1, '#e8c48a');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
});

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x9aa7b5, 50, 160);

const camera = new THREE.PerspectiveCamera(BASE_FOV, innerWidth / innerHeight, 0.1, 500);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.body.appendChild(renderer.domElement);

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(400, 24, 16),
  new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
);
scene.add(sky);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x4a4a3a, 0.75));
const sun = new THREE.DirectionalLight(0xffe8c4, 1.4);
sun.position.set(60, 90, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -90;
sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90;
sun.shadow.camera.bottom = -90;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0004;
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA * 2.4, ARENA * 2.4),
  new THREE.MeshLambertMaterial({ map: groundTex })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const colliders = [];
const blockers = [];

function addBlock(mesh, w, h, d, isBlocker) {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.half = new THREE.Vector3(w / 2, h / 2, d / 2);
  scene.add(mesh);
  colliders.push(mesh);
  if (isBlocker) blockers.push(mesh);
  return mesh;
}

function addBuilding(x, z, w, h, d) {
  const tex = concreteTex.clone();
  tex.needsUpdate = true;
  tex.repeat.set(Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 8)));
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ map: tex })
  );
  mesh.position.set(x, h / 2, z);
  addBlock(mesh, w, h, d, true);
}

function addCrate(x, z, s) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(s, s, s),
    new THREE.MeshLambertMaterial({ map: crateTex })
  );
  mesh.position.set(x, s / 2, z);
  mesh.rotation.y = Math.random() * 0.5 - 0.25;
  addBlock(mesh, s, s, s, false);
}

function addBarrel(x, z) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 1.5, 14),
    new THREE.MeshLambertMaterial({ color: 0xa83232 })
  );
  mesh.position.set(x, 0.75, z);
  addBlock(mesh, 1.1, 1.5, 1.1, false);
}

function addTree(x, z) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.38, 2.6, 8),
    new THREE.MeshLambertMaterial({ color: 0x5c4024 })
  );
  trunk.position.set(x, 1.3, z);
  trunk.castShadow = true;
  scene.add(trunk);
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x2e5c2a });
  for (let i = 0; i < 2; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(1.9 - i * 0.6, 2.4, 8), leafMat);
    cone.position.set(x, 3.2 + i * 1.4, z);
    cone.castShadow = true;
    scene.add(cone);
  }
  const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.6, 0.8));
  col.position.set(x, 1.3, z);
  col.userData.half = new THREE.Vector3(0.4, 1.3, 0.4);
  scene.add(col);
  colliders.push(col);
}

const wallMat = new THREE.MeshLambertMaterial({ map: concreteTex });
[[0, -ARENA], [0, ARENA]].forEach(([x, z]) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(ARENA * 2, 5, 1.5), wallMat);
  m.position.set(x, 2.5, z);
  addBlock(m, ARENA * 2, 5, 1.5, true);
});
[[-ARENA, 0], [ARENA, 0]].forEach(([x, z]) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5, ARENA * 2), wallMat);
  m.position.set(x, 2.5, z);
  addBlock(m, 1.5, 5, ARENA * 2, true);
});

const buildingPlan = [
  [-34, -30, 16, 9, 12], [30, -34, 14, 12, 14], [-38, 26, 12, 7, 18],
  [36, 30, 18, 8, 12], [0, -44, 20, 10, 10], [-12, 40, 22, 6, 10],
  [14, 8, 10, 14, 10], [-16, -6, 9, 6, 9],
];
buildingPlan.forEach((b) => addBuilding(...b));

const cratePlan = [[-6, 18], [22, -12], [-26, 4], [6, -22], [40, -6], [-42, -14], [26, 16], [-2, 28], [-28, -40], [10, 34]];
cratePlan.forEach(([x, z]) => addCrate(x, z, 2.2 + Math.random() * 0.6));

[[18, -28], [-20, 20], [34, 8], [-8, -34], [44, 40], [-44, 44]].forEach(([x, z]) => addBarrel(x, z));
[[-48, 10], [48, -18], [4, 48], [-44, -46], [46, 46]].forEach(([x, z]) => addTree(x, z));

const controls = new PointerLockControls(camera, document.body);
camera.position.set(0, PLAYER_HEIGHT, 30);
scene.add(camera);

const keys = {};
let velocityY = 0;
let canJump = false;
let health = 100;
let lastDamage = -99;
let kills = 0;
let wave = 1;
let gameOver = false;
let alive = true;
let mouseDown = false;
let ads = false;
let currentWeapon = 0;
let fireCooldown = 0;
let reloading = false;
let reloadTimer = null;
let recoil = 0;
let bobT = 0;
let vignetteLevel = 0;

const magAmmo = WEAPONS.map((w) => w.mag);

const bots = [];
const dying = [];
const tracers = [];
let spawnQueue = 0;
let spawnTimer = 0;
let waveTimer = 0;

const botBodyGeo = new THREE.CapsuleGeometry(0.45, 0.9, 4, 10);
const botHeadGeo = new THREE.SphereGeometry(0.3, 12, 12);
const botGunGeo = new THREE.BoxGeometry(0.1, 0.14, 0.7);
const botMat = new THREE.MeshLambertMaterial({ color: 0x3c4a58, transparent: true });
const botHeadMat = new THREE.MeshLambertMaterial({ color: 0xc9a184, transparent: true });
const botGunMat = new THREE.MeshLambertMaterial({ color: 0x22262a, transparent: true });

function makeHpBar() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 8;
  const tex = new THREE.CanvasTexture(c);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  sprite.scale.set(1.1, 0.14, 1);
  sprite.center.set(0.5, 0);
  return { c, tex, sprite };
}

function drawHpBar(bot) {
  const g = bot.userData.bar.c.getContext('2d');
  g.clearRect(0, 0, 64, 8);
  g.fillStyle = 'rgba(0,0,0,0.65)';
  g.fillRect(0, 0, 64, 8);
  const p = Math.max(0, bot.userData.hp / bot.userData.maxHp);
  g.fillStyle = p > 0.5 ? '#35d07f' : p > 0.25 ? '#ffd166' : '#e74c3c';
  g.fillRect(1, 1, 62 * p, 6);
  bot.userData.bar.tex.needsUpdate = true;
}

function spawnBot() {
  const bot = new THREE.Group();
  const body = new THREE.Mesh(botBodyGeo, botMat.clone());
  body.position.y = 0.9;
  body.userData.part = 'body';
  const head = new THREE.Mesh(botHeadGeo, botHeadMat.clone());
  head.position.y = 1.85;
  head.userData.part = 'head';
  const gun = new THREE.Mesh(botGunGeo, botGunMat.clone());
  gun.position.set(0.3, 1.1, -0.4);
  bot.add(body, head, gun);
  bot.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  const bar = makeHpBar();
  bar.sprite.position.y = 2.35;
  bot.add(bar.sprite);

  const speed = Math.min(5.5, 3.2 + wave * 0.15);
  bot.userData = {
    hp: 100 + wave * 10, maxHp: 100 + wave * 10, speed,
    attackCd: 1 + Math.random(), strafeTimer: 2 + Math.random() * 2,
    strafeDir: Math.random() > 0.5 ? 1 : -1, bar, dying: 0,
  };
  drawHpBar(bot);

  const angle = Math.random() * Math.PI * 2;
  const dist = ARENA * 0.85;
  bot.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
  scene.add(bot);
  bots.push(bot);
}

function buildGun(i) {
  const g = new THREE.Group();
  const dark = new THREE.MeshLambertMaterial({ color: 0x2b2b2e });
  const grip = new THREE.MeshLambertMaterial({ color: 0x1e2124 });
  const wood = new THREE.MeshLambertMaterial({ color: 0x5c4024 });
  const box = (w, h, d, x, y, z, m) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m || dark);
    b.position.set(x, y, z);
    g.add(b);
  };
  if (i === 0) {
    box(0.09, 0.14, 0.62, 0, 0, -0.1);
    box(0.05, 0.05, 0.34, 0, 0.01, -0.5);
    box(0.07, 0.2, 0.09, 0, -0.15, 0.12, grip);
    box(0.06, 0.22, 0.07, 0, -0.16, -0.16, grip);
    box(0.02, 0.05, 0.02, 0, 0.1, -0.6);
  } else if (i === 1) {
    box(0.1, 0.13, 0.85, 0, 0, -0.25);
    box(0.07, 0.07, 0.5, 0, -0.05, -0.55, wood);
    box(0.09, 0.16, 0.3, 0, -0.06, 0.25, wood);
  } else {
    box(0.08, 0.12, 1.05, 0, 0, -0.35);
    box(0.04, 0.04, 0.5, 0, 0.02, -0.95);
    box(0.07, 0.2, 0.09, 0, -0.14, 0.1, grip);
    box(0.06, 0.06, 0.28, 0, 0.13, -0.2, grip);
  }
  return g;
}

const vm = new THREE.Group();
vm.position.set(0.3, -0.26, -0.55);
camera.add(vm);
vm.add(buildGun(0));

const flashTex = canvasTex(64, (g, s) => {
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,240,180,1)');
  r.addColorStop(1, 'rgba(255,180,60,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, s, s);
});
const flash = new THREE.Sprite(new THREE.SpriteMaterial({
  map: flashTex, blending: THREE.AdditiveBlending, depthTest: false, transparent: true,
}));
flash.scale.set(0.45, 0.45, 1);
flash.position.set(0.28, -0.2, -1.15);
flash.visible = false;
camera.add(flash);

const muzzleLight = new THREE.PointLight(0xffcc66, 0, 14);
muzzleLight.position.set(0.3, -0.2, -1);
camera.add(muzzleLight);

function tracerLine(a, b, color) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  const mat = new THREE.LineBasicMaterial({ color: color || 0xffe0a0, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(geo, mat);
  scene.add(line);
  tracers.push({ line, ttl: 0.09, max: 0.09 });
}

const ray = new THREE.Raycaster();
const shootDir = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const upV = new THREE.Vector3(0, 1, 0);

function fireOneShot(dirBase, spread, weapon) {
  tmpV.copy(dirBase).add(
    new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)
  ).normalize();
  ray.set(camera.position.clone(), tmpV);
  ray.far = weapon.range;

  const targets = [...bots, ...blockers];
  const hits = ray.intersectObjects(targets, true);
  const muzzleWorld = camera.position.clone()
    .add(tmpV.clone().multiplyScalar(1.2))
    .addScaledVector(new THREE.Vector3().crossVectors(tmpV, upV).normalize(), 0.15)
    .addScaledVector(upV, -0.12);

  if (hits.length) {
    const hit = hits[0];
    tracerLine(muzzleWorld, hit.point);
    let obj = hit.object;
    while (obj.parent && !obj.userData.part) obj = obj.parent;
    if (obj.userData.hp !== undefined) {
      const isHead = hit.object.userData.part === 'head';
      const dmg = weapon.damage * (isHead ? weapon.headMult : 1);
      obj.userData.hp -= dmg;
      drawHpBar(obj);
      showHitmarker(isHead);
      Sfx.play(isHead ? 'headshot' : 'hit');
      if (obj.userData.hp <= 0 && !obj.userData.dying) killBot(obj, isHead);
    }
  } else {
    tracerLine(muzzleWorld, camera.position.clone().addScaledVector(tmpV, weapon.range));
  }
}

function tryShoot() {
  if (reloading || fireCooldown > 0 || !alive || gameOver) return;
  const w = WEAPONS[currentWeapon];
  if (magAmmo[currentWeapon] <= 0) {
    Sfx.play('empty');
    startReload();
    return;
  }
  magAmmo[currentWeapon]--;
  fireCooldown = w.rate;
  recoil = Math.min(3, recoil + w.kick);
  flash.visible = true;
  muzzleLight.intensity = 4;
  setTimeout(() => { flash.visible = false; }, 45);
  Sfx.play(w.sound);

  camera.getWorldDirection(shootDir);
  const spread = ads ? w.adsSpread : w.spread;
  for (let i = 0; i < w.pellets; i++) fireOneShot(shootDir, spread, w);

  updateHUD();
}

function killBot(bot, headshot) {
  bot.userData.dying = 0.001;
  bots.splice(bots.indexOf(bot), 1);
  dying.push(bot);
  kills++;
  Sfx.play('death');
  killFeed(headshot ? 'HEADSHOT — BOT DOWN' : 'BOT DOWN', headshot);
  updateHUD();
}

function showHitmarker(headshot) {
  const hm = document.getElementById('hitmarker');
  hm.style.opacity = 1;
  if (headshot) hm.style.background = '#ff5252';
  setTimeout(() => (hm.style.opacity = 0), 90);
}

function killFeed(text, hs) {
  const feed = document.getElementById('killfeed');
  const el = document.createElement('div');
  if (hs) el.className = 'hs';
  el.textContent = text;
  feed.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function startReload() {
  if (reloading || magAmmo[currentWeapon] === WEAPONS[currentWeapon].mag) return;
  reloading = true;
  Sfx.play('reload');
  document.getElementById('reload-hint').style.visibility = 'visible';
  reloadTimer = setTimeout(() => {
    magAmmo[currentWeapon] = WEAPONS[currentWeapon].mag;
    reloading = false;
    document.getElementById('reload-hint').style.visibility = 'hidden';
    updateHUD();
  }, WEAPONS[currentWeapon].reload * 1000);
}

function switchWeapon(i) {
  if (i === currentWeapon || !alive || gameOver) return;
  currentWeapon = i;
  reloading = false;
  if (reloadTimer) clearTimeout(reloadTimer);
  document.getElementById('reload-hint').style.visibility = 'hidden';
  vm.clear();
  vm.add(buildGun(i));
  Sfx.play('switch');
  updateHUD();
}

function damagePlayer(amount) {
  if (!alive) return;
  health -= amount;
  lastDamage = performance.now() / 1000;
  vignetteLevel = Math.min(1, vignetteLevel + 0.45);
  Sfx.play('hurt');
  if (health <= 0) {
    health = 0;
    alive = false;
    endGame();
  }
  updateHUD();
}

function endGame() {
  gameOver = true;
  mouseDown = false;
  controls.unlock();
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `
    <h1>MISSION FAILED</h1>
    <div class="stat">${kills} eliminations</div>
    <p>You survived to Wave ${wave}.</p>
    <button id="restart-btn">REDEPLOY</button>
  `;
  overlay.classList.remove('hidden');
  document.getElementById('restart-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    resetGame();
  });
}

function resetGame() {
  [...bots, ...dying].forEach((b) => scene.remove(b));
  bots.length = 0;
  dying.length = 0;
  tracers.forEach((t) => scene.remove(t.line));
  tracers.length = 0;
  health = 100;
  kills = 0;
  alive = true;
  gameOver = false;
  reloading = false;
  fireCooldown = 0;
  vignetteLevel = 0;
  magAmmo.forEach((_, i) => (magAmmo[i] = WEAPONS[i].mag));
  camera.position.set(0, PLAYER_HEIGHT, 30);
  document.getElementById('overlay').classList.add('hidden');
  startWave(1);
  updateHUD();
  controls.lock();
}

function updateHUD() {
  const fill = document.getElementById('health-fill');
  fill.style.width = health + '%';
  fill.classList.toggle('low', health <= 30);
  const w = WEAPONS[currentWeapon];
  document.getElementById('wname').textContent = w.name;
  document.getElementById('ammo').innerHTML = `${magAmmo[currentWeapon]} <small>/ ∞</small>`;
  document.getElementById('kills').textContent = kills;
  document.querySelectorAll('.slot').forEach((s) =>
    s.classList.toggle('active', +s.dataset.i === currentWeapon)
  );
}

function startWave(n) {
  wave = n;
  spawnQueue = 3 + n * 2;
  spawnTimer = 0;
  document.getElementById('wave').textContent = `WAVE ${n}`;
}

const overlayEl = document.getElementById('overlay');
document.getElementById('start-btn').addEventListener('click', () => {
  overlayEl.classList.add('hidden');
  Sfx.ensure();
  controls.lock();
});
overlayEl.addEventListener('click', () => {
  if (!gameOver) {
    overlayEl.classList.add('hidden');
    controls.lock();
  }
});

controls.addEventListener('unlock', () => {
  if (!gameOver) {
    const ps = overlayEl.querySelector('.resume-note') || document.createElement('p');
    ps.className = 'resume-note';
    ps.textContent = 'Paused — click to resume';
    overlayEl.appendChild(ps);
    overlayEl.classList.remove('hidden');
  }
});

document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit3') switchWeapon(2);
});
document.addEventListener('keyup', (e) => (keys[e.code] = false));
document.addEventListener('mousedown', (e) => {
  if (!controls.isLocked || e.button === 2) return;
  if (e.button === 0) {
    mouseDown = true;
    tryShoot();
  }
});
document.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouseDown = false;
  if (e.button === 2) ads = false;
});
document.addEventListener('mousedown', (e) => {
  if (e.button === 2 && controls.isLocked) ads = true;
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function collide(pos, radius) {
  for (const c of colliders) {
    const dx = pos.x - c.position.x;
    const dz = pos.z - c.position.z;
    const half = c.userData.half;
    const ox = half.x + radius - Math.abs(dx);
    const oz = half.z + radius - Math.abs(dz);
    if (ox > 0 && oz > 0) {
      if (ox < oz) pos.x += dx > 0 ? ox : -ox;
      else pos.z += dz > 0 ? oz : -oz;
    }
  }
  const lim = ARENA - radius;
  pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
  pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);
}

const losRay = new THREE.Raycaster();
const losDir = new THREE.Vector3();

function hasLineOfSight(from) {
  losDir.copy(camera.position).sub(from);
  const dist = losDir.length();
  losRay.set(from, losDir.normalize());
  losRay.far = dist;
  return losRay.intersectObjects(blockers, true).length === 0;
}

function botShoot(bot, dist) {
  const from = bot.position.clone().add(new THREE.Vector3(0.3, 1.2, 0));
  Sfx.play('botshot');
  const hitChance = THREE.MathUtils.clamp(0.42 - dist * 0.006 + wave * 0.015, 0.05, 0.45);
  const target = camera.position.clone();
  if (Math.random() > hitChance) {
    target.x += (Math.random() - 0.5) * 4;
    target.y += (Math.random() - 0.5) * 3;
    target.z += (Math.random() - 0.5) * 4;
  } else {
    damagePlayer(6 + Math.floor(Math.random() * 4) + wave);
  }
  tracerLine(from, target, 0xff8866);
}

const clock = new THREE.Clock();
const fwd = new THREE.Vector3();
const rightV = new THREE.Vector3();
const moveV = new THREE.Vector3();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const now = performance.now() / 1000;

  fireCooldown = Math.max(0, fireCooldown - dt);
  muzzleLight.intensity = Math.max(0, muzzleLight.intensity - dt * 40);
  vignetteLevel = Math.max(0, vignetteLevel - dt * 1.2);
  document.getElementById('vignette').style.opacity = vignetteLevel;

  const w = WEAPONS[currentWeapon];
  const moving = controls.isLocked && alive && (keys['KeyW'] || keys['KeyA'] || keys['KeyS'] || keys['KeyD']);
  const sprinting = moving && (keys['ShiftLeft'] || keys['ShiftRight']) && !ads;

  let targetFov = BASE_FOV;
  if (ads) targetFov = currentWeapon === 2 ? SNIPER_ADS_FOV : ADS_FOV;
  else if (sprinting) targetFov = SPRINT_FOV;
  camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 10);
  camera.updateProjectionMatrix();

  const adsTarget = ads
    ? new THREE.Vector3(0.02, -0.22, -0.5)
    : new THREE.Vector3(0.3, -0.26, -0.55);
  vm.position.lerp(adsTarget, Math.min(1, dt * 12));
  recoil = Math.max(0, recoil - dt * 8);
  vm.position.z = adsTarget.z + recoil * 0.05;
  vm.rotation.x = -recoil * 0.05;
  if (moving) {
    bobT += dt * (sprinting ? 11 : 7);
    vm.position.y = adsTarget.y + Math.sin(bobT) * 0.012;
  }

  const scope = document.getElementById('scope');
  const showScope = ads && currentWeapon === 2;
  scope.style.display = showScope ? 'block' : 'none';
  document.getElementById('crosshair').style.opacity = showScope ? 0 : 1;

  if (mouseDown && w.auto && controls.isLocked && alive) tryShoot();

  if (controls.isLocked && alive) {
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    rightV.crossVectors(fwd, upV).negate();
    const speed = PLAYER_SPEED * (sprinting ? SPRINT_MULT : 1) * (ads ? 0.6 : 1);
    moveV.set(0, 0, 0);
    if (keys['KeyW']) moveV.add(fwd);
    if (keys['KeyS']) moveV.sub(fwd);
    if (keys['KeyD']) moveV.sub(rightV);
    if (keys['KeyA']) moveV.add(rightV);
    if (moveV.lengthSq() > 0) moveV.normalize().multiplyScalar(speed * dt);

    const pos = controls.getObject().position;
    pos.x += moveV.x;
    pos.z += moveV.z;

    if (keys['Space'] && canJump) {
      velocityY = JUMP_SPEED;
      canJump = false;
    }
    velocityY -= GRAVITY * dt;
    pos.y += velocityY * dt;

    collide(pos, PLAYER_RADIUS);

    if (pos.y <= PLAYER_HEIGHT) {
      pos.y = PLAYER_HEIGHT;
      velocityY = 0;
      canJump = true;
    }

    if (health < 100 && now - lastDamage > REGEN_DELAY) {
      health = Math.min(100, health + REGEN_RATE * dt);
      updateHUD();
    }
  }

  for (let i = bots.length - 1; i >= 0; i--) {
    const bot = bots[i];
    const bp = bot.position;
    const dist = bp.distanceTo(camera.position);
    tmpV.copy(camera.position).sub(bp);
    tmpV.y = 0;
    if (dist > 0.001) tmpV.normalize();

    if (dist > 14) {
      bp.x += tmpV.x * bot.userData.speed * dt;
      bp.z += tmpV.z * bot.userData.speed * dt;
    } else {
      bot.userData.strafeTimer -= dt;
      if (bot.userData.strafeTimer <= 0) {
        bot.userData.strafeTimer = 2 + Math.random() * 2;
        bot.userData.strafeDir *= -1;
      }
      const perp = new THREE.Vector3(-tmpV.z, 0, tmpV.x).multiplyScalar(bot.userData.strafeDir * 1.6 * dt);
      bp.add(perp);
      if (dist > 6) {
        bp.x += tmpV.x * bot.userData.speed * 0.4 * dt;
        bp.z += tmpV.z * bot.userData.speed * 0.4 * dt;
      }
    }
    collide(bp, 0.45);
    for (const other of bots) {
      if (other === bot) continue;
      const d = bp.distanceTo(other.position);
      if (d < 1.2 && d > 0.001) {
        const push = tmpV.clone().copy(bp).sub(other.position).normalize().multiplyScalar((1.2 - d) * 0.5);
        bp.add(push);
      }
    }
    bot.rotation.y = Math.atan2(tmpV.x, tmpV.z) + Math.PI;

    bot.userData.attackCd -= dt;
    if (bot.userData.attackCd <= 0 && dist < 42 && alive) {
      const from = bp.clone().add(new THREE.Vector3(0, 1.4, 0));
      if (hasLineOfSight(from)) {
        bot.userData.attackCd = Math.max(0.55, 1.7 - wave * 0.08);
        botShoot(bot, dist);
      } else {
        bot.userData.attackCd = 0.4;
      }
    }
  }

  for (let i = dying.length - 1; i >= 0; i--) {
    const bot = dying[i];
    bot.userData.dying += dt;
    const t = bot.userData.dying;
    bot.rotation.z = Math.min(Math.PI / 2, t * 4);
    bot.position.y = -Math.min(0.4, t * 0.8);
    bot.traverse((o) => { if (o.isMesh) o.material.opacity = Math.max(0, 1 - t); });
    if (t > 1.1) {
      scene.remove(bot);
      dying.splice(i, 1);
    }
  }

  for (let i = tracers.length - 1; i >= 0; i--) {
    const t = tracers[i];
    t.ttl -= dt;
    t.line.material.opacity = Math.max(0, t.ttl / t.max) * 0.9;
    if (t.ttl <= 0) {
      scene.remove(t.line);
      t.line.geometry.dispose();
      t.line.material.dispose();
      tracers.splice(i, 1);
    }
  }

  if (spawnQueue > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && bots.length < 14) {
      spawnBot();
      spawnQueue--;
      spawnTimer = 1.1;
    }
  } else if (bots.length === 0 && dying.length === 0 && alive && !gameOver) {
    waveTimer += dt;
    if (waveTimer > 2.5) {
      waveTimer = 0;
      startWave(wave + 1);
    }
  }

  sky.position.copy(camera.position);
  renderer.render(scene, camera);
}

startWave(1);
updateHUD();
animate();
