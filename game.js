'use strict';
const $ = id => document.getElementById(id);
if (!window.Matter) { document.body.textContent = 'Could not load Matter.js. Check your connection and reload.'; throw new Error('Matter.js missing'); }
const {Engine, Bodies, Body, Composite, Constraint, Query, Sleeping} = Matter;
const W = 1200, H = 700, rand = (a, b) => a + Math.random() * (b - a);

/* ---------- Settings ---------- */
const DEFAULTS = {master: .7, fx: .8, mute: false, quality: 250, shake: true, favs: [], recent: []};
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
};
let cfg = {...DEFAULTS, ...store.get('bm-cfg')};
const save = () => store.set('bm-cfg', cfg);

/* ---------- Audio: every sound is synthesised ---------- */
let ac, noiseBuf;
// [wave, start Hz, end Hz, seconds, noise amount]
const SOUNDS = {
  punch: ['sine', 160, 50, .15, .3], hammer: ['square', 90, 30, .3, .6], whoosh: ['sine', 700, 200, .18, .5],
  shoot: ['triangle', 500, 120, .12, .2], laser: ['sawtooth', 1400, 200, .2, 0], boom: ['sine', 110, 25, .7, 1],
  zap: ['square', 900, 80, .25, .5], bounce: ['sine', 180, 520, .18, 0], ouch: ['triangle', 600, 320, .22, 0],
  reset: ['triangle', 300, 900, .3, 0], magic: ['sine', 400, 1200, .4, 0]
};
function sound(name) {
  if (cfg.mute) return;
  try {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      noiseBuf.getChannelData(0).forEach((_, i, d) => d[i] = rand(-1, 1));
    }
    ac.resume();
    const [type, from, to, dur, noise] = SOUNDS[name], t = ac.currentTime, g = ac.createGain(), o = ac.createOscillator();
    g.gain.setValueAtTime(cfg.master * cfg.fx * .4, t);
    g.gain.exponentialRampToValueAtTime(.001, t + dur);
    g.connect(ac.destination);
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(g); o.start(t); o.stop(t + dur);
    if (noise) {
      const n = ac.createBufferSource(), ng = ac.createGain();
      n.buffer = noiseBuf; ng.gain.value = noise; n.connect(ng).connect(g); n.start(t); n.stop(t + dur);
    }
  } catch { /* audio is optional */ }
}

/* ---------- Weapons: [category, icon, name, type, options] ----------
   p power, r radius, n count, v speed, g gravity(0/1), e hit effect, c colour, s sound, f fuse seconds */
