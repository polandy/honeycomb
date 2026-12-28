/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The renderer of both input kinds: one fragment-shader pass. A rendered file runs the stages of the edit mockup unchanged. A RAW gets a scene-referred head in front of them (camera white balance, highlight reconstruction, camera matrix, exposure, highlights and shadows, the profile's curve) and then the same display-referred tail: whites, blacks, contrast, texture, clarity, sharpening, vibrance, saturation, B&W, vignette. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var KT = 0.40, KN = 0.25, RAD = Math.PI / 180;

  var VERT = [
    '#version 300 es',
    'in vec2 aPos; out vec2 vP;',
    'void main(){ vP = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5); gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var FRAG = [
    '#version 300 es',
    'precision highp float;',
    'in vec2 vP; out vec4 o;',
    'uniform sampler2D uSrc; uniform sampler2D uAuxS; uniform sampler2D uAuxL; uniform sampler2D uBase; uniform sampler2D uShadow;',
    'uniform vec2 uViewC, uViewS, uRot, uImg, uTexel, uCropC, uCropS;',
    'uniform int uTurns, uRaw;',
    'uniform float uNr, uPCon, uPSat, uDetail;',
    'uniform vec3 uMul, uMul0;',
    'uniform mat3 uCam;',
    'uniform float uFlip, uSplit, uExpMul, uMax, uCon, uHi, uSh, uWh, uBl, uVib, uSat, uBW, uTex, uCla, uDeh, uVig, uVigMid, uVigFea, uSharp;',
    'uniform vec3 uWB, uAir;',
    'const vec3 LW = vec3(0.2126, 0.7152, 0.0722);',
    'vec3 toLin(vec3 c){ return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }',
    'vec3 toSrgb(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }',
    '// Soft roll-off above the knee; the identity while nothing pushes a value above white (uMax == 1).',
    'float shoulder(float x){ const float k = 0.8; if (x <= k) return x; float u = (x - k) / (1.0 - k); float U = (uMax - k) / (1.0 - k); return k + (1.0 - k) * u * (1.0 + u / (U * U)) / (1.0 + u); }',
    'vec3 con(vec3 g, float k){ const float p = 0.46; vec3 lo = p * pow(g / p, vec3(k)); vec3 hi = 1.0 - (1.0 - p) * pow((1.0 - g) / (1.0 - p), vec3(k)); return mix(lo, hi, step(p, g)); }',
    'vec3 contrast(vec3 g){ return con(g, uCon); }',
    '// ---- RAW head ----',
    'const float BASE = 2.6;      // the exposure that puts the camera\'s mid-grey on the display\'s',
    'const float P_STD = 1.32;     // the Standard profile\'s contrast, the look an unedited RAW is analysed in',
    '// Camera RGB of one proxy pixel: both layers hold square roots; the shadow layer is eight times brighter and is used where it is not clipped.',
    'vec3 camAt(vec2 uv){ vec3 b = texture(uBase, uv).rgb; vec3 s = texture(uShadow, uv).rgb; b *= b; s *= s; return mix(s / 8.0, b, step(vec3(0.8), s)); }',
    '// White balance in camera space; where the sensor clipped, the pixel is rebuilt as neutral instead of turning magenta; then the camera matrix.',
    'vec3 scene(vec3 c, vec3 mul){ vec3 x = c * mul; float clip = smoothstep(0.90, 0.99, max(c.r, max(c.g, c.b))); x = mix(x, vec3(max(x.r, max(x.g, x.b))), clip); return max(uCam * x, 0.0) * BASE; }',
    '// The profile\'s curve from scene light to display light: linear in the shadows, a shoulder that never clips.',
    'vec3 curve(vec3 x){ return 1.0 - exp(-x); }',
    '// The unedited look of a proxy pixel, as display values: what the detail stages measure against.',
    'vec3 neutralAt(vec2 uv){ vec3 g = con(pow(curve(scene(camAt(uv), uMul0)), vec3(1.0 / 2.2)), P_STD); return toSrgb(pow(g, vec3(2.2))); }',
    'void main(){',
    '  vec2 v = uViewC + (vP - 0.5) * uViewS;',
    '  vec2 q = vec2(uRot.x * v.x - uRot.y * v.y, uRot.y * v.x + uRot.x * v.y);',
    '  vec2 uo = q / uImg + 0.5;',
    '  if (uo.x < 0.0 || uo.y < 0.0 || uo.x > 1.0 || uo.y > 1.0) { o = vec4(0.0); return; }',
    '  if (uFlip > 0.5) uo.x = 1.0 - uo.x;',
    '  vec2 us = uo;',
    '  if (uTurns == 1) us = vec2(uo.y, 1.0 - uo.x); else if (uTurns == 2) us = 1.0 - uo; else if (uTurns == 3) us = vec2(1.0 - uo.y, uo.x);',
    '  vec3 src = texture(uSrc, us).rgb;',
    '  if (uRaw == 0 && vP.x < uSplit) { o = vec4(src, 1.0); return; }',
    '  vec4 aS = texture(uAuxS, us); vec4 aL = texture(uAuxL, us);',
    '  vec3 lin; vec3 g;',
    '  if (uRaw == 1) {',
    '    vec3 c = camAt(us);',
    '    if (uNr > 0.0) { vec3 nbr = (camAt(us + vec2(uTexel.x, 0.0)) + camAt(us - vec2(uTexel.x, 0.0)) + camAt(us + vec2(0.0, uTexel.y)) + camAt(us - vec2(0.0, uTexel.y))) * 0.25; c = mix(c, nbr, uNr * 0.85); }',
    '    lin = scene(c, uMul) * uExpMul;',
    '    float rm = aL.r; float rws = 1.0 - smoothstep(0.0, 0.55, rm); float rwh = smoothstep(0.40, 1.0, mix(rm, dot(neutralAt(us), LW), 0.5));',
    '    lin *= exp2(uSh * 1.8 * rws + uHi * 1.7 * rwh);',
    '    lin = curve(lin);',
    '    float rt = clamp(1.0 - 0.7 * uDeh * aL.g, 0.25, 2.5);',
    '    lin = max((lin - uAir) / rt + uAir, 0.0);',
    '    src = neutralAt(us);',
    '    g = con(pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2)), uPCon);',
    '  } else {',
    '  lin = toLin(src) * uWB;',
    '  float t = clamp(1.0 - 0.7 * uDeh * aL.g, 0.25, 2.5);',
    '  lin = max((lin - uAir) / t + uAir, 0.0);',
    '  lin *= uExpMul;',
    '  float gp = pow(clamp(dot(lin, LW), 0.0, 1.0), 1.0 / 2.2);',
    '  float gb = pow(clamp(pow(aL.r, 2.2) * uExpMul, 0.0, 1.0), 1.0 / 2.2);',
    '  float m = mix(gb, gp, 0.35);',
    '  float ws = 1.0 - smoothstep(0.0, 0.55, m); float wh = smoothstep(0.45, 1.0, m);',
    '  lin *= exp2(uSh * 1.6 * ws + uHi * 0.9 * wh);',
    '  lin = vec3(shoulder(lin.r), shoulder(lin.g), shoulder(lin.b));',
    '  g = pow(clamp(lin, 0.0, 1.0), vec3(1.0 / 2.2));',
    '  }',
    '  g += uWh * 0.2 * g * g * g;',
    '  vec3 ig = 1.0 - clamp(g, 0.0, 1.0); g += uBl * 0.14 * ig * ig * ig * ig;',
    '  g = contrast(clamp(g, 0.0, 1.0));',
    '  float y = dot(src, LW);',
    '  float d = uDetail * (uTex * 1.4 * (y - aS.r) + uCla * 0.9 * (y - aL.r) * (1.0 - pow(abs(2.0 * y - 1.0), 2.0)));',
    '  if (uSharp > 0.0) {',
    '    float nb = uRaw == 1 ? dot(neutralAt(us + vec2(uTexel.x, 0.0)) + neutralAt(us - vec2(uTexel.x, 0.0)) + neutralAt(us + vec2(0.0, uTexel.y)) + neutralAt(us - vec2(0.0, uTexel.y)), LW) * 0.25 : dot(texture(uSrc, us + vec2(uTexel.x, 0.0)).rgb + texture(uSrc, us - vec2(uTexel.x, 0.0)).rgb + texture(uSrc, us + vec2(0.0, uTexel.y)).rgb + texture(uSrc, us - vec2(0.0, uTexel.y)).rgb, LW) * 0.25;',
    '    d += uSharp * 1.5 * (y - nb);',
    '  }',
    '  g = clamp(g + d, 0.0, 1.0);',
    '  lin = pow(g, vec3(2.2));',
    '  float L = dot(lin, LW); float mx = max(lin.r, max(lin.g, lin.b)); float mn = min(lin.r, min(lin.g, lin.b));',
    '  float sat = mx > 0.0001 ? (mx - mn) / mx : 0.0;',
    '  lin = max(mix(vec3(L), lin, (1.0 + uVib * (1.0 - sat)) * (1.0 + uSat) * (1.0 - uBW) * uPSat), 0.0);',
    '  float r = min(length((v - uCropC) / uCropS * 2.0) / 1.4142, 1.0);',
    '  float w = smoothstep(uVigMid * (1.0 - uVigFea), uVigMid + uVigFea * (1.0 - uVigMid) + 0.25, r);',
    '  lin *= exp2((uVig < 0.0 ? 2.5 : 1.5) * uVig * w);',
    '  o = vec4(toSrgb(lin), 1.0);',
    '}'
  ].join('\n');

  var UNIFORMS = ['uSrc', 'uAuxS', 'uAuxL', 'uViewC', 'uViewS', 'uRot', 'uImg', 'uTexel', 'uCropC', 'uCropS', 'uTurns', 'uFlip', 'uSplit', 'uExpMul', 'uMax', 'uCon', 'uHi', 'uSh', 'uWh', 'uBl', 'uVib', 'uSat', 'uBW', 'uTex', 'uCla', 'uDeh', 'uVig', 'uVigMid', 'uVigFea', 'uSharp', 'uWB', 'uAir', 'uBase', 'uShadow', 'uRaw', 'uNr', 'uPCon', 'uPSat', 'uDetail', 'uMul', 'uMul0', 'uCam'];

  /* Creates a renderer on one canvas; returns null without WebGL2. */
  HC.createRenderer = function (canvas) {
    var gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true });
    if (!gl) { return null; }

    function shader(type, text) {
      var s = gl.createShader(type); gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { throw new Error('Shader: ' + gl.getShaderInfoLog(s)); }
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FRAG));
    gl.bindAttribLocation(prog, 0, 'aPos'); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { throw new Error('Program: ' + gl.getProgramInfoLog(prog)); }
    gl.useProgram(prog);
    var U = {}; UNIFORMS.forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(U.uSrc, 0); gl.uniform1i(U.uAuxS, 1); gl.uniform1i(U.uAuxL, 2); gl.uniform1i(U.uBase, 3); gl.uniform1i(U.uShadow, 4);

    function texture(source, w, h) {
      var t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      if (w) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, source); } else { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); }
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }

    var cache = {};
    function textures(sample) {
      if (!cache[sample.id]) {
        var an = sample.an, t;
        t = [texture(sample.img), texture(an.auxS.data, an.auxS.w, an.auxS.h), texture(an.auxL.data, an.auxL.w, an.auxL.h)];
        /* The proxy layers hold numbers, not colours: no colour conversion on upload. */
        if (sample.raw) { gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); t.push(texture(sample.raw.baseImg), texture(sample.raw.shadowImg)); }
        cache[sample.id] = t;
      }
      return cache[sample.id];
    }
    /* Colour settings of an unedited photo with the geometry of s: the Before side. */
    function before(sample, s) { var n = HC.neutral(sample); n.turns = s.turns; n.flip = s.flip; n.angle = s.angle; n.crop = s.crop; return n; }

    /* Draws one photo with its settings into the canvas at its current size. opts.split: the share on the left that shows the original. */
    function draw(sample, s, view, opts) {
      var split = (opts && opts.split) || 0, develop = HC.raw.develops(sample, s, opts), x;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!sample.raw) { pass(sample, s, view, split, false, opts); return; }
      /* A RAW that is not developed here shows the camera's JPEG as it is. */
      if (!develop) { pass(sample, HC.raw.plain(sample, s), view, 0, false, opts); return; }
      if (split <= 0) { pass(sample, s, view, 0, true, opts); return; }
      /* Before and after of a RAW are both developed: the left part without the edit. */
      x = Math.round(Math.min(1, split) * canvas.width);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, x, canvas.height); pass(sample, before(sample, s), view, 0, true, opts);
      if (x < canvas.width) { gl.scissor(x, 0, canvas.width - x, canvas.height); pass(sample, s, view, 0, true, opts); }
      gl.disable(gl.SCISSOR_TEST);
    }
    function pass(sample, s, view, split, raw, opts) {
      var tx = textures(sample), i, p = HC.raw.profile(s.profile), an = (raw || !sample.raw) ? sample.an : sample.raw.jpegAn;
      for (i = 0; i < tx.length; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tx[i]); }
      gl.uniform1i(U.uRaw, raw ? 1 : 0);
      gl.uniform1f(U.uDetail, opts && opts.analysis ? 0 : 1);
      gl.uniform1f(U.uPCon, raw ? p.contrast : 1); gl.uniform1f(U.uPSat, raw ? p.saturation : 1);
      gl.uniform1f(U.uNr, raw ? s.nr / 100 : 0);
      if (raw) {
        gl.uniform3fv(U.uMul, HC.raw.mul(s.tempK, s.tintK)); gl.uniform3fv(U.uMul0, HC.raw.mul(sample.raw.asShot.temp, sample.raw.asShot.tint));
        gl.uniformMatrix3fv(U.uCam, false, HC.raw.CAM_GL);
      }
      var T = s.temp / 100, N = s.tint / 100;
      var wb = [Math.exp(KT * T + 0.5 * KN * N), Math.exp(-KN * N), Math.exp(-KT * T + 0.5 * KN * N)];
      var norm = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2];
      wb = wb.map(function (x) { return x / norm; });
      var expMul = Math.pow(2, s.exposure), sh = s.shadows / 100, hi = s.highlights / 100;
      var odd = s.turns % 2;
      gl.uniform2f(U.uViewC, view.vc[0], view.vc[1]); gl.uniform2f(U.uViewS, view.vs[0], view.vs[1]);
      gl.uniform2f(U.uCropC, view.cc[0], view.cc[1]); gl.uniform2f(U.uCropS, view.cs[0], view.cs[1]);
      gl.uniform2f(U.uRot, Math.cos(s.angle * RAD), Math.sin(s.angle * RAD));
      gl.uniform2f(U.uImg, odd ? sample.h : sample.w, odd ? sample.w : sample.h);
      gl.uniform2f(U.uTexel, 1 / sample.w, 1 / sample.h);
      gl.uniform1i(U.uTurns, s.turns); gl.uniform1f(U.uFlip, s.flip ? 1 : 0);
      gl.uniform1f(U.uSplit, split);
      gl.uniform1f(U.uExpMul, expMul);
      gl.uniform1f(U.uMax, Math.max(1, expMul * Math.max(wb[0], wb[1], wb[2]) * Math.pow(2, Math.max(0, sh) * 1.6 + Math.max(0, hi) * 0.9)));
      gl.uniform1f(U.uCon, Math.pow(2, s.contrast / 100 * 0.7));
      gl.uniform1f(U.uHi, hi); gl.uniform1f(U.uSh, sh); gl.uniform1f(U.uWh, s.whites / 100); gl.uniform1f(U.uBl, s.blacks / 100);
      gl.uniform1f(U.uVib, s.vibrance / 100); gl.uniform1f(U.uSat, s.saturation / 100); gl.uniform1f(U.uBW, s.bw ? 1 : 0);
      gl.uniform1f(U.uTex, s.texture / 100); gl.uniform1f(U.uCla, s.clarity / 100); gl.uniform1f(U.uDeh, s.dehaze / 100);
      gl.uniform1f(U.uVig, s.vignette / 100); gl.uniform1f(U.uVigMid, s.vigMid / 100); gl.uniform1f(U.uVigFea, s.vigFeather / 100);
      gl.uniform1f(U.uSharp, opts && opts.analysis ? 0 : s.sharpen / 150);
      gl.uniform3f(U.uWB, wb[0], wb[1], wb[2]);
      gl.uniform3f(U.uAir, an.air[0] * wb[0], an.air[1] * wb[1], an.air[2] * wb[2]);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    /* Blocks until the frame is on the GPU and returns one pixel, for timing and tests. */
    function pixel(x, y) { var p = new Uint8Array(4); gl.readPixels(x, canvas.height - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return [p[0], p[1], p[2], p[3]]; }

    return { draw: draw, pixel: pixel, finish: function () { gl.finish(); }, error: function () { return gl.getError(); } };
  };
}());
