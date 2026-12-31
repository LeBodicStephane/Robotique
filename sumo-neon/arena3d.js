/* arena3d.js — l'arène en 3D, filmée comme à la télé (three.js) */
const G3 = (function () {
  const T = window.THREE, V3 = T.Vector3;
  const store = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } };
  const keep = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
  const hex = c => new T.Color(c);
  function RND(s) { return () => { s = (s * 16807 + 11) % 2147483647; return (s & 0xfffffff) / 0x10000000; }; }

  /* ---------- qualité : automatique, ou choisie par l'élève ---------- */
  const Q = {
    mode: new URLSearchParams(location.search).get('q') || store('sumo_q', 'auto'), level: 2, avg: 16, n: 0, last: 0, tries: 0,
    init() { if (this.mode !== 'auto') this.level = { rapide: 0, normale: 1, belle: 2 }[this.mode]; if (this.mode === '2d') { this.level = 0; return; } if (this.level === undefined) { this.mode = 'auto'; this.level = 1; } else if (this.mode === 'auto') this.level = +store('sumo_lvl', 1); },
    tick(ms) {
      if (this.mode !== 'auto' || ms > 200) return; this.avg += (ms - this.avg) * 0.04; if (++this.n < 90) return;
      if (this.level === 0 && this.avg > 60 && this.n > 220 && !this.told) { this.told = 1; if (this.slow) this.slow(); }
      if (this.avg > 27 && this.level > 0) { this.level--; this.tries++; this.n = 0; this.avg = 18; keep('sumo_lvl', this.level); }
      else if (this.avg < 18.2 && this.level < 2 && this.tries < 2 && this.n > 500) { this.level++; this.n = 0; keep('sumo_lvl', this.level); }
    },
    ratio() { return Math.min(window.devicePixelRatio || 1, [0.72, 1, 1.35][this.level]) * (this.level === 0 && this.avg > 40 ? 0.75 : 1); }
  };
  Q.init();

  /* ---------- un seul moteur pour toutes les arènes de la page ---------- */
  let R = null, ok = false, env = null; const rts = [];
  function start() {
    if (R) return ok;
    try {
      const cv = document.createElement('canvas');
      R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance', stencil: false });
      R.setPixelRatio(1); R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.08; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.autoClear = false; R.setClearColor(0x000000, 1);
      if (!R.capabilities.isWebGL2) throw new Error('webgl1');
      const s = new T.Scene(), b = (x, y, z, w, h, d, c, k) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: hex(c).multiplyScalar(k) })); m.position.set(x, y, z); s.add(m); };
      s.background = new T.Color(0x05030c); b(0, 9, 0, 9, .2, 9, 0xffffff, 5); b(-9, 3, 0, .2, 5, 12, 0x00e0ff, 4); b(9, 3, 0, .2, 5, 12, 0xff2bd6, 4); b(0, 3, -9, 12, 3, .2, 0x8060ff, 3); b(0, 2, 9, 12, 2, .2, 0xffc080, 2); b(0, -6, 0, 20, .2, 20, 0x100a20, 1);
      const pm = new T.PMREMGenerator(R); env = pm.fromScene(s, 0.03).texture; ok = true;
    } catch (e) { console.warn('3D indisponible', e); R = R || {}; ok = false; }
    return ok;
  }
  const FSV = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const P = {};
  function pass(k, uni, f, tone) { return P[k] || (P[k] = new T.ShaderMaterial({ uniforms: uni, vertexShader: FSV, fragmentShader: f, depthTest: false, depthWrite: false, toneMapped: !!tone })); }
  function blit(m, rt) { quad.material = m; R.setRenderTarget(rt); R.render(qs, qc); }
  function targets(W, H) {
    let t = rts.find(x => x.W === W && x.H === H); if (t) { t.at = performance.now(); return t; }
    if (rts.length > 3) { rts.sort((a, b) => a.at - b.at); const o = rts.shift(); [o.a, ...o.l].forEach(x => x.dispose()); }
    const mk = (w, h, s) => new T.WebGLRenderTarget(Math.max(4, w | 0), Math.max(4, h | 0), { type: T.HalfFloatType, samples: s || 0, depthBuffer: !!s, magFilter: T.LinearFilter, minFilter: T.LinearFilter });
    t = { W, H, at: performance.now(), a: mk(W, H, 4), l: [mk(W / 2, H / 2), mk(W / 4, H / 4), mk(W / 4, H / 4), mk(W / 10, H / 10), mk(W / 10, H / 10)] }; rts.push(t); return t;
  }
  let mir = null; const mcam = new T.PerspectiveCamera();
  /* dessine la scène puis la recopie dans le canvas 2D de la page */
  function render(scene, cam, g, w, h, o) {
    o = o || {}; const lv = Math.max(0, Q.level - (o.less || 0)), pr = Q.ratio() * (o.less ? .85 : 1), W = Math.max(16, Math.round(w * pr)), H = Math.max(16, Math.round(h * pr)), cv = R.domElement;
    if (cv.width < W || cv.height < H) R.setSize(Math.max(cv.width, W), Math.max(cv.height, H), false);
    R.shadowMap.autoUpdate = lv > 0; R.info.reset && (R.info.autoReset = false, R.info.reset());
    if (o.mirror && lv > 0) {
      const mw = W >> 1, mh = H >> 1; if (!mir) mir = new T.WebGLRenderTarget(mw, mh, { type: T.HalfFloatType }); else if (mir.width !== mw || mir.height !== mh) mir.setSize(mw, mh);
      const d = new V3(); cam.updateMatrixWorld(); cam.getWorldDirection(d); const up = new V3(0, 1, 0).applyQuaternion(cam.quaternion);
      mcam.fov = cam.fov; mcam.aspect = cam.aspect; mcam.near = cam.near; mcam.far = cam.far; mcam.updateProjectionMatrix(); mcam.position.set(cam.position.x, -cam.position.y, cam.position.z); mcam.up.set(up.x, -up.y, up.z); mcam.lookAt(cam.position.x + d.x, -cam.position.y - d.y, cam.position.z + d.z); mcam.layers.set(1); mcam.updateMatrixWorld();
      const m = o.mirror; m.mm.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(mcam.projectionMatrix).multiply(mcam.matrixWorldInverse); m.mir.value = null; m.mk.value = 0;
      const bg = scene.background, tm = R.toneMapping; scene.background = null; R.setRenderTarget(mir); R.setClearColor(0x000000, 1); R.clear(); R.render(scene, mcam); scene.background = bg; R.toneMapping = tm; m.mir.value = mir.texture; m.mk.value = 1;
    } else if (o.mirror) o.mirror.mk.value = 0;
    if (lv === 2) {
      const t = targets(W, H), D = (x, y) => new T.Vector2(x, y);
      R.setRenderTarget(t.a); R.clear(); R.render(scene, cam);
      const br = pass('br', { m: { value: null } }, 'uniform sampler2D m;varying vec2 u;void main(){vec3 c=clamp(texture2D(m,u).rgb,vec3(0.),vec3(6.));float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.72,1.5,l),1.);}');
      const bl = pass('bl', { m: { value: null }, d: { value: D() } }, 'uniform sampler2D m;uniform vec2 d;varying vec2 u;void main(){vec3 c=texture2D(m,u).rgb*.227;c+=(texture2D(m,u+d*1.385).rgb+texture2D(m,u-d*1.385).rgb)*.316;c+=(texture2D(m,u+d*3.23).rgb+texture2D(m,u-d*3.23).rgb)*.0703;gl_FragColor=vec4(c,1.);}');
      br.uniforms.m.value = t.a.texture; blit(br, t.l[0]);
      const B = (s, d, x, y) => { bl.uniforms.m.value = s.texture; bl.uniforms.d.value.set(x, y); blit(bl, d); };
      B(t.l[0], t.l[1], 4 / W, 0); B(t.l[1], t.l[2], 0, 4 / H); B(t.l[2], t.l[3], 10 / W, 0); B(t.l[3], t.l[4], 0, 10 / H); B(t.l[4], t.l[3], 16 / W, 0); B(t.l[3], t.l[4], 0, 16 / H);
      const fi = pass('fi', { m: { value: null }, a: { value: null }, b: { value: null }, k: { value: D() }, z: { value: 0 } }, `uniform sampler2D m,a,b;uniform vec2 k;uniform float z;varying vec2 u;void main(){vec2 q=u-.5;vec3 c;if(z>0.){c=vec3(texture2D(m,u+q*z).r,texture2D(m,u).g,texture2D(m,u-q*z).b);}else c=texture2D(m,u).rgb;
        c=clamp(c,vec3(0.),vec3(12.))+texture2D(a,u).rgb*.55+texture2D(b,u).rgb*.5;c*=1.-dot(q,q)*.75;gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`, true);
      fi.uniforms.m.value = t.a.texture; fi.uniforms.a.value = t.l[2].texture; fi.uniforms.b.value = t.l[4].texture; fi.uniforms.z.value = o.aber || 0;
      R.setRenderTarget(null); R.setViewport(0, 0, W, H); R.setScissorTest(false); quad.material = fi; R.render(qs, qc);
    } else { R.setRenderTarget(null); R.setViewport(0, 0, W, H); R.setScissor(0, 0, W, H); R.setScissorTest(true); R.clear(); R.render(scene, cam); R.setScissorTest(false); }
    if (g) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(cv, 0, cv.height - H, W, H, 0, 0, g.canvas.width, g.canvas.height); g.restore(); }
    G.last = { cv, W, H };
  }

  /* ---------- petites aides de fabrication ---------- */
  const box = (w, h, d) => new T.BoxGeometry(w, h, d), cyl = (a, b, h, n) => new T.CylinderGeometry(a, b, h, n || 16), ball = (r, n) => new T.SphereGeometry(r, n || 14, Math.max(4, ((n || 14) * .6) | 0)), tor = (r, t, a, b, arc) => new T.TorusGeometry(r, t, a || 8, b || 28, arc), cone = (r, h, n) => new T.ConeGeometry(r, h, n || 12);
  function ext(pts, h, bev, s) { const q = pts.map(p => [p[0] * (s || 1), p[1] * (s || 1)]), S = new T.Shape(); q.forEach((p, i) => i ? S.lineTo(p[0], p[1]) : S.moveTo(p[0], p[1])); S.closePath(); const g = new T.ExtrudeGeometry(S, { depth: Math.max(.05, h - bev * 2), bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, bev); g.rotateX(-Math.PI / 2); g.scale(1, 1, -1); const ix = g.attributes.position; for (let i = 0; i < ix.count; i += 3) for (const a of [g.attributes.position, g.attributes.normal]) for (let k = 0; k < 3; k++) { const t = a.array[(i + 1) * 3 + k]; a.array[(i + 1) * 3 + k] = a.array[(i + 2) * 3 + k]; a.array[(i + 2) * 3 + k] = t; } return g; }
  /* fusionne des morceaux [géométrie, couleur, lueur, x,y,z, rx,ry,rz, sx,sy,sz] en un seul maillage */
  const ob = new T.Object3D();
  function merge(parts) {
    const G0 = parts.filter(Boolean).map(p => { const g = p[0].index ? p[0].toNonIndexed() : p[0].clone(); ob.position.set(p[3] || 0, p[4] || 0, p[5] || 0); ob.rotation.set(p[6] || 0, p[7] || 0, p[8] || 0); ob.scale.set(p[9] === undefined ? 1 : p[9], p[10] === undefined ? 1 : p[10], p[11] === undefined ? 1 : p[11]); ob.updateMatrix(); g.applyMatrix4(ob.matrix); return [g, hex(p[1]), p[2] || 0]; });
    const n = G0.reduce((s, g) => s + g[0].attributes.position.count, 0), A = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), L = new Float32Array(n); let o = 0;
    for (const [g, c, l] of G0) { const m = g.attributes.position.count; A.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); for (let i = 0; i < m; i++) { C[(o + i) * 3] = c.r; C[(o + i) * 3 + 1] = c.g; C[(o + i) * 3 + 2] = c.b; L[o + i] = l; } o += m; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(A, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('color', new T.BufferAttribute(C, 3)); g.setAttribute('gl', new T.BufferAttribute(L, 1)); return g;
  }
  /* métal + néons dans la même matière ; dead : épave noircie */
  function metal(o) {
    o = o || {}; const U = { dead: { value: 0 }, glow: { value: o.glow || 1.7 }, hot: { value: 0 } };
    const m = o.mat ? new T.MeshLambertMaterial({ vertexColors: true, side: o.side || T.FrontSide }) : new T.MeshStandardMaterial({ vertexColors: true, metalness: o.metal === undefined ? .62 : o.metal, roughness: o.rough === undefined ? .36 : o.rough, envMapIntensity: o.env === undefined ? .8 : o.env, side: o.side || T.FrontSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float gl;varying float vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG=gl;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vG;uniform float dead,glow,hot;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=mix(1.,.13,dead);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vColor*vG*glow*(1.-dead)+vec3(1.,.28,.05)*hot;');
    };
    m.customProgramCacheKey = () => o.mat ? 'sumo-mat' : 'sumo-metal'; m.userData.U = U; return m;
  }
  function shader(uni, v, f, o) { return new T.ShaderMaterial(Object.assign({ uniforms: uni, vertexShader: v, fragmentShader: f.replace(/}\s*$/, '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}') }, o || {})); }
  const ADD = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
  function canvas(w, h, f, o) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; Object.assign(t, o || {}); return t; }
  const cache = {}; const once = (k, f) => cache[k] || (cache[k] = f());

  /* =============================================================
     PARTICULES : étincelles, feu, fumée, éclairs, confettis (un seul dessin)
     même vocabulaire que la version 2D, avec une hauteur en plus
     ============================================================= */
  const NP = 2600;
  class FX3 {
    constructor(root) {
      this.p = { length: 0 }; this.n = 0; this.shake = 0; this.flash = 0; this.flashCol = '#fff'; this.q = 1; this.txt = []; this.kick = 0; this.R = 100;
      const F = n => new Float32Array(NP * n); this.P = F(3); this.V = F(3); this.L = F(4); this.C = F(4); this.M = F(4); // L : âge, vie, taille, grossit · M : type, gravité, frein, rotation
      const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
      this.at = [['iP', this.P, 3], ['iV', this.V, 3], ['iL', this.L, 4], ['iC', this.C, 4], ['iM', this.M, 4]].map(([n, a, k]) => { const b = new T.InstancedBufferAttribute(a, k); b.setUsage(T.DynamicDrawUsage); g.setAttribute(n, b); return b; });
      this.g = g; g.instanceCount = 0;
      this.mat = once('fxmat', () => shader({}, `attribute vec3 iP,iV;attribute vec4 iL,iC,iM;varying vec2 u;varying vec4 c;varying vec2 k;
        void main(){u=position.xy;float a=clamp(iL.x/iL.y,0.,1.);float s=iL.z*(1.+a*iL.w);vec4 e=viewMatrix*vec4(iP,1.);k=vec2(iM.x,a);
        if(iM.x<.5||iM.x>3.5){vec3 v=(viewMatrix*vec4(iV,0.)).xyz;if(iM.x<.5)v*=.035;vec2 d=v.xy;float l=length(d);vec2 n=l>1e-4?d/l:vec2(1.,0.);float w=s*(iM.x<.5?1.-a*.5:1.);e.xyz+=v*.5*position.x;e.xy+=n*w*position.x+vec2(-n.y,n.x)*w*position.y;}
        else{float r=iM.w;vec2 q=mat2(cos(r),sin(r),-sin(r),cos(r))*position.xy;if(iM.x>2.5)q.x*=cos(r*3.);e.xy+=q*s;}
        c=iC;gl_Position=projectionMatrix*e;}`, `varying vec2 u;varying vec4 c;varying vec2 k;
        void main(){float r=length(u);vec4 o;
        if(k.x<.5){float m=smoothstep(1.,.0,abs(u.y))*smoothstep(1.,.5,abs(u.x));o=vec4(c.rgb*m*m*(1.-k.y)*2.6,0.);}
        else if(k.x<1.5){float m=smoothstep(1.,.05,r);vec3 q=k.y<.25?mix(vec3(1.7,1.35,.6),vec3(1.7,.75,.12),k.y*4.):mix(vec3(1.7,.75,.12),vec3(.7,.06,.01),(k.y-.25)/.75);o=vec4(mix(q,c.rgb,c.a)*m*m*(1.-k.y),m*(1.-k.y)*.12);}
        else if(k.x<2.5){float m=smoothstep(1.,.1,r)*(1.-k.y)*smoothstep(0.,.12,k.y)*c.a;o=vec4(c.rgb*m,m);}
        else if(k.x<3.5){if(abs(u.x)>.8||abs(u.y)>.5)discard;float f=smoothstep(1.,.8,k.y);o=vec4(c.rgb*f,f);}
        else{float m=smoothstep(1.,.0,abs(u.y));o=vec4((c.rgb*m+vec3(1.)*pow(m,6.))*(1.-k.y)*2.2,0.);}
        gl_FragColor=o;}`, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation }));
      this.mesh = new T.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 20; this.mesh.layers.enable(1); root.add(this.mesh);
      /* ondes de choc au sol */
      this.rg = []; const rg = new T.PlaneGeometry(2, 2); rg.rotateX(-Math.PI / 2); this.rm = new T.InstancedMesh(rg, once('ringmat', () => shader({}, 'varying vec2 u;varying vec3 c;void main(){u=position.xz;c=instanceColor;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}', 'varying vec2 u;varying vec3 c;void main(){float r=length(u);float a=smoothstep(.72,.96,r)*smoothstep(1.,.97,r);gl_FragColor=vec4(c*(a+.05*smoothstep(1.,.2,r)*step(r,1.)),1.);}', ADD)), 28); this.rm.setColorAt(0, hex('#fff')); this.rm.count = 0; this.rm.frustumCulled = false; this.rm.renderOrder = 6; root.add(this.rm);
      /* débris : de vrais morceaux qui rebondissent */
      this.db = []; this.dm = new T.InstancedMesh(once('dbg', () => box(1, .5, .8)), once('dbm', () => new T.MeshStandardMaterial({ metalness: .6, roughness: .4 })), 90); this.dm.setColorAt(0, hex('#fff')); this.dm.count = 0; this.dm.frustumCulled = false; this.dm.castShadow = true; this.dm.layers.enable(1); root.add(this.dm);
      /* traces de pneus et brûlures */
      this.sk = 0; this.time = 0; const S = 420, sg = new T.InstancedBufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3)); sg.setIndex([0, 1, 2, 0, 2, 3]); this.S = S; this.SA = new T.InstancedBufferAttribute(new Float32Array(S * 4), 4); this.SB = new T.InstancedBufferAttribute(new Float32Array(S * 3).fill(-99), 3); sg.setAttribute('a', this.SA); sg.setAttribute('b', this.SB); sg.instanceCount = S;
      this.sm = new T.Mesh(sg, shader({ t: { value: 0 }, R: { value: 100 } }, 'attribute vec4 a;attribute vec3 b;uniform float t;varying vec3 u;varying vec2 w;void main(){float c=cos(a.z),s=sin(a.z);vec2 p=vec2(position.x*a.w,position.z*b.y);w=a.xy+vec2(p.x*c-p.y*s,p.x*s+p.y*c);u=vec3(position.xz,max(0.,1.-(t-b.x)/(b.z>.5?16.:7.))*(b.z>.5?1.:.55));gl_Position=projectionMatrix*modelViewMatrix*vec4(w.x,.06,w.y,1.);if(u.z<=0.)gl_Position=vec4(2.,2.,2.,1.);}', 'uniform float R;varying vec3 u;varying vec2 w;void main(){if(length(w)>R)discard;float r=length(u.xy);float m=smoothstep(1.,.55,abs(u.y))*u.z;if(u.z>.56)m=max(m*0.,smoothstep(1.,.1,r)*u.z);gl_FragColor=vec4(vec3(.004,.003,.008),m*.8);}', { transparent: true, depthWrite: false })); this.sm.frustumCulled = false; this.sm.renderOrder = 2; root.add(this.sm);
    }
    clear() { this.n = 0; this.rg.length = 0; this.db.length = 0; this.txt.length = 0; this.shake = this.flash = 0; this.SB.array.fill(-99); this.SB.needsUpdate = true; this.p.length = 0; }
    put(kind, x, h, y, vx, vh, vy, size, life, grow, col, a, grav, drag, rot) {
      let i = this.n; if (i >= NP) { i = (Math.random() * NP) | 0; } else this.n++;
      this.P.set([x, h, y], i * 3); this.V.set([vx, vh, vy], i * 3); this.L.set([0, life, size, grow || 0], i * 4); this.C.set([col.r, col.g, col.b, a === undefined ? 1 : a], i * 4); this.M.set([kind, grav || 0, drag || 0, rot || 0], i * 4);
    }
    col(c) { return once('c' + c, () => hex(c)); }
    /* gerbe d'étincelles */
    spark(x, y, n, cols, spd, ang, spr, life, h) {
      n = Math.max(1, Math.round(n * this.q * 1.3)); h = h === undefined ? 5 : h;
      for (let i = 0; i < n; i++) { const a = ang === undefined ? rnd(0, TAU) : ang + rnd(-spr, spr), s = rnd(.25, 1) * spd, e = rnd(-.15, 1.0); this.put(0, x, h, y, Math.cos(a) * s * Math.cos(e), Math.sin(e) * s * .8 + 8, Math.sin(a) * s * Math.cos(e), rnd(.22, .5), rnd(.3, .95) * (life || 1), 0, this.col(cols[(Math.random() * cols.length) | 0]), 1, 190, 1.4); }
    }
    puff(k, x, y, vx, vy, size, life, grow, h, vh, tint) { if (k === 'f') this.put(1, x, h === undefined ? 4 : h, y, vx, vh === undefined ? 14 : vh, vy, size * .85, life, grow === undefined ? .9 : grow, tint ? this.col(tint) : this.col('#ffffff'), tint ? .8 : 0, -20, 1.3, rnd(0, TAU)); else { const g = rnd(.02, .06); this.put(2, x, h === undefined ? 6 : h, y, vx, vh === undefined ? 13 : vh, vy, size * .9, life, (grow || 1) + .7, { r: g, g: g * .92, b: g * 1.2 }, .5, -6, .7, rnd(0, TAU)); } }
    ring(x, y, r0, r1, col, life, w, h) { if (this.rg.length < 28) this.rg.push({ x, y, r0, r1, c: this.col(col), l: 0, m: life, h: h || .25 }); }
    seg(a, b, col, w, life) { const c = this.col(col); this.put(4, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, b[0] - a[0], b[1] - a[1], b[2] - a[2], w, life, 0, c, 1); }
    bolt(x1, y1, x2, y2, col, life, h1, h2) { h1 = h1 || 12; h2 = h2 === undefined ? 5 : h2; const n = 7, L = Math.hypot(x2 - x1, y2 - y1), k = Math.min(4, L * .16) + .6; let p = [x1, h1, y1]; for (let i = 1; i <= n; i++) { const t = i / n, j = i < n ? k : 0, q = [lerp(x1, x2, t) + rnd(-j, j), lerp(h1, h2, t) + rnd(-j, j), lerp(y1, y2, t) + rnd(-j, j)]; this.seg(p, q, col, .5, life || .09); if (i > 1 && i < n && Math.random() < .3) this.seg(p, [p[0] + rnd(-6, 6), p[1] + rnd(-4, 6), p[2] + rnd(-6, 6)], col, .28, life || .09); p = q; } }
    text(x, y, txt, col, big) { if (this.txt.length > 14) this.txt.shift(); this.txt.push({ x, y, h: 13, l: 0, m: big ? 1.25 : .9, txt, c: col, big, dx: rnd(-7, 7) }); }
    debris(x, y, col, n, spd, h) { n = Math.round(n * this.q); for (let i = 0; i < n; i++) { if (this.db.length >= 90) this.db.shift(); const a = rnd(0, TAU), s = rnd(.3, 1) * spd; this.db.push({ p: [x + rnd(-2, 2), h || 5, y + rnd(-2, 2)], v: [Math.cos(a) * s * .6, rnd(.4, 1) * spd * .55, Math.sin(a) * s * .6], r: [rnd(0, 6), rnd(0, 6), rnd(0, 6)], w: [rnd(-12, 12), rnd(-12, 12), rnd(-12, 12)], s: [rnd(1, 3.4), rnd(.6, 1.6), rnd(1, 2.6)], c: Math.random() < .55 ? hex(col) : hex('#2a2838'), l: 0, m: rnd(2.4, 4.6) }); } }
    skid(x, y, a, len, w, burn) { const i = this.sk = (this.sk + 1) % this.S; this.SA.array.set([x, y, a, len], i * 4); this.SB.array.set([this.time, w, burn ? 1 : 0], i * 3); this.SA.needsUpdate = this.SB.needsUpdate = true; }
    confetti(x, y, h, n, v) { for (let i = 0; i < n * this.q; i++) this.put(3, x + rnd(-6, 6), h, y + rnd(-6, 6), rnd(-1, 1) * v, rnd(.5, 1.2) * v, rnd(-1, 1) * v, rnd(.7, 1.3), rnd(3, 5.5), 0, this.col(['#ff2bd6', '#00d8ff', '#ffe600', '#39ff14', '#ff6a00', '#ffffff'][(Math.random() * 6) | 0]), 1, 30, 1.6, rnd(0, 6)); }
    explosion(x, y, col, size) {
      const k = size / 8; this.flash = Math.max(this.flash, .9); this.flashCol = col; this.shake = Math.max(this.shake, 1.25); this.kick = 1;
      this.ring(x, y, 2, 62 * k, '#ffffff', .55); this.ring(x, y, 1, 40 * k, col, .8); this.skid(x, y, rnd(0, 6), 15 * k, 15 * k, true);
      this.spark(x, y, 120, ['#ffffff', '#ffe9a0', col, '#ff8a00'], 260, undefined, 0, 1.5, 7);
      for (let i = 0; i < 46 * this.q; i++) { const a = rnd(0, TAU), s = rnd(0, 46); this.puff('f', x + Math.cos(a) * 3, y + Math.sin(a) * 3, Math.cos(a) * s, Math.sin(a) * s, rnd(7, 15) * k, rnd(.45, 1.1), .8, rnd(3, 9), rnd(10, 62)); }
      for (let i = 0; i < 30 * this.q; i++) { const a = rnd(0, TAU), s = rnd(4, 32); this.puff('m', x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(7, 14) * k, rnd(1.6, 3.2), 1.6, rnd(4, 12), rnd(12, 40)); }
      this.debris(x, y, col, 26, 150);
    }
    floor(x, y) { return x * x + y * y < this.R * this.R ? 0 : -29; }
    update(dt) {
      this.time += dt; const { P, V, L, M, C } = this; let n = this.n;
      for (let i = 0; i < n;) {
        const l = i * 4, j = i * 3; L[l] += dt;
        if (L[l] >= L[l + 1]) { n--; if (i !== n) { P.copyWithin(j, n * 3, n * 3 + 3); V.copyWithin(j, n * 3, n * 3 + 3); L.copyWithin(l, n * 4, n * 4 + 4); C.copyWithin(l, n * 4, n * 4 + 4); M.copyWithin(l, n * 4, n * 4 + 4); } continue; }
        if (M[l] < 3.5) {
          const f = Math.max(0, 1 - M[l + 2] * dt); V[j] *= f; V[j + 2] *= f; V[j + 1] = V[j + 1] * f - M[l + 1] * dt; P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt; if (M[l] > .5) M[l + 3] += dt * (M[l] > 2.5 ? 3 : .5);
          if (V[j + 1] < 0 && M[l] !== 2) { const y = this.floor(P[j], P[j + 2]) + .3; if (P[j + 1] < y && P[j + 1] > y - 6) { P[j + 1] = y; V[j + 1] *= M[l] > 2.5 ? 0 : -.42; V[j] *= .7; V[j + 2] *= .7; } }
        }
        i++;
      }
      this.n = n; this.p.length = n; this.g.instanceCount = n; for (const a of this.at) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      let k = 0; for (let i = this.rg.length - 1; i >= 0; i--) { const o = this.rg[i]; o.l += dt; if (o.l >= o.m) { this.rg.splice(i, 1); continue; } const u = o.l / o.m, r = lerp(o.r0, o.r1, 1 - (1 - u) * (1 - u)); ob.position.set(o.x, o.h, o.y); ob.rotation.set(0, 0, 0); ob.scale.set(r, 1, r); ob.updateMatrix(); this.rm.setMatrixAt(k, ob.matrix); this.rm.setColorAt(k, tc.copy(o.c).multiplyScalar((1 - u) * .7)); k++; }
      this.rm.count = k; this.rm.visible = k > 0; if (k) { this.rm.instanceMatrix.needsUpdate = true; this.rm.instanceColor.needsUpdate = true; }
      k = 0; for (let i = this.db.length - 1; i >= 0; i--) { const o = this.db[i]; o.l += dt; if (o.l > o.m) { this.db.splice(i, 1); continue; } o.v[1] -= 170 * dt; for (let q = 0; q < 3; q++) { o.p[q] += o.v[q] * dt; o.r[q] += o.w[q] * dt; } const y = this.floor(o.p[0], o.p[2]) + .4; if (o.p[1] < y && o.p[1] > y - 9 && o.v[1] < 0) { o.p[1] = y; o.v[1] *= -.38; o.v[0] *= .6; o.v[2] *= .6; o.w = o.w.map(w => w * .5); } const e = Math.min(1, (o.m - o.l) * 2); ob.position.set(...o.p); ob.rotation.set(...o.r); ob.scale.set(o.s[0] * e, o.s[1] * e, o.s[2] * e); ob.updateMatrix(); this.dm.setMatrixAt(k, ob.matrix); this.dm.setColorAt(k, o.c); k++; }
      this.dm.count = k; this.dm.visible = k > 0; if (k) { this.dm.instanceMatrix.needsUpdate = true; this.dm.instanceColor.needsUpdate = true; }
      for (let i = this.txt.length - 1; i >= 0; i--) { const o = this.txt[i]; o.l += dt; o.h += 14 * dt; if (o.l > o.m) this.txt.splice(i, 1); }
      this.sm.material.uniforms.t.value = this.time; this.sm.material.uniforms.R.value = this.R;
      this.shake *= Math.pow(.02, dt); this.flash *= Math.pow(.0005, dt); this.kick *= Math.pow(.01, dt);
    }
    draw() { }
  }
  const tc = new T.Color();
  const G = { T, V3, Q, hex, RND, store, keep, start, render, box, cyl, ball, tor, cone, ext, merge, metal, shader, ADD, canvas, once, FX3, ob, get env() { return env; }, get R() { return R; }, get ok() { return ok; }, last: null };
  return G;
})();
/* =============================================================
   LES ROBOTS EN 3D : chaque pièce choisie à l'atelier se voit sur le robot
   ============================================================= */
