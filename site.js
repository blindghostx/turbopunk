// The seam: one film holds both looks of the same drive, drawn above each other. The left of the line shows the modern half,
// the right the 426 x 240 half with sharp pixels, 15-bit color and dithering, as the game itself does it.
(() => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, save = navigator.connection && navigator.connection.saveData;
  const VS = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0,1);}';
  const FS = `precision highp float;varying vec2 v;uniform sampler2D t;uniform vec2 crop,size;uniform float s,tilt;
  float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float bayer(vec2 p){vec2 q=mod(p,4.);vec2 h=floor(q/2.),l=mod(q,2.);float a=mod(l.x*2.+l.y*3.,4.),b=mod(h.x*2.+h.y*3.,4.);return (a*4.+b+.5)/16.;}
  void main(){
    vec2 p=vec2((v.x-.5)*crop.x+.5,v.y*crop.y+(1.-crop.y)*.78);           // the part of the picture that fits this frame
    float line=s+tilt*(1.-2.*v.y)*size.y/size.x, d=(v.x-line)*size.x;   // distance to the line, in screen pixels
    vec2 px=floor(p*vec2(426.,240.)); float block=size.y/240./crop.y;
    float torn=(hash(floor(px/5.))-.5)*block*13.;
    vec3 c;
    if(d+torn>0.){ vec2 r=(px+.5)/vec2(426.,240.); c=texture2D(t,vec2(r.x*852./1280.,(720.+r.y*480.)/1200.)).rgb; c=pow(clamp((c-.03)*.97,0.,1.),vec3(1.12)); c=floor(c*31.+bayer(px))/31.; }
    else c=texture2D(t,vec2(p.x,clamp(p.y,.001,.998)*.6)).rgb;
    float g=exp(-abs(d)/(size.y*.012)); c+=vec3(1.,.86,.62)*g*.35;
    gl_FragColor=vec4(c,1.);
  }`;
  const film = async () => {
    const v = document.createElement('video'), wide = innerWidth >= 900, av1 = 'video/mp4; codecs="av01.0.08M.08"';
    if (!v.canPlayType(av1)) return 'h';
    try { const r = await navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: av1, width: 1280, height: 1200, bitrate: 4e6, framerate: wide ? 60 : 30 } }); if (!r.supported) return 'h'; return wide && r.smooth ? 'l' : r.smooth ? 's' : 'h'; } catch { return 's'; }
  };
  const kind = film();

  class Shift {
    constructor(el) {
      this.el = el; this.s = +el.dataset.start; el.insertAdjacentHTML('beforeend', '<div class="seam"></div><button type="button" class="grip" role="slider" aria-label="Line between today and the 1990s" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 34 20" fill="none" stroke="currentColor" stroke-width="3.4"><path d="M10 2 2 10l8 8M24 2l8 8-8 8"/></svg></button>');
      this.grip = el.querySelector('.grip'); this.set(this.s); this.input();
      new IntersectionObserver(([e]) => { this.seen = e.isIntersecting; this.seen ? this.play() : this.film && this.film.pause(); }, { threshold: .3 }).observe(el);
      new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); this.load(); } }, { rootMargin: '60% 0px' }).observe(el);
    }
    set(s) { this.s = Math.max(0, Math.min(100, s)); this.el.style.setProperty('--s', this.s.toFixed(2)); this.grip.setAttribute('aria-valuenow', Math.round(this.s)); this.grip.setAttribute('aria-valuetext', Math.round(this.s) + '% today, ' + Math.round(100 - this.s) + '% 1990s'); if (this.film && this.film.paused) this.draw(); }
    glide(to, ms) { cancelAnimationFrame(this.g); if (calm) return this.set(to); const from = this.s, t0 = performance.now(), step = t => { const u = Math.min(1, (t - t0) / ms), e = 1 - (1 - u) ** 3; this.set(from + (to - from) * e); if (u < 1) this.g = requestAnimationFrame(step); }; this.g = requestAnimationFrame(step); }
    input() {
      const el = this.el, at = e => { const r = el.getBoundingClientRect(), y = (e.clientY - r.top) / r.height; return ((e.clientX - r.left) - .12 * r.height * (1 - 2 * y)) / r.width * 100; }; let on = false, off = 0;
      el.addEventListener('pointerdown', e => { if (e.button) return; on = true; el.setPointerCapture(e.pointerId); const x = at(e); if (e.target.closest('.grip')) off = this.s - x; else { off = 0; if (e.pointerType === 'mouse') this.glide(x, 260); } });
      el.addEventListener('pointermove', e => { if (on) { cancelAnimationFrame(this.g); this.set(at(e) + off); } });
      const end = () => { on = false; }; el.addEventListener('pointerup', e => { if (on && e.pointerType !== 'mouse' && off === 0) this.glide(at(e), 200); end(); }); el.addEventListener('pointercancel', end); el.addEventListener('dragstart', e => e.preventDefault());
      this.grip.addEventListener('keydown', e => { const k = { ArrowLeft: -4, ArrowDown: -4, ArrowRight: 4, ArrowUp: 4, PageDown: -20, PageUp: 20 }[e.key]; if (k) this.set(this.s + k); else if (e.key === 'Home') this.set(0); else if (e.key === 'End') this.set(100); else return; e.preventDefault(); });
    }
    async load() {
      if (calm || save || this.el.dataset.still !== undefined) return; const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' }); if (!gl) return;
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; }, pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return; gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const [k, w] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, w);
      this.gl = gl; this.cv = cv; this.u = Object.fromEntries(['crop', 'size', 's', 'tilt'].map(n => [n, gl.getUniformLocation(pr, n)])); this.el.insertBefore(cv, this.el.querySelector('.name,.seam')); cv.addEventListener('webglcontextlost', () => { this.dead = true; this.el.classList.remove('live'); });
      const f = this.film = document.createElement('video'); f.muted = f.loop = f.playsInline = true; f.setAttribute('muted', ''); f.setAttribute('playsinline', ''); f.preload = 'auto'; const k = await kind, src = n => `${this.el.dataset.clip}-${n}.mp4`; f.src = src(k); f.addEventListener('error', () => { if (!f.src.endsWith('-h.mp4')) { f.src = src('h'); this.play(); } });
      const tick = () => { if (this.dead) return; this.draw(); if (!f.paused) this.next(tick); }; this.next = f.requestVideoFrameCallback ? c => f.requestVideoFrameCallback(c) : requestAnimationFrame; f.addEventListener('playing', () => this.next(tick)); new ResizeObserver(() => this.draw()).observe(this.el); if (this.seen) this.play();
    }
    play() { if (this.film && !document.hidden) this.film.play().catch(() => { }); }
    draw() {
      const f = this.film, gl = this.gl; if (!gl || this.dead || !f || f.readyState < 2) return; const r = this.el, k = Math.min(devicePixelRatio || 1, 1920 / r.clientWidth, 2), w = Math.round(r.clientWidth * k), h = Math.round(r.clientHeight * k); if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; gl.viewport(0, 0, w, h); }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, f); const q = (w / h) / (16 / 9); gl.uniform2f(this.u.crop, Math.min(1, q), Math.min(1, 1 / q)); gl.uniform2f(this.u.size, w, h); gl.uniform1f(this.u.s, this.s / 100); gl.uniform1f(this.u.tilt, .12); gl.drawArrays(gl.TRIANGLES, 0, 3); this.el.classList.add('live');
    }
  }
  const all = [...document.querySelectorAll('.shift')].map(e => new Shift(e)), hero = all[0];
  document.addEventListener('visibilitychange', () => all.forEach(x => { if (document.hidden) x.film && x.film.pause(); else if (x.seen) x.play(); }));
  if (hero && !calm) { const to = hero.s; hero.set(112); setTimeout(() => hero.glide(to, 1300), 350); }

  const top = document.querySelector('.top'), h = document.querySelector('.hero'); if (top && h) new IntersectionObserver(([e]) => top.classList.toggle('solid', !e.isIntersecting), { rootMargin: '-64px 0px 0px 0px' }).observe(h.querySelector('.shift'));
  const trailer = document.querySelector('.trailer video'); if (trailer) {
    trailer.controls = false; trailer.insertAdjacentHTML('afterend', '<button type="button" class="play" aria-label="Play the trailer"><span><svg viewBox="0 0 24 24"><path d="M5 2v20l17-10z"/></svg></span></button>'); const b = trailer.nextElementSibling;
    b.addEventListener('click', () => { trailer.controls = true; b.remove(); trailer.play(); trailer.focus(); }); trailer.addEventListener('play', () => all.forEach(x => x.film && x.film.pause()));
  }

  // share
  const share = { title: 'Turbopunk', text: 'Neon arcade racing for Android. Hit a gate and the whole world turns into chunky 1990s 3D.', url: 'https://blindghostx.github.io/turbopunk/' };
  const wire = root => root.querySelectorAll('[data-share]').forEach(b => b.addEventListener('click', async () => { try { if (navigator.share) await navigator.share(share); else { await navigator.clipboard.writeText(share.url); b.textContent = 'Link copied'; } } catch { } })); wire(document);
})();