const WEAPONS = [];
const add = (cat, type, list) => list.forEach(([icon, name, o = {}]) => WEAPONS.push({cat, type, icon, name, cd: .3, p: 16, r: 70, c: '#ffd23f', ...o}));
add('Melee', 'melee', [
  ['🔨','Hammer',{s:'hammer',p:22,dir:[0,1]}], ['⚒️','Giant hammer',{s:'hammer',p:35,r:130,size:110,dir:[0,1],cd:.8}],
  ['🏏','Wooden bat',{p:24,dir:[1,-.4],c:'#d9a066'}], ['⚾','Cartoon baseball bat',{p:30,dir:[1,-.8],cd:.5}],
  ['🗡️','Sword',{s:'whoosh',anim:'slash',dir:[1,0],c:'#cdf'}], ['⚔️','Giant fantasy sword',{s:'whoosh',anim:'slash',p:30,r:140,size:120,dir:[1,-.3],cd:.7}],
  ['⚔️','Dual swords',{s:'whoosh',anim:'slash',hits:2,dir:[1,0],c:'#8ff'}], ['🔪','Knife',{s:'whoosh',anim:'stab',p:10,r:40,cd:.15}],
  ['🪓','Axe',{s:'hammer',p:24,dir:[.5,1]}], ['🪓','Giant cartoon axe',{s:'hammer',p:34,r:120,size:115,dir:[.5,1],cd:.8}],
  ['🥊','Boxing gloves',{anim:'stab',hits:2,p:14,cd:.2,c:'#f55'}], ['👊','Giant fist',{anim:'stab',p:34,r:130,size:120,dir:[1,-.2],cd:.8}],
  ['✋','Slap',{p:18,dir:[-1,-.2]}], ['🦵','Kick',{p:26,dir:[1,-1]}], ['🤜','Spring-loaded punch',{anim:'stab',s:'bounce',p:36,dir:[1,-.3],cd:.6}],
  ['⛓️','Cartoon mace',{s:'hammer',anim:'spin',p:26,r:90}], ['🏑','Spiked fantasy club',{s:'hammer',p:28,dir:[-1,-.6],c:'#b7f'}],
  ['✨','Energy blade',{s:'laser',anim:'slash',p:25,r:100,c:'#4ff',slow:1}]
]);
add('Ranged', 'shot', [
  ['🔪','Throwing knives',{n:3,v:24,shape:'icon'}], ['🪃','Boomerang',{shape:'icon',v:22,e:'return'}],
  ['🪨','Slingshot',{c:'#a98',v:22}], ['🏹','Cartoon bow',{v:30,shape:'icon',proj:'➶'}], ['🎨','Paintball blaster',{e:'paint',v:26}],
  ['🔫','Toy pistol',{v:30,size:7,cd:.15}], ['🔦','Cartoon laser gun',{s:'laser',v:40,g:0,c:'#f36',cd:.12,size:7}],
  ['🟣','Plasma blaster',{s:'laser',v:22,g:0,size:18,p:24,c:'#c6f'}], ['❄️','Snowball launcher',{c:'#fff',size:16}],
  ['💦','Water gun',{n:5,p:4,size:6,c:'#5cf',cd:.08}], ['🎯','Dart launcher',{v:34,size:6,p:9,c:'#f80'}],
  ['🫧','Bubble gun',{e:'bubble',g:0,v:8,size:22,c:'#bef'}], ['🔴','Rubber ball cannon',{size:24,p:22,e:'ball',c:'#f44',cd:.6}],
  ['🎉','Confetti launcher',{n:12,p:3,size:5,e:'paint',c:'rainbow',cd:.5}], ['💣','Cartoon cannon',{size:28,p:36,c:'#334',s:'boom',cd:1}],
  ['🔮','Energy orb launcher',{g:0,v:14,size:22,e:'blast',c:'#6ff',s:'magic',cd:.7}]
]);
add('Boom', 'bomb', [
  ['💣','Cartoon bomb',{f:2}], ['⏲️','Timed fantasy bomb',{f:4,p:30,r:280}], ['🍯','Sticky cartoon bomb',{f:2.5,stick:1}],
  ['🏐','Bouncing bomb',{f:3,bouncy:1}], ['🚀','Mini rocket',{rocket:14,p:20,r:150}], ['🛩️','Cartoon missile',{rocket:20}],
  ['🛰️','Homing fantasy missile',{rocket:13,homing:1}], ['🚀','Giant cartoon rocket',{rocket:12,p:42,r:380,size:30,cd:1.5}],
  ['🎆','Cluster fantasy explosive',{f:1.5,cluster:5}], ['🔥','Fireball launcher',{rocket:16,c:'#f70'}],
  ['⚡','Energy bomb',{f:1.5,c:'#4ff',p:30}], ['💥','Shockwave grenade',{f:1,r:420,p:22,c:'#fff'}],
  ['🧊','Freeze bomb',{f:1.5,freeze:1,c:'#adf'}], ['🎊','Confetti bomb',{f:1.5,p:14,c:'rainbow'}], ['🧨','TNT cartoon block',{f:3,p:38,r:300,size:28}]
]);
const special = 'Lightning gun|⚡,Electric shock blaster|🔌,Freeze ray|🥶,Gravity gun|🧲,Black-hole device|🕳️,Telekinesis|🧠,Force field launcher|🛡️,Portal gun|🌀,Time-freeze device|⏹️,Time-slowing device|🐌,Disintegration ray|🫥,Shrink ray|🔽,Growth ray|🔼,Magnet gun|🧲,Tornado launcher|🌪️,Gravity inverter|🙃,Laser beam|🔆,Energy chain|🔗,Space vortex|🌌';
add('Sci-fi', 'special', special.split(',').map(x => { const [n, i] = x.split('|'); return [i, n, {cd: .6}]; }));
const env = 'Big object drop|🪨,Trampoline|🤸,Spring platform|🔩,Bouncing balls|🏀,Wind machine|💨,Gravity well|🪐,Low gravity|🎈,Slippery floor|🧼,Magnetic field|🧲,Giant fan|🪭,Earthquake|🌋';
add('World', 'env', env.split(',').map(x => { const [n, i] = x.split('|'); return [i, n, {cd: .8}]; }));

/* ---------- World and character ---------- */
const engine = Engine.create(), world = engine.world;
const wall = (x, y, w, h) => Bodies.rectangle(x, y, w, h, {isStatic: true, friction: .6, restitution: .3});
const floor = wall(W/2, H+70, W+600, 200);
Composite.add(world, [floor, wall(-100, H/2-600, 200, H+1800), wall(W+100, H/2-600, 200, H+1800), wall(W/2, -700, W+600, 200)]);
let parts = [], joints = [], props = [], shots = [], bombs = [], fields = [], particles = [], timers = [], swings = [], beams = [];
let selected = null, paused = false, shake = 0, time = 0, slowT = 0, slow = 1, invertT = 0, lowT = 0, slipT = 0, quakeT = 0;
let hidden = false, scale = 1, portal = null, grab = null, stuck = 0, face = null, lastTool = null;
const cooldown = new Map();
const after = (sec, fn) => timers.push({t: sec, fn});