const Bot3 = (function () {
  const { T, hex, box, cyl, ball, tor, cone, ext, merge, metal, shader, ADD, once } = G3, P2 = Math.PI / 2;
  const BODY = { leger: [[10, 0], [2, -6], [-7, -6.5], [-8.2, -3], [-8.2, 3], [-7, 6.5], [2, 6]], equi: [[8, -4], [5.5, -7], [-6, -7], [-8, -5], [-8, 5], [-6, 7], [5.5, 7], [8, 4]], lourd: [[8.5, -5], [5, -8.5], [-5, -8.5], [-8.5, -5], [-8.5, 5], [-5, 8.5], [5, 8.5], [8.5, 5]] };
  const HB = { leger: 3.4, equi: 4.6, lourd: 6 };
  const K = '#1c1a28', K2 = '#34303f', ST = '#a8b0c0', DK = '#0b0a12';
  const lit = (c, k) => '#' + hex(c).lerp(hex('#ffffff'), k).getHexString(), dim = (c, k) => '#' + hex(c).multiplyScalar(k).getHexString();

  function wheel(r, w, col, turbo) {
    const p = [[cyl(r, r, w, 18), '#17151f', 0, 0, 0, 0, P2], [tor(r * .62, .16, 6, 20), col, 1, 0, 0, w * .5], [cyl(r * .55, r * .55, w + .1, 12), K2, 0, 0, 0, 0, P2], [cyl(r * .2, r * .2, w + .5, 8), ST, 0, 0, 0, 0, P2]];
    if (!turbo) for (let i = 0; i < 12; i++) { const a = i * TAU / 12; p.push([box(.9, .5, w * .98), '#2a2735', 0, Math.cos(a) * r, Math.sin(a) * r, 0, 0, 0, a + P2]); }
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5; p.push([box(r * .5, .25, .3), ST, 0, Math.cos(a) * r * .38, Math.sin(a) * r * .38, w * .48, 0, 0, a]); }
    return merge(p);
  }
  /* info : { eq, color, r } → groupe three.js, origine au sol, avant vers +x */
  function make(info) {
    const eq = info.eq, col = info.color === '#ffffff' ? '#dfe8ff' : info.color, neon = col, g = new T.Group(), D = g.userData, M = D.mat = metal({}), add = (geo, par, mat) => { const m = new T.Mesh(geo, mat || M); m.castShadow = true; m.layers.enable(1); (par || body).add(m); return m; };
    const root = new T.Group(), body = new T.Group(); root.scale.setScalar(info.r / 8); g.add(root); root.add(body); D.root = root; D.body = body; D.eq = eq; D.wheels = []; D.links = [];
    const hb = HB[eq.ch], y0 = eq.pr === 'chenilles' ? 1.5 : 1.7, top = y0 + hb, p = [];
    /* --- roues ou chenilles */
    if (eq.pr === 'chenilles') {
      const tr = [[-8.4, 1.2], [-7.2, 0], [7.2, 0], [8.4, 1.2], [8.4, 3], [6.6, 4.4], [-6.6, 4.4], [-8.4, 3]];
      for (const s of [-1, 1]) {
        p.push([ext(tr, 2.6, .3), '#14121c', 0, 0, .1, s * 7.6 + 1.3, -P2]); const w = [];
        for (let i = 0; i < 4; i++) p.push([cyl(1.35, 1.35, 3, 12), K2, 0, -5.4 + i * 3.6, 2.1, s * 7.6, P2], [tor(.8, .14, 5, 14), neon, 1, -5.4 + i * 3.6, 2.1, s * 9.15]);
        for (let i = 0; i < 8; i++) { w.push([box(.55, .4, 3.2), '#3b3748', 0, -7 + i * 2, .15, 0]); w.push([box(.55, .4, 3.2), '#3b3748', 0, -7 + i * 2, 4.55, 0]); }
        const a = add(merge(w.filter((_, i) => i % 2 === 0))), b = add(merge(w.filter((_, i) => i % 2))); a.position.z = b.position.z = s * 7.6; D.links.push([a, b, s]);
        p.push([box(13, .5, 1.1), dim(col, .55), 0, 0, 5, s * 7.6]);
      }
    } else {
      const tu = eq.pr === 'turbo', r = tu ? 2.35 : 2.9, w = tu ? 2 : 2.8, W = wheel(r, w, neon, tu);
      for (const s of [-1, 1]) for (const x of [-5, 5]) { const m = add(W, root); m.position.set(x, r, s * (tu ? 7.4 : 7.8)); if (s < 0) m.rotation.y = Math.PI; D.wheels.push([m, s, r]); p.push([box(tu ? 3 : 4.2, .5, 2.4), dim(col, .5), 0, x, r * 2 + .1, s * 7.2]); }
      if (tu) for (const s of [-1, 1]) { p.push([cyl(1.15, 1.5, 3.6, 14), ST, 0, -8.6, y0 + 2, s * 2.2, 0, 0, P2], [tor(1.45, .2, 6, 18), '#59c8ff', 1.4, -10.4, y0 + 2, s * 2.2, 0, P2], [cyl(1, .2, .6, 12), '#8fe0ff', 1.2, -10.1, y0 + 2, s * 2.2, 0, 0, P2]); }
    }
    /* --- carrosserie à étages */
    const B = BODY[eq.ch];
    p.push([ext(B, hb * .5, .35, .9), K, 0, 0, y0], [ext(B, .34, 0, .925), neon, 1.05, 0, y0 + hb * .5 - .1], [ext(B, hb * .52, .5, .88), dim(col, .62), 0, 0, y0 + hb * .48], [ext(B, .7, .2, .55), K2, 0, -.6, top - .1]);
    for (const s of [-1, 1]) p.push([box(7, .16, .34), neon, .9, -1.4, top + .03, s * (eq.ch === 'lourd' ? 6 : 4.6)], [box(2.6, .3, .8), DK, 0, -4.6, top + .1, s * 3], [box(2.2, .34, .14), ST, 0, -4.6, top + .14, s * 3.2], [box(2.2, .34, .14), ST, 0, -4.6, top + .14, s * 2.8]);
    /* le cœur lumineux et les yeux : un vrai caractère */
    p.push([ball(1.7, 16), lit(col, .25), 1.1, -1.4, top + .5, 0, 0, 0, 0, 1, .62, 1], [tor(1.95, .3, 8, 24), ST, 0, -1.4, top + .55, 0, P2]);
    const ex = eq.ch === 'leger' ? 5.4 : 7.05, ey = y0 + hb * (eq.ch === 'leger' ? .78 : .8), ez = eq.ch === 'leger' ? 1.9 : 2.3;
    for (const s of [-1, 1]) p.push([box(.5, 1.25, 2.3), DK, 0, ex, ey, s * ez, s * .32, eq.ch === 'leger' ? s * -.85 : 0], [box(.6, .62, 1.7), lit(col, .55), 1.7, ex + .08, ey, s * ez, s * .32, eq.ch === 'leger' ? s * -.85 : 0]);
    if (eq.ch === 'leger') p.push([ext([[-3, 0], [3.2, 0], [3.6, .4], [.4, 3.6]], .35, .08), col, .15, -4.6, top, .18, -P2, 0, 0]);
    if (eq.ch === 'lourd') for (const s of [-1, 1]) p.push([cyl(.8, .95, 4.4, 10), ST, 0, -6.2, top + 1.6, s * 4.4, 0, 0, .2], [tor(.82, .16, 6, 14), '#ff8a30', 1, -6.62, top + 3.75, s * 4.4, P2, 0, 0], [box(3, 1.2, 3), K2, 0, 5.6, y0 + 1, s * 6.2, 0, s * -.75]);
    /* --- blindage */
    if (eq.ar === 'plaques' || eq.ar === 'blindage') {
      const h = eq.ar === 'blindage', c = h ? '#7d8798' : lit(dim(col, .75), .18), t = h ? 1.25 : .6;
      for (const s of [-1, 1]) {
        p.push([box(4.6, hb * .8, t), c, 0, 6.5, y0 + hb * .45, s * 5.6, s * -.22, s * -.86], [box(9.5, 2.6, t), c, 0, -1.4, top - .5, s * 6.6, s * -.62]);
        if (h) { p.push([box(t, hb * .8, 5), c, 0, -8.5, y0 + hb * .5, s * 2.9], [box(9.6, .3, .3), neon, 1, -1.4, top + .8, s * 6.1]); for (let i = 0; i < 4; i++) p.push([ball(.42, 7), '#d8dee8', 0, -5 + i * 2.5, top + .3, s * 7.2]); for (const x of [-6, -1.4, 3.2]) p.push([cone(.6, 2.1, 6), '#cfd6e2', 0, x, top - .7, s * 8, s * P2]); }
      }
    }
    if (eq.ar === 'bouclier') {
      p.push([tor(3, .22, 6, 24), '#59a8ff', 1.3, -1.4, top + .2, 0, P2]); for (let i = 0; i < 4; i++) { const a = i * P2 + .78; p.push([cyl(.3, .45, 1.6, 8), ST, 0, -1.4 + Math.cos(a) * 3, top + .8, Math.sin(a) * 3], [ball(.45, 8), '#8fc4ff', 1.4, -1.4 + Math.cos(a) * 3, top + 1.8, Math.sin(a) * 3]); }
      D.dome = add(once('dome', () => ball(1, 32)), g, shader({ t: { value: 0 }, k: { value: 1 }, hit: { value: 0 } }, 'varying vec3 n,v,o;void main(){n=normalMatrix*normal;o=position;vec4 p=modelViewMatrix*vec4(position,1.);v=-p.xyz;gl_Position=projectionMatrix*p;}', 'uniform float t,k,hit;varying vec3 n,v,o;void main(){float f=1.-abs(dot(normalize(n),normalize(v)));vec2 q=vec2(atan(o.z,o.x)*4.,o.y*5.);q.x+=mod(floor(q.y),2.)*.5;vec2 c=abs(fract(q)-.5);float e=smoothstep(.40,.49,max(c.x,c.y));float w=.6+.4*sin(o.y*9.-t*5.);gl_FragColor=vec4(vec3(.16,.45,1.)*(pow(f,2.2)*.8+e*.16*w+hit*.7)*k,1.);}', Object.assign({ side: T.FrontSide }, ADD))); D.dome.castShadow = false; D.dome.position.y = 3.5; D.dome.scale.set(info.r * 1.62, info.r * 1.3, info.r * 1.62);
    }
    /* --- capteur */
    if (eq.se === 'ultra') p.push([box(.5, 1.9, 4.6), '#1a5a9a', 0, ex + .4, y0 + hb * .36, 0], ...[-1, 1].flatMap(s => [[cyl(.86, .86, 1, 14), ST, 0, ex + .95, y0 + hb * .36, s * 1.25, 0, 0, P2], [cyl(.55, .55, 1.06, 12), '#10202c', .1, ex + .97, y0 + hb * .36, s * 1.25, 0, 0, P2]]));
    if (eq.se === 'radar') { p.push([cyl(.35, .5, 2, 8), ST, 0, -5.2, top + 1, 0]); D.radar = add(merge([[ext([[-.3, -2.7], [.5, -1.6], [.8, 0], [.5, 1.6], [-.3, 2.7], [-.5, 2.6], [.1, 0], [-.5, -2.6]], 1.7, .1), '#ffe600', .22, 0, 0, 0], [cyl(.18, .18, 1.6, 6), ST, 0, 1.1, .85, 0, 0, 0, P2], [ball(.35, 8), '#fff080', 1.5, 1.9, .85, 0]])); D.radar.position.set(-5.2, top + 2, 0); }
    if (eq.se === 'lidar') { p.push([cyl(1.5, 1.7, .8, 18), K2, 0, -5, top + .4, 0]); D.radar = add(merge([[cyl(1.35, 1.35, 1.5, 18), DK, 0], [tor(1.36, .12, 6, 20, 1.6), '#ff3355', 2, 0, .2, 0, P2, 0, -.8], [ball(.4, 8), '#ff3355', 2, 1.25, .2, 0]])); D.radar.position.set(-5, top + 1.6, 0); D.fast = true; }
    /* --- arme */
    const w = eq.wp, arm = D.arm = new T.Group(); body.add(arm);
    if (w === 'pelle') { const q = []; for (let i = 0; i < 8; i++) q.push([box(.5, 4.6, 1.95), i % 2 ? '#15131c' : '#d08c00', 0, .35, 2.1, -6.8 + i * 1.95, 0, 0, .42]); q.push([box(3.2, .35, 15.6), ST, 0, 2.2, .3, 0, 0, 0, -.06], [box(.3, .34, 15.6), lit(col, .3), 1.4, 3.8, .3, 0]); for (const s of [-1, 1]) q.push([box(5, 1, 1), K2, 0, -2, 2.2, s * 4]); add(merge(q), arm); arm.position.set(9.6, 0, 0); }
    if (w === 'pique') { add(merge([[cyl(1.5, 1.9, 2.4, 10), K2, 0, 0, 0, 0, 0, 0, P2], [cyl(.55, .8, 4, 10), '#5a5468', 0, 3, 0, 0, 0, 0, -P2], [cone(.95, 8, 8), '#e6eefc', .06, 8.4, 0, 0, 0, 0, -P2], [tor(1.2, .24, 6, 18), '#ff3355', 1.5, 4.6, 0, 0, 0, P2], ...[-1, 1].map(s => [cone(.5, 3.6, 7), '#e6eefc', .05, 4.4, -.2, s * 2.6, 0, s * -.24, -P2]), [box(1, 1, 5.4), K2, 0, 2, -.2, 0]]), arm); arm.position.set(7.4, y0 + 1.2, 0); }
    if (w === 'marteau') { p.push([box(3, 3, 5.4), K2, 0, -3.2, top + 1, 0]); add(merge([[cyl(1.5, 1.5, 6, 14), ST, 0, 0, 0, 0, P2], [box(15, 1.3, 1.7), '#4a4558', 0, 7, 0, 0], [box(14, .24, 1.8), neon, 1, 7, .7, 0], [box(4.6, 6.4, 6), '#8a93a6', 0, 15.6, -.6, 0], [box(4.8, .8, 6.2), neon, 1.1, 15.6, .6, 0], [box(4.2, 1.1, 5.4), '#e0e6f2', 0, 15.6, -4.2, 0], ...[-1, 1].flatMap(a => [-1, 1].map(b => [cone(.55, 1.2, 6), '#ffffff', 0, 15.6 + a * 1.2, -5.2, b * 1.6, Math.PI]))]), arm); arm.position.set(-3.2, top + 2, 0); }
    if (w === 'catapulte') { p.push([box(3, 1.6, 9), K2, 0, 3.4, top + .5, 0], [cyl(.55, .55, 9.6, 10), ST, 0, 3, top + 1.4, 0, P2]); add(merge([[box(13, .6, 10), dim(col, .55), 0, 6.5, 0, 0], [box(1.2, .8, 10.2), '#ffc400', .3, 12.6, 0, 0], ...[-3.4, 0, 3.4].map(z => [box(12, .22, .5), neon, 1, 6.4, .36, z]), ...[-1, 1].map(s => [box(13, 1.6, .5), '#565064', 0, 6.4, .5, s * 5])]), arm); D.piston = add(merge([[cyl(.5, .5, 1, 8), '#d8dee8', 0, 0, .5, 0]])); D.piston.position.set(5.5, top - .4, 0); arm.position.set(3, top + 1.4, 0); }
    if (w === 'lame') {
      p.push(...[-1, 1].flatMap(s => [[box(8, 1.8, 1.1), '#565064', 0, 8.6, 5, s * 2.2, 0, 0, .12], [cyl(.9, .9, .6, 12), neon, .8, 11.4, 5.6, s * 2.9, P2]])); const q = [[cyl(4.9, 4.9, .9, 32), '#c4cfdf', 0, 0, 0, 0, P2], [cyl(1.6, 1.6, 2.6, 16), K2, 0, 0, 0, 0, P2], [tor(3.5, .2, 6, 28), '#20e8ff', 1.4, 0, 0, .5], [tor(3.5, .2, 6, 28), '#20e8ff', 1.4, 0, 0, -.5]]; for (let i = 0; i < 9; i++) { const a = i * TAU / 9; q.push([box(2.4, 1.5, 1), '#eef4ff', .06, Math.cos(a) * 5.2, Math.sin(a) * 5.2, 0, 0, 0, a + .6]); }
      add(merge(q), arm); arm.position.set(11.4, 5.9, 0); D.blur = add(once('blur', () => new T.RingGeometry(1.6, 6.5, 40)), body, shader({ k: { value: 0 }, t: { value: 0 } }, 'varying vec2 u;void main(){u=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'uniform float k,t;varying vec2 u;void main(){float r=length(u),a=atan(u.y,u.x);float w=.55+.45*sin(a*3.+t*31.);gl_FragColor=vec4(mix(vec3(.2,.9,1.),vec3(1.),smoothstep(5.,6.4,r))*(.18+.5*smoothstep(4.6,6.2,r)*smoothstep(6.5,6.3,r))*w*k,1.);}', Object.assign({ side: T.DoubleSide }, ADD))); D.blur.castShadow = false; D.blur.position.copy(arm.position);
    }
    if (w === 'flammes') { for (const s of [-1, 1]) p.push([cyl(1.7, 1.7, 6.4, 14), '#d84a10', 0, -4.2, top + 1.9, s * 3.4, 0, 0, P2], [ball(1.7, 12), '#d84a10', 0, -1, top + 1.9, s * 3.4], [tor(1.74, .22, 6, 18), '#ffb030', .9, -3.2, top + 1.9, s * 3.4, 0, P2], [cyl(.35, .35, 7, 8), '#7a7488', 0, 3, top + 1.2, s * 2, 0, 0, P2 + .08]); add(merge([[cyl(1.15, 1.7, 8, 14), '#4a4558', 0, 0, 0, 0, 0, 0, -P2], [cyl(1.9, 1.4, 2, 14), '#8a4020', 0, 4.4, 0, 0, 0, 0, -P2], [tor(1.9, .28, 6, 18), '#ff7a00', 1.6, 5.3, 0, 0, 0, P2], [ball(.4, 8), '#ffd070', 2, 5.6, -1.7, 0], [box(3, 2.2, 3.4), K2, 0, -2.6, 0, 0]]), arm); arm.position.set(7.4, top + .6, 0); }
    if (w === 'tesla') { const q = [[cyl(2.6, 3, 1, 20), K2, 0, 0, .4, 0], [cyl(1, 1.3, 6.4, 12), '#241e34', 0, 0, 3.8, 0]]; for (let i = 0; i < 8; i++) q.push([tor(1.5 - i * .045, .2, 6, 18), i % 2 ? '#c8703a' : '#7aa8ff', i % 2 ? 0 : .9, 0, 1.4 + i * .68, 0, P2]); q.push([tor(2.3, .85, 10, 26), '#b8c4dc', .06, 0, 7.6, 0, P2], [ball(1.1, 14), '#cfe0ff', 2, 0, 8.6, 0]); add(merge(q), arm); arm.position.set(1.2, top + .3, 0); D.coil = top + 9; }
    if (w === 'tesla' && D.radar) D.radar.position.x -= .8;
    D.hull = add(merge(p)); D.top = top; D.ph = [0, 0]; D.tilt = [0, 0, 0, 0]; D.spin = 0; g.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); return g;
  }
  /* pose le robot selon l'état du combat */
  function pose(g, r, dt, t, o) {
    o = o || {}; const D = g.userData, U = D.mat.userData.U, dead = !!o.dead, air = r.air || 0, fall = r.fall || 0;
    g.position.set(r.x, 0, r.y); g.rotation.set(0, -r.a, 0); D.root.position.y = 0; D.root.rotation.set(0, 0, 0);
    if (air > 0) { D.root.position.y = Math.sin(air * Math.PI) * 24; const s = air * TAU; D.root.rotation.set(Math.sin(r.a * 3) * s * .5, 0, s); }
    if (fall > 0) { const q = fall * .9; g.position.y = -Math.min(29, 46 * q * q); D.root.rotation.set(q * 2.2 * (r.i % 2 ? 1 : -1), 0, -q * 2.4); }
    if (o.lying) { g.position.y = -26; D.root.rotation.set(2.5, 0, .5); }
    U.dead.value += ((dead ? 1 : 0) - U.dead.value) * Math.min(1, dt * 6); U.hot.value = r.fl & 2 ? .1 + .08 * Math.sin(t * 23) : Math.max(0, U.hot.value - dt * .4);
    /* suspension : le châssis penche quand il accélère ou reçoit un coup */
    const T2 = D.tilt, k = 90, c = 9; T2[2] += (-T2[0] * k - T2[2] * c) * dt; T2[3] += (-T2[1] * k - T2[3] * c) * dt; T2[0] += T2[2] * dt; T2[1] += T2[3] * dt; T2[0] = clampf(T2[0], -.3, .3); T2[1] = clampf(T2[1], -.3, .3);
    D.body.rotation.set(T2[1], 0, T2[0]); D.body.position.y = dead ? -.7 : (Math.abs(r.ml || 0) + Math.abs(r.mr || 0) > 10 ? Math.sin(t * 47 + g.id) * .06 : 0); if (dead) D.body.rotation.x = .12;
    const v = [r.ml || 0, r.mr || 0]; for (const i of [0, 1]) if (!dead) D.ph[i] += v[i] / 100 * 90 * dt * (o.roll === undefined ? 1 : o.roll);
    for (const [m, s, R] of D.wheels) m.rotation.z = (s < 0 ? 1 : -1) * D.ph[s < 0 ? 0 : 1] / R; for (const [a, b, s] of D.links) { const q = ((D.ph[s < 0 ? 0 : 1] % 2) + 2) % 2; a.position.x = 1 - q; b.position.x = q - 1; }
    if (D.radar && !dead) D.radar.rotation.y = D.fast ? t * 9 : Math.sin(t * 3.2) * .8;
    const wa = r.wa || 0, w = D.eq.wp, A = D.arm;
    if (w === 'marteau') A.rotation.z = dead ? -.2 : wa < 0 ? 1.95 - wa * .35 : lerp(1.95, -.42, Math.min(1, wa * 1.15));
    if (w === 'catapulte') { const q = wa > 0 ? wa * 1.15 : wa * .05; A.rotation.z = q; D.piston.scale.y = 1 + Math.sin(Math.max(0, q)) * 4.4; }
    if (w === 'lame') { D.spin += (r.spin || 0) * 42 * dt; A.rotation.z = -D.spin; const b = D.blur.material.uniforms; b.k.value = dead ? 0 : Math.max(0, (r.spin || 0) - .3) * 1.4; b.t.value = t; }
    if (w === 'flammes') A.rotation.y = r.fl & 4 ? Math.sin(t * 40) * .02 : 0;
    if (w === 'pique') A.position.x = 7.4 + (o.demo ? Math.max(0, Math.sin(t * 5)) * 2 : 0);
    if (D.dome) { const u = D.dome.material.uniforms; u.t.value = t; u.k.value = dead || fall ? 0 : (r.sh || 0) > 0 ? .45 + .55 * r.sh / 100 : 0; u.hit.value *= Math.pow(.004, dt); D.dome.visible = u.k.value > 0; D.dome.position.y = 3.5 + D.root.position.y; }
  }
  function kick(g, ang, a, p) { const rel = ang - a, k = Math.min(6, 1 + p * .16), T2 = g.userData.tilt; T2[2] += Math.cos(rel) * -k; T2[3] += Math.sin(rel) * k; }
  function dispose(g) { g.traverse(o => { if (o.isMesh && !o.geometry.userData.keep) { if (o.geometry.type !== 'SphereGeometry' && o.geometry.type !== 'RingGeometry') o.geometry.dispose(); o.material.dispose(); } }); if (g.parent) g.parent.remove(g); }
  /* petite scène de studio : portrait de l'atelier et vignettes */
  let st = null;
  function studio() {
    if (st) return st; const s = new T.Scene(); s.environment = G3.env; s.background = hex('#0c0720'); const cam = new T.PerspectiveCamera(30, 1, 1, 400), k = new T.DirectionalLight('#ffffff', 2.6); k.position.set(20, 40, 25); const a = new T.DirectionalLight('#00d8ff', 2.4), b = new T.DirectionalLight('#ff2bd6', 2.4); a.position.set(-30, 12, -20); b.position.set(25, 10, -30);
    const pod = new T.Mesh(merge([[cyl(17, 18, 2, 64), '#171227', 0, 0, -1.05, 0], [tor(17, .22, 8, 80), '#ffffff', .9, 0, -.1, 0, P2], [tor(13, .1, 6, 70), '#8860ff', .8, 0, 0, 0, P2]]), metal({ rough: .3 })); s.add(k, a, b, new T.HemisphereLight('#8090ff', '#201030', .9), pod); return st = { s, cam, pod };
  }
  const thumbs = {};
  function thumb(eq, color, size) {
    const k = [eq.ch, eq.pr, eq.wp, eq.ar, eq.se, color].join(); if (thumbs[k]) return thumbs[k]; const c = document.createElement('canvas'); c.width = size || 200; c.height = Math.round(c.width * .72); const q = studio(), g = make({ eq, color, r: { leger: 7, equi: 8, lourd: 9 }[eq.ch] }); q.s.add(g); pose(g, { x: 0, y: 0, a: 0, fl: 1, spin: 0, wa: 0, sh: 60 }, .001, .4); q.pod.visible = true; const bg = q.s.background; q.s.background = hex(color).multiplyScalar(.1).add(hex('#0a0618')); q.cam.fov = 30; q.cam.aspect = c.width / c.height; q.cam.position.set(44, 27, 34); q.cam.lookAt(1.5, 6, 0); q.cam.updateProjectionMatrix(); G3.render(q.s, q.cam, c.getContext('2d'), c.width, c.height, { less: 1 }); q.s.background = bg; q.s.remove(g); dispose(g); return thumbs[k] = c;
  }
  return { make, pose, kick, dispose, studio, thumb };
})();

/* portrait de l'atelier : le robot tourne sur son podium, on peut le faire tourner au doigt */
class Portrait3D {
  constructor(canvas) {
    this.cv = canvas; this.g = canvas.getContext('2d'); this.info = null; this.t0 = this.last = performance.now(); this.ya = .6; this.vy = .35; this.pi = .42; let d = null; canvas.style.cursor = 'grab'; canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => { d = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointermove', e => { if (!d) return; this.ya -= (e.clientX - d[0]) * .012; this.pi = clampf(this.pi + (e.clientY - d[1]) * .008, .08, 1.25); d = [e.clientX, e.clientY]; this.vy = 0; }); const up = () => { d = null; setTimeout(() => { if (!d) this.vy = .35; }, 2500); }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    this.fx = new G3.FX3(Bot3.studio().s); this.fx.mesh.visible = false; requestAnimationFrame(t => this.loop(t));
  }
  set(info) { const k = JSON.stringify([info.eq, info.color, info.r]); if (k !== this.k) { this.k = k; if (this.bot) Bot3.dispose(this.bot); this.bot = Bot3.make(info); this.born = performance.now(); } this.info = info; }
  loop(now) {
    requestAnimationFrame(t => this.loop(t)); const cv = this.cv; if (!cv.isConnected || !cv.offsetParent || !this.bot || document.hidden) { this.last = now; return; }
    const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; const w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const S = Bot3.studio(), T = (now - this.t0) / 1000, cyc = T % 4, i = this.info, on = cyc > 1.4 && cyc < 2.9; this.ya += this.vy * dt; S.s.add(this.bot);
    const st = { x: 0, y: 0, a: 0, wa: cyc > 3.2 ? (cyc < 3.4 ? -(cyc - 3.2) * 5 : cyc < 3.7 ? 1 - (cyc - 3.4) / .3 : 0) : 0, spin: on ? 1 : .25, fl: 1 | (on ? 12 : 0), sh: 100, ml: 40, mr: 40 }; Bot3.pose(this.bot, st, dt, T, { roll: .35, demo: true });
    const e = Math.min(1, (now - this.born) / 260); this.bot.scale.setScalar(.8 + .2 * e + Math.sin(e * Math.PI) * .08); const f = this.fx, k = i.r / 8, D = this.bot.userData; f.mesh.visible = true;
    if (on && i.eq.wp === 'flammes') for (let q = 0; q < 2; q++) f.puff('f', 13.5 * k, 0, rnd(70, 100), rnd(-6, 6), rnd(1.8, 3), rnd(.16, .26), 1.6, (D.top + .6) * k, 0); if (on && i.eq.wp === 'tesla' && Math.random() < .5) { const a = rnd(0, TAU); f.bolt(1.2 * k, 0, Math.cos(a) * 14, Math.sin(a) * 14, '#7aa8ff', .08, D.coil * k, .5); }
    if (i.eq.pr === 'turbo') for (const s of [-1, 1]) f.puff('f', -10.6 * k, s * 2.2 * k, -40, 0, 1.1, .12, .3, 3.7 * k, 0, '#4aa8ff'); f.update(dt);
    S.s.background = G3.hex(i.color).multiplyScalar(.09).add(G3.hex('#0a0618')); const c = S.cam, d = 66 * i.r / 8 * (i.eq.wp === 'marteau' || i.eq.wp === 'pique' ? 1.12 : 1); c.fov = 30; c.aspect = w / h; c.position.set(Math.cos(this.ya) * Math.cos(this.pi) * d, 5 + Math.sin(this.pi) * d, Math.sin(this.ya) * Math.cos(this.pi) * d); c.lookAt(1.5, 6, 0); c.updateProjectionMatrix(); G3.render(S.s, c, this.g, w, h); S.s.remove(this.bot); f.mesh.visible = false;
  }
}
/* =============================================================
   LES DÉCORS : plateau télé, dohyo, gradins, public, projecteurs
   ============================================================= */
const DECORS = {
  stade: { nom: 'Le stade néon', c1: '#00f0ff', c2: '#ff2bd6', top: '#0a0530', hor: '#3a1070', floor: ['#241a4a', '#120b2a'], amb: 1, key: '#ffffff', pit: 0, tiers: 8, txt: '★ SUMO NÉON ★ EN DIRECT ★ QUE LE MEILLEUR PROGRAMME GAGNE ★ ', splash: ['#00f0ff', '#ff2bd6', '#ffffff'] },
  carnac: { nom: 'Les menhirs de Carnac', c1: '#ffb040', c2: '#ff5a3c', top: '#241a58', hor: '#ff8a4a', floor: ['#5a4a3c', '#2e2420'], amb: 1.5, key: '#ffd8a8', pit: 1, tiers: 4, txt: '★ KARNAG ARENA ★ LES MENHIRS NE BOUGENT PAS, EUX ★ GRAND PARDON DES ROBOTS ★ ', splash: ['#ffe0a0', '#c89860', '#ffffff'] },
  volcan: { nom: 'Le volcan', c1: '#ff7a1a', c2: '#ffd23a', top: '#12040a', hor: '#7a1a08', floor: ['#3a2020', '#1a0c0c'], amb: .9, key: '#ffe0c0', pit: 2, tiers: 5, txt: '★ ARÈNE DU VOLCAN ★ ATTENTION, LE SOL EST CHAUD ★ TOMBER EST DÉCONSEILLÉ ★ ', splash: ['#ffd23a', '#ff5a10', '#ffffff'] },
  banquise: { nom: 'La banquise', c1: '#6ff0ff', c2: '#7dff9a', top: '#041838', hor: '#2a6a9a', floor: ['#5f93b4', '#28587c'], amb: .85, key: '#c4dcec', pit: 3, tiers: 5, txt: '★ BANQUISE ARENA ★ PRÉVOIR UNE PETITE LAINE ★ L\'EAU EST À 2 DEGRÉS ★ ', splash: ['#bff4ff', '#ffffff', '#6ad8ff'] },
};
const Stage3 = (function () {
  const { T, V3, hex, RND, box, cyl, ball, tor, cone, merge, metal, shader, ADD, canvas, once } = G3, P2 = Math.PI / 2, PIT = -30, all = {};
  const BV = 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}';
  const NTX = () => once('ntx', () => { const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), r = RND(77); for (let i = 0; i < n * n; i++) { im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = r() * 256; im.data[i * 4 + 3] = 255; } g.putImageData(im, 0, 0); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t; });
  const NOISE = 'uniform sampler2D nt;float h1(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return texture2D(nt,(i+f+.5)/256.).r;}float fb(vec2 p){return ns(p)*.55+ns(p*2.1+7.)*.28+ns(p*4.3+3.)*.17;}';
  const trisk = (g, x, y, r, lw) => { g.lineWidth = lw; g.lineCap = 'round'; for (let k = 0; k < 3; k++) { g.beginPath(); for (let i = 0; i <= 60; i++) { const u = i / 60, a = k * TAU / 3 + u * 4.6, q = r * .5 * (1 - u * .82), cx = x + Math.cos(k * TAU / 3 + .5) * r * .5, cy = y + Math.sin(k * TAU / 3 + .5) * r * .5; g.lineTo(cx + Math.cos(a + 3.6) * q, cy + Math.sin(a + 3.6) * q); } g.stroke(); } };

