import * as T from "three";

const coats = [0xe38a75, 0x729e8a, 0xeeb367, 0x827eaf, 0x7396bc, 0xc96c87];
const sampleVisitors = ["별사탕", "밤산책", "초승달", "도토리", "솜구름", "모닥이", "작은별", "오로라"]
  .map((name,slot) => ({id:"demo-"+slot,name,slot}));
const shades = [0xf4bd96, 0xdfa681, 0xab735f, 0xffcfaa];
const seats = [
  [-2.9, 3.6], [.2, 4.6], [3.2, 3.4], [-4.4, 1.2], [4.3, .6], [-.8, -.7],
  [2.3, -1.7], [-3.6, -2.7], [5.6, 3.4], [-5.8, 4.2], [0, 6.9], [3.6, 6.7]
];
const sphere = new T.SphereGeometry(1, 12, 8);
const box = new T.BoxGeometry(1, 1, 1);
const cone = new T.ConeGeometry(1, 1, 7);
const cylinder = new T.CylinderGeometry(1, 1, 1, 9);
const materials = new Map();

function mesh(parent, geometry, color, x, y, z, sx, sy, sz, luminous = false) {
  const key = color + (luminous ? 0x1000000 : 0);
  if (!materials.has(key)) {
    materials.set(key, luminous ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color, roughness: .92, flatShading: true }));
  }
  const m = new T.Mesh(geometry, materials.get(key));
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}

function tree(parent, x, z, s, variant) {
  const greens = [[0x273c4a, 0x385361, 0x486073], [0x2b4651, 0x385e62, 0x4d7273], [0x393d56, 0x494961, 0x565975]][variant % 3];
  mesh(parent, cylinder, 0x483543, x, .58*s, z, .20*s, 1.2*s, .20*s);
  greens.forEach((color, layer) => {
    const radius = (1.18 - layer*.23)*s;
    const bough = mesh(parent, cone, color, x, (.99 + layer*.67)*s, z, radius, 1.73*s, radius);
    bough.rotation.y = variant + layer*.36;
  });
}

function tent(parent, x, z, angle, color, second) {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, 0, z);
  g.rotation.y = angle;
  const shape = new T.Shape();
  shape.moveTo(-1.47, 0);
  shape.lineTo(1.47, 0);
  shape.lineTo(0, 2.25);
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, {depth: 2.5, bevelEnabled: false});
  const material = [new T.MeshStandardMaterial({color}), new T.MeshStandardMaterial({color:second})];
  const body = new T.Mesh(geometry, material);
  body.position.z = -1.25;
  g.add(body);
  const door = new T.Shape();
  door.moveTo(-.67, 0);
  door.lineTo(.67, 0);
  door.lineTo(0, 1.47);
  door.closePath();
  mesh(g, new T.ShapeGeometry(door), 0x402e43, 0, .035, 1.267, 1, 1, 1);
  mesh(g, new T.ShapeGeometry(door), 0xdf9a61, .14, .04, 1.275, .48, .77, 1);
  mesh(g, box, 0xf5c884, 0, .035, 1.46, 1.05, .052, .52);
  mesh(g, cylinder, 0x624754, 0, 2.05, 1.30, .044, .80, .044);
  mesh(g, sphere, 0xffdea0, 0, 2.49, 1.30, .095, .095, .095, true);
}

function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const c = canvas.getContext("2d");
  const gradient = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "#fff6df");
  gradient.addColorStop(.18, "#ffd599b8");
  gradient.addColorStop(.48, "#ffb66f45");
  gradient.addColorStop(1, "#ff9c5100");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(canvas);
}

function glow(parent, texture, x, y, z, size, opacity) {
  const light = new T.Sprite(new T.SpriteMaterial({map:texture, transparent:true, opacity, blending:T.AdditiveBlending, depthWrite:false}));
  light.position.set(x,y,z);
  light.scale.setScalar(size);
  parent.add(light);
  return light;
}

function stringLights(parent, texture, a, b, count) {
  const points = Array.from({length:count+1}, (_, i) => {
    const t = i/count;
    return new T.Vector3(T.MathUtils.lerp(a[0],b[0],t), 3.8 - Math.sin(Math.PI*t)*.83, T.MathUtils.lerp(a[1],b[1],t));
  });
  parent.add(new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:0x9a7464})));
  for (const p of points.slice(1,-1)) {
    mesh(parent, sphere, 0xffda8c, p.x, p.y-.10, p.z, .065, .096, .065, true);
    glow(parent, texture, p.x, p.y-.10, p.z, .54, .73);
  }
}

