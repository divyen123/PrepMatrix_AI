import * as THREE from "three";

// Weather and scenery that more than one game uses.
export function rain(k, w, h, at, strength = .2) {
  const sheet = k.mesh(k.room, new THREE.PlaneGeometry(w, h), k.flow(`
    float hash(float n){ return fract(sin(n * 91.7) * 4375.5); }
    void main() {
      vec2 p = vec2(at.x * ${(w * 4).toFixed(1)} + at.y * 5., at.y);
      float id = floor(p.x), r = hash(id), y = fract(p.y * 1.6 + time * (1.5 + r) + r * 7.);
      float a = step(.45, r) * smoothstep(.0, .1, y) * smoothstep(.22, .1, y) * smoothstep(.5, .2, abs(fract(p.x) - .5));
      gl_FragColor = vec4(.62, .78, 1., a * ${strength.toFixed(2)} * smoothstep(0., .3, at.y));
    }`), at);
  sheet.renderOrder = 3;
  return sheet;
}
export const water = (k, w, h, at) => k.mesh(k.room, new THREE.PlaneGeometry(w, h), k.flow(`
  void main() {
    float wave = sin(at.x * 46. + time * .9 + sin(at.y * 17. + time * .4) * 2.4) * sin(at.y * 30. - time * 1.1 + at.x * 9.);
    float crest = smoothstep(.72, 1., wave), edge = smoothstep(0., .18, at.y) * smoothstep(1., .72, at.y) * smoothstep(0., .05, at.x) * smoothstep(1., .95, at.x);
    gl_FragColor = vec4(mix(vec3(.03, .12, .27), vec3(.3, .68, .86), crest * .7), edge * (.72 + .2 * crest));
  }`), at);
export const hills = (k, w, h, at, speed = .05) => k.mesh(k.room, new THREE.PlaneGeometry(w, h), k.flow(`
  float ridge(float x, float s){ return .5 + .22 * sin(x * 1.7 + s) + .13 * sin(x * 3.9 + s * 2.) + .07 * sin(x * 8.3 + s); }
  void main() {
    float x = at.x * ${(w / 2).toFixed(1)}, far = ridge(x + time * ${speed.toFixed(3)}, 1.), near = ridge(x * 1.3 + time * ${(speed * 3).toFixed(3)}, 4.) * .62;
    vec3 tone = mix(vec3(.022, .055, .135), vec3(.012, .03, .075), step(at.y, near));
    float a = max(smoothstep(far, far - .02, at.y) * .8, smoothstep(near, near - .02, at.y)) * smoothstep(0., .45, at.y) * smoothstep(0., .06, at.x) * smoothstep(1., .94, at.x);
    gl_FragColor = vec4(tone, a);
  }`), at);