function makeBuddy() {
  Composite.remove(world, [...parts, ...joints]);
  const group = Body.nextGroup(true), x = W/2, y = 300;
  const part = (dx, dy, w, h, color) => {
    const o = {collisionFilter: {group, category: 2}, restitution: .45, friction: .4, frictionAir: .012, label: color};
    return w ? Bodies.rectangle(x+dx, y+dy, w, h, {...o, chamfer: {radius: Math.min(w, h)/2.2}}) : Bodies.circle(x+dx, y+dy, h, o);
  };
  const head = part(0,-85,0,38,'#ffcf9e'), torso = part(0,0,58,92,'#4ee6c1');
  parts = [head, torso]; joints = [];
  const join = (a, b, ax, ay, bx, by) => joints.push(Constraint.create({bodyA: a, pointA: {x: ax, y: ay}, bodyB: b, pointB: {x: bx, y: by}, stiffness: .8, damping: .1, length: 2}));
  join(head, torso, 0, 34, 0, -48);
  for (const s of [-1, 1]) {
    const ua = part(s*40,-20,20,48,'#4ec3e6'), la = part(s*40,28,18,48,'#ffcf9e');
    const ul = part(s*17,70,24,52,'#ff5d8f'), ll = part(s*17,122,22,52,'#ffd23f');
    parts.push(ua, la, ul, ll);
    join(torso, ua, s*32, -36, 0, -22); join(ua, la, 0, 23, 0, -23);
    join(torso, ul, s*17, 44, 0, -24); join(ul, ll, 0, 25, 0, -25);
  }
  Composite.add(world, [...parts, ...joints]);
  scale = 1; hidden = false;
}
function resize(f) { // shrink and growth rays
  if (scale*f < .5 || scale*f > 1.8) return;
  scale *= f;
  const c = parts[1].position;
  parts.forEach(b => { Body.scale(b, f, f); Body.setPosition(b, {x: c.x + (b.position.x-c.x)*f, y: c.y + (b.position.y-c.y)*f}); });
  joints.forEach(j => { for (const p of [j.pointA, j.pointB]) { p.x *= f; p.y *= f; } });
}
function reset() {
  Composite.remove(world, [...props, ...shots.map(s => s.body), ...fields.flatMap(f => f.body || f.link || [])]);
  props = []; shots = []; bombs = []; fields = []; particles = []; timers = []; swings = []; beams = [];
  slowT = invertT = lowT = slipT = quakeT = shake = 0; portal = grab = lastTool = null;
  makeBuddy(); sound('reset');
}

/* ---------- Effects and forces ---------- */
function burst(x, y, color, n = 14, kind = 'star', speed = 7) {
  for (let i = 0; i < n && particles.length < cfg.quality; i++)
    particles.push({x, y, kind, vx: rand(-speed, speed), vy: rand(-speed, speed), life: rand(.4, 1), size: rand(4, kind === 'smoke' ? 22 : 9),
      c: color === 'rainbow' ? `hsl(${rand(0,360)},90%,60%)` : color});
}
const say = (x, y, text) => particles.push({x, y, kind: 'text', text, vx: 0, vy: -1.5, life: 1, c: '#fff'});
const setV = (b, vx, vy) => Body.setVelocity(b, {x: Math.max(-40, Math.min(40, vx)), y: Math.max(-40, Math.min(40, vy))});
const movers = () => [...parts, ...props].filter(b => !b.isStatic);
const near = (p, b, r) => Math.hypot(b.position.x-p.x, b.position.y-p.y) < r + (b.circleRadius || 30);
function push(p, r, power, dir) {
  let hit = false;
  for (const b of movers()) if (near(p, b, r)) {
    let dx = b.position.x-p.x, dy = b.position.y-p.y-10; const d = Math.hypot(dx, dy) || 1;
    if (dir) [dx, dy] = dir; else { dx /= d; dy /= d; }
    setV(b, b.velocity.x + dx*power*.7, b.velocity.y + dy*power*.7);
    Body.setAngularVelocity(b, rand(-.3, .3));
    hit ||= parts.includes(b);
  }
  if (hit && Math.random() < .5) { say(p.x, p.y-40, ['Oof!','Wheee!','Boing!','Hey!','Yikes!'][rand(0,5)|0]); after(.08, () => sound('ouch')); }
  return hit;
}
function freeze(sec) {
  const frozen = parts.filter(b => !b.isStatic);
  frozen.forEach(b => Body.setStatic(b, true));
  burst(parts[1].position.x, parts[1].position.y, '#cef', 30);
  after(sec, () => frozen.forEach(b => Body.setStatic(b, false)));
}
function explode(p, w) {
  const r = w.r > 70 ? w.r : 220, power = w.p > 16 ? w.p : 25;
  if (w.freeze && parts.some(b => near(p, b, r))) freeze(2.5);
  else push(p, r, power);
  burst(p.x, p.y, w.c, 45, 'star', 13); burst(p.x, p.y, '#776a99', 14, 'smoke', 3); burst(p.x, p.y, '#c96', 10, 'debris', 10);
  particles.push({x: p.x, y: p.y, kind: 'ring', size: r, life: .4, vx: 0, vy: 0, c: '#fff'});
  shake = power*.8; if (power > 30) { slowT = .7; slow = .35; }
  sound('boom');
}

/* ---------- Using weapons ---------- */
function spawnProp(body, life = 12) {
  props.push(body); Composite.add(world, body);
  after(life, () => { Composite.remove(world, body); props = props.filter(b => b !== body); });
  while (props.length > 25) Composite.remove(world, props.shift());
}
function fire(w, to) {
  const from = {x: to.x > 250 ? 50 : W-50, y: Math.max(80, Math.min(H-120, to.y))};
  const a = Math.atan2(to.y-from.y, to.x-from.x), n = w.n || 1, v = w.v || 24, d = Math.hypot(to.x-from.x, to.y-from.y);
  for (let i = 0; i < n; i++) {
    const spread = a + (i-(n-1)/2)*.04;
    const lift = w.g === 0 ? 0 : d/v*.14; // aim upward to offset the arc
    const body = Bodies.circle(from.x, from.y + rand(-4, 4), w.size || 12, {restitution: w.e === 'ball' ? .95 : .3, frictionAir: 0, collisionFilter: {mask: 1}});
    setV(body, Math.cos(spread)*v, Math.sin(spread)*v - lift);
    Composite.add(world, body);
    shots.push({body, w, life: 3, prev: {...body.position}, vel: {...body.velocity}, age: 0});
  }
  while (shots.length > 60) Composite.remove(world, shots.shift().body);
  burst(from.x, from.y, w.c, 6);
  sound(w.s || 'shoot');
}
function addBomb(p, w, vx = 0, vy = 0) { bombs.push({x: p.x, y: p.y, vx, vy, w, t: w.f || 5, stuck: null}); }
function field(kind, p, t, extra = {}) {
  const f = {kind, x: p.x, y: p.y, t, ...extra};
  fields.push(f);
  if (['wind','well','magnet','fan','trampoline','spring'].includes(kind)) lastTool = f;
  if (fields.length > 8) removeField(fields[0]);
  return f;
}
function removeField(f) { Composite.remove(world, f.body || f.link || []); fields = fields.filter(x => x !== f); }

const SPECIAL = {
  'Lightning gun': p => { beams.push({a: {x: p.x, y: 0}, b: p, t: .25, c: '#ff8', jag: 25}); push(p, 90, 24, [0, 1]); burst(p.x, p.y, '#ff8', 25); shake = 10; sound('zap'); },
  'Electric shock blaster': p => { for (let i = 0; i < 8; i++) after(i*.12, () => { push(p, 140, 9, [rand(-1,1), rand(-1,.5)]); beams.push({a: p, b: {...parts[rand(0,parts.length)|0].position}, t: .1, c: '#8ef', jag: 20}); sound('zap'); }); },
  'Freeze ray': p => { beam(p, '#aef'); if (parts.some(b => near(p, b, 50))) freeze(3); },
  'Gravity gun': p => { grab = {p, r: 260, force: true}; },
  'Telekinesis': p => { grab = {p, r: 100, force: true, soft: true}; },
  'Black-hole device': p => field('hole', p, 4, {pull: 1.6, r: 600, c: '#000'}),
  'Force field launcher': p => field('shield', p, 4, {pull: -2, r: 170, c: '#4ee6c1'}),
  'Portal gun': p => { if (!portal) { portal = {...p}; say(p.x, p.y, 'Now place the exit'); } else { field('portal', portal, 10, {out: {...p}, wait: 0}); portal = null; } },
  'Time-freeze device': () => { slowT = 3; slow = .03; },
  'Time-slowing device': () => { slowT = 6; slow = .3; },
  'Disintegration ray': p => { beam(p, '#f6f'); if (hidden || !parts.some(b => near(p, b, 50))) return; parts.forEach(b => burst(b.position.x, b.position.y, 'rainbow', 16)); hidden = true; after(1.8, () => { makeBuddy(); sound('reset'); }); },
  'Shrink ray': p => { beam(p, '#6f9'); resize(.75); },
  'Growth ray': p => { beam(p, '#fa6'); resize(1.3); },
  'Magnet gun': p => field('magnet', p, 3, {pull: 1.3, r: 500, c: '#f55'}),
  'Tornado launcher': p => field('tornado', p, 5, {c: '#ccd'}),
  'Gravity inverter': () => { invertT = 3; },
  'Laser beam': p => { beam(p, '#f33'); push(p, 45, 22, [1, -.5]); burst(p.x, p.y, '#f66'); },
  'Energy chain': p => { const b = parts[1], link = Constraint.create({pointA: {...p}, bodyB: b, stiffness: .02, damping: .05, length: 40}); Composite.add(world, link); field('chain', p, 5, {link, c: '#6ff'}); },
  'Space vortex': p => field('vortex', p, 5, {pull: .9, spin: 1.6, r: 450, c: '#a6f'})
};
function beam(p, c) { beams.push({a: {x: 40, y: H-100}, b: p, t: .25, c, jag: 0}); }
const ENV = {
  'Big object drop': p => spawnProp(Bodies.rectangle(p.x, -80, 130, 130, {density: .004, chamfer: {radius: 14}, label: '#8a7fb0'})),
  'Trampoline': p => field('trampoline', p, 20, {c: '#4ee6c1'}),
  'Spring platform': p => field('spring', p, 20, {c: '#ffd23f'}),
  'Bouncing balls': p => { for (let i = 0; i < 8; i++) spawnProp(Bodies.circle(p.x+rand(-60,60), p.y+rand(-60,60), rand(12,24), {restitution: .95, label: `hsl(${i*45},90%,60%)`})); },
  'Wind machine': p => field('wind', p, 8, {c: '#def'}),
  'Gravity well': p => field('well', p, 8, {pull: .8, r: 420, c: '#63f'}),
  'Low gravity': () => { lowT = 8; },
  'Slippery floor': () => { slipT = 10; },
  'Magnetic field': p => field('magnet', p, 8, {pull: .7, r: 380, c: '#f55'}),
  'Giant fan': p => field('fan', p, 8, {c: '#bef'}),
  'Earthquake': () => { quakeT = 4; sound('boom'); }
};

function use(w, p) {
  if ((cooldown.get(w) || 0) > time) return;
  cooldown.set(w, time + w.cd);
  cfg.recent = [w.name, ...cfg.recent.filter(n => n !== w.name)].slice(0, 9); save();
  if (w.type === 'melee') {
    for (let i = 0; i < (w.hits || 1); i++) after(i*.14, () => {
      const q = {x: p.x+i*14, y: p.y}; swings.push({p: q, w, t: .24}); sound(w.s || 'punch');
      after(.1, () => { if (push(q, w.r, w.p, w.dir)) { burst(q.x, q.y, w.c); shake = w.p/3; if (w.slow) { slowT = .6; slow = .3; } } });
    });
  } else if (w.type === 'shot') fire(w, p);
  else if (w.type === 'bomb') {
    if (w.rocket) { const x = p.x > W/2 ? 40 : W-40, a = Math.atan2(p.y-100, p.x-x); addBomb({x, y: 100}, w, Math.cos(a)*w.rocket, Math.sin(a)*w.rocket); }
    else addBomb(p, w);
    sound('shoot');
  } else { sound(w.type === 'env' ? 'bounce' : 'magic'); (w.type === 'env' ? ENV : SPECIAL)[w.name](p); }
}

