/* Skinned characters drawn as real meshes over the painted world, at a finer grain than the art pixels: cel shading in three tones
   with cast-in occlusion, a rim of light, and an ink line round the outside (the mesh drawn again, blown out along its normals, back
   faces only). What stands nearer in the splat picture (the net, a tree, the ball) covers them.
     const A = makeActors(gl, data)          data: { scale, roles, pos, nrm, attr, idx } as game/assets/kid.py writes it
     A.colors(map)                           { role: 0xrrggbb } to a palette for one of them
     A.draw(c, list)                         c: what renderer.draw hands to `over`; list: [{ colors, bones }]
                                             bones: 30 vec4 (ten bones: a row of the turn and the move, three to a bone) */
function makeActors(gl, data) {
  const bytes = s => {
    const b = atob(s),
      a = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  };
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(
    prog,
    sh(
      gl.VERTEX_SHADER,
      `#version 300 es
precision highp float;
layout(location=0) in vec3 a_pos;
layout(location=1) in vec3 a_nrm;
layout(location=2) in vec4 a_who;    // colour role, bone A, bone B, blend
layout(location=3) in vec2 a_mark;   // occlusion (0..255), whether it takes a line
uniform vec4 u_bones[30];
uniform mat4 u_view;
uniform vec2 u_size, u_shake;        // art pixels
uniform float u_focal, u_near, u_line, u_scale;
out vec3 v_n, v_p;
out float v_ao, v_z;
flat out int v_role;
void skin(int b, vec3 p, vec3 n, out vec3 q, out vec3 m) {
  vec4 r0 = u_bones[b * 3], r1 = u_bones[b * 3 + 1], r2 = u_bones[b * 3 + 2];
  q = vec3(dot(r0, vec4(p, 1.0)), dot(r1, vec4(p, 1.0)), dot(r2, vec4(p, 1.0)));
  m = vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
}
void main() {
  vec3 p = a_pos * u_scale, qa, na, qb, nb;
  skin(int(a_who.y), p, a_nrm, qa, na);
  skin(int(a_who.z), p, a_nrm, qb, nb);
  float w = a_who.w / 255.0;
  vec3 q = mix(qa, qb, w), n = normalize(mix(na, nb, w));
  vec3 c = (u_view * vec4(q, 1.0)).xyz;
  if (u_line > 0.0) {
    if (a_mark.y < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    // the line: a set width on screen, thinner on what is small in the picture
    float wide = min(u_line, 0.013 * u_focal / max(-c.z, 0.1));
    vec3 q2 = q + n * wide * (-c.z) / u_focal;
    c = (u_view * vec4(q2, 1.0)).xyz;
  }
  float z = -c.z;
  gl_Position = vec4(c.x * u_focal / (0.5 * u_size.x), c.y * u_focal / (0.5 * u_size.y), (z * (160.0 + u_near) - 2.0 * 160.0 * u_near) / (160.0 - u_near), z);
  gl_Position.xy -= u_shake * 2.0 / u_size * z;
  v_n = n; v_p = q; v_z = z;
  v_ao = a_mark.x / 255.0;
  v_role = int(a_who.x);
}`
    )
  );
  gl.attachShader(
    prog,
    sh(
      gl.FRAGMENT_SHADER,
      `#version 300 es
precision highp float;
in vec3 v_n, v_p;
in float v_ao, v_z;
flat in int v_role;
uniform highp sampler2D u_id;        // of the splat picture: g how far off what is there is
uniform vec3 u_col[24];
uniform vec3 u_sun, u_eye, u_ink, u_tint;
uniform vec2 u_deep;
uniform float u_line, u_px, u_flash;
out vec4 o_col;
void main() {
  // behind something in the painted world?
  float mine = clamp((v_z - u_deep.x) / (u_deep.y - u_deep.x), 0.0, 1.0);
  float there = texelFetch(u_id, min(ivec2(gl_FragCoord.xy / u_px), textureSize(u_id, 0) - 1), 0).g;
  if (there < mine - 0.008) discard;
  vec3 base = u_col[v_role];
  if (u_line > 0.0) { o_col = vec4(mix(u_ink, base * 0.28, 0.35), 1.0); return; }
  vec3 n = normalize(v_n), v = normalize(u_eye - v_p);
  if (!gl_FrontFacing) n = -n;
  float ndl = dot(n, normalize(u_sun + v * 0.75));             // (the sun, with a fill from the eye so that faces stay bright)
  float lit = ndl * 0.5 + 0.5 - (1.0 - v_ao) * 0.55;
  vec3 shade = base * vec3(0.70, 0.62, 0.82);
  if (v_role == 0 || v_role == 1) shade = base * vec3(0.90, 0.68, 0.70);          // skin keeps its warmth in shadow
  vec3 col = mix(shade, base, smoothstep(0.40, 0.45, lit));
  col = mix(col, min(base * 1.10 + 0.05, 1.0), smoothstep(0.80, 0.85, lit) * 0.8);
  col *= mix(0.80, 1.0, smoothstep(0.15, 0.75, v_ao));
  // gloss: hair, cap, shoes and the racket frame
  float spec = pow(max(dot(n, normalize(u_sun + v)), 0.0), 40.0);
  if (v_role == 2) col += step(0.35, spec + 0.10 * sin(v_p.x * 90.0 + v_p.z * 70.0)) * vec3(0.20, 0.14, 0.26);
  else if (v_role == 7 || v_role == 9 || v_role == 17) col += step(0.5, spec) * 0.28;
  // a rim of sky light round the edge
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  col += smoothstep(0.45, 0.55, rim * (0.55 + 0.45 * max(n.y, 0.0))) * vec3(0.16, 0.20, 0.24) * v_ao;
  if (v_role == 11 || v_role == 8 && lit > 0.3) col = max(col, base * 0.90);
  col *= u_tint;
  if (u_flash > 0.0) {
    float l = dot(col, vec3(0.30, 0.55, 0.15));
    vec3 f = floor(clamp(mix(vec3(l), col, 1.7), 0.0, 1.0) * 3.0 + 0.5) / 3.0;
    col = mix(col, f, u_flash);
  }
  o_col = vec4(col, 1.0);
}`
    )
  );
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  const U = {};
  for (const n of ['bones', 'view', 'size', 'shake', 'focal', 'near', 'line', 'scale', 'id', 'col', 'sun', 'eye', 'ink', 'tint', 'deep', 'px', 'flash'])
    U[n] = gl.getUniformLocation(prog, 'u_' + n);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffer = (bytesIn, target) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, bytesIn, gl.STATIC_DRAW);
    return b;
  };
  buffer(bytes(data.pos), gl.ARRAY_BUFFER);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.SHORT, false, 6, 0);
  buffer(bytes(data.nrm), gl.ARRAY_BUFFER);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.BYTE, true, 4, 0);
  buffer(bytes(data.attr), gl.ARRAY_BUFFER);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, false, 8, 0);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, 8, 4);
  const index = bytes(data.idx);
  buffer(index, gl.ELEMENT_ARRAY_BUFFER);
  const count = index.length / 2;
  gl.bindVertexArray(null);
  const rgb = h => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  return {
    triangles: count / 3,
    colors(map) {
      const a = new Float32Array(24 * 3);
      data.roles.forEach((r, i) => a.set(rgb(map[r] === undefined ? 0xff00ff : map[r]), i * 3));
      return a;
    },
    draw(c, list) {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.depthMask(true);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.CULL_FACE);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, c.idTex);
      gl.uniform1i(U.id, 1);
      gl.uniformMatrix4fv(U.view, false, c.view);
      gl.uniform2f(U.size, c.W, c.H);
      gl.uniform2f(U.shake, c.shake[0], c.shake[1]);
      gl.uniform1f(U.focal, c.focal);
      gl.uniform1f(U.near, Math.min(c.near, 0.3));
      gl.uniform1f(U.scale, 1 / data.scale);
      gl.uniform3fv(U.sun, c.sun);
      gl.uniform3fv(U.eye, c.eye);
      gl.uniform3fv(U.ink, c.ink);
      gl.uniform3fv(U.tint, c.tint);
      gl.uniform2f(U.deep, c.deep[0], c.deep[1]);
      gl.uniform1f(U.px, c.px);
      gl.uniform1f(U.flash, c.flash);
      for (const a of list) {
        gl.uniform4fv(U.bones, a.bones);
        gl.uniform3fv(U.col, a.colors);
        // the line first (the far side only), then the figure over it
        gl.cullFace(gl.FRONT);
        gl.uniform1f(U.line, 1.15 / Math.max(1, c.px) + 0.55);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
        gl.cullFace(gl.BACK);
        gl.uniform1f(U.line, 0);
        gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
      }
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.bindVertexArray(null);
      gl.activeTexture(gl.TEXTURE0);
    }
  };
}
if (typeof module !== 'undefined') module.exports = { makeActors };