  class Stage {
    constructor(id) {
      const D = this.D = DECORS[id] || DECORS.stade, s = this.scene = new T.Scene(); this.id = id; s.environment = G3.env; s.background = hex(D.hor).multiplyScalar(.3);
      const U = this.U = { t: { value: 0 }, R: { value: 100 }, LW: { value: 11 }, warn: { value: 0 }, hype: { value: 0 }, A: { value: hex(D.c1) }, B: { value: hex(D.c2) }, mir: { value: null }, mm: { value: new T.Matrix4() }, mk: { value: 0 }, nt: { value: NTX() }, sg: { value: 0 } };
      this.mirror = { mir: U.mir, mm: U.mm, mk: U.mk };
      const L = o => { o.layers.enable(1); s.add(o); return o; };
      L(new T.HemisphereLight(hex(D.top).lerp(hex('#c8d0ff'), .55), hex(D.hor).lerp(hex('#302040'), .5), 1.05 * D.amb));
      const k = this.key = L(new T.SpotLight(D.key, 5.2, 0, .62, .5, 0)); k.position.set(50, 190, 70); k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.camera.near = 90; k.shadow.camera.far = 330; k.shadow.bias = -.0006; k.shadow.normalBias = .6; s.add(k.target);
      const a = this.la = L(new T.DirectionalLight(D.c1, 1)), b = this.lb = L(new T.DirectionalLight(D.c2, 1)); a.position.set(-80, 40, -60); b.position.set(80, 36, -70);
      this.boom = L(new T.PointLight('#ff9a40', 0, 170, 1.2)); this.boom.position.set(0, 14, 0);
      this.roof = new T.Group(); s.add(this.roof); this.sky(); this.pit(); this.dohyo(); this.stands(); this.crowd(); this.lights(); if (this['deco_' + id]) this['deco_' + id](); this.screens();
    }
    sky() {
      const D = this.D, k = D.pit; const m = new T.Mesh(new T.SphereGeometry(900, 32, 20), shader({ a: { value: hex(D.top) }, b: { value: hex(D.hor) }, t: this.U.t, nt: this.U.nt }, 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', `uniform vec3 a,b;uniform float t;varying vec3 d;${NOISE}void main(){vec3 n=normalize(d);float h=max(0.,n.y);vec3 c=mix(b,a,pow(h,.42));
        ${k === 1 ? 'vec3 s=normalize(vec3(-.75,.13,-.65));float q=max(0.,dot(n,s));c+=vec3(1.6,.9,.35)*smoothstep(.9962,.9968,q)+vec3(1.,.42,.15)*pow(q,14.)*.55;float cl=fb(vec2(atan(n.z,n.x)*5.,n.y*22.));c=mix(c,vec3(1.,.5,.4),smoothstep(.52,.8,cl)*.45*smoothstep(.0,.12,h)*smoothstep(.6,.2,h));' : ''}
        ${k === 2 ? 'c+=vec3(.8,.16,.02)*pow(fb(vec2(atan(n.z,n.x)*4.,n.y*7.-t*.06)),2.5)*smoothstep(.7,0.,h);' : ''}
        ${k === 3 || k === 0 ? `float x=atan(n.z,n.x);for(int i=0;i<2;i++){float f=float(i);float y=.26+f*.13+.07*sin(x*3.+t*.11+f*2.)+.03*sin(x*7.-t*.2);float v=smoothstep(y-.012,y,h)*exp(-(h-y)*9.);c+=mix(vec3(.05,1.,.55),vec3(.5,.2,1.),clamp((h-y)*4.,0.,1.))*v*(.35+.65*ns(vec2(x*26.+t*.3,f)))*${k === 3 ? '.75' : '.0'};}` : ''}
        vec2 q2=vec2(atan(n.z,n.x)*60.,n.y*70.);float st=step(.988,h1(floor(q2)))*smoothstep(.45,.0,length(fract(q2)-.5));c+=st*(.5+.5*sin(t*2.+h1(floor(q2))*40.))*smoothstep(.12,.4,h)*${k === 1 ? '.25' : '.8'};gl_FragColor=vec4(c,1.);}`, { side: T.BackSide, depthWrite: false })); m.renderOrder = 50; this.scene.add(m);
    }
    pit() {
      const D = this.D, k = D.pit, f = [
        'vec2 g=abs(fract(w.xz/12.)-.5);float e=smoothstep(.46,.5,max(g.x,g.y));float r=length(w.xz);c=vec3(.012,.008,.03)+A*e*.22+B*pow(max(0.,sin(r*.09-t*2.)),18.)*.5;',
        'float n=fb(w.xz*.09);c=mix(vec3(.05,.035,.03),vec3(.11,.14,.04),smoothstep(.4,.62,n))*(.6+.7*ns(w.xz*1.3));',
        'vec2 p=w.xz*.035;float n=fb(p+vec2(fb(p*1.7+t*.05),fb(p*1.4-t*.06))*1.6);float v=smoothstep(.40,.60,n);c=mix(vec3(.85,.17,.015)*(1.+.4*sin(t*1.5+n*20.)),vec3(.05,.01,.01),v)+vec3(.8,.42,.05)*smoothstep(.05,.0,abs(n-.4))*.6;',
        'vec2 p=w.xz*.05;float n=fb(p+vec2(t*.12,sin(t*.2))),m=fb(p*2.3-t*.1);float i=smoothstep(.56,.6,fb(w.xz*.028+3.));c=mix(vec3(.005,.05,.10)+vec3(.1,.5,.7)*pow(n*m*2.2,3.),vec3(.42,.66,.8),i*.8);'][k];
      const m = new T.Mesh(new T.CircleGeometry(168, 64), shader(this.U, BV, `uniform float t;uniform vec3 A,B;varying vec3 w;${NOISE}void main(){vec3 c;${f}c*=.35+.65*smoothstep(20.,120.,length(w.xz));gl_FragColor=vec4(c,1.);}`)); m.rotation.x = -P2; m.position.y = PIT; this.scene.add(m);
      /* murs de la fosse et écrans LED qui défilent */
      const wall = new T.Mesh(new T.CylinderGeometry(162, 164, 24, 72, 1, true), new T.MeshLambertMaterial({ color: D.floor[1], side: T.BackSide })); wall.position.y = PIT + 12; this.scene.add(wall);
      const tx = canvas(4096, 128, (g, W, H) => { g.fillStyle = '#05030c'; g.fillRect(0, 0, W, H); g.font = '900 88px Impact,"Arial Black",sans-serif'; g.textBaseline = 'middle'; const w = g.measureText(D.txt).width, n = Math.max(1, Math.floor(W / w)); g.save(); g.scale(W / (w * n), 1); for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? D.c2 : D.c1; g.fillText(D.txt, i * w, H / 2 + 4); } g.restore(); g.fillStyle = 'rgba(0,0,0,.45)'; for (let y = 0; y < H; y += 5) g.fillRect(0, y, W, 2); }, { wrapS: T.RepeatWrapping }); this.led = tx; tx.repeat.x = -2;
      const led = new T.Mesh(new T.CylinderGeometry(160, 160, 12, 96, 1, true), new T.MeshBasicMaterial({ map: tx, side: T.BackSide, color: hex('#ffffff').multiplyScalar(1.25) })); led.position.y = -4; led.layers.enable(1); this.scene.add(led);
    }
    dohyo() {
      const D = this.D, U = this.U, s = this.scene;
      const tx = canvas(1024, 1024, (g, W) => {
        const c = W / 2; const gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, D.floor[0]); gr.addColorStop(1, D.floor[1]); g.fillStyle = gr; g.fillRect(0, 0, W, W); const r = RND(5);
        if (D.pit === 0) { g.strokeStyle = 'rgba(150,120,255,.20)'; g.lineWidth = 2; const a = 26; for (let y = -1; y < 27; y++) for (let x = -1; x < 24; x++) { const X = x * a * 1.732 + (y % 2) * a * .866, Y = y * a * 1.5; g.beginPath(); for (let i = 0; i < 6; i++) g.lineTo(X + Math.sin(i * Math.PI / 3) * a, Y + Math.cos(i * Math.PI / 3) * a); g.closePath(); g.stroke(); if (r() < .12) { g.fillStyle = 'rgba(120,90,255,.10)'; g.fill(); } } }
        else { for (let i = 0; i < 2600; i++) { const q = r() * W, z = r() * W; g.fillStyle = r() < .5 ? 'rgba(255,255,255,' + r() * .05 + ')' : 'rgba(0,0,0,' + r() * .12 + ')'; g.beginPath(); g.ellipse(q, z, 2 + r() * 14, 2 + r() * 8, r() * 6, 0, 7); g.fill(); } g.strokeStyle = D.pit === 2 ? 'rgba(255,110,20,.55)' : D.pit === 3 ? 'rgba(255,255,255,.5)' : 'rgba(20,10,8,.4)'; for (let i = 0; i < 26; i++) { let x = r() * W, y = r() * W, a = r() * 6; g.lineWidth = 1 + r() * 2.4; g.beginPath(); g.moveTo(x, y); for (let q = 0; q < 9; q++) { a += (r() - .5) * 1.4; x += Math.cos(a) * 26; y += Math.sin(a) * 26; g.lineTo(x, y); } g.stroke(); } }
        g.save(); g.translate(c, c); g.strokeStyle = g.fillStyle = D.c1; g.globalAlpha = .55; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 176, 0, 7); g.stroke(); g.lineWidth = 2; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.stroke(); g.font = '900 46px Impact,"Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const m = 'SUMO NÉON ⚡ SUMO NÉON ⚡ '; for (let i = 0; i < m.length; i++) { g.save(); g.rotate(i / m.length * TAU); g.fillStyle = D.c2; g.fillText(m[i], 0, -147); g.restore(); } g.strokeStyle = D.c1; trisk(g, 0, 0, 96, 13); g.globalAlpha = .9; g.fillStyle = '#ffffff'; for (const z of [-1, 1]) g.fillRect(z * 235 - 6, -62, 12, 124); g.restore();
      });
      const mk = m => { m.onBeforeCompile = q => {
        Object.assign(q.uniforms, { uR: U.R, uL: U.LW, uT: U.t, uW: U.warn, uA: U.A, uB: U.B, uMir: U.mir, uMM: U.mm, uMk: U.mk });
        q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec4 mP;uniform mat4 uMM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=(modelMatrix*vec4(position,1.)).xyz;mP=uMM*vec4(wP,1.);');
        q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 wP;varying vec4 mP;uniform float uR,uL,uT,uW,uMk;uniform vec3 uA,uB;uniform sampler2D uMir;')
          .replace('#include <map_fragment>', '#include <map_fragment>\nfloat rr=length(wP.xz);if(rr>uR)discard;float aa=fwidth(rr)*1.2;float bd=smoothstep(uR-uL-aa,uR-uL+aa,rr);diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.40,.42,.46),vec3(.50,.24,.23),uW),bd);')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.55,bd);')
          .replace('#include <emissivemap_fragment>', `vec3 em=uA*smoothstep(.55+aa,.55-aa,abs(rr-(uR-uL)))*.9;em+=mix(uB,vec3(1.,.08,.05),uW)*pow(max(0.,sin(rr*.16-uT*2.2)),30.)*.10*(1.-bd);
            em+=vec3(1.,.05,.08)*uW*bd*(.22+.22*sin(uT*7.));if(uMk>.5){vec2 q=mP.xy/mP.w;float sp=.0035;vec3 rf=texture2D(uMir,q).rgb*.34+(texture2D(uMir,q+vec2(sp,0.)).rgb+texture2D(uMir,q-vec2(sp,0.)).rgb+texture2D(uMir,q+vec2(0.,sp)).rgb+texture2D(uMir,q-vec2(0.,sp)).rgb)*.165;vec3 vv=normalize(cameraPosition-wP);float fr=.16+.5*pow(1.-max(0.,vv.y),3.);em+=min(rf,vec3(2.5))*fr*(1.-bd*.6);}totalEmissiveRadiance+=em;`);
      }; m.customProgramCacheKey = () => 'dohyo' + m.type; return m; }; this.fm = [mk(new T.MeshLambertMaterial({ map: tx })), mk(new T.MeshStandardMaterial({ map: tx, roughness: D.pit === 3 ? .55 : .68, metalness: 0, envMapIntensity: .3 }))];
      const f = this.fl = new T.Mesh(new T.CircleGeometry(101, 96), this.fm[1]); f.rotation.x = -P2; f.receiveShadow = true; f.renderOrder = 1; s.add(f);
      /* tranche du plateau + bandeau LED + pied : ils suivent le rétrécissement */
      this.rim = new T.Group(); this.rim.add(new T.Mesh(merge([[cyl(1, .96, 7, 80), D.floor[1], 0, 0, -3.7, 0], [cyl(.62, .8, 22, 40), '#0c0916', 0, 0, -18, 0], [tor(1.006, .009, 6, 110), '#ffffff', 0, 0, 0, 0, P2, 0, 0, 1, 1, 60]]), metal({ mat: 1, rough: .5, env: .6 })));
      const ring = new T.Mesh(new T.CylinderGeometry(1.012, 1.012, 2.6, 110, 1, true), shader(U, 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'uniform float t,warn;uniform vec3 A,B;varying vec2 u;void main(){float a=u.x*48.-t*(2.+warn*5.);vec3 c=mix(A,B,step(.5,fract(a*.5)));c=mix(c,mix(vec3(1.,.05,.1),vec3(1.,.6,0.),step(.5,fract(a*.5))),warn);float k=smoothstep(.0,.12,fract(a))*smoothstep(1.,.88,fract(a))*smoothstep(0.,.25,u.y)*smoothstep(1.,.75,u.y);gl_FragColor=vec4(c*k*1.9,1.);}')); ring.position.y = -2.4; this.rim.add(ring); s.add(this.rim);
      /* arène piégée */
      this.haz = new T.Group(); const q = [[cyl(13, 13, .8, 40), '#5a6072', 0, 0, 0, 0], [cyl(4, 4.6, 2, 20), '#1c1a28', 0, 0, .5, 0], [tor(8.5, .35, 6, 40), '#ff3355', 1.4, 0, .5, 0, P2]]; for (let i = 0; i < 14; i++) { const a = i * TAU / 14; q.push([box(3.4, 1.7, 1.6), '#dfe6f2', .05, Math.cos(a) * 12.6, .4, Math.sin(a) * 12.6, 0, -a + .6]); } this.saw = new T.Mesh(merge(q), metal({})); this.saw.position.y = .8; this.saw.castShadow = true; this.saw.layers.enable(1); this.haz.add(this.saw); this.jet = []; for (let i = 0; i < 6; i++) { const mt = metal({}), g = new T.Mesh(once('jetg', () => merge([[cyl(3.4, 4, 1.2, 18), '#2a2430', 0, 0, .5, 0], [tor(2.4, .4, 6, 22), '#ff7a00', 1, 0, 1.1, 0, P2], [cyl(1.4, 1.4, .3, 12), '#ff9a30', .7, 0, 1.1, 0]])), mt); g.layers.enable(1); this.haz.add(g); this.jet.push([g, mt.userData.U]); } s.add(this.haz);
    }
    stands() {
      const D = this.D, P = [], n = D.tiers, c = D.pit === 1 ? '#6a5a48' : D.pit === 3 ? '#8fb8d0' : D.pit === 2 ? '#3a2220' : '#1a1430', pts = [new T.Vector2(160, 2.5)]; for (let i = 0; i < n; i++) { pts.push(new T.Vector2(163 + i * 14, 2.5 + i * 8), new T.Vector2(177 + i * 14, 2.5 + i * 8)); } pts.push(new T.Vector2(163 + n * 14, 4 + n * 8), new T.Vector2(172 + n * 14, 4 + n * 8), new T.Vector2(172 + n * 14, -10));
      const lg = new T.LatheGeometry(pts, 72); lg.computeVertexNormals(); P.push([lg, c]); for (let i = 0; i < n; i++) if (i % 2 === 0) P.push([tor(163.6 + i * 14, .28, 4, 110), i % 4 ? D.c2 : D.c1, .75, 0, 2.6 + i * 8, 0, P2]); P.push([tor(161, .5, 5, 110), '#ffffff', .8, 0, 3, 0, P2]);
      const m = new T.Mesh(merge(P), metal({ mat: 1, metal: .1, rough: .85, env: .35, side: T.DoubleSide })); this.scene.add(m);
      /* caméramans et leurs caméras, au bord de la fosse */
      const q = []; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .26, o = new T.Object3D(); o.position.set(Math.cos(a) * 156, 0, Math.sin(a) * 156); o.rotation.y = -a + Math.PI; o.updateMatrix(); const at = (g, c, l, x, y, z, rx, ry, rz) => { const e = new T.Object3D(); e.position.set(x, y, z); e.rotation.set(rx || 0, ry || 0, rz || 0); e.updateMatrix(); const k = g.index ? g.toNonIndexed() : g.clone(); k.applyMatrix4(e.matrix); k.applyMatrix4(o.matrix); q.push([k, c, l]); }; at(cyl(5, 6, 1.4, 14), '#241e34', 0, 0, 1.6, 0); at(cyl(.4, .4, 9, 6), '#6a6478', 0, 0, 6.5, 0); at(box(6, 3.4, 3), '#2a2638', 0, .6, 12.4, 0); at(cyl(1, 1.3, 2.4, 12), '#0c0a14', 0, 4.4, 12.4, 0, 0, 0, P2); at(box(.6, .6, .6), '#ff2030', 2.4, 2.4, 14.6, 0); at(cyl(1.6, 2, 7, 8), '#33304a', 0, -5.4, 6.4, 0); at(ball(1.7, 10), '#e0b090', 0, -5.2, 11.6, 0); at(tor(1.8, .35, 5, 12, Math.PI), '#ffffff', .3, -5.2, 11.8, 0); } this.scene.add(new T.Mesh(merge(q), metal({ mat: 1, metal: .2, rough: .6, env: .5 })));
    }
    crowd() {
      const D = this.D, per = [2, 1.35, 1][0], r = RND(12), N = []; for (let i = 0; i < D.tiers; i++) { const R = 170.5 + i * 14, n = Math.floor(TAU * R / (8.2 * per)); for (let k = 0; k < n; k++) if (r() < .86) N.push([(k + r() * .5) / n * TAU, R, 2.5 + i * 8]); }
      for (let i = N.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[N[i], N[j]] = [N[j], N[i]]; }
      const g0 = merge([[cyl(1.7, 2.1, 6.4, 7), '#ffffff', 0, 0, 3.4, 0], [ball(1.55, 8), '#ffffff', .2, 0, 8.2, 0], [cyl(.45, .45, 5, 5), '#ffffff', .4, 1.9, 7, .4], [cyl(.45, .45, 5, 5), '#ffffff', .4, -1.9, 7, .4], [cyl(.28, .28, 4, 5), '#ffffff', 1, 1.9, 11, .4]]), g = new T.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'gl']) g.setAttribute(k, g0.attributes[k]);
      const a = new Float32Array(N.length * 4), b = new Float32Array(N.length * 4), H = D.pit === 3 ? ['#ff5a5a', '#ffb03a', '#4a90ff', '#ffffff'] : ['#4a5a9a', '#8a3a6a', '#d8d0c0', '#2a2a40', '#3a7a7a', '#a06a30']; N.forEach((p, i) => { a.set([Math.cos(p[0]) * p[1], p[2], Math.sin(p[0]) * p[1], p[0]], i * 4); const c = hex(H[(r() * H.length) | 0]); b.set([c.r, c.g, c.b, r()], i * 4); }); g.setAttribute('a', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('b', new T.InstancedBufferAttribute(b, 4));
      const m = this.cm = new T.Mesh(g, shader(Object.assign({ L: { value: hex(D.hor).lerp(hex('#ffffff'), .35).multiplyScalar(.55 * D.amb) } }, this.U), `attribute float gl;attribute vec4 a,b;uniform float t,hype;uniform vec3 A,B,L;varying vec3 c;
        void main(){vec3 p=position;float ph=b.w*40.;float e=clamp(hype*1.5-b.w*.8,0.,1.);float up=e*(.6+.4*sin(t*(6.+b.w*3.)+ph));
        if(gl>.3&&gl<.5||gl>.9){vec2 o=vec2(5.,0.);float an=(1.-up)*2.6;float s=sin(an),q=cos(an);vec2 d=p.yz-vec2(5.2,.4);p.yz=vec2(5.2,.4)+vec2(d.x*q-d.y*s,d.x*s+d.y*q);}
        p.y+=abs(sin(t*(4.+b.w*2.5)+ph))*2.4*e+sin(t*1.3+ph)*.12;p.y*=.88+b.w*.25;p.x+=sin(t*1.1+ph)*.25;
        float an2=-a.w-1.5708;float cs=cos(an2),sn=sin(an2);vec3 w=vec3(p.x*cs+p.z*sn,p.y,-p.x*sn+p.z*cs);vec3 n=vec3(normal.x*cs+normal.z*sn,normal.y,-normal.x*sn+normal.z*cs);
        vec3 toC=-normalize(vec3(a.x,0.,a.z));float lt=.35+.35*max(0.,n.y)+.55*max(0.,dot(n,toC));vec3 skin=mix(vec3(.75,.5,.38),vec3(.35,.2,.13),step(.6,fract(b.w*7.)));vec3 team=mix(A,B,step(0.,a.z+a.x*.3));
        c=(gl>.1&&gl<.5?skin:mix(b.rgb,team*.6,step(.55,fract(b.w*13.))))*lt*L+team*.05*max(0.,dot(n,toC));if(gl>.9)c=team*(.5+1.5*e)*step(.45,fract(b.w*5.));if(gl>.9&&fract(b.w*5.)<.45)p*=0.;
        gl_Position=projectionMatrix*viewMatrix*vec4(vec3(a.x,a.y,a.z)-toC*0.+w,1.);}`, 'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);}')); m.frustumCulled = false; this.nc = N.length; this.cg = g; this.scene.add(m);
      /* éclairs des appareils photo */
      const fl = new Float32Array(90 * 3), fa = new Float32Array(90); for (let i = 0; i < 90; i++) { const p = N[i % N.length]; fl.set([Math.cos(p[0]) * (p[1] - 2), p[2] + 9, Math.sin(p[0]) * (p[1] - 2)], i * 3); fa[i] = r() * 50; } const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.BufferAttribute(fl, 3)); fg.setAttribute('k', new T.BufferAttribute(fa, 1)); const fp = new T.Points(fg, shader(this.U, 'attribute float k;uniform float t,hype;varying float a;void main(){float q=fract(t*.23+k);a=smoothstep(.985-hype*.03,1.,q);vec4 e=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*e;gl_PointSize=a*5200./-e.z;}', 'varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.4)*pow(max(0.,1.-r),3.)*a,1.);}', ADD)); fp.frustumCulled = false; this.scene.add(fp);
    }
    lights() {
      const D = this.D, out = D.pit === 1; this.nb = 10; const g = cyl(1, .06, 1, 20); g.translate(0, .5, 0); const cg = new T.CylinderGeometry(1, .05, 1, 22, 1, true); cg.translate(0, .5, 0);
      this.beams = new T.InstancedMesh(cg, shader(this.U, 'varying vec2 u;varying vec3 n,v,c;void main(){u=uv;c=instanceColor;vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.);n=normalMatrix*mat3(instanceMatrix)*vec3(position.x,0.,position.z);v=-p.xyz;gl_Position=projectionMatrix*p;}', 'varying vec2 u;varying vec3 n,v,c;void main(){float f=abs(dot(normalize(n),normalize(v)));float k=pow(f,1.6)*pow(1.-u.y,1.7)*.30*smoothstep(0.,.02,u.y);gl_FragColor=vec4(c*k,1.);}', Object.assign({ side: T.DoubleSide }, ADD)), this.nb); this.beams.frustumCulled = false; this.beams.renderOrder = 12; for (let i = 0; i < this.nb; i++) this.beams.setColorAt(i, hex(i % 2 ? D.c1 : D.c2)); this.scene.add(this.beams);
      const P = []; if (!out) { for (const [r, y] of [[112, 142], [118, 142], [115, 147]]) P.push([tor(r, .7, 5, 60), '#4a4560', 0, 0, y, 0, P2]); for (let i = 0; i < 30; i++) { const a = i * TAU / 30; P.push([box(6.6, .4, .4), '#4a4560', 0, Math.cos(a) * 115, 142, Math.sin(a) * 115, 0, -a], [box(.4, 6, .4), '#4a4560', 0, Math.cos(a) * 113, 144.6, Math.sin(a) * 113, .4, -a]); } for (let i = 0; i < 4; i++) { const a = i * P2 + .78; P.push([box(5, 190, 5), '#2a2640', 0, Math.cos(a) * (190 + D.tiers * 13), 55, Math.sin(a) * (190 + D.tiers * 13), 0, -a], [box(110 + D.tiers * 13, 2, 2), '#3a3550', 0, Math.cos(a) * (160 + D.tiers * 6), 147, Math.sin(a) * (160 + D.tiers * 6), 0, -a]); } }
      this.bp = []; for (let i = 0; i < this.nb; i++) { const a = i * TAU / this.nb + .2, R = out ? 180 + D.tiers * 14 : 115, y = out ? 40 + D.tiers * 8 : 139; this.bp.push([Math.cos(a) * R, y, Math.sin(a) * R, a]); P.push([cyl(2.4, 1.6, 5, 12), '#1a1726', 0, Math.cos(a) * R, y, Math.sin(a) * R], [ball(1.9, 10), i % 2 ? D.c1 : D.c2, 1.6, Math.cos(a) * R, y + (out ? 2 : -2.4), Math.sin(a) * R]); if (out) P.push([cyl(1, 1.6, 40, 8), '#4a4038', 0, Math.cos(a) * R, y - 21, Math.sin(a) * R]); } this.roof.add(new T.Mesh(merge(P), metal({ mat: 1, metal: .4, rough: .5, env: .6 })));
    }
    screens() {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288; this.sg = cv.getContext('2d'); this.sg.fillStyle = '#000'; this.sg.fillRect(0, 0, 512, 288); const tx = this.stx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; const D = this.D, m = new T.MeshBasicMaterial({ map: tx, color: hex('#ffffff').multiplyScalar(.95) }), P = [], g = new T.PlaneGeometry(86, 48.4), out = D.pit === 1;
      for (let i = 0; i < 4; i++) { const a = i * P2 + (out ? .78 : .26), R = out ? 200 + D.tiers * 14 : 40, y = out ? 74 : 118, q = new T.Mesh(g, m); if (!out) { q.scale.setScalar(.82); q.position.set(Math.cos(a) * R, y, Math.sin(a) * R); q.rotation.order = 'YXZ'; q.rotation.set(.16, -a + P2, 0); P.push([box(74, 43, 2), '#14111e', 0, Math.cos(a) * (R - 1.6), y, Math.sin(a) * (R - 1.6), 0, -a + P2]); } else { q.position.set(Math.cos(a) * R, y, Math.sin(a) * R); q.rotation.y = -a - P2; P.push([box(92, 54, 3), '#1c1814', 0, Math.cos(a) * (R + 2.4), y, Math.sin(a) * (R + 2.4), 0, -a + P2]); for (const z of [-1, 1]) P.push([cyl(1.5, 2, 74, 8), '#3a3028', 0, Math.cos(a) * (R + 4) - Math.sin(a) * z * 38, y - 50, Math.sin(a) * (R + 4) + Math.cos(a) * z * 38]); } this.roof.add(q); }
      if (!out) P.push([tor(48, .8, 6, 40), D.c1, 1.3, 0, 97, 0, P2], [tor(30, .5, 6, 40), D.c2, 1.3, 0, 96.5, 0, P2], [cyl(1, 1, 40, 8), '#4a4560', 0, 0, 160, 0]); this.roof.add(new T.Mesh(merge(P), metal({ mat: 1, metal: .4, rough: .5, env: .5 })));
    }
    rocks(n, r0, r1, f, c, o) { const r = RND(o || 31), P = []; for (let i = 0; i < n; i++) { const a = (i + r() * .6) / n * TAU, R = r0 + r() * (r1 - r0), q = f(r, i), g = new T.IcosahedronGeometry(1, 1), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const h = Math.sin(p.getX(k) * 7 + i) * Math.cos(p.getZ(k) * 6 + i * 2) * .14 + 1; p.setXYZ(k, p.getX(k) * h, p.getY(k), p.getZ(k) * h); } g.computeVertexNormals(); P.push([g, c[(r() * c.length) | 0], 0, Math.cos(a) * R, q[1] * .7, Math.sin(a) * R, (r() - .5) * .2, r() * 6, (r() - .5) * .2, q[0], q[1], q[0] * .8]); } const m = new T.Mesh(merge(P), metal({ mat: 1, metal: .02, rough: .95, env: .3 })); this.scene.add(m); }
    motes(n, col, up, size) { const r = RND(3), P = new Float32Array(n * 3), K = new Float32Array(n); for (let i = 0; i < n; i++) { const a = r() * TAU, R = Math.sqrt(r()) * 220; P.set([Math.cos(a) * R, r() * 150, Math.sin(a) * R], i * 3); K[i] = r(); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('k', new T.BufferAttribute(K, 1)); const m = new T.Points(g, shader({ t: this.U.t, c: { value: hex(col) } }, `attribute float k;uniform float t;varying float a;void main(){vec3 p=position;p.y=mod(p.y+t*${up.toFixed(1)}*(.5+k),150.)-28.;p.x+=sin(t*.7+k*40.)*6.;p.z+=cos(t*.6+k*30.)*6.;a=.4+.6*sin(t*3.+k*60.);vec4 e=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*e;gl_PointSize=${size.toFixed(1)}*600./-e.z;}`, 'uniform vec3 c;varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(c*pow(max(0.,1.-r),2.)*max(0.,a),1.);}', ADD)); m.frustumCulled = false; this.scene.add(m); }
    deco_carnac() {
      this.rocks(76, 262, 420, r => { const h = 14 + r() * 34; return [6 + r() * 6, h]; }, ['#8a8078', '#6e665e', '#9a8e80'], 9); this.rocks(9, 236, 246, () => [11, 46], ['#9a9086', '#7a7068'], 4); this.motes(160, '#ffb050', 5, 1.6);
      const g = new T.Mesh(new T.RingGeometry(225, 900, 64), new T.MeshLambertMaterial({ color: '#2a3a18' })); g.rotation.x = -P2; g.position.y = -9; this.scene.add(g); this.fires();
      const P = [], F = []; for (let i = 0; i < 12; i++) { const a = i * TAU / 12 + .1, R = 226; P.push([cyl(.5, .5, 34, 6), '#d8d0c0', 0, Math.cos(a) * R, 50, Math.sin(a) * R]); F.push([Math.cos(a) * R, 61.5, Math.sin(a) * R, -a - P2]); } this.scene.add(new T.Mesh(merge(P), metal({ mat: 1, metal: 0, rough: .9 })));
      const tx = canvas(256, 160, (g, W, H) => { g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#101014'; for (let i = 0; i < 5; i++) g.fillRect(0, i * H / 4.5, W, H / 9 + .5); g.fillStyle = '#fff'; g.fillRect(0, 0, W * .42, H * 5 / 9); g.fillStyle = '#101014'; const er = (x, y) => { g.beginPath(); g.moveTo(x, y - 7); g.quadraticCurveTo(x + 1, y + 3, x + 6, y + 10); g.lineTo(x, y + 7); g.lineTo(x - 6, y + 10); g.quadraticCurveTo(x - 1, y + 3, x, y - 7); g.fill(); for (const [q, z] of [[-4, -5], [4, -5], [0, -10]]) { g.beginPath(); g.arc(x + q, y + z, 2, 0, 7); g.fill(); } }; for (let i = 0; i < 4; i++) { er(15 + i * 26, 20); er(15 + i * 26, 72); if (i < 3) er(28 + i * 26, 46); } });
      const fg = new T.PlaneGeometry(17, 10.6, 12, 1); fg.translate(8.5, 0, 0); const fm = new T.InstancedMesh(fg, shader({ m: { value: tx }, t: this.U.t }, 'uniform float t;varying vec2 u;varying float s;void main(){u=uv;vec3 p=position;float k=instanceMatrix[3].x;p.z+=sin(p.x*.7-t*5.+k)*uv.x*1.3;s=.62+.3*cos(p.x*.7-t*5.+k);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}', 'uniform sampler2D m;varying vec2 u;varying float s;void main(){vec3 c=texture2D(m,u).rgb;gl_FragColor=vec4(c*s*vec3(.9,.78,.68),1.);}', { side: T.DoubleSide }), F.length); F.forEach((q, i) => { G3.ob.position.set(q[0], q[1], q[2]); G3.ob.rotation.set(0, q[3], 0); G3.ob.scale.set(1, 1, 1); G3.ob.updateMatrix(); fm.setMatrixAt(i, G3.ob.matrix); }); fm.frustumCulled = false; this.scene.add(fm);
    }
    fires() { this.torch = []; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .8; this.torch.push([Math.cos(a) * 150, Math.sin(a) * 150]); } this.scene.add(new T.Mesh(merge(this.torch.flatMap(([x, z]) => [[cyl(2.6, 3.4, 34, 8), '#5a5048', 0, x, -14, z], [cyl(4.6, 2.6, 3.4, 10), '#2a2420', 0, x, 4, z]])), metal({ mat: 1, metal: .1, rough: .9 }))); }
    deco_volcan() { this.rocks(46, 262, 380, r => [16 + r() * 16, 30 + r() * 80], ['#2a1614', '#1a0e0e', '#3a1c14'], 5); this.rocks(16, 128, 146, r => { const h = 5 + r() * 9; return [4 + r() * 4, h]; }, ['#2a1614', '#120a0a'], 8); this.scene.children[this.scene.children.length - 1].position.y = PIT; this.motes(420, '#ff7a20', 17, 1.9); this.fires(); }
    deco_banquise() { this.rocks(40, 262, 430, r => [16 + r() * 22, 20 + r() * 56], ['#c8e8f6', '#9accea', '#e8f8ff'], 6); this.rocks(18, 118, 148, r => { const h = 3 + r() * 6; return [4 + r() * 6, h]; }, ['#d8f0fa', '#a8d8ee'], 11); this.scene.children[this.scene.children.length - 1].position.y = PIT; this.motes(420, '#dff4ff', -11, 1.5); }
    deco_stade() { this.motes(110, '#a080ff', 3, 1.3); }
    /* avant chaque image */
    frame(ar, t, dt) {
      const U = this.U, D = this.D; U.t.value = t % 1000; U.R.value = ar.R; U.LW.value = ar.line || 11; U.warn.value = ar.R < 99.5 ? 1 : 0; U.hype.value = ar.hype; this.rim.scale.set(ar.R, 1, ar.R); this.led.offset.x = t * .012;
      const c = ar.rob && ar.m ? ar.rob : null; U.A.value.set(c && c.length === 2 ? c[0].info.color : D.c1); U.B.value.set(c && c.length === 2 ? c[1].info.color : D.c2);
      const cp = ar.cam3.position; this.roof.visible = this.beams.visible = !(cp.y > 92 && Math.hypot(cp.x, cp.z) < 170); const lv = G3.Q.level; if (!lv) this.beams.visible = false; this.cg.instanceCount = Math.round(this.nc * [.4, .75, 1][lv]); this.cm.visible = true; this.key.castShadow = lv > 0; this.la.visible = this.lb.visible = this.boom.visible = lv > 0; this.fl.material = this.fm[lv ? 1 : 0];
      const N = new V3(), up = new V3(0, 1, 0), o = G3.ob, out = D.pit === 1, sp = .5 + ar.hype * .9; for (let i = 0; i < this.nb; i++) { const b = this.bp[i], q = t * sp + i * 1.9, r = 70 + 40 * Math.sin(q * .7), a = b[3] + Math.PI * (out ? 0 : 1) + Math.sin(q) * .9; if (out) N.set(Math.cos(a) * (60 + 60 * Math.sin(q * .5)), 170, Math.sin(a) * (60 + 60 * Math.sin(q * .5))); else N.set(Math.cos(a) * r - b[0], -b[1] - 20, Math.sin(a) * r - b[2]); const L = out ? 300 : N.length(); N.normalize(); o.position.set(b[0], b[1], b[2]); o.quaternion.setFromUnitVectors(up, N); o.scale.set(L * .10, L, L * .10); o.updateMatrix(); this.beams.setMatrixAt(i, o.matrix); } this.beams.instanceMatrix.needsUpdate = true; o.rotation.set(0, 0, 0);
      this.boom.intensity = ar.fx.flash * 420 + (ar.fire3 || 0) * 60; const lp = ar.lastKO || { x: 0, y: 0 }; this.boom.position.set(ar.fire3 && ar.fx.flash < .1 ? ar.fireAt[0] : lp.x, 14, ar.fire3 && ar.fx.flash < .1 ? ar.fireAt[1] : lp.y);
      const h = ar.m && ar.m.haz; this.haz.visible = !!h; if (h && ar.st) { this.saw.rotation.y = -(ar.st.fr.sw || 0) * 2; const j = ar.st.fr.jt || ''; this.jet.forEach(([g, u], k) => { const a = k * TAU / 6 + .5; g.position.set(Math.cos(a) * (ar.R - 9), 0, Math.sin(a) * (ar.R - 9)); u.glow.value = j[k] === '1' ? 1 + 2.5 * (Math.sin(t * 14) > 0 ? 1 : 0) : j[k] === '2' ? 4 : .8; }); }
      if (this.torch && Math.random() < .5 * ar.fx.q) for (const p of this.torch) if (Math.random() < .5) ar.fx.puff('f', p[0] + rnd(-2, 2), p[1] + rnd(-2, 2), rnd(-3, 3), rnd(-3, 3), rnd(5, 8), rnd(.5, .9), .4, 6, rnd(14, 26));
      this.screen(ar, t);
    }
    screen(ar, t) {
      if (t - (this.sT || 0) < .16 && t >= (this.sT || 0)) return; this.sT = t; const g = this.sg, L = G3.last, D = this.D; g.setTransform(1, 0, 0, 1, 0, 0);
      if (L && G3.Q.level > 0 && ar.m && ar.phase !== 'intro') { try { g.drawImage(ar.cv, 0, 0, ar.cv.width, ar.cv.height, 0, 0, 512, 288); } catch (e) { } g.fillStyle = '#e01030'; g.fillRect(14, 246, 122, 30); g.fillStyle = '#fff'; g.font = '900 22px Arial'; g.textAlign = 'left'; g.fillText('● DIRECT', 22, 269); }
      else { g.fillStyle = '#080414'; g.fillRect(0, 0, 512, 288); g.strokeStyle = D.c1; trisk(g, 256, 120, 90, 14); g.font = '900 58px Impact,"Arial Black",sans-serif'; g.textAlign = 'center'; g.fillStyle = Math.sin(t * 5) > 0 ? '#ffffff' : D.c2; g.fillText('SUMO NÉON', 256, 260); } this.stx.needsUpdate = true;
    }
  }
  return { get(id) { if (!DECORS[id]) id = 'stade'; return all[id] || (all[id] = new Stage(id)); }, PIT };
})();
/* =============================================================
   LA RÉGIE : caméras, plans, ralenti, commentateur
   ============================================================= */
const pick = a => a[(Math.random() * a.length) | 0];
const COM = {
  debut: ['Bienvenue ! {A} contre {B} : ça va faire des étincelles !', '{A} face à {B}… Rangez les enfants et les smartphones !', 'Mesdames et messieurs, {A} et {B} ne se sont pas dit bonjour.', 'Un seul des deux rentrera au garage entier : {A} ou {B} ?'],
  royale: ['Ils sont {N} dans le ring, et il n\'y a de la place que pour un !', 'Bataille royale à {N} robots : bon courage aux capteurs !'],
  choc: ['Et BIM ! {A} percute {B} de plein fouet !', 'Ouh là ! {B} va avoir besoin d\'un carrossier !', '{A} dit bonjour à sa manière !', 'Quel choc ! On l\'a senti jusque dans les gradins !'],
  marteau: ['COUP DE MARTEAU de {A} ! {B} rentre dans le sol !', '{A} enfonce le clou… Le clou, c\'est {B}.', 'Le marteau ! {B} en voit trente-six résistances !'],
  cata: ['{B} prend l\'avion ! Billet offert par {A} !', 'Décollage immédiat pour {B} !', '{A} envoie {B} admirer le plafond !'],
  lame: ['{A} attaque à la scie, ça sent le métal chaud !', '{B} se fait tailler un costume par {A} !'],
  feu: ['{A} sort le barbecue !', '{B} est cuit à point !', 'Ça chauffe pour {B} ! Au sens propre.'],
  elec: ['{A} met {B} au courant !', '{B} fait des nœuds avec ses électrons !'],
  bouclier: ['Le bouclier de {B} vient de lâcher !', '{B} n\'a plus de bouclier : c\'est le moment !'],
  bord: ['{B} est tout au bord ! Son capteur de ligne dort ?', 'Attention {B}, derrière toi c\'est le vide !'],
  faible: ['{B} ne tient plus qu\'à un boulon !', '{B} est au bord de la panne !'],
  retre: ['Le ring rétrécit ! Plus question de faire la sieste !', 'L\'arène se referme, il va falloir se parler !'],
  calme: ['Ils se cherchent… Tourner sur soi-même aide à repérer l\'autre.', 'Observation. On entend presque réfléchir les processeurs.', 'Personne ne se voit ! Un capteur plus large aiderait peut-être.'],
  ko: ['K.O. ! {B} part en pièces détachées !', '{B} explose ! Il manque au moins trois vis.', 'C\'est FINI pour {B} !'],
  ring: ['{B} passe par-dessus bord ! Magnifique !', 'Et hop ! {B} visite la fosse !', '{A} pousse {B} dehors : bien joué !'],
  seul: ['{B} est sorti… tout seul ! Il fallait tester le capteur de ligne.', '{B} est tombé sans l\'aide de personne. Bravo quand même.'],
  temps: ['Temps écoulé ! On sort la calculatrice.', 'C\'est la fin ! Les juges comptent les boulons.'],
  gagne: ['Victoire de {A} ! Quel programme !', '{A} l\'emporte ! On applaudit aussi celui qui a tapé le code.', '{A} gagne et ne se vantera presque pas !'],
};
const REPLAY_X = .36;

class Arena3D extends ArenaBase {
  constructor(canvas, o) {
    super(canvas, o); this.root = new G3.T.Group(); this.fx = new G3.FX3(this.root); this.hype = .15; this.cam3 = new G3.T.PerspectiveCamera(42, 1.6, 2, 1900); this.cp = { p: [0, 90, 190], l: [0, 0, 0], f: 42 };
    this.hist = []; this.cen = [0, 0]; this.axis = 0; this.spread = 104; this.shot = null; this.rep = null; this.com = null; this.comT = -9; this.seen3 = {}; this.act = G3.RND(7); this.bots = []; this.view = (o && o.view) || 'tv'; this.lastHit = -9; this.par = []; this.fireAt = [0, 0];
  }
  resize() { const p = this.cv.parentElement || this.cv, w = Math.max(160, p.clientWidth), h = Math.max(160, p.clientHeight); this.dpr = Math.min(window.devicePixelRatio || 1, 1.5); this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; this.W = w; this.H = h; }
  setView(v) { this.view = v; this.shot = null; }
  accept(m) { if (m.k === 'tstop' && this.m && m.m === this.m.m) this.freeBots(); return super.accept(m); }
  leave() { this.freeBots(); this.m = null; this.buf = []; this.evq = []; this.res = this.rep = this.shot = this.com = null; this.phase = this.phPrev = ''; this.fx.clear(); this.R = 100; }
  freeBots() { this.bots.forEach(b => Bot3.dispose(b)); this.bots = []; }
  begin(m) {
    super.begin(m); this.freeBots(); this.fx.clear(); this.stage = Stage3.get(m.decor || 'stade'); this.bots = m.robots.map(r => { const b = Bot3.make(r); this.root.add(b); return b; });
    this.hist = []; this.rep = null; this.shot = null; this.lastKO = null; this.hype = .35; this.com = null; this.comT = -9; this.sel = 0; this.dmg = m.robots.map(() => 0); this.best = null; this.cen = [0, 0]; this.spread = 104; this.axis = null; this.fell = {}; this.alone = {}; this.lastTouch = m.robots.map(() => -9); this.nearT = 0; this.calmT = 0; this.par.forEach(b => b.visible = false);
  }
  pushFrame(f) { super.pushFrame(f); if (this.hist.length < 5200) this.hist.push(f); }
  nm(i) { return this.m.robots[i] ? this.m.robots[i].name : '?'; }
  /* commentateur : une phrase à la fois, les plus fortes passent devant */
  say(k, a, b, force) {
    if (this.o.mini || (this.o.comment === false)) return; const gap = this.T - this.comT; if (!force && (gap < 3.4 || (this.seen3[k] && this.T - this.seen3[k] < 9))) return; this.seen3[k] = this.T; this.comT = this.T;
    const t = pick(COM[k]).replace(/\{A\}/g, a === undefined ? '' : this.nm(a)).replace(/\{B\}/g, b === undefined ? '' : this.nm(b)).replace(/\{N\}/g, this.m.robots.length); this.com = { t, t0: this.T, d: Math.min(5.2, 2 + t.length * .05) };
    if (this.o.voice && this.o.sound && window.speechSynthesis) { try { const S = speechSynthesis; if (force) S.cancel(); if (!S.speaking) { const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; const v = S.getVoices().filter(v => /^fr/i.test(v.lang)); if (v.length) u.voice = v.find(x => x.localService) || v[0]; u.rate = 1.18; u.pitch = 1.05; u.volume = .95; S.speak(u); } } catch (e) { } }
  }
  near(i, x, y) { let b = -1, d = 1e9; if (this.st) this.st.rows.forEach((r, j) => { if (j !== i && r.fl & 1) { const q = Math.hypot(r.x - x, r.y - y); if (q < d) { d = q; b = j; } } }); return b; }

  /* ---------- événements du combat ---------- */
  fire(e, replay) {
    const fx = this.fx, S = this.o.sound, rob = this.rob, col = i => rob[i] ? rob[i].info.color : '#ffffff', rows = this.st ? this.st.rows : null;
    switch (e[0]) {
      case 'h': {
        const [, x, y, d, kind, ang, sh] = e, n = clampf(d, 1, 40); let vi = -1, bd = 26; if (rows) rows.forEach((r, i) => { const q = Math.hypot(r.x - x, r.y - y); if (q < bd && (r.fl & 1)) { const back = Math.cos(ang) * (r.x - x) + Math.sin(ang) * (r.y - y) > -1 ? 0 : 6; if (q + back < bd) { bd = q + back; vi = i; } } }); const at = vi >= 0 ? this.near(vi, x, y) : -1;
        if (vi >= 0 && !replay) { this.dmg[vi] += d; this.lastTouch[vi] = this.T; }
        if (sh) { fx.spark(x, y, 9, ['#9cc8ff', '#ffffff', '#4a90ff'], 130, undefined, 0, .6, 8); if (vi >= 0) { const D = this.bots[vi].userData.dome; if (D) D.material.uniforms.hit.value = 1; } if (S) Sfx.shield(); break; }
        if (kind === 1 || kind === 6) { fx.spark(x, y, 9 + n * 1.2, ['#ffffff', '#ffe27a', '#ff9a1a'], 210, ang + (Math.random() < .5 ? 1.5 : -1.5), .5, 1.1, 6); fx.spark(x, y, 4, ['#ffffff'], 120, undefined, 0, .4, 8); fx.shake = Math.max(fx.shake, .22); if (!replay && kind === 1) this.say('lame', at, vi); }
        else if (kind === 3 || kind === 8) { fx.puff('f', x, y, rnd(-10, 10), rnd(-10, 10), 5, .4); if (!replay && vi >= 0) this.say('feu', at, vi); }
        else if (kind === 4) { fx.spark(x, y, 6, ['#9cc8ff', '#ffffff'], 130, undefined, 0, .7, 7); if (!replay && vi >= 0) this.say('elec', at, vi); }
        else {
          fx.spark(x, y, 12 + n * 1.6, ['#ffffff', '#ffe27a', '#ff9a1a'], 120 + n * 7, ang, 1.3, 1.1, 6);
          if (kind === 2 || kind === 7 || kind === 5 || n > 8) { fx.ring(x, y, 1, 10 + n * .9, '#ffffff', .35); fx.shake = Math.max(fx.shake, kind === 2 ? .9 : .4 + n / 50); fx.kick = Math.max(fx.kick, .35 + n / 50); if (n > 14) { fx.debris(x, y, vi >= 0 ? col(vi) : '#888888', 4, 90, 8); fx.flash = Math.max(fx.flash, .18); fx.flashCol = '#ffffff'; } }
          if (!replay && vi >= 0) { if (kind === 2) this.say('marteau', at, vi, n > 10); else if (kind === 7) this.say('cata', at, vi, true); else if (n > 13) this.say('choc', at, vi); }
          if (!replay && n >= 8) { this.hype = Math.min(1, this.hype + n / 45); if (S && n > 14) Sfx.ooh(); if (!this.best || n > this.best.n) this.best = { n, ts: this.evTs, x, y }; if (n > 15 && this.T - this.lastHit > 5 && this.view === 'tv') { this.lastHit = this.T; this.want = 'sol'; } }
        }
        if (vi >= 0) Bot3.kick(this.bots[vi], ang, rows[vi].a, kind === 1 ? 2 : n);
        if (n >= 3 && kind !== 3 && kind !== 8) fx.text(x, y, '-' + Math.round(n), kind === 2 ? '#ffd23a' : '#ffffff', n > 14);
        if (S) { if (kind === 1 || kind === 6) Sfx.clang(); else if (kind !== 3 && kind !== 8 && kind !== 4) Sfx.hit(n); } break;
      }
      case 'x': { const [, x, y, i, r] = e; fx.explosion(x, y, col(i), r * 1.2); this.lastKO = { x, y, i, k: 'ko' }; if (rob[i]) rob[i].wreck = this.T; if (S) { Sfx.boom(); Sfx.cheer(); } if (replay) break; this.hype = 1; this.evKO = this.evTs; this.pushFeed(this.nm(i) + '  EXPLOSE !', col(i)); if (this.m.robots.length > 2 && this.o.hud) this.announce('💥 ' + this.nm(i), col(i), 1.4, .55); this.say('ko', this.near(i, x, y), i, true); break; }
      case 'f': {
        const [, i, x, y, seul] = e; fx.ring(x, y, 2, 26, col(i), .6); fx.spark(x, y, 26, ['#ffffff', col(i)], 150, undefined, 0, 1); this.lastKO = { x, y, i, k: 'ring', a: Math.atan2(y, x) }; this.fell[i] = this.T; if (S) { Sfx.fall(); Sfx.cheer(); } if (replay) break;
        this.hype = 1; this.evKO = this.evTs; const alone = !!seul; this.alone[i] = alone; this.pushFeed(this.nm(i) + (alone ? '  SORT TOUT SEUL !' : '  TOMBE DU RING !'), col(i)); if (this.m.robots.length > 2 && this.o.hud) this.announce('⬇ ' + this.nm(i), col(i), 1.4, .55); this.say(alone ? 'seul' : 'ring', this.near(i, x, y), i, true); if (this.m.robots.length > 2 && this.view === 'tv' && this.T - this.lastHit > 4) { this.lastHit = this.T; this.want = 'fosse'; } break;
      }
      case 's': fx.ring(e[1], e[2], 2, 20, '#66aaff', .5); fx.spark(e[1], e[2], 34, ['#9cc8ff', '#ffffff', '#4a90ff'], 150, undefined, 0, .9, 8); fx.shake = Math.max(fx.shake, .4); if (S) Sfx.shield(); if (!replay) this.say('bouclier', undefined, e[3]); break;
      case 'l': fx.ring(e[1], e[2], 1, 20, '#ffffff', .4); fx.spark(e[1], e[2], 12, ['#ffffff', '#cfe9ff'], 110, undefined, 0, .6, 1); for (let i = 0; i < 8; i++) { const a = i * .785; fx.puff('m', e[1] + Math.cos(a) * 5, e[2] + Math.sin(a) * 5, Math.cos(a) * 26, Math.sin(a) * 26, 4, .8, 1, 1, 2); } fx.shake = Math.max(fx.shake, .3); if (S) Sfx.land(); break;
      case 'w': if (S) Sfx.whoosh(); break;
      case 'a': { const b = rows && rows.findIndex(r => Math.hypot(r.x - e[1], r.y - e[2]) < 9), D = b >= 0 ? this.bots[b].userData : null, k = b >= 0 ? this.m.robots[b].r / 8 : 1; fx.bolt(e[1], e[2], e[3] + rnd(-3, 3), e[4] + rnd(-3, 3), '#7aa8ff', .09, D && D.coil ? D.coil * k : 13, rnd(3, 9)); fx.spark(e[3], e[4], 2, ['#9cc8ff'], 90, undefined, 0, .4, 6); if (S) Sfx.zap(); break; }
      case 'b': this.bub[e[1]] = { t: this.T, text: this.o.phrases[e[2]] || '!' }; break;
      case 'n': if (e[1] === 'shrink' && !replay) { this.announce("L'ARÈNE RÉTRÉCIT !", '#ff2b4a', 2.2, .5); if (S) Sfx.beep(220, .4); this.say('retre', undefined, undefined, true); if (this.view === 'tv') this.want = 'dessus'; } break;
    }
  }
  onPhase(ph, fr) {
    super.onPhase(ph, fr); const n = this.m.robots.length;
    if (ph === 'intro' && this.o.sound) Sfx.crowd(.5);
    if (ph === 'count') this.shot = null;
    if (ph === 'fight') { this.hype = .7; n === 2 ? this.say('debut', 0, 1, true) : this.say('royale', undefined, undefined, true); this.shot = null; }
    if (ph === 'ko') { this.shot = null; if ((fr.why || '') === 'time') this.say('temps', undefined, undefined, true); }
    if (ph === 'end') { this.ann = null; this.rep = null; this.shot = null; this.hype = 1; this.endT = this.T; this.fx.clear(); if (fr.win !== undefined) { this.winI = fr.win; if (this.m.kind === 'train') this.com = null; else setTimeout(() => this.m && this.phase === 'end' && this.say('gagne', fr.win, undefined, true), 700); } if (this.o.sound) Sfx.cheer(); }
  }

  /* ---------- le temps qui passe ---------- */
  loop(now) {
    requestAnimationFrame(t => this.loop(t)); const hid = document.hidden || !this.cv.offsetParent;
    if (hid) { const rt = now / 1000 + (this.off === null ? 0 : this.off) - .1; while (this.evq.length && this.evq[0].ts <= rt) this.evq.shift(); this.last = now; return; }
    const raw = now - this.last; this.last = now; if (this.o.fps && raw < 5) return; const dt = Math.min(.05, raw / 1000); if (!Arena3D.lead || !Arena3D.lead.cv.offsetParent) Arena3D.lead = this; if (Arena3D.lead === this) G3.Q.tick(raw); this.fx.q = [.45, .75, 1][G3.Q.level] * (this.o.mini || this.o.less ? .7 : 1); this.T += dt;
    try { this.step(dt, now); this.draw(dt); } catch (err) { if (!this._warned) { this._warned = 1; console.error(err); } }
  }
  stateOf(b, rt) { const s = this.buf; this.buf = b; const r = this.state(rt); this.buf = s; return r; }
  step(dt, nowMs) {
    const rt = this.rt = nowMs / 1000 + (this.off === null ? 0 : this.off) - .1, fx = this.fx; this.hype += (.16 - this.hype) * Math.min(1, dt * .35); if (this.o.sound && this.m) Sfx.crowd(this.hype);
    if (!this.m) { this.st = null; fx.R = this.R = 100; this.idleFx(dt); fx.update(dt); return; }
    while (this.evq.length && this.evq[0].ts <= rt) { const q = this.evq.shift(); this.evTs = q.ts; this.fire(q.e); }
    let st = this.state(rt); if (!st) { this.st = null; fx.update(dt); return; } const fr = st.fr, ph = fr.ph; this.R = st.R; this.t = fr.t; if (fr.why) this.why = fr.why; this.st = st; if (ph !== this.phPrev) this.onPhase(ph, fr); this.phase = ph; this.pt = fr.pt + Math.max(0, Math.min(.2, rt - fr.ts));
    let k = 1;
    if (ph === 'ko') {
      const L = this.m.ko || 2.6; if (L > 5 && !this.rep && this.pt > 2.5 && this.pt < 3.4) this.startReplay();
      if (this.rep) { const r = this.rep; r.w += dt; const u = r.w; k = u < .35 ? 0 : (r.at < r.ko - .35 ? .62 : r.at < r.ko + .32 ? .2 : .42); r.at += dt * k; while (r.q.length && r.q[0].ts <= r.at) this.fire(r.q.shift().e, true); const s = this.stateOf(r.b, r.at); if (s) { this.st = st = s; this.R = s.R; } }
      else if (this.pt < 1.5) k = .32;
    }
    this.slow += (k - this.slow) * Math.min(1, dt * 10); const fdt = dt * (this.rep ? k : this.slow); fx.R = this.R; this.fd = fdt;
    fx.update(fdt); this.sceneFx(st, fdt, dt); st.rows.forEach((r, i) => { this.hpLag[i] += (r.hp - this.hpLag[i]) * Math.min(1, dt * (r.hp < this.hpLag[i] ? 1.6 : 8)); });
    if (this.o.sound) { let f = 0, s = 0, z = 0; st.rows.forEach(r => { if (!(r.fl & 1)) return; if (r.fl & 4) f++; if (r.fl & 8) z++; s = Math.max(s, r.spin || 0); }); const on = ph === 'fight'; Sfx.loops(on ? f : 0, on ? s : 0, on ? z : 0); }
  }
  startReplay() {
    const h = this.hist, end = this.why === 'time' ? (this.best ? this.best.ts : null) : this.evKO; if (!end) { this.rep = null; return; } const b = h.filter(f => f.ts > end - 1.5 && f.ts < end + 1.6); if (b.length < 8) return; const a = end - 1.25;
    this.rep = { b, at: a, ko: end, w: 0, q: b.flatMap(f => f.ev.map(e => ({ ts: f.ts, e }))).filter(x => x.ts > a), side: Math.random() < .5 ? 1 : -1 }; this.fx.clear(); this.shot = null; this.rob.forEach(r => { r.wreck = -1; r.lastHp = undefined; }); this.fell = {}; if (this.o.sound) Sfx.swoosh();
  }
  sceneFx(st, fdt, dt) {
    const fx = this.fx, T = this.T, ph = this.phase; this.fire3 = 0;
    st.rows.forEach((r, i) => {
      const R = this.rob[i], inf = R.info, k = inf.r / 8, B = this.bots[i], D = B.userData, al = r.fl & 1; r.i = i; if (ph === 'end') { B.visible = i === this.winI; if (B.visible) { const e = Math.min(1, (T - this.endT) / .01); Bot3.pose(B, { x: 0, y: 0, a: T * .5 * e, fl: 1, sh: 100, spin: 1, wa: T % 2.4 > 2 ? (T % 2.4 - 2 < .1 ? -(T % 2.4 - 2) * 10 : 1 - (T % 2.4 - 2.1) / .3) : 0, ml: 30, mr: 30 }, dt, T, { roll: .4, demo: true }); B.position.y = 5; } return; }
      const down = !al && r.fall === 0, inPit = down && this.fell[i] !== undefined; B.visible = true; let show = r; if (ph === 'intro' || ph === 'count') { const c = (T + i * 1.1) % 2.6; show = Object.assign({}, r, { spin: 1, wa: ph === 'intro' && c > 2.1 ? (c < 2.2 ? -(c - 2.1) * 10 : 1 - (c - 2.2) / .4) : 0 }); }
      Bot3.pose(B, show, Math.max(fdt, .0001), T, { dead: down, lying: inPit }); if (r.air > 0 && R.pa) { }
      const ca = Math.cos(r.a), sa = Math.sin(r.a);
      /* accélération : le châssis plonge ; dérapage : traces de pneus */
      if (R.px !== null && fdt > .0005 && al && !r.fall && !r.air) { const vx = (r.x - R.px) / fdt, vy = (r.y - R.py) / fdt, vf = vx * ca + vy * sa, vl = -vx * sa + vy * ca; if (R.vf !== undefined) { const ac = clampf((vf - R.vf) / fdt, -500, 500); D.tilt[2] += ac * .0006 * fdt * 60; } R.vf = R.vf === undefined ? vf : lerp(R.vf, vf, .5); const slip = Math.abs(vl) + Math.abs((r.ml + r.mr) / 200 * 100 - vf) * .5; R.sk = (R.sk || 0) + fdt; if (slip > 26 && Math.hypot(vx, vy) > 14 && R.sk > .045) { R.sk = 0; for (const s of [0, 1]) { const q = s ? 1 : -1, X = r.x - sa * 6.4 * k * q - ca * 4, Y = r.y + ca * 6.4 * k * q - sa * 4, o = R.wl && R.wl[s]; if (o && T - o[2] < .16) { const d = Math.hypot(X - o[0], Y - o[1]); if (d < 14) fx.skid((X + o[0]) / 2, (Y + o[1]) / 2, Math.atan2(Y - o[1], X - o[0]), d / 2 + .3, inf.eq.pr === 'chenilles' ? 1.4 : .9, false); } (R.wl = R.wl || [])[s] = [X, Y, T]; } if (Math.random() < .5) fx.puff('m', r.x - ca * 7, r.y - sa * 7, rnd(-6, 6), rnd(-6, 6), 2.6, .6, 1.2, 1, 5); } }
      R.px = r.x; R.py = r.y; R.spinPh += (r.spin || 0) * 40 * dt;
      if (r.fall > 0) { if (r.fall > .84 && !R.spl) { R.spl = 1; const c = this.stage.D.splash; fx.spark(r.x, r.y, 60, c, 150, undefined, 0, 1.2, -27); for (let q = 0; q < 14; q++) fx.puff(this.stage.D.pit === 2 ? 'f' : 'm', r.x, r.y, rnd(-26, 26), rnd(-26, 26), rnd(6, 11), rnd(.7, 1.4), 1.2, -27, rnd(20, 60)); fx.shake = Math.max(fx.shake, .6); } } else if (al) R.spl = 0;
      if (down) { const h = inPit ? -22 : 5, w = T - (inPit ? this.fell[i] : R.wreck); if ((inPit || R.wreck >= 0) && w < 14 && fdt > .002) { if (Math.random() < .35 * fx.q) fx.puff('m', r.x + rnd(-3, 3), r.y + rnd(-3, 3), rnd(-4, 4), rnd(-4, 4), rnd(4, 7), rnd(1, 2), 1.5, h, 16); if (w < 7 && Math.random() < .4 * fx.q) fx.puff('f', r.x + rnd(-4, 4), r.y + rnd(-4, 4), rnd(-4, 4), rnd(-4, 4), rnd(3, 6), rnd(.35, .7), .7, h, 16); if (Math.random() < .03) fx.spark(r.x, r.y, 5, ['#ffe27a', '#ffffff'], 80, undefined, 0, .6, h + 2); } return; }
      if (!al || fdt < .0008) return; const up = D.root.position.y;
      if (r.fl & 4) { const h = (D.top + .7) * k + up, nx = r.x + ca * 13.4 * k, ny = r.y + sa * 13.4 * k; this.fire3 = 1; this.fireAt = [nx + ca * 14, ny + sa * 14]; for (let q = 0; q < 5 * fx.q; q++) { const a = r.a + rnd(-.13, .13), v = rnd(95, 150); fx.puff('f', nx, ny, Math.cos(a) * v, Math.sin(a) * v, rnd(2.6, 4.6), rnd(.26, .42), 2.1, h, rnd(-14, -2)); } if (Math.random() < .3) fx.puff('m', nx + ca * 28, ny + sa * 28, rnd(-6, 6), rnd(-6, 6), 5, .9, 1.4, 8, 20); }
      if (r.fl & 2 && Math.random() < .95 * fx.q) fx.puff('f', r.x + rnd(-5, 5), r.y + rnd(-5, 5), rnd(-6, 6), rnd(-6, 6), rnd(3, 5.4), rnd(.3, .55), .7, rnd(4, 9) + up, rnd(18, 34));
      if (r.fl & 8 && Math.random() < .6) { const a = rnd(0, TAU); fx.bolt(r.x, r.y, r.x + Math.cos(a) * 15, r.y + Math.sin(a) * 15, '#7aa8ff', .06, (D.coil || 12) * k + up, .5); }
      if (inf.eq.pr === 'turbo' && r.ml + r.mr > 60) for (const s of [-1, 1]) fx.puff('f', r.x - ca * 10.8 * k - sa * 2.2 * s * k, r.y - sa * 10.8 * k + ca * 2.2 * s * k, -ca * 60, -sa * 60, 1.5, .16, .3, 3.7 * k + up, 0, '#4aa8ff');
      if (r.hp < 50 && Math.random() < (r.hp < 25 ? .5 : .2) * fx.q) fx.puff('m', r.x - ca * 4, r.y - sa * 4, rnd(-4, 4), rnd(-4, 4), rnd(3, 5), rnd(.8, 1.5), 1.6, 9 + up, 18);
      if (r.hp < 25 && Math.random() < .3 * fx.q) { fx.puff('f', r.x - ca * 4, r.y - sa * 4, rnd(-4, 4), rnd(-4, 4), rnd(2, 4), rnd(.25, .45), .8, 9 + up, 20); if (Math.random() < .3) fx.spark(r.x, r.y, 3, ['#ffe27a', '#ff9a1a'], 90, undefined, 0, .6, 9); }
      if (inf.eq.wp === 'lame' && r.spin > .8 && Math.random() < .12) fx.spark(r.x + ca * 13 * k, r.y + sa * 13 * k, 1, ['#cfeaff'], 60, undefined, 0, .3, 2);
      const pv = R.lastHp === undefined ? 100 : R.lastHp; if ((pv > 66 && r.hp <= 66) || (pv > 33 && r.hp <= 33)) { fx.debris(r.x, r.y, inf.color, 7, 110, 8); fx.spark(r.x, r.y, 22, ['#ffffff', '#ffe27a'], 190, undefined, 0, .8, 8); if (r.hp <= 33 && !this.rep) this.say('faible', undefined, i); } R.lastHp = r.hp;
    });
    if (this.m.haz && st.fr.jt && ph !== 'end') for (let k = 0; k < 6; k++) if (st.fr.jt[k] === '2') { const a = k * TAU / 6 + .5, jx = Math.cos(a) * (this.R - 9), jy = Math.sin(a) * (this.R - 9); for (let q = 0; q < 3 * fx.q; q++) fx.puff('f', jx + rnd(-2, 2), jy + rnd(-2, 2), -Math.cos(a) * rnd(0, 26), -Math.sin(a) * rnd(0, 26), rnd(5, 9), rnd(.4, .75), .8, 2, rnd(40, 80)); }
    if (ph === 'end') { if (Math.random() < .5) fx.confetti(rnd(-40, 40), rnd(-40, 40), 60, 3, 10); if (Math.random() < .035) { const a = rnd(0, TAU), c = pick(['#ff2bd6', '#00f0ff', '#ffe600', '#39ff14']); fx.spark(Math.cos(a) * 80, Math.sin(a) * 80, 70, [c, '#ffffff'], 130, undefined, 0, 1.6, 80); } }
    /* suivi du combat pour la régie */
    if (ph === 'fight') { for (let i = 0; i < st.rows.length; i++) for (let j = i + 1; j < st.rows.length; j++) { const a = st.rows[i], b = st.rows[j]; if (a.fl & 1 && b.fl & 1 && Math.hypot(a.x - b.x, a.y - b.y) < this.m.robots[i].r + this.m.robots[j].r + 2.5) this.lastTouch[i] = this.lastTouch[j] = T; } const act = st.rows.filter(r => r.fl & 1 && !r.fall); this.calmT += dt; if (this.T - Math.max(...this.lastTouch) < 1.5) this.calmT = 0; if (this.calmT > 7) { this.calmT = 0; this.say('calme'); } st.rows.forEach((r, i) => { if (r.fl & 1 && !r.fall && !r.air && Math.hypot(r.x, r.y) > this.R * .86) { this.nearT += dt; if (this.nearT > .5) { this.nearT = -5; this.say('bord', undefined, i); } } }); if (act.length < 1) return; }
  }
  idleFx(dt) { const fx = this.fx, o = this.o; if (o.celebrate) { this.hype = .9; if (Math.random() < .07) { const a = rnd(0, TAU), c = pick(['#ff2bd6', '#00f0ff', '#ffe600', '#39ff14', '#ff6a00']); fx.spark(Math.cos(a) * rnd(20, 90), Math.sin(a) * rnd(20, 90), 90, [c, '#ffffff'], 150, undefined, 0, 1.8, rnd(60, 100)); } if (Math.random() < .3) fx.confetti(rnd(-50, 50), rnd(-50, 50), 70, 3, 10); } }
  /* parade d'attente : les robots inscrits défilent sur le dohyo */
  setParade(list) {
    list = list.slice(0, 10); const k = JSON.stringify(list.map(p => [p.eq, p.color])); if (k === this.pk) return; this.pk = k; this.par.forEach(b => Bot3.dispose(b)); this.par = list.map(p => { const b = Bot3.make({ eq: p.eq, color: p.color, r: { leger: 7, equi: 8, lourd: 9 }[p.eq.ch] }); this.root.add(b); return b; });
  }

  /* ---------- caméras ---------- */
  geo3(st) {
    const al = st.rows.filter(r => r.fl & 1 && !r.fall); const L = al.length ? al : st.rows; let x = 0, y = 0; L.forEach(r => { x += r.x; y += r.y; }); x /= L.length; y /= L.length; let d = 0; L.forEach(r => d = Math.max(d, Math.hypot(r.x - x, r.y - y))); let a = null; if (L.length === 2) a = Math.atan2(L[1].y - L[0].y, L[1].x - L[0].x); return { x, y, d: d * 2, a };
  }
  chooseShot() {
    const last = this.shot ? this.shot.k : '', n = this.m.robots.length, W = n === 2 ? [['grue', 3.2], ['rail', 3], ['sol', 2.4], ['bord', 1.8], ['tribune', 1.4], ['dessus', .6]] : [['grue', 4], ['rail', 2.5], ['bord', 1.6], ['tribune', 1.6], ['dessus', 1.3], ['sol', 1.4]];
    let k = this.want; this.want = null; if (!k) { const L = W.filter(w => w[0] !== last); let q = Math.random() * L.reduce((s, w) => s + w[1], 0); for (const w of L) { q -= w[1]; if (q <= 0) { k = w[0]; break; } } k = k || 'grue'; }
    const s = { k, t: 0, d: { grue: rnd(6, 9), rail: rnd(5, 8), sol: rnd(3.6, 5), bord: rnd(2.8, 4), tribune: rnd(4, 6), dessus: rnd(2.8, 3.6), fosse: 2.6 }[k], dir: Math.random() < .5 ? 1 : -1, r: Math.random(), i: 0, new: 1 }; const live = this.st.rows.map((r, i) => i).filter(i => this.st.rows[i].fl & 1 && !this.st.rows[i].fall); s.i = live.length ? pick(live) : 0; return s;
  }
  camera(dt) {
    const c = this.cp, st = this.st, T = this.T, ph = this.phase, tv = this.view === 'tv'; let p, l, f = 42, cut = false, ease = 5;
    const orb = (cx, cy, a, d, h) => [cx + Math.cos(a) * d, h, cy + Math.sin(a) * d];
    if (!this.m || !st) { const q = T * .09; p = orb(0, 0, q, 150 + 40 * Math.sin(T * .13), 46 + 30 * Math.sin(T * .17 + 1)); l = [0, 2, 0]; f = 44; ease = 3; }
    else {
      const G = this.geo3(st), s = Math.min(1, dt * 2.6); this.cen[0] += (G.x - this.cen[0]) * s; this.cen[1] += (G.y - this.cen[1]) * s; this.spread += (G.d - this.spread) * Math.min(1, dt * (G.d > this.spread ? 4 : 1.4)); if (G.a !== null) { if (this.axis === null) this.axis = G.a; let d = angdiff(this.axis, G.a); if (Math.abs(d) > Math.PI / 2) d = angdiff(this.axis, G.a + Math.PI); this.axis += d * Math.min(1, dt * 1.5); } const ax = this.axis === null ? T * .1 : this.axis, cx = this.cen[0], cy = this.cen[1], sp = this.spread;
      if (ph === 'intro') {
        const L = this.m.intro || 5, u = clampf(this.pt / L, 0, 1), n = st.rows.length, long = L > 6.5, a0 = n === 2 ? .24 : .2, sg = (.88 - a0) / Math.min(n, 6);
        if (u < a0) { const q = u / a0, e = q * q * (3 - 2 * q); p = orb(0, 0, ax + 1.9 - e * 1.1, lerp(250, 120, e), lerp(118, 30, e)); l = [0, lerp(30, 4, e), 0]; f = lerp(58, 44, e); if (this.is !== -1) { cut = true; this.is = -1; } ease = 30; }
        else if (u < .88) { const i = Math.min(n - 1, Math.floor((u - a0) / sg)), q = ((u - a0) / sg) % 1, r = st.rows[i]; if (this.is !== i) { this.is = i; cut = true; } const a = r.a + (i % 2 ? -1 : 1) * lerp(.95, .25, q); p = orb(r.x, r.y, a, lerp(44, 34, q), lerp(9, 17, q)); l = [r.x, 7, r.y]; f = 38; ease = 30; }
        else { if (this.is !== 99) { this.is = 99; cut = true; } const q = (u - .88) / .12; p = orb(0, 0, ax + Math.PI / 2, lerp(150, 122, q), 26); l = [0, 5, 0]; f = 40; ease = 30; } if (!long && n > 6) f = 46;
        if (this.view !== 'tv' && this.o.mini) { p = [0, 150, 96]; l = [0, 0, 4]; f = 44; }
      } else if (ph === 'end') { const q = this.pt || 0; p = orb(0, 0, 1 + q * .42, lerp(46, 58, Math.min(1, q / 6)), lerp(12, 26, Math.min(1, q / 7))); l = [0, 12, 0]; f = 40; if (!this.shot || this.shot.k !== 'end') { this.shot = { k: 'end' }; cut = true; } }
      else if (this.rep) { const r = this.rep, K = this.why === 'time' ? this.best : this.lastKO || { x: 0, y: 0 }, u = r.w * .1; if (!this.shot || this.shot.k !== 'rep') { this.shot = { k: 'rep' }; cut = true; r.a = this.lastKO && this.lastKO.k === 'ring' ? this.lastKO.a + r.side * .55 : ax + Math.PI / 2 * r.side; } if (this.lastKO && this.lastKO.k === 'ring' && this.why !== 'time') { p = orb(0, 0, r.a - r.side * u * .7, this.R + 40, -4 + u * 20); l = [K.x * .92, -2, K.y * .92]; f = 46; } else { p = orb(K.x, K.y, r.a + r.side * u * 1.4, 58 - u * 24, 10 + u * 14); l = [K.x, 7, K.y]; f = 44; } ease = 9; }
      else if (ph === 'ko' && this.lastKO && this.st.rows.length >= 2 && this.why !== 'time') { const K = this.lastKO; if (!this.shot || this.shot.k !== 'ko') { this.shot = { k: 'ko', a: Math.atan2(c.p[2] - K.y, c.p[0] - K.x) }; cut = tv && K.k === 'ring'; } const u = this.pt; if (this.view === 'dessus' || (this.view === 'plateau' && this.o.mini)) { p = [K.x * .5, 125, 80 + K.y * .5]; l = [K.x * .7, 0, K.y * .7]; } else if (K.k === 'ring') { p = orb(0, 0, K.a + .75 - u * .12, this.R + 58, 24); l = [K.x * 1.12, -12, K.y * 1.12]; } else { p = orb(K.x, K.y, this.shot.a + u * .28, 74 + u * 5, 26 + u * 4); l = [K.x, K.k === 'ring' ? -9 : 7, K.y]; } f = 42; ease = 4; }
      else if (this.view === 'dessus') { p = [0, 252, 3]; l = [0, 0, 0]; f = 47; ease = 6; }
      else if (this.view === 'robot' && ph !== 'ko') { const i = this.mineIdx >= 0 ? this.mineIdx : 0, r = st.rows[i]; if (r.fl & 1 && !r.fall) { p = orb(r.x, r.y, r.a + Math.PI, 44, 27); l = [r.x + Math.cos(r.a) * 12, 5, r.y + Math.sin(r.a) * 12]; f = 56; ease = 8; } else { p = [0, 150, 118]; l = [0, 0, 4]; f = 44; } }
      else if (!tv) { p = [0, 158, 112]; l = [0, 0, 3]; f = 47; ease = 5; }
      else if (ph === 'count') { const u = this.pt / (this.m.count || 3.6); if (!this.shot || this.shot.k !== 'count') { this.shot = { k: 'count' }; cut = true; } const r = st.rows[0]; p = orb(r.x, r.y, r.a + Math.PI + .35 - u * .3, lerp(70, 40, u), lerp(34, 15, u)); l = [lerp(r.x, 0, .6), 5, lerp(r.y, 0, .6)]; f = lerp(46, 54, u); ease = 12; }
      else {
        let S = this.shot; if (!S || S.d === undefined || (S.t > S.d) || (this.want && S.t > 1.1)) { S = this.shot = this.chooseShot(); cut = true; if (S.k === 'sol' || S.k === 'rail') { const b = Math.atan2(c.p[2] - cy, c.p[0] - cx); S.sd = Math.abs(angdiff(b, ax + Math.PI / 2)) < Math.PI / 2 ? 1 : -1; } S.a0 = Math.atan2(c.p[2], c.p[0]) + S.dir * .9; } S.t += dt; const u = S.t / S.d, D = S.dir;
        if (S.k === 'grue') { p = orb(cx * .5, cy * .5, S.a0 + D * S.t * .17, 88 + sp * .95 - u * 8, 62 + sp * .22 - Math.sin(u * 2) * 20); l = [cx * .85, 1, cy * .85]; f = 40; }
        else if (S.k === 'rail') { p = orb(cx * .35, cy * .35, ax + S.sd * Math.PI / 2 + D * lerp(-.75, .75, u), 128 + sp * .15, 19 + 5 * Math.sin(u * 3)); l = [cx, 5, cy]; f = clampf(17 + sp * .26, 24, 44); ease = 7; }
        else if (S.k === 'sol') { p = orb(cx, cy, ax + S.sd * Math.PI / 2 + D * lerp(-.35, .45, u), 46 + sp * .75, 9 + sp * .1); l = [cx, 6, cy]; f = 48; }
        else if (S.k === 'bord') { let r = st.rows[S.i]; if (!(r.fl & 1) || r.fall) { S.t = 99; r = st.rows[S.i]; } p = orb(r.x, r.y, r.a + Math.PI + .28 * D, 34, 17); l = [r.x + Math.cos(r.a) * 26, 5, r.y + Math.sin(r.a) * 26]; f = 58; ease = 5.5; }
        else if (S.k === 'tribune') { p = orb(0, 0, S.a0 + D * S.t * .03, 214, 62); l = [cx, 3, cy]; f = clampf(15 + sp * .14, 19, 32); ease = 3; }
        else if (S.k === 'fosse') { const K = this.lastKO || { a: 0, x: 0, y: 0 }; p = orb(0, 0, (K.a || 0) + .5 * D, this.R + 44, -2); l = [K.x, -4, K.y]; f = 50; }
        else { p = orb(cx * .5, cy * .5, S.a0 + D * S.t * .3, 24, 172 + sp * .2); l = [cx * .6, 0, cy * .6]; f = 44; }
      }
    }
    const k = cut ? 1 : 1 - Math.exp(-dt * ease), kl = cut ? 1 : 1 - Math.exp(-dt * ease * 1.25); for (let i = 0; i < 3; i++) { c.p[i] += (p[i] - c.p[i]) * k; c.l[i] += (l[i] - c.l[i]) * kl; } c.f += (f - c.f) * (cut ? 1 : 1 - Math.exp(-dt * 4)); if (cut && this.m) this.cutT = this.T;
    const C = this.cam3, sh = this.fx.shake * (this.o.mini ? .7 : 1.5), hd = tv && this.m ? .35 : 0; C.aspect = this.W / this.H; const nar = C.aspect < 1.35 ? Math.atan(Math.tan(c.f * Math.PI / 360) * 1.35 / C.aspect) * 360 / Math.PI : c.f; C.fov = Math.min(95, nar) * (1 - this.fx.kick * .09);
    C.position.set(c.p[0] + rnd(-sh, sh) + Math.sin(T * 1.3) * hd, c.p[1] + rnd(-sh, sh) + Math.sin(T * 1.7 + 2) * hd, c.p[2] + rnd(-sh, sh)); C.up.set(0, 1, 0); C.lookAt(c.l[0], c.l[1], c.l[2] - (this.view === 'dessus' && this.m ? .01 : 0)); C.updateProjectionMatrix(); C.updateMatrixWorld();
  }
  proj(x, h, y) { const v = this._v || (this._v = new G3.V3()); v.set(x, h, y).project(this.cam3); return v.z > 1 ? null : [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H]; }

  /* ---------- dessin ---------- */
  draw(dt) {
    dt = dt || .016; const g = this.g, W = this.W, H = this.H, S = this.stage = this.stage && this.m ? this.stage : Stage3.get(this.o.decor || 'stade'), n = this.m ? 0 : this.par.length; this.par.forEach((b, i) => { b.visible = !this.m; if (this.m) return; const a = i * TAU / n + this.T * .16, R = n < 5 ? 34 : 46; Bot3.pose(b, { x: Math.cos(a) * R, y: Math.sin(a) * R, a: a + Math.PI / 2, fl: 1, sh: 80, spin: .4, wa: 0, ml: 25, mr: 25 }, dt, this.T, { roll: .3 }); });
    if (!this.m && this.o.champ !== undefined && this.par[this.o.champ]) { this.par.forEach((b, i) => { if (i !== this.o.champ) return; Bot3.pose(b, { x: 0, y: 0, a: this.T * .6, fl: 1, sh: 100, spin: 1, wa: 0, ml: 0, mr: 0 }, 0, this.T); b.position.y = 6; }); }
    if (!this.bots.length && !this.m) this.R = 100; this.camera(dt); S.scene.add(this.root); S.frame(this, this.T, dt); this.sens3(); G3.render(S.scene, this.cam3, g, W, H, { mirror: S.mirror, less: this.o.less || 0, aber: this.fx.kick * .012 }); S.scene.remove(this.root);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    if (this.fx.flash > .05) { g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgba(this.fx.flashCol, Math.min(.3, this.fx.flash * .26)); g.fillRect(0, 0, W, H); g.restore(); }
    if (this.m && this.st) { if (this.phase !== 'end') this.drawTags(g); if (this.o.hud) this.drawHud(g); this.drawOverlays(g); } else if (this.o.idle) { g.save(); g.font = '800 ' + Math.max(14, W / 26) + 'px "Segoe UI", Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.strokeStyle = 'rgba(5,2,15,.85)'; g.fillStyle = '#fff'; g.globalAlpha = .75 + .25 * Math.sin(this.T * 3); this.o.idle.split('\n').forEach((l, i, a) => { const y = H * .82 + (i - (a.length - 1) / 2) * Math.max(18, W / 22); g.strokeText(l, W / 2, y); g.fillText(l, W / 2, y); }); g.restore(); }
  }
  /* faisceau du capteur et points de ligne, posés sur le sol */
  sens3() {
    const on = this.sensors && this.mineIdx >= 0 && this.m && this.st && this.phase !== 'end' && this.phase !== 'intro'; let s = this.sg3; if (!on) { if (s) s.visible = false; return; } const inf = this.m.robots[this.mineIdx], r = this.st.rows[this.mineIdx], T3 = G3.T;
    if (!s || s.userData.m !== this.m.m) { if (s) this.root.remove(s); s = this.sg3 = new T3.Group(); s.userData.m = this.m.m; const f = new T3.Mesh(new T3.CircleGeometry(inf.srange, 40, -inf.shalf, inf.shalf * 2), G3.shader({ c: { value: G3.hex('#00f0ff') }, t: { value: 0 }, L: { value: inf.srange } }, 'varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'uniform vec3 c;uniform float t,L;varying vec2 p;void main(){float r=length(p)/L;gl_FragColor=vec4(c*(.16+.35*pow(max(0.,sin(r*18.-t*9.)),6.)*(1.-r)+.5*smoothstep(.97,1.,r)),1.);}', Object.assign({ side: T3.DoubleSide }, G3.ADD))); f.rotation.x = -Math.PI / 2; f.position.set(inf.r * .9, .4, 0); f.renderOrder = 8; s.add(f); s.userData.f = f; s.userData.d = [[inf.r, -.65 * inf.r, 1], [inf.r, .65 * inf.r, 2], [-inf.r, 0, 4]].map(q => { const m = new T3.Mesh(G3.cyl(1.7, 1.7, .5, 18), new T3.MeshBasicMaterial({ color: '#39ff14' })); m.position.set(q[0], .5, q[1]); m.userData.b = q[2]; s.add(m); return m; }); this.root.add(s); }
    s.visible = !!(r.fl & 1) && !r.fall; s.position.set(r.x, 0, r.y); s.rotation.y = -r.a; const u = s.userData.f.material.uniforms; u.t.value = this.T; u.c.value.set(r.bits & 8 ? '#ff3c50' : '#00f0ff'); s.userData.d.forEach(m => m.material.color.set(r.bits & m.userData.b ? '#ff2b4a' : '#39ff14'));
  }
  drawTags(g) {
    const m = this.m, k = Math.max(.75, Math.min(this.W / 1280, this.H / 720) * (this.o.mini ? 1.5 : 1.15)); if (this.phase === 'intro' || this.rep) return; g.save(); g.textAlign = 'center'; g.lineJoin = 'round';
    this.st.rows.forEach((r, i) => {
      if (!(r.fl & 1) || r.fall) return; const inf = m.robots[i], p = this.proj(r.x, 21 * inf.r / 8 + Math.sin((r.air || 0) * Math.PI) * 24, r.y); if (!p) return; g.textBaseline = 'bottom'; g.font = '800 ' + 14 * k + 'px "Segoe UI",Arial'; g.lineWidth = 4 * k; g.strokeStyle = 'rgba(5,2,15,.85)'; g.strokeText(inf.name, p[0], p[1]); g.fillStyle = lighten(inf.color, .5); g.fillText(inf.name, p[0], p[1]);
      const w = 46 * k, y = p[1] + 2 * k; g.fillStyle = 'rgba(5,2,15,.8)'; g.fillRect(p[0] - w / 2 - 1, y - 1, w + 2, 5 * k + 2); g.fillStyle = this.hpColor(r.hp); g.fillRect(p[0] - w / 2, y, w * clampf(r.hp, 0, 100) / 100, 5 * k); if (inf.shmax && r.sh > 0) { g.fillStyle = '#66aaff'; g.fillRect(p[0] - w / 2, y + 5 * k, w * r.sh / 100, 2.4 * k); }
      const b = this.bub[i]; if (b && this.T - b.t < 2.2) { const a = clampf((2.2 - (this.T - b.t)) * 3, 0, 1), e = Math.min(1, (this.T - b.t) * 7); g.globalAlpha = a; g.font = '800 ' + 16 * k + 'px "Segoe UI",Arial'; const bw = (g.measureText(b.text).width + 20 * k) * e, bh = 27 * k, by = p[1] - 27 * k - bh; g.fillStyle = '#fff'; g.beginPath(); if (g.roundRect) g.roundRect(p[0] - bw / 2, by, bw, bh, 9 * k); else g.rect(p[0] - bw / 2, by, bw, bh); g.moveTo(p[0] - 5 * k, by + bh - 1); g.lineTo(p[0] + 5 * k, by + bh - 1); g.lineTo(p[0], by + bh + 8 * k); g.fill(); if (e > .9) { g.fillStyle = '#1a0a30'; g.textBaseline = 'middle'; g.fillText(b.text, p[0], by + bh / 2 + 1); } g.globalAlpha = 1; }
    });
    for (const o of this.fx.txt) { const p = this.proj(o.x + o.dx * .4, o.h, o.y); if (!p) continue; const u = o.l / o.m, s = (o.big ? 40 : 22) * k * (1 + .7 * Math.max(0, 1 - o.l * 7)); g.globalAlpha = 1 - u * u; g.textBaseline = 'middle'; g.font = '900 ' + s + 'px Impact,"Arial Black",sans-serif'; g.lineWidth = s * .2; g.strokeStyle = '#120820'; g.strokeText(o.txt, p[0], p[1]); g.fillStyle = o.big ? '#ffe600' : o.c; g.fillText(o.txt, p[0], p[1]); } g.restore();
  }
  /* ---------- habillage télé ---------- */
  slab(g, x, y, w, h, c, s) { s = s === undefined ? h * .35 : s; g.beginPath(); g.moveTo(x + s, y); g.lineTo(x + w + s, y); g.lineTo(x + w - s, y + h); g.lineTo(x - s, y + h); g.closePath(); g.fillStyle = c; g.fill(); }
  drawHud(g) {
    const m = this.m, W = this.W, H = this.H, mini = this.o.mini, k = Math.min(W / 1280, H / 720) * (mini ? 1.7 : 1), rows = this.st.rows, n = rows.length, ph = this.phase; if (ph === 'intro' || ph === 'end' || this.rep) return;
    if (n === 2) {
      const bw = W / 2 - 132 * k, bh = 21 * k, y = 40 * k;
      for (let i = 0; i < 2; i++) {
        const dir = i ? -1 : 1, x = i ? W - 72 * k - bw : 72 * k, inf = m.robots[i], r = rows[i]; if (!mini) { const t = Bot3.thumb(inf.eq, inf.color), tw = 74 * k, th = 53 * k, tx = i ? W - 12 * k - tw : 12 * k; g.save(); g.globalAlpha = r.fl & 1 ? 1 : .35; g.fillStyle = 'rgba(8,4,24,.8)'; g.fillRect(tx, 10 * k, tw, th); g.drawImage(t, tx, 10 * k, tw, th); g.strokeStyle = inf.color; g.lineWidth = 2.5 * k; g.strokeRect(tx, 10 * k, tw, th); g.restore(); }
        const X = mini ? (i ? W - 14 * k - bw - 40 * k : 14 * k) : x + (i ? -22 * k : 22 * k), B = mini ? bw + 40 * k : bw; g.save(); g.font = '900 ' + 22 * k + 'px Impact,"Arial Black",sans-serif'; g.textAlign = i ? 'right' : 'left'; g.lineWidth = 4 * k; g.lineJoin = 'round'; g.strokeStyle = 'rgba(5,2,15,.9)'; const nx = i ? X + B : X; g.strokeText(inf.name, nx, y - 7 * k); g.fillStyle = lighten(inf.color, .45); g.fillText(inf.name, nx, y - 7 * k); g.font = '800 ' + 13 * k + 'px "Segoe UI",Arial'; g.textAlign = i ? 'left' : 'right'; g.lineWidth = 3 * k; const pc = Math.ceil(r.hp) + ' %'; g.strokeText(pc, i ? X : X + B, y - 7 * k); g.fillStyle = '#fff'; g.fillText(pc, i ? X : X + B, y - 7 * k); g.restore();
        this.bar(g, X, y, B, bh, r.hp, this.hpLag[i], this.hpColor(r.hp), dir, 12 * k); if (inf.shmax) this.bar(g, i ? X + B * .4 : X + 8 * k, y + bh + 3 * k, B * .6, 5 * k, r.sh, r.sh, '#66aaff', dir, 5 * k);
      }
    } else { const w = 190 * k, x = 14 * k, rh = Math.min(30 * k, (H - 120 * k) / n); rows.forEach((r, i) => { const inf = m.robots[i], y = 24 * k + i * rh, a = r.fl & 1 && !r.fall; g.save(); g.globalAlpha = a ? 1 : .4; g.fillStyle = inf.color; g.fillRect(x, y + 2 * k, 6 * k, rh - 6 * k); g.font = '800 ' + 13 * k + 'px "Segoe UI",Arial'; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(5,2,15,.9)'; const t = inf.name + (a ? '' : '  ✖'); g.strokeText(t, x + 12 * k, y + 7 * k); g.fillStyle = '#fff'; g.fillText(t, x + 12 * k, y + 7 * k); this.bar(g, x + 12 * k, y + 14 * k, w - 20 * k, 6 * k, r.hp, this.hpLag[i], this.hpColor(r.hp), 1, 5 * k); g.restore(); }); }
    const cx = W / 2, rem = Math.max(0, Math.ceil(m.dur - (this.t || 0))), hot = rem <= 10 && ph === 'fight', cy = 40 * k; g.save(); g.translate(cx, cy); if (hot) g.scale(1 + .06 * Math.sin(this.T * 12), 1 + .06 * Math.sin(this.T * 12)); g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; g.lineTo(Math.cos(a) * 38 * k, Math.sin(a) * 32 * k); } g.closePath(); g.fillStyle = 'rgba(8,4,24,.88)'; g.fill(); g.strokeStyle = hot ? '#ff2b4a' : '#00f0ff'; g.lineWidth = 3 * k; g.stroke(); g.restore(); glowText(g, String(rem), cx, cy + k, 31 * k, hot ? '#ff2b4a' : '#00f0ff', 'center', .5);
    if (!mini) { g.save(); g.font = '700 ' + 12 * k + 'px "Segoe UI",Arial'; g.textAlign = 'center'; const al = rows.filter(r => r.fl & 1 && !r.fall).length, t = m.title + (n > 2 ? '  —  ' + al + ' en course' : ''); g.lineWidth = 3 * k; g.strokeStyle = 'rgba(5,2,15,.85)'; g.strokeText(t, cx, 90 * k); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(t, cx, 90 * k); g.restore(); if (this.view === 'tv') this.live(g, k, '● EN DIRECT', '#e01030'); }
    let yy = 116 * k; g.save(); g.textAlign = 'right'; g.font = '800 ' + 14 * k + 'px "Segoe UI",Arial'; if (!mini) for (const f of this.feed) { const a = this.T - f.t; if (a > 6) continue; g.globalAlpha = clampf(6 - a, 0, 1); g.lineWidth = 4; g.strokeStyle = 'rgba(5,2,15,.9)'; g.strokeText(f.text, W - 18 * k, yy); g.fillStyle = lighten(f.c, .4); g.fillText(f.text, W - 18 * k, yy); yy += 20 * k; } g.restore();
  }
  live(g, k, t, c) { const W = this.W, H = this.H; g.save(); g.font = '900 ' + 14 * k + 'px "Segoe UI",Arial'; const w = g.measureText(t).width + 22 * k, y = H - 40 * k; this.slab(g, 22 * k, y, w, 24 * k, c); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.globalAlpha = .75 + .25 * Math.sin(this.T * 4); g.fillText(t, 33 * k, y + 12.5 * k); g.restore(); }
  comment(g, k) {
    const c = this.com; if (!c || this.o.mini) return; const a = this.T - c.t0; if (a > c.d) { this.com = null; return; } const W = this.W, H = this.H, e = clampf(a / .25, 0, 1), al = Math.min(e, clampf((c.d - a) / .3, 0, 1)); g.save(); let fs = 20 * k; g.font = '700 ' + fs + 'px "Segoe UI",Arial'; const mx = W * .7, tw = g.measureText(c.t).width; if (tw > mx) { fs *= mx / tw; g.font = '700 ' + fs + 'px "Segoe UI",Arial'; } const w = Math.min(mx, tw) + 66 * k, h = 38 * k, x = W / 2 - w / 2, y = H - 84 * k + (1 - e) * 14 * k; g.globalAlpha = al; this.slab(g, x, y, w, h, 'rgba(8,4,24,.86)', 10 * k); this.slab(g, x, y, 38 * k, h, '#ff2bd6', 10 * k); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('🎙', x + 19 * k, y + h / 2 + k); g.textAlign = 'left'; g.fillText(c.t, x + 52 * k, y + h / 2 + k); g.restore();
  }
  drawOverlays(g) {
    const m = this.m, W = this.W, H = this.H, mini = this.o.mini, k = Math.min(W / 1280, H / 720) * (mini ? 1.7 : 1), ph = this.phase, pt = this.pt || 0;
    if (this.rep) { const u = this.rep.w; g.save(); g.fillStyle = '#05020c'; const b = H * .07 * Math.min(1, u * 4); g.fillRect(0, 0, W, b); g.fillRect(0, H - b, W, b); g.restore(); glowText(g, 'RALENTI', W - 130 * k, 66 * k + b * .3, 38 * k, '#ffe600', 'center', .7); g.save(); g.fillStyle = '#ffe600'; for (const q of [0, 1]) if (Math.floor(this.T * 3) % 2 === q || 1) { g.globalAlpha = .4 + .6 * (Math.floor(this.T * 4) % 2 === q ? 1 : 0); g.beginPath(); g.moveTo(W - 244 * k + q * 16 * k, 54 * k + b * .3); g.lineTo(W - 230 * k + q * 16 * k, 66 * k + b * .3); g.lineTo(W - 244 * k + q * 16 * k, 78 * k + b * .3); g.fill(); } g.restore(); }
    if (ph === 'ko' && (m.ko || 0) > 5) { const a = pt - 2.5, z = pt - (m.ko - .32); if (a > -.32 && a < .4) this.wipe(g, (a + .32) / .72); else if (z > -.1) this.wipe(g, (z + .1) / .84); }
    if (ph === 'end' && pt < .42 && (m.ko || 0) > 5) this.wipe(g, .5 + pt / .84);
    if (ph === 'intro') this.intro3(g, k, pt);
    if (ph === 'count') { const tot = m.count, dg = tot > 2.5 ? 4 : 2, sg = tot / dg, ix = Math.min(dg - 1, Math.floor(pt / sg)); if (ix !== this.cntPrev) { this.cntPrev = ix; const t = dg === 4 ? ['3', '2', '1', 'FIGHT !'][ix] : ['PRÊT ?', 'FIGHT !'][ix], c = t === 'FIGHT !' ? '#ffe600' : t === 'PRÊT ?' ? '#00f0ff' : '#ff2bd6'; this.announce(t, c, sg * .95, 1.5); if (this.o.sound) Sfx.beep(t === 'FIGHT !' ? 880 : 520, .18); this.fx.ring(0, 0, 2, 70, c, .6); this.hype = Math.min(1, this.hype + .2); } }
    if (this.ann && !this.rep) { const a = this.ann, age = this.T - a.t0; if (age > a.dur) this.ann = null; else { const p = Math.min(1, age / .22), s = (1 + 2.2 * Math.pow(1 - p, 3) * Math.sin(p * 2.4)) * (.55 + .45 * p); g.save(); g.globalAlpha = clampf((a.dur - age) / .25, 0, 1); g.translate(W / 2, H * .36); g.scale(s, s); glowText(g, a.text, 0, 0, 110 * k * a.size, a.col, 'center'); g.restore(); } }
    if (ph === 'end' && this.res) this.end3(g, k, pt); this.comment(g, k);
  }
  wipe(g, u) { u = clampf(u, 0, 1); const W = this.W, H = this.H, s = H * .5, x = lerp(-W * 1.7 - s, W + s, u), c = ['#ff2bd6', '#0a0520', '#00f0ff']; g.save(); [[0, W * .16, c[0]], [W * .16, W * 1.3, c[1]], [W * 1.46, W * .16, c[2]]].forEach(([o, w, q]) => { g.fillStyle = q; g.beginPath(); g.moveTo(x + o + s, 0); g.lineTo(x + o + w + s, 0); g.lineTo(x + o + w, H); g.lineTo(x + o, H); g.fill(); }); g.restore(); glowText(g, 'SUMO NÉON', x + W * .81 + s * .5, H / 2, H * .14, '#ffe600', 'center', .6); }
  card(g, k, inf, x, y, e, al, right) {
    const C = this.o.catalog, w = 540 * k, X = right ? x + (1 - e) * 500 * k : x - (1 - e) * 500 * k; g.save(); g.globalAlpha = al; this.slab(g, X, y, w, 62 * k, 'rgba(8,4,24,.88)', 16 * k); this.slab(g, X, y, 14 * k, 62 * k, inf.color, 16 * k); this.slab(g, X - 9 * k, y + 66 * k, w - 40 * k, 30 * k, rgba(inf.color === '#ffffff' ? '#8890b0' : inf.color, .82), 8 * k); g.textBaseline = 'middle'; g.font = '900 ' + 42 * k + 'px Impact,"Arial Black",sans-serif'; g.fillStyle = '#fff'; g.fillText(inf.name, X + 34 * k, y + 33 * k); if (inf.cry) { g.font = 'italic 600 ' + 17 * k + 'px "Segoe UI",Arial'; const nw = 48 * k + (g.font = '900 ' + 42 * k + 'px Impact,"Arial Black",sans-serif', g.measureText(inf.name).width); g.font = 'italic 600 ' + 17 * k + 'px "Segoe UI",Arial'; const t = '« ' + inf.cry + ' »', tw = g.measureText(t).width; g.fillStyle = lighten(inf.color, .5); if (nw + tw < w) g.fillText(t, X + nw + 6 * k, y + 36 * k); }
    if (C) { const q = inf.eq; g.font = '800 ' + 14.5 * k + 'px "Segoe UI",Arial'; g.fillStyle = '#0a0414'; g.fillText([C.ch[q.ch], C.pr[q.pr], C.wp[q.wp], C.ar[q.ar]].map(o => o.ico + ' ' + o.nom).join('   '), X + 18 * k, y + 81.5 * k, w - 70 * k); } g.restore();
  }
  intro3(g, k, pt) {
    const m = this.m, W = this.W, H = this.H, L = m.intro || 5, u = pt / L, n = m.robots.length, a0 = n === 2 ? .24 : .2, sg = (.88 - a0) / Math.min(n, 6);
    if (u < a0 + .02) { const e = clampf(pt / .5, 0, 1), al = clampf((a0 + .02 - u) * L * 3, 0, 1); g.save(); g.globalAlpha = al * e; glowText(g, 'SUMO NÉON', W / 2, H * .4 - (1 - e) * 40 * k, 120 * k, '#00f0ff', 'center'); g.font = '800 ' + 25 * k + 'px "Segoe UI",Arial'; g.textAlign = 'center'; g.lineWidth = 5 * k; g.strokeStyle = 'rgba(5,2,15,.9)'; g.strokeText(m.title, W / 2, H * .4 + 88 * k); g.fillStyle = '#ffe600'; g.fillText(m.title, W / 2, H * .4 + 88 * k); g.restore(); }
    else if (u < .88) { const i = Math.min(n - 1, Math.floor((u - a0) / sg)), q = (u - a0) / sg - i, e = 1 - Math.pow(1 - clampf(q * sg * L / .35, 0, 1), 3); this.card(g, k, m.robots[i], i % 2 && n === 2 ? W - 610 * k : 60 * k, H - 150 * k, e, clampf((1 - q) * 9, 0, 1), i % 2 && n === 2); }
    else if (n === 2) { const q = clampf((u - .88) * L / .3, 0, 1); [0, 1].forEach(i => glowText(g, m.robots[i].name, W / 2 + (i ? 1 : -1) * (W * .27 + (1 - q) * W * .4), H * .3, 54 * k, m.robots[i].color, 'center')); g.save(); g.translate(W / 2, H * .3); g.scale(3 - 2 * q, 3 - 2 * q); g.globalAlpha = q; glowText(g, 'VS', 0, 0, 120 * k, '#ffe600', 'center'); g.restore(); }
    else glowText(g, n + ' ROBOTS, UN SEUL VAINQUEUR', W / 2, H * .3, 52 * k, '#ffe600', 'center');
  }
  end3(g, k, pt) {
    const res = this.res, m = this.m, W = this.W, H = this.H, w = m.robots[res.winner], p = clampf((pt - .25) / .45, 0, 1), e = 1 - Math.pow(1 - p, 3); if (!w) return;
    if (m.kind === 'train') {
      const win = this.mineIdx >= 0 ? res.winner === this.mineIdx : res.winner === 0, tip = this.tip(res, win); g.save(); g.globalAlpha = e; glowText(g, win ? 'VICTOIRE !' : 'DÉFAITE…', W / 2, H * .17, (this.o.mini ? 74 : 92) * k, win ? '#39ff14' : '#ff2b4a', 'center'); g.textAlign = 'center'; g.lineJoin = 'round'; g.strokeStyle = 'rgba(5,2,15,.92)'; const why = { ko: win ? 'Adversaire détruit' : 'Robot détruit', ring: win ? 'Adversaire sorti du ring' : 'Sorti du ring', time: 'Aux points', double: 'Double K.O.' }[res.reason] || ''; const tx = (s, y, f, c) => { g.font = f; g.lineWidth = 5 * k; g.strokeText(s, W / 2, y); g.fillStyle = c; g.fillText(s, W / 2, y); }; tx(why + ' — ' + res.t + ' s', H * .17 + 58 * k, '700 ' + 20 * k + 'px "Segoe UI",Arial', '#fff');
      const fs = (this.o.mini ? 13.5 : 18) * k, L = []; g.font = '700 ' + fs + 'px "Segoe UI",Arial'; let q = ''; for (const wd of ('💡 ' + tip).split(' ')) { if (g.measureText(q + ' ' + wd).width > W * .82) { L.push(q); q = wd; } else q = q ? q + ' ' + wd : wd; } L.push(q); g.fillStyle = 'rgba(8,4,24,.86)'; const bh = (L.length * 1.32 + .8) * fs; g.fillRect(W * .06, H - bh - 12 * k, W * .88, bh); L.forEach((s, i) => { g.fillStyle = '#ffe9a0'; g.fillText(s, W / 2, H - bh - 12 * k + fs * (1.3 + i * 1.32)); }); g.restore(); return;
    }
    g.save(); g.globalAlpha = e; glowText(g, 'VICTOIRE', W / 2, H * .13, 84 * k, '#ffe600', 'center'); g.restore(); this.card(g, k, w, W / 2 - 280 * k, H - 200 * k, e, e, false); const why = { ko: 'par K.O. !', ring: 'par sortie de ring !', time: 'aux points', double: 'dans un double K.O.' }[res.reason] || ''; g.save(); g.globalAlpha = e; g.textAlign = 'center'; g.font = '800 ' + 19 * k + 'px "Segoe UI",Arial'; g.lineWidth = 4 * k; g.strokeStyle = 'rgba(5,2,15,.9)'; const s = (res.coin ? 'Égalité parfaite, pile ou face ! ' : '') + why + '   ' + res.stats.slice(0, 2).map(s => m.robots[s.i].name + ' : ' + s.dealt + ' dégâts').join('  ·  '); g.strokeText(s, W / 2, H * .13 + 62 * k); g.fillStyle = '#fff'; g.fillText(s, W / 2, H * .13 + 62 * k); g.restore();
  }
  /* conseil après l'essai : ce qui a fait perdre, et quoi essayer */
  tip(res, win) {
    const i = Math.max(0, this.mineIdx), me = res.stats[i], ot = res.stats[1 - i], wp = this.m.robots[i].eq.wp; if (!me || !ot) return ''; 
    if (!win) { if (me.cause === 'ring') return me.seul ? 'Ton robot est sorti tout seul : teste le bord en premier (« si capteur de ligne gauche ou droite → reculer »).' : 'On t\'a poussé dehors. Reste au centre, recule plus tôt, ou choisis un robot plus lourd avec des chenilles.'; if (me.dealt < 5) return wp === 'pelle' ? 'La pelle ne fait pas de dégâts : il faut pousser l\'adversaire dehors.' : 'Tu n\'as presque pas touché l\'adversaire : le bloc « arme ACTIVÉE » est-il au départ ? Ton robot le voit-il (👁 mes capteurs) ?'; return 'Combat perdu mais tu l\'as touché (' + me.dealt + ' dégâts). Essaie de l\'aborder par le côté ou l\'arrière.'; }
    if (res.reason === 'time') return 'Gagné aux points. Pour finir avant la cloche, fonce dès que l\'ennemi est détecté.'; if (ot.cause === 'ring' && ot.seul) return 'Gagné, mais il est tombé tout seul. Essaie contre un adversaire plus coriace !'; return 'Bien joué ! Sauvegarde cette version, puis essaie contre un adversaire plus fort ou avec moins de blocs.';
  }
}
if (G3.Q.mode === '2d' || !G3.start()) { window.SUMO3D = false; window.Arena = ArenaBase; window.Portrait = PortraitBase; ArenaBase.prototype.setParade = () => { }; ArenaBase.prototype.leave = function () { this.m = null; this.buf = []; this.evq = []; this.res = null; this.phase = ''; }; ArenaBase.prototype.setView = () => { }; } else { window.SUMO3D = true; window.Arena = Arena3D; window.Portrait = Portrait3D; }