function avatar(parent, color, index) {
  const g = new T.Group();
  parent.add(g);
  const skin = shades[index%shades.length];
  for (const side of [-1,1]) {
    mesh(g,sphere,0x332c43,side*.17,.16,.04,.15,.16,.22);
    const arm = mesh(g,sphere,color,side*.39,.59,.02,.126,.27,.15);
    arm.rotation.z = side*.24;
    mesh(g,sphere,skin,side*.43,.38,.05,.102,.105,.11);
    mesh(g,sphere,0x352c3d,side*.127,1.235,.353,.027,.039,.018);
  }
  mesh(g, sphere, color, 0,.58,0,.36,.43,.26);
  mesh(g, cylinder, 0xffce8e, 0,.88,0,.29,.12,.24);
  mesh(g, box, 0xffce8e, .14,.71,.245,.14,.32,.058);
  mesh(g, sphere, skin, 0,1.24,0,.40,.35,.36);
  mesh(g, sphere, color, 0,1.46,-.029,.43,.26,.39);
  mesh(g, sphere, color, 0,1.40,.017,.43,.105,.38);
  mesh(g, sphere, index%2 ? 0xf5d49d : color, 0,1.72,-.018,.107,.106,.107);
  return g;
}

export function mountWorld(container) {
  const renderer = new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:"low-power"});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  renderer.setClearColor(0x161a30,0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.24;
  container.append(renderer.domElement);
  const labels = document.createElement("div");
  labels.className = "world-labels";
  labels.setAttribute("aria-hidden","true");
  container.append(labels);
  const scene = new T.Scene();
  const world = new T.Group();
  scene.add(world);
  const camera = new T.OrthographicCamera();
  const clock = new T.Timer();
  clock.connect(document);
  scene.add(new T.HemisphereLight(0xb3c5ff,0x5a3755,2.35));
  const moon = new T.DirectionalLight(0xc0cfff,2.0);
  moon.position.set(-8,12,-9);
  scene.add(moon);
  const groundGeometry = new T.CylinderGeometry(13.65, 12.4, 1.65, 24);
  mesh(world,groundGeometry,0x3c3d59,0,-.89,0,1,.98,.82);
  mesh(world,new T.CylinderGeometry(12.35,10.5,1.0,24),0x24283f,0,-2.12,0,1,1,.83);
  mesh(world,cylinder,0x5d505f,.05,-.044,.5,8.3,.08,6.9).rotation.y = .20;
  mesh(world,cylinder,0x6c5760,-.15,-.008,2.0,4.7,.05,3.7).rotation.y = .16;
  const dirt = [0x5c526b,0x66617a,0x554d64];
  for (let i=0;i<45;i++) {
    const a = i*2.39996;
    const r = 3.9+(i*17%31)/4.7;
    const x = Math.cos(a)*r;
    const z = Math.sin(a)*r*.77;
    mesh(world,sphere,dirt[i%3], x,.025,z,.18+(i%4)*.12,.042,.18+(i%3)*.12);
  }
  const grove = [[-11,0],[-10.7,-2.9],[-9.5,-5],[-7.7,-6.8],[-5.8,-7.8],[-3.8,-8.5],[-1.5,-9.4],[.8,-9.4],[3.1,-8.8],[5.1,-8.8],[7.1,-7.1],[8.9,-6.1],[10.4,-4.5],[11.3,-2.7],[12,0],[11.3,2.4],[-11,2.4],[-9.7,4.7],[9.3,5.4],[-7.7,6.5],[7.7,6.8],[-4.7,-6.2],[5.5,-6.6]];
  grove.forEach(([x,z],i) => tree(world,x,z,.75+(i*7%11)/17,i));
  const texture = glowTexture();
  [[-8.2,-4.4],[-4.1,-5.9],[.6,-6.45],[5.3,-6.2],[8.8,-4.35],[-7.7,2.6],[8.3,2.2]].forEach(([x,z]) => {
    mesh(world,cylinder,0x836971,x,1.9,z,.056,3.9,.056);
    mesh(world,sphere,0xffd4a1,x,3.88,z,.087,.087,.087,true);
    glow(world,texture,x,3.88,z,.75,.74);
  });
  const poles = [[-7.7,2.6],[-8.2,-4.4],[-4.1,-5.9],[.6,-6.45],[5.3,-6.2],[8.8,-4.35],[8.3,2.2]];
  poles.slice(1).forEach((p,i) => stringLights(world,texture,poles[i],p,i===0||i===5?11:8));
  tent(world,-5.05,-2.09,.25,0xf3b584,0xd98773);
  tent(world,-1.75,-3.39,.12,0xe4a779,0x966783);
  tent(world,2.02,-4.14,-.19,0xf8c18b,0xb77d7d);
  tent(world,5.24,-2.06,-.32,0xe3a68b,0xb67f88);
  for (let i=0;i<10;i++) {
    const t = i*Math.PI/5;
    const stone = mesh(world,sphere, i%2 ? 0x847585 : 0x70677a, Math.cos(t)*1.33,.18,1.66+Math.sin(t)*1.06,.37,.30,.33);
    stone.rotation.y = i;
  }
  for (let i=0;i<5;i++) {
    const log = mesh(world,cylinder,0x573740,Math.cos(i)*.23,.20,1.66+Math.sin(i)*.25,.12,1.45,.12);
    log.rotation.set(Math.PI/2,0,i*1.24);
  }
  for (const [x,z,a] of [[-2.05,2.27,.44],[2.1,2.17,-.48],[-.05,3.57,1.55]]) {
    const log = mesh(world,cylinder,0x875a59,x,.25,z,.22,1.65,.22);
    log.rotation.set(Math.PI/2,0,a);
  }
  const lanterns = [[-6.7,1.2],[-5.8,4.7],[6.3,2.84],[6.4,5.2],[-8.7,-.25],[8.9,-1.5],[1.75,6.4],[-2.7,6.53]];
  lanterns.forEach(([x,z]) => {
    mesh(world,box,0x615364,x,.20,z,.35,.36,.35);
    mesh(world,box,0xffc17a,x,.40,z,.26,.27,.26,true);
    mesh(world,box,0x6c4f59,x,.57,z,.35,.091,.35);
    glow(world,texture,x,.42,z,1.06,.65);
  });
  const flame = [];
  for (let i=0;i<9;i++) {
    const f = mesh(world,new T.IcosahedronGeometry(1,0),[0xff9951,0xffc367,0xffe4a1][i%3],0,0,0,1,1,1,true);
    flame.push(f);
  }
  const fireGlow = glow(world,texture,0,1.2,1.66,5,.69);
  const fireLight = new T.PointLight(0xff9d55,57,11,1.7);
  fireLight.position.set(0,2,1.66);
  world.add(fireLight);
  const sparks = Array.from({length:24}, () => mesh(world,sphere,0xffd38a,0,0,0,.032,.032,.032,true));
  const stars = new T.BufferGeometry();
  const starsXYZ = [];
  for (let i=0;i<170;i++) {
    starsXYZ.push(((i*83%233)/233-.5)*90, (i*31%171)/171*25-1, -25-(i*47%131)/131*27);
  }
  stars.setAttribute("position",new T.Float32BufferAttribute(starsXYZ,3));
  scene.add(new T.Points(stars,new T.PointsMaterial({color:0xe4cbd5,size:.085,transparent:true,opacity:.72})));
  const figures = new Map();
  const projection = new T.Vector3();
  const labelSizes = new WeakMap();
  const labelObserver = new ResizeObserver(entries => {
    for (const {target} of entries) {
      labelSizes.set(target,{width:target.offsetWidth,height:target.offsetHeight});
    }
  });
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let width = 1, height = 1, angle = .30, zoom = 1, pointer = null;

  function updateCamera() {
    const aspect = width/height;
    const span = Math.max(20.5,29.8/aspect) / zoom;
    camera.left = -span*aspect/2;
    camera.right = span*aspect/2;
    camera.top = span/2;
    camera.bottom = -span/2;
    camera.near = .1;
    camera.far = 130;
    camera.position.set(Math.sin(angle)*25,22,Math.cos(angle)*25);
    camera.lookAt(0, aspect < .95 ? 2.0 : 1.4, 0);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => {
    width = Math.max(container.clientWidth,1);
    height = Math.max(container.clientHeight,1);
    renderer.setSize(width,height,false);
    updateCamera();
  }).observe(container);
  container.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    pointer = {id:event.pointerId,x:event.clientX};
    container.setPointerCapture(event.pointerId);
  });
  container.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) return;
    angle = T.MathUtils.clamp(angle-(event.clientX-pointer.x)*.006,-.88,.96);
    pointer.x = event.clientX;
    updateCamera();
  });
  for (const event of ["pointerup","lostpointercapture","pointercancel"]) {
    container.addEventListener(event, () => { pointer = null; });
  }
  function cameraAction(action) {
    if (action === "reset") { angle = .30; zoom = 1; }
    else zoom = T.MathUtils.clamp(zoom*(action === "in" ? 1.18 : 1/1.18),.72,2.25);
    updateCamera();
  }

  function setVisitors(visitors, self, preview) {
    const list = preview && !visitors.length ? sampleVisitors : visitors;
    const ids = new Set(list.map(visitor => visitor.id));
    for (const [id, figure] of figures) {
      if (ids.has(id)) continue;
      world.remove(figure.model);
      labelObserver.unobserve(figure.label);
      figure.label.remove();
      figures.delete(id);
    }
    for (const {id,name,slot} of list) {
      if (!figures.has(id)) {
        const model = avatar(world,coats[slot%coats.length],slot);
        const heading = document.createElement("span");
        heading.className = "avatar-label";
        heading.textContent = `player(${name})`;
        labels.append(heading);
        labelObserver.observe(heading);
        const a = slot*2.39996;
        const radius = 5.5 + (slot%6)*.87;
        const [x,z] = seats[slot] ?? [Math.cos(a)*radius,Math.sin(a)*radius*.76];
        model.position.set(x,0,z);
        model.rotation.y = .34 + (slot%5-2)*.12;
        figures.set(id,{model,label:heading,slot});
      }
      figures.get(id).label.classList.toggle("self",id===self);
    }
  }
  function placeLabels(t) {
    const projected = [];
    for (const {model,label,slot} of figures.values()) {
      model.position.y = (.5+Math.sin(t*2.05+slot*.8)*.5)*.073;
      projection.set(model.position.x,model.position.y+1.91,model.position.z).project(camera);
      const size = labelSizes.get(label);
      if (!size || Math.abs(projection.x)>1 || Math.abs(projection.y)>1) {
        label.style.visibility = "hidden";
        continue;
      }
      const center = (projection.x*.5+.5)*width;
      const left = T.MathUtils.clamp(center-size.width/2,3,width-size.width-3);
      const top = (.5-projection.y*.5)*height-size.height;
      projected.push({label,left,right:left+size.width,top,height:size.height});
    }
    const placed = [];
    for (const box of projected.sort((a,b) => b.top-a.top)) {
      for (const previous of placed) {
        const overlapX = box.left < previous.right+3 && box.right+3 > previous.left;
        const overlapY = box.top < previous.top+previous.height+3 && box.top+box.height+3 > previous.top;
        if (overlapX && overlapY) box.top = previous.top-box.height-3;
      }
      box.label.style.visibility = box.top < 3 ? "hidden" : "";
      box.label.style.transform = `translate(${box.left}px,${box.top}px)`;
      if (box.top >= 3) {
        placed.push(box);
        placed.sort((a,b) => b.top-a.top);
      }
    }
  }
  renderer.setAnimationLoop(timestamp => {
    clock.update(timestamp);
    const t = reducedMotion ? 0 : clock.getElapsed();
    flame.forEach((f,i) => {
      const pulse = .5+.5*Math.sin(t*7+i*1.38);
      f.position.set(Math.sin(t*3+i*2.4)*.26, .44+i*.109+pulse*.31, 1.66+Math.cos(t*3+i*1.6)*.24);
      f.scale.set(.45-i*.025+pulse*.12,.52-i*.012+pulse*.25,.36-i*.017+pulse*.12);
      f.rotation.y = i+t*.5;
    });
    fireGlow.material.opacity = .59+Math.sin(t*5)*.11;
    fireLight.intensity = 47+Math.sin(t*12)*9+Math.sin(t*7)*6;
    sparks.forEach((f,i) => {
      const age = (t*(.38+(i%4)*.035)+i*.171)%1;
      f.position.set(Math.cos(i+t)*age*.85,1.18+age*3.1,1.66+Math.sin(i+t)*age*.73);
      f.scale.setScalar(.013+(1-age)*.039);
    });
    placeLabels(t);
    renderer.render(scene,camera);
  });
  return {setVisitors,cameraAction};
}