/* ---------- Simulation step (60 per second) ---------- */
function step(dt) {
  time += dt;
  timers.slice().forEach(t => { if ((t.t -= dt) <= 0) { timers.splice(timers.indexOf(t), 1); t.fn(); } });
  slowT -= dt; invertT -= dt; lowT -= dt; slipT -= dt; quakeT -= dt;
  const ts = slowT > 0 ? slow : 1;
  engine.timing.timeScale = ts;
  engine.gravity.y = invertT > 0 ? -.8 : lowT > 0 ? .2 : 1;
  floor.friction = slipT > 0 ? 0 : .6;
  parts.forEach(b => b.friction = slipT > 0 ? 0 : .4);
  if (quakeT > 0) { shake = 9; if (Math.random() < .15) movers().forEach(b => setV(b, b.velocity.x+rand(-7,7), b.velocity.y-rand(0,7))); }
  if (grab) for (const b of grab.bodies || movers()) if (grab.bodies || near(grab.p, b, grab.r)) {
    const k = grab.force ? (grab.soft ? .05 : .025) : .25;
    setV(b, b.velocity.x*.8 + (grab.p.x-b.position.x)*k, b.velocity.y*.8 + (grab.p.y-b.position.y)*k);
  }
  for (const f of fields.slice()) {
    if ((f.t -= dt*ts) <= 0) { removeField(f); continue; }
    for (const b of movers()) {
      const dx = f.x-b.position.x, dy = f.y-b.position.y, d = Math.hypot(dx, dy) || 1, v = b.velocity;
      if (f.pull && d < f.r) setV(b, v.x + (dx/d*f.pull - dy/d*(f.spin||0))*ts, v.y + (dy/d*f.pull + dx/d*(f.spin||0))*ts);
      if (f.kind === 'wind' && dx < 0 && Math.abs(dy) < 120) setV(b, v.x+.7*ts, v.y-.15*ts);
      if (f.kind === 'fan' && dy > 0 && Math.abs(dx) < 110) setV(b, v.x, v.y-.8*ts);
      if (f.kind === 'tornado' && Math.abs(dx) < 160) setV(b, v.x*.94 + (dx*.05 + Math.sin(time*9)*3)*ts, v.y-.6*ts);
      if ((f.kind === 'trampoline' || f.kind === 'spring') && Math.abs(dx) < 90 && Math.abs(dy) < 30 && v.y >= 0) {
        setV(b, v.x, f.kind === 'spring' ? -30 : -19); sound('bounce');
      }
      if (f.kind === 'portal' && f.wait < time && d < 45) {
        f.wait = time+1; const ox = f.out.x-b.position.x, oy = f.out.y-b.position.y;
        (parts.includes(b) ? parts : [b]).forEach(q => Body.translate(q, {x: ox, y: oy}));
        sound('magic');
      }
    }
    if (f.kind === 'tornado') burst(f.x+rand(-60,60), f.y+rand(-150,100), f.c, 1, 'smoke', 4);
  }
  for (const s of shots) {
    const b = s.body, w = s.w;
    s.life -= dt*ts; s.age += dt*ts;
    if (w.g === 0) setV(b, s.vel.x, s.vel.y);
    if (w.e === 'return' && s.age > .5) { const d = s.vel.x > 0 ? -1 : 1; setV(b, b.velocity.x + d*1.3*ts, b.velocity.y - .2*ts); }
    if (!s.hit && !hidden && Query.ray(parts, s.prev, b.position, (w.size || 12)*2).length) {
      s.hit = true; const p = b.position;
      if (w.e === 'blast') explode(p, w);
      else { push(p, (w.size || 12)+15, w.p, [Math.sign(b.velocity.x) || 1, -.3]); burst(p.x, p.y, w.c, 10); shake = w.p/5; }
      if (w.e === 'bubble') parts.forEach(q => setV(q, q.velocity.x, -7));
      if (w.e !== 'return' && w.e !== 'ball') s.life = 0;
    }
    s.prev = {...b.position};
    if (s.life <= 0) Composite.remove(world, b);
  }
  shots = shots.filter(s => s.life > 0);
  for (const b of bombs.slice()) {
    const w = b.w; b.t -= dt*ts;
    if (b.stuck) { b.x = b.stuck.position.x; b.y = b.stuck.position.y; }
    else {
      if (w.homing) { const t = parts[1].position, d = Math.hypot(t.x-b.x, t.y-b.y) || 1; b.vx = b.vx*.93 + (t.x-b.x)/d*1.2; b.vy = b.vy*.93 + (t.y-b.y)/d*1.2; }
      else if (!w.rocket) b.vy += .5*engine.gravity.y*ts;
      b.x += b.vx*ts; b.y += b.vy*ts;
      if (b.y > H-48) { b.y = H-48; b.vy *= w.bouncy ? -.95 : -.2; b.vx *= .9; if (w.bouncy) { b.vx = b.vx || rand(-5,5); sound('bounce'); } }
      if (w.stick && !hidden) b.stuck = parts.find(q => near(b, q, 10)) || null;
    }
    if (w.rocket) burst(b.x, b.y, '#fa4', 2, 'smoke', 1);
    const impact = w.rocket && (b.y >= H-50 || b.x < 0 || b.x > W || parts.some(q => near(b, q, 5)));
    if (b.t <= 0 || impact) {
      bombs.splice(bombs.indexOf(b), 1); explode(b, w);
      for (let i = 0; i < (w.cluster || 0); i++) addBomb(b, {...w, cluster: 0, f: rand(.5,1), p: 17, r: 120}, rand(-9,9), rand(-13,-5));
    }
  }
  Engine.update(engine, 1000/60);
  parts.concat(props).forEach(b => { if (Math.hypot(b.velocity.x, b.velocity.y) > 40) setV(b, b.velocity.x*.8, b.velocity.y*.8); });
  // Safeguard: rebuild the buddy if it escapes or its joints are pulled apart for too long
  const lost = parts.some(b => !(b.position.x > -30 && b.position.x < W+30 && b.position.y > -620 && b.position.y < H+10));
  const torn = joints.some(j => Math.hypot(j.bodyA.position.x+j.pointA.x-j.bodyB.position.x-j.pointB.x, j.bodyA.position.y+j.pointA.y-j.bodyB.position.y-j.pointB.y) > 250);
  stuck = torn ? stuck+dt : 0;
  if (lost || stuck > 2) { grab = null; makeBuddy(); stuck = 0; }
  for (const q of particles) { q.x += q.vx*ts; q.y += q.vy*ts; if (q.kind === 'debris') q.vy += .4*ts; q.life -= dt*ts; }
  particles = particles.filter(q => q.life > 0);
  swings.forEach(s => s.t -= dt); swings = swings.filter(s => s.t > 0);
  beams.forEach(s => s.t -= dt); beams = beams.filter(s => s.t > 0);
  shake *= .88;
}

/* ---------- Rendering ---------- */
const cv = $('game'), ctx = cv.getContext('2d');
let view = {k: 1, x: 0, y: 0}, zoom = 1;
function circle(x, y, r, color, stroke) {
  ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, 7);
  if (stroke) { ctx.strokeStyle = color; ctx.lineWidth = stroke; ctx.stroke(); } else { ctx.fillStyle = color; ctx.fill(); }
}
function emoji(icon, x, y, size, rot = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.font = size+'px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff'; ctx.fillText(icon, 0, 0); ctx.restore();
}
function drawBody(b, color) {
  ctx.beginPath(); b.vertices.forEach(v => ctx.lineTo(v.x, v.y)); ctx.closePath();
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#1b0f3f'; ctx.stroke();
}
function drawHead(b) {
  const r = b.circleRadius, ouch = Math.hypot(b.velocity.x, b.velocity.y) > 8;
  ctx.save(); ctx.translate(b.position.x, b.position.y); ctx.rotate(b.angle);
  circle(0, 0, r, '#ffcf9e');
  if (face) { ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.clip(); ctx.drawImage(face, -r, -r, r*2, r*2); }
  else {
    for (const s of [-1, 1]) { circle(s*r*.35, -r*.15, r*(ouch ? .24 : .17), '#fff'); circle(s*r*.35, -r*.15, r*.09, '#1b0f3f'); }
    if (ouch) circle(0, r*.4, r*.22, '#7a2448');
    else { ctx.beginPath(); ctx.arc(0, r*.2, r*.4, .3, 2.85); ctx.lineWidth = 3; ctx.strokeStyle = '#7a2448'; ctx.stroke(); }
  }
  circle(0, 0, r, '#1b0f3f', 3); ctx.restore();
}
function draw() {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w*d) || cv.height !== Math.round(h*d)) { cv.width = Math.round(w*d); cv.height = Math.round(h*d); }
  const k = Math.min(w/W, h/H)*zoom;
  view = {k, x: (w-W*k)/2, y: (h-H*k)*.7};
  ctx.setTransform(d, 0, 0, d, 0, 0);
  const sky = ctx.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#2b176b'); sky.addColorStop(1, '#8a3f9e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
  const s = cfg.shake && !paused ? shake : 0;
  ctx.translate(view.x + rand(-s, s), view.y + rand(-s, s)); ctx.scale(k, k);
  ctx.strokeStyle = '#ffffff14'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, W, H);
  ctx.fillStyle = slipT > 0 ? '#9ef' : '#ff5d8f'; ctx.fillRect(0, H-30, W, 12);
  ctx.fillStyle = '#21134d'; ctx.fillRect(0, H-18, W, 400);
  for (const f of fields) {
    if (f.kind === 'trampoline' || f.kind === 'spring') { ctx.fillStyle = f.c; ctx.fillRect(f.x-90, f.y, 180, 14); emoji(f.kind === 'spring' ? '🔩' : '🤸', f.x, f.y+28, 26); }
    else if (f.kind === 'portal') { circle(f.x, f.y, 42, '#4cf', 9); circle(f.out.x, f.out.y, 42, '#fa4', 9); }
    else if (f.kind === 'chain') { ctx.strokeStyle = f.c; ctx.lineWidth = 7; ctx.setLineDash([12, 8]); ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(parts[1].position.x, parts[1].position.y); ctx.stroke(); ctx.setLineDash([]); }
    else if (f.kind === 'fan' || f.kind === 'wind') { emoji(f.kind === 'fan' ? '🪭' : '💨', f.x, f.y, 70, f.kind === 'fan' ? Math.sin(time*30)*.3 : 0); }
    else for (let i = 0; i < 3; i++) circle(f.x, f.y, 20 + (i*30 - time*(f.pull < 0 ? -60 : 60) % 30 + 30), f.c, 4);
  }
  if (portal) circle(portal.x, portal.y, 42, '#4cf', 9);
  props.forEach(b => drawBody(b, b.label));
  if (!hidden) { parts.slice(1).forEach(b => drawBody(b, b.isStatic ? '#bfe8ff' : b.label)); drawHead(parts[0]); }
  for (const s of shots) {
    const p = s.body.position, v = s.body.velocity, c = s.w.c === 'rainbow' ? `hsl(${s.body.id*67%360},90%,60%)` : s.w.c;
    ctx.strokeStyle = c; ctx.globalAlpha = .4; ctx.lineWidth = s.body.circleRadius; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x-v.x*3, p.y-v.y*3); ctx.stroke(); ctx.globalAlpha = 1;
    if (s.w.shape === 'icon') emoji(s.w.proj || s.w.icon, p.x, p.y, 36, s.w.proj ? Math.atan2(v.y, v.x)+Math.PI/4 : time*20);
    else circle(p.x, p.y, s.body.circleRadius, c);
  }
  for (const b of bombs) {
    emoji(b.w.icon, b.x, b.y, (b.w.size || 20)*2, b.w.rocket ? Math.atan2(b.vy, b.vx)+Math.PI/4 : Math.sin(b.t*20)*.15);
    if (!b.w.rocket) emoji(Math.ceil(b.t)+'', b.x, b.y-36, 22);
  }
  for (const s of swings) {
    const q = 1 - s.t/.24, a = s.w.anim, size = s.w.size || 64;
    const off = a === 'stab' ? (1-Math.min(1, q*2))*-160 : 0;
    const rot = a === 'stab' ? 0 : a === 'spin' ? q*7 : a === 'slash' ? -2+q*4 : -1.4+q*2.2;
    emoji(s.w.icon, s.p.x+off, s.p.y - (a ? 0 : (1-q)*60), size, rot);
    if (a === 'slash') { ctx.strokeStyle = s.w.c; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(s.p.x, s.p.y, s.w.r*.8, -2.5, -2.5+q*4); ctx.stroke(); }
  }
  for (const s of beams) {
    ctx.strokeStyle = s.c; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(s.a.x, s.a.y);
    for (let i = 1; i < 8; i++) ctx.lineTo(s.a.x+(s.b.x-s.a.x)*i/8+rand(-s.jag, s.jag), s.a.y+(s.b.y-s.a.y)*i/8+rand(-s.jag, s.jag));
    ctx.lineTo(s.b.x, s.b.y); ctx.stroke();
  }
  for (const q of particles) {
    ctx.globalAlpha = Math.max(0, Math.min(1, q.life*1.5));
    if (q.kind === 'text') emoji(q.text, q.x, q.y, 28);
    else if (q.kind === 'ring') circle(q.x, q.y, q.size*(1-q.life/.4), q.c, 10);
    else if (q.kind === 'star') emoji('★', q.x, q.y, q.size*2.5, q.life*6);
    else if (q.kind === 'debris') { ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, q.size, q.size); }
    else circle(q.x, q.y, q.size, q.c);
    ctx.globalAlpha = 1;
  }
  const left = selected ? (cooldown.get(selected) || 0) - time : 0;
  if (left > 0) { ctx.fillStyle = '#ffd23f'; ctx.fillRect(20, 20, 160*left/selected.cd, 10); }
  if (paused) emoji('Paused', W/2, H/3, 70);
}
let last = performance.now(), acc = 0;
function loop(now) {
  acc += Math.min(.1, (now-last)/1000); last = now;
  while (acc >= 1/60) { if (!paused) step(1/60); acc -= 1/60; }
  draw(); requestAnimationFrame(loop);
}

/* ---------- Input ---------- */
const point = e => { const r = cv.getBoundingClientRect(); return {x: (e.clientX-r.left-view.x)/view.k, y: (e.clientY-r.top-view.y)/view.k}; };
cv.addEventListener('pointerdown', e => {
  if (e.button || paused) return;
  cv.setPointerCapture(e.pointerId);
  $('inv').classList.remove('open');
  const p = point(e);
  if (selected) return use(selected, p);
  const hit = Query.point(movers(), p)[0];
  if (hit) grab = {p, bodies: [hit]};
});
cv.addEventListener('pointermove', e => { if (grab) grab.p = point(e); });
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => grab = null);
cv.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.6, Math.min(2, zoom - e.deltaY*.001)); }, {passive: false});
addEventListener('keydown', e => {
  if (/INPUT|SELECT/.test(e.target.tagName) || $('settings').open) return;
  const k = e.key.toLowerCase();
  if (k === ' ') { e.preventDefault(); togglePause(); }
  else if (k === 'r') reset();
  else if (k === 'escape') select(null);
  const move = {a: [-1,0], arrowleft: [-1,0], d: [1,0], arrowright: [1,0], w: [0,-1], arrowup: [0,-1], s: [0,1], arrowdown: [0,1]}[k];
  if (move && lastTool) { e.preventDefault(); lastTool.x += move[0]*25; lastTool.y += move[1]*25; }
});

