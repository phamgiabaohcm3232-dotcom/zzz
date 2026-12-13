/* VÔ HẠN VỖ TAY - BẢN GỐC V6 */
'use strict';

const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const snd = (n, v) => { if (typeof soundEngine !== 'undefined' && soundEngine[n]) soundEngine[n](v); };
const V3 = (x, z) => new THREE.Vector3(x, 0, z);

let scene, camera, renderer, ambient, flashlight, clk;
let started = false, over = false, T = 0;
let solids = [], interacts = [], bosses = [], notes = [];
const keys = {};

const P = {
  pos: new THREE.Vector3(0, 1.7, 70), yaw: 0, pitch: 0,
  crouch: false, st: 100, baton: 0, frozen: 0
};

const S = { code: false, lab: false, key: false, power: false };

function say(t, s) { $('message').textContent = t; $('message').classList.add('show'); setTimeout(() => $('message').classList.remove('show'), s || 4000); }
function note(t) { if (notes.includes(t)) return; notes.push(t); $('notesList').innerHTML += `<div>• ${t}</div>`; say('Đã ghi vào sổ tay!'); }

function mat(k) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  g.fillStyle = k === 'grass' ? '#152615' : (k === 'brick' ? '#3b2a26' : '#5c5e5c'); g.fillRect(0, 0, 64, 64);
  return new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c) });
}

function box(x, y, z, w, h, d, m) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'string' ? mat(m) : m);
  me.position.set(x, y + h / 2, z); me.matrixAutoUpdate = false; me.updateMatrix(); scene.add(me);
  const a = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y, maxY: y + h, mesh: me };
  solids.push(a); return a;
}

function item(x, z, label, act) {
  const it = { pos: new THREE.Vector3(x, 1.5, z), label, act };
  interacts.push(it);
  const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshBasicMaterial({ color: 0x22ff88 }));
  orb.position.copy(it.pos); scene.add(orb); it.mesh = orb;
}

function human(col, x, z) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.8, 0.3), new THREE.MeshLambertMaterial({ color: col })));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22), new THREE.MeshLambertMaterial({ color: 0xf1c27d }));
  head.position.y = 0.6; g.add(head);
  g.position.set(x, 1.2, z); scene.add(g); return g;
}

function buildWorld() {
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), mat('grass')));
  
  // Phòng học (Khối 10, 11, 12)
  box(-40, 0, 70, 30, 4, 20, 'brick'); // Khối 10
  box(40, 0, 70, 30, 4, 20, 'brick');  // Khối 11
  box(0, 0, 20, 40, 4, 20, 'brick');   // Khối 12

  // Tháp đồng hồ & Nhà kho
  box(80, 0, -20, 10, 15, 10, 'brick');
  box(0, 0, -80, 20, 5, 20, 'concrete');

  // Items
  item(0, 20, 'Mở Máy Tính', () => { if (S.code) say('Đã mở!'); else openComputer(); });
  item(-40, 70, 'Gạt Cầu Dao', () => { S.lab = true; say('Đã mở khóa PTN!'); });
  item(-40, 60, 'Lấy Axit', () => note('Đã lấy Axit! Hãy tới Nhà Kho.'));
  item(0, -80, 'Rót Axit phá khóa', () => { if (!S.key) { S.key = true; say('Đã lấy chìa khóa!'); } });
  item(80, -20, 'Bật Máy Phát', () => { S.power = true; say('Máy phát chạy! Cổng đã mở.'); });

  // Cổng
  box(0, 0, -128, 12, 5, 0.6, 'concrete');
}

function makeBoss(col, x, z) {
  const g = human(col, x, z);
  bosses.push({ g, target: V3(x, z) });
}

function updBoss(b, dt) {
  const dist = b.g.position.distanceTo(P.pos);
  if (dist < 25) b.target.copy(P.pos);
  
  const dx = b.target.x - b.g.position.x, dz = b.target.z - b.g.position.z;
  const d = Math.hypot(dx, dz);
  if (d > 1.2) {
    b.g.position.x += (dx / d) * 6 * dt;
    b.g.position.z += (dz / d) * 6 * dt;
    b.g.rotation.y = Math.atan2(dx, dz);
  }
  if (dist < 1.5) caught();
}

function updPlayer(dt) {
  if (P.frozen > 0) { P.frozen -= dt; return; }
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
  const run = keys.ShiftLeft;
  const sp = P.crouch ? 3 : (run ? 9 : 6);

  if (f || s) {
    const mx = -Math.sin(P.yaw) * f + Math.cos(P.yaw) * s;
    const mz = -Math.cos(P.yaw) * f - Math.sin(P.yaw) * s;
    const l = Math.hypot(mx, mz);
    P.pos.x += (mx / l) * sp * dt;
    P.pos.z += (mz / l) * sp * dt;
  }
  P.pos.y = P.crouch ? 1.0 : 1.7;
}

