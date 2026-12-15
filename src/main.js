import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';

const ARENA = 60;
const PLAYER_HEIGHT = 1.7;
const PLAYER_SPEED = 8;
const SPRINT_MULT = 1.55;
const GRAVITY = 24;
const JUMP_SPEED = 8.5;
const MAG_SIZE = 30;
const RELOAD_TIME = 1.6;
const FIRE_INTERVAL = 0.11;
const DAMAGE = 34;
const BOT_SPEED = 3.2;
const BOT_HEALTH = 100;
const BOT_ATTACK_RANGE = 1.9;
const BOT_DAMAGE = 12;
const BOT_ATTACK_COOLDOWN = 0.9;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a2332);
scene.fog = new THREE.Fog(0x1a2332, 40, 110);

const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.1, 200);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x3a4a3a, 0.9));
const sun = new THREE.DirectionalLight(0xfff2d9, 1.1);
sun.position.set(20, 40, 10);
scene.add(sun);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(ARENA * 2, ARENA * 2),
  new THREE.MeshLambertMaterial({ color: 0x4a5d3a })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

const grid = new THREE.GridHelper(ARENA * 2, ARENA, 0x5d7347, 0x556644);
grid.position.y = 0.01;
scene.add(grid);

const colliders = [];

function addBox(x, z, w, h, d, color) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshLambertMaterial({ color })
  );
  mesh.position.set(x, h / 2, z);
  scene.add(mesh);
  colliders.push({ mesh, half: new THREE.Vector3(w / 2, h / 2, d / 2) });
  return mesh;
}

for (let i = 0; i < 4; i++) {
  const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
  addBox(Math.cos(a) * ARENA * 0.92, Math.sin(a) * ARENA * 0.92, 2, 4, 2, 0x8a8f98);
}

const crateSpots = [
  [-10, -6], [12, -14], [-16, 10], [8, 14], [0, -20], [-24, -2], [22, 6], [4, 24],
];
crateSpots.forEach(([x, z], i) => {
  addBox(x, z, 2.2, 2.2, 2.2, i % 2 ? 0xa8763e : 0x8a5c2e);
});

addBox(0, 0, 6, 1.2, 6, 0x6e7b8b);

const controls = new PointerLockControls(camera, document.body);
camera.position.set(0, PLAYER_HEIGHT, 18);

const keys = {};
let velocityY = 0;
let canJump = false;
let health = 100;
let ammo = MAG_SIZE;
let reloading = false;
let fireCooldown = 0;
let kills = 0;
let wave = 1;
let gameOver = false;
let alive = true;

const bots = [];
let spawnQueue = 0;
let spawnTimer = 0;
let waveTimer = 0;

const botGeo = new THREE.CapsuleGeometry(0.45, 0.9, 4, 8);
const botMat = new THREE.MeshLambertMaterial({ color: 0xd63c3c });
const eyeGeo = new THREE.SphereGeometry(0.09, 8, 8);
const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111111 });

const muzzle = new THREE.PointLight(0xffcc66, 0, 12);
camera.add(muzzle);
muzzle.position.set(0.3, -0.25, -0.8);
scene.add(camera);

function spawnBot() {
  const angle = Math.random() * Math.PI * 2;
  const dist = ARENA * 0.8;
  const bot = new THREE.Mesh(botGeo, botMat.clone());
  bot.position.set(Math.cos(angle) * dist, 0.9, Math.sin(angle) * dist);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), bot.material);
  head.position.y = 0.95;
  bot.add(head);
  [-0.13, 0.13].forEach((x) => {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(x, 1.0, -0.27);
    bot.add(eye);
  });

  bot.userData = { health: BOT_HEALTH, attackTimer: 0 };
  scene.add(bot);
  bots.push(bot);
}

function startWave(n) {
  wave = n;
  spawnQueue = 3 + n * 2;
  spawnTimer = 0;
  document.getElementById('wave').textContent = `WAVE ${n}`;
}

const dir = new THREE.Vector3();
const ray = new THREE.Raycaster();

function shoot() {
  if (reloading || fireCooldown > 0 || !alive || gameOver) return;
  if (ammo <= 0) { startReload(); return; }
  ammo--;
  fireCooldown = FIRE_INTERVAL;
  muzzle.intensity = 3;
  camera.getWorldDirection(dir);
  ray.set(camera.position.clone(), dir);
  ray.far = 150;

  const hits = ray.intersectObjects(bots, true);
  if (hits.length) {
    let obj = hits[0].object;
    while (obj.parent && !obj.userData.health) obj = obj.parent;
    if (obj.userData.health) {
      obj.userData.health -= DAMAGE;
      showHitmarker();
      obj.material.color.setHex(0xff8a8a);
      setTimeout(() => obj.material && obj.material.color.setHex(0xd63c3c), 90);
      if (obj.userData.health <= 0) killBot(obj);
    }
  }
  updateHUD();
}

function killBot(bot) {
  scene.remove(bot);
  bots.splice(bots.indexOf(bot), 1);
  kills++;
  updateHUD();
}

function showHitmarker() {
  const hm = document.getElementById('hitmarker');
  hm.style.opacity = 1;
  setTimeout(() => (hm.style.opacity = 0), 100);
}

function startReload() {
  if (reloading || ammo === MAG_SIZE) return;
  reloading = true;
  document.getElementById('reload-hint').style.visibility = 'visible';
  setTimeout(() => {
    ammo = MAG_SIZE;
    reloading = false;
    document.getElementById('reload-hint').style.visibility = 'hidden';
    updateHUD();
  }, RELOAD_TIME * 1000);
}

function damagePlayer(amount) {
  if (!alive) return;
  health -= amount;
  if (health <= 0) {
    health = 0;
    alive = false;
    endGame();
  }
  updateHUD();
}

function endGame() {
  gameOver = true;
  controls.unlock();
  const overlay = document.getElementById('overlay');
  overlay.innerHTML = `
    <h1>GAME OVER</h1>
    <div class="stat">${kills} kills</div>
    <p>You survived to Wave ${wave}.</p>
    <button id="restart-btn">PLAY AGAIN</button>
  `;
  overlay.classList.remove('hidden');
  document.getElementById('restart-btn').addEventListener('click', (e) => {
    e.stopPropagation();
    resetGame();
  });
}

function resetGame() {
  bots.forEach((b) => scene.remove(b));
  bots.length = 0;
  health = 100;
  ammo = MAG_SIZE;
  reloading = false;
  fireCooldown = 0;
  kills = 0;
  alive = true;
  gameOver = false;
  camera.position.set(0, PLAYER_HEIGHT, 18);
  document.getElementById('overlay').classList.add('hidden');
  startWave(1);
  updateHUD();
  controls.lock();
}

function updateHUD() {
  const fill = document.getElementById('health-fill');
  fill.style.width = health + '%';
  fill.classList.toggle('low', health <= 30);
  document.getElementById('ammo').innerHTML = `${ammo} <small>/ ∞</small>`;
  document.getElementById('kills').textContent = kills;
}

const overlayEl = document.getElementById('overlay');
document.getElementById('start-btn').addEventListener('click', () => {
  overlayEl.classList.add('hidden');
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
    overlayEl.querySelector('p:last-of-type').textContent = 'Paused — click to resume';
    overlayEl.classList.remove('hidden');
  }
});

document.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'KeyR') startReload();
});
document.addEventListener('keyup', (e) => (keys[e.code] = false));
document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && controls.isLocked) shoot();
});
document.addEventListener('contextmenu', (e) => e.preventDefault());

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function collide(pos, radius) {
  for (const c of colliders) {
    const dx = pos.x - c.mesh.position.x;
    const dz = pos.z - c.mesh.position.z;
    const ox = c.half.x + radius - Math.abs(dx);
    const oz = c.half.z + radius - Math.abs(dz);
    if (ox > 0 && oz > 0 && pos.y - PLAYER_HEIGHT < c.half.y * 2) {
      if (ox < oz) pos.x += dx > 0 ? ox : -ox;
      else pos.z += dz > 0 ? oz : -oz;
    }
  }
  const lim = ARENA - radius;
  pos.x = THREE.MathUtils.clamp(pos.x, -lim, lim);
  pos.z = THREE.MathUtils.clamp(pos.z, -lim, lim);
}

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  muzzle.intensity = Math.max(0, muzzle.intensity - dt * 30);
  fireCooldown = Math.max(0, fireCooldown - dt);

  if (controls.isLocked && alive) {
    const sprint = keys['ShiftLeft'] || keys['ShiftRight'];
    const speed = PLAYER_SPEED * (sprint ? SPRINT_MULT : 1);
    dir.set(
      (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0),
      0,
      (keys['KeyS'] ? 1 : 0) - (keys['KeyW'] ? 1 : 0)
    ).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), controls.getObject().rotation.y);

    const pos = controls.getObject().position;
    pos.x += dir.x * speed * dt;
    pos.z += dir.z * speed * dt;

    if (keys['Space'] && canJump) {
      velocityY = JUMP_SPEED;
      canJump = false;
    }
    velocityY -= GRAVITY * dt;
    pos.y += velocityY * dt;

    collide(pos, 0.5);

    if (pos.y <= PLAYER_HEIGHT) {
      pos.y = PLAYER_HEIGHT;
      velocityY = 0;
      canJump = true;
    }
  }

  for (const bot of bots) {
    const bp = bot.position;
    const pp = camera.position;
    const toPlayer = new THREE.Vector3(pp.x - bp.x, 0, pp.z - bp.z);
    const dist = toPlayer.length();
    if (dist > 0.001) {
      toPlayer.normalize();
      if (dist > BOT_ATTACK_RANGE) {
        bp.x += toPlayer.x * BOT_SPEED * dt;
        bp.z += toPlayer.z * BOT_SPEED * dt;
        collide(bp, 0.45);
      }
      bot.rotation.y = Math.atan2(toPlayer.x, toPlayer.z) + Math.PI;
    }
    bot.userData.attackTimer = Math.max(0, bot.userData.attackTimer - dt);
    if (dist <= BOT_ATTACK_RANGE && bot.userData.attackTimer <= 0 && alive) {
      bot.userData.attackTimer = BOT_ATTACK_COOLDOWN;
      damagePlayer(BOT_DAMAGE);
    }
  }

  if (spawnQueue > 0) {
    spawnTimer -= dt;
    if (spawnTimer <= 0 && bots.length < 12) {
      spawnBot();
      spawnQueue--;
      spawnTimer = 1.2;
    }
  } else if (bots.length === 0 && alive && !gameOver) {
    waveTimer += dt;
    if (waveTimer > 2.5) {
      waveTimer = 0;
      startWave(wave + 1);
    }
  }

  renderer.render(scene, camera);
}

startWave(1);
updateHUD();
animate();