/* ---------- Interface ---------- */
const CATS = ['All', 'Melee', 'Ranged', 'Boom', 'Sci-fi', 'World', '★ Favorites', 'Recent'];
let tab = 'All';
function el(tag, props, ...kids) { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; }
function select(w) {
  selected = w; grab = portal = null;
  $('current').textContent = w ? `${w.icon} ${w.name}` : '✋ Grab and throw';
  cv.style.cursor = w ? 'crosshair' : 'grab';
  renderGrid();
}
function renderGrid() {
  const q = $('search').value.toLowerCase();
  let list = tab === 'Recent' ? cfg.recent.map(n => WEAPONS.find(w => w.name === n)).filter(Boolean)
    : WEAPONS.filter(w => tab === 'All' || w.cat === tab || (tab === '★ Favorites' && cfg.favs.includes(w.name)));
  list = list.filter(w => w.name.toLowerCase().includes(q));
  $('grid').replaceChildren(...list.map(w => {
    const fav = cfg.favs.includes(w.name);
    return el('div', {className: 'card' + (w === selected ? ' on' : '')},
      el('button', {title: `${w.name} (${w.cat}, ${w.cd}s cooldown)`, onclick: () => { select(w); $('inv').classList.remove('open'); }}, el('span', {textContent: w.icon}), w.name),
      el('button', {className: 'fav', textContent: fav ? '★' : '☆', ariaLabel: 'Favorite ' + w.name, onclick: () => { cfg.favs = fav ? cfg.favs.filter(n => n !== w.name) : [...cfg.favs, w.name]; save(); renderGrid(); }}));
  }));
  if (!list.length) $('grid').append(el('p', {textContent: 'Nothing here yet.'}));
}
$('tabs').append(...CATS.map((c, i) => el('button', {textContent: c, className: i ? '' : 'on', onclick: e => { tab = c; [...$('tabs').children].forEach(b => b.classList.toggle('on', b === e.target)); renderGrid(); }})));
function togglePause() { paused = !paused; $('pause').textContent = paused ? '▶ Play' : '⏸ Pause'; }
$('search').oninput = renderGrid;
$('hand').onclick = () => select(null);
$('pause').onclick = togglePause;
$('reset').onclick = reset;
$('sound').onclick = () => { cfg.mute = !cfg.mute; save(); syncSettings(); };
$('drawer').onclick = () => $('inv').classList.toggle('open');
$('openSet').onclick = () => $('settings').showModal();
$('close').onclick = () => $('settings').close();
function syncSettings() {
  $('sound').textContent = cfg.mute ? '🔇' : '🔊';
  for (const k of ['master', 'fx', 'quality']) $(k).value = cfg[k];
  $('shake').checked = cfg.shake;
}
for (const k of ['master', 'fx', 'quality']) $(k).oninput = e => { cfg[k] = +e.target.value; save(); };
$('shake').onchange = e => { cfg.shake = e.target.checked; save(); };
$('defaults').onclick = () => { cfg = {...DEFAULTS}; save(); syncSettings(); renderGrid(); };

/* ---------- Face upload: processed only in this browser ---------- */
let src = null, pan = {x: 0, y: 0}, dragAt = null;
const crop = $('cropView'), cctx = crop.getContext('2d');
function drawCrop() {
  const k = 240/Math.min(src.width, src.height)*$('zoom').value, w = src.width*k, h = src.height*k;
  pan.x = Math.max(-(w-240)/2, Math.min((w-240)/2, pan.x));
  pan.y = Math.max(-(h-240)/2, Math.min((h-240)/2, pan.y));
  cctx.clearRect(0, 0, 240, 240); cctx.drawImage(src, 120-w/2+pan.x, 120-h/2+pan.y, w, h);
}
$('file').onchange = e => {
  const file = e.target.files[0];
  if (!file || !/^image\/(png|jpeg)$/.test(file.type)) return;
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => { // keep a small copy so large photos stay fast
    const k = Math.min(1, 1024/Math.max(img.width, img.height));
    src = el('canvas', {width: img.width*k, height: img.height*k});
    src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
    URL.revokeObjectURL(url); pan = {x: 0, y: 0}; $('zoom').value = 1; $('crop').hidden = false; drawCrop();
  };
  img.onerror = () => { URL.revokeObjectURL(url); alert('That image could not be read. Try another PNG or JPG.'); };
  img.src = url;
};
$('zoom').oninput = drawCrop;
crop.onpointerdown = e => { crop.setPointerCapture(e.pointerId); dragAt = {x: e.clientX-pan.x, y: e.clientY-pan.y}; };
crop.onpointermove = e => { if (dragAt) { pan = {x: e.clientX-dragAt.x, y: e.clientY-dragAt.y}; drawCrop(); } };
crop.onpointerup = crop.onpointercancel = () => dragAt = null;
$('apply').onclick = () => {
  face = el('canvas', {width: 240, height: 240}); face.getContext('2d').drawImage(crop, 0, 0);
  try { localStorage.removeItem('bm-face'); } catch {}
  if ($('keep').checked && !store.set('bm-face', face.toDataURL())) alert('Storage is unavailable, so the face lasts for this visit only.');
  $('settings').close();
};
$('remove').onclick = () => {
  face = src = null; $('file').value = ''; $('crop').hidden = true;
  try { localStorage.removeItem('bm-face'); } catch {}
};
const saved = store.get('bm-face');
if (saved) { const i = new Image(); i.onload = () => face = i; i.src = saved; }

makeBuddy(); syncSettings(); select(null); requestAnimationFrame(loop);