function nearest() {
  let best = null, bd = 4;
  for (const i of interacts) {
    if (i.dead) continue;
    const d = Math.hypot(i.pos.x - P.pos.x, i.pos.z - P.pos.z);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}

function interact() {
  const it = nearest();
  if (it && it.act) { it.act(); if (it.label.includes('Lấy') || it.label.includes('Rót')) { it.dead = true; it.mesh.visible = false; } }
}

function hud() {
  const it = nearest();
  $('prompt').textContent = it ? `[E] ${it.label}` : '';
  $('stCrouch').classList.toggle('off', !P.crouch);
  $('staminaBar').style.width = P.st + '%';
  $('batonBar').style.width = Math.max(0, (1 - P.baton / 30) * 100) + '%';
  $('batonText').textContent = P.baton > 0 ? `Sạc: ${Math.ceil(P.baton)}s` : 'SẴN SÀNG [Chuột Phải]';
  
  let goal = 'Mở Máy Tính ở Khối 12 (0, 20)';
  if (S.code && !S.lab) goal = 'Gạt Cầu Dao ở Khối 10 (-40, 70)';
  else if (S.lab && !S.key) goal = 'Lấy Axit (-40, 60) → Rót vào Nhà Kho (0, -80)';
  else if (S.key && !S.power) goal = 'Bật Máy Phát ở Tháp Đồng Hồ (80, -20)';
  else if (S.power) goal = 'CHẠY RA CỔNG BẮC (0, -128)';
  $('objective').textContent = goal;
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clk.getDelta(), 0.05); T += dt;
  
  if (!over && !$('cutscene').classList.contains('hidden') === false) {
    updPlayer(dt);
    bosses.forEach(b => updBoss(b, dt));
    P.baton = Math.max(0, P.baton - dt);
    hud();
    
    if (S.power && P.pos.z < -120) {
      over = true; endGame(true);
    }
  }

  camera.position.set(P.pos.x, P.pos.y, P.pos.z);
  camera.rotation.set(P.pitch, P.yaw, 0);
  renderer.render(scene, camera);
}

function init() {
  renderer = new THREE.WebGLRenderer(); renderer.setSize(innerWidth, innerHeight); document.body.appendChild(renderer.domElement);
  scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070b);
  scene.fog = new THREE.Fog(0x05070b, 10, 50);
  
  camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 200);
  camera.rotation.order = 'YXZ'; scene.add(camera);

  ambient = new THREE.HemisphereLight(0xffffff, 0x444444, 0.8); scene.add(ambient);
  flashlight = new THREE.SpotLight(0xffffff, 2, 50, Math.PI / 4, 0.5);
  camera.add(flashlight); camera.add(flashlight.target);

  buildWorld();
  makeBoss(0xff0000, -40, 70);
  makeBoss(0x0000ff, 40, 70);

  addEventListener('keydown', e => {
    keys[e.code] = true;
    if (e.code === 'KeyC') P.crouch = !P.crouch;
    if (e.code === 'KeyE') interact();
    if (e.code === 'Space' && !$('cutscene').classList.contains('hidden')) nextLine();
  });
  addEventListener('keyup', e => keys[e.code] = false);
  addEventListener('mousemove', e => {
    if (document.pointerLockElement) {
      P.yaw -= e.movementX * 0.002; P.pitch = Math.max(-1.5, Math.min(1.5, P.pitch - e.movementY * 0.002));
    }
  });
  renderer.domElement.addEventListener('click', () => {
    if (!$('cutscene').classList.contains('hidden')) nextLine();
    else renderer.domElement.requestPointerLock();
  });
  renderer.domElement.addEventListener('mousedown', e => {
    if (e.button === 2 && P.baton <= 0) { P.baton = 30; snd('playBaton'); bosses.forEach(b => { if (b.g.position.distanceTo(P.pos) < 5) { b.target.set(999,0,999); } }); }
  });
  renderer.domElement.addEventListener('contextmenu', e => e.preventDefault());

  clk = new THREE.Clock(); loop();
}

// Cốt truyện
let dlgQ = [], dlgDone = null;
function dialog(lines, done) { dlgQ = lines.slice(); dlgDone = done; $('cutscene').classList.remove('hidden'); nextLine(); }
function nextLine() {
  if (!dlgQ.length) { $('cutscene').classList.add('hidden'); if (dlgDone) dlgDone(); return; }
  const l = dlgQ.shift(); $('dialogName').textContent = l[0]; $('dialogText').textContent = l[1];
}

function startGame(skip) {
  if (started) return; started = true; $('mainMenu').classList.add('hidden'); $('hud').classList.remove('hidden');
  init();
  if (!skip) {
    dialog([
      ['CẢNH 1', 'Cô Hà ở lại trường dọn phòng. 6 học sinh lẻn vào...'],
      ['CẢNH 3', 'LVL và ĐĐQ xuất hiện! Haki cuộn trào!'],
      ['NHIỆM VỤ', 'Tìm mật mã mở máy tính, lấy chìa khóa và khởi động xe tăng để thoát!']
    ]);
  }
  renderer.domElement.requestPointerLock();
}

function openComputer() { $('computerModal').classList.remove('hidden'); document.exitPointerLock(); }
function submitComputerPassword() {
  if ($('computerInput').value === '3740') { S.code = true; $('computerModal').classList.add('hidden'); say('Đã mở khóa!'); renderer.domElement.requestPointerLock(); }
  else $('computerError').textContent = 'Sai mật mã!';
}
function closeComputerModal() { $('computerModal').classList.add('hidden'); renderer.domElement.requestPointerLock(); }

function caught() { if (over) return; over = true; endGame(false); }
function endGame(win) {
  $('hud').classList.add('hidden'); $('endScreen').classList.remove('hidden');
  $('endTitle').textContent = win ? 'CHIẾN THẮNG!' : 'BỊ BẮT!';
  $('endText').textContent = win ? 'Bạn đã thoát khỏi trường an toàn.' : 'Bạn đã bị Thầy Hiệu Trưởng tóm gọn.';
}

function startDirectlyAtScene5() { startGame(true); }
function retryGame() { location.reload(); }
selectDifficulty = () => {};