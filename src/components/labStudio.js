import * as THREE from "three";

// Sample the finish in object coordinates so it stays fixed to moving parts,
// including boxes with bevels and arbitrary UV seams.
function surfaceShader(shader) {
  shader.vertexShader = "varying vec3 vFinish;\n" + shader.vertexShader.replace(
    "#include <begin_vertex>", "#include <begin_vertex>\nvFinish = position;",
  );
  shader.fragmentShader = `
    varying vec3 vFinish;
    float enamel(vec3 p) {
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float i = dot(floor(p), vec3(1., 67., 239.));
      vec4 q = i + vec4(0., 1., 67., 68.);
      vec4 a = fract(q * .1031);
      vec4 b = fract((q + 239.) * .1031);
      a *= a + 33.33;
      b *= b + 33.33;
      vec4 n = mix(fract(a * (a + a)), fract(b * (b + b)), f.z);
      vec2 m = mix(n.xz, n.yw, f.x);
      return mix(m.x, m.y, f.y) - .5;
    }
  ` + shader.fragmentShader.replace("#include <roughnessmap_fragment>", `
    #include <roughnessmap_fragment>
    float grain = enamel(vFinish * vec3(22., 56., 24.));
    float coat = enamel(vFinish * 4.2);
    float detail = 1.0 - smoothstep(.015, .065, length(fwidth(vFinish)));
    roughnessFactor = clamp(roughnessFactor + grain * .4 * detail + coat * .17, .18, .85);
    diffuseColor.rgb *= 1.0 + grain * .13 * detail + coat * .065;
  `).replace("#include <opaque_fragment>", `
    // Compress metallic highlights before writing the 8-bit color buffer.
    float peak = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
    float excess = max(0., peak - .75);
    outgoingLight *= 1. - excess * excess / ((.25 + excess) * max(peak, .001));
    #include <opaque_fragment>
  `);
}

export function labSurface(options = {}) {
  const surface = new THREE.MeshStandardMaterial({ metalness: .16, roughness: .4, ...options });
  surface.onBeforeCompile = surfaceShader;
  return surface;
}

// The orthographic depth buffer is linear. Expressing depth differences in
// pixels gives the occlusion kernel the same scale on every board and zoom.
const finishPass = `
  varying vec2 screen;
  uniform sampler2D paint;
  uniform sampler2D depthMap;
  uniform vec2 resolution;
  uniform vec2 clipRange;
  uniform float focus;
  uniform float span;

  float occlusion(float depth, float jitter) {
    float zScale = clipRange.y * resolution.y / span;
    vec2 slope = vec2(dFdx(depth), dFdy(depth)) * zScale;
    if (depth >= 1.0) return 0.0;
    // Ignore silhouettes when reconstructing the face normal.
    vec3 normal = normalize(vec3(clamp(slope, vec2(-3.), vec2(3.)), 1.0));
    vec2 ray = vec2(cos(jitter * 6.283), sin(jitter * 6.283));
    float radius = clamp(.035 * resolution.y, 5., 36.);
    float amount = 0.0;
    for (int i = 0; i < AO_TAPS; i++) {
      float t = (float(i) + .7) / float(AO_TAPS);
      vec2 offset = round((1. + radius * t * t) * ray);
      float nearby = textureLod(depthMap, screen + offset / resolution, 0.).r;
      vec3 delta = vec3(offset, (depth - nearby) * zScale);
      float dist2 = dot(delta, delta);
      float angle = max(0., dot(normal, delta) * inversesqrt(dist2) - .08);
      amount += angle / (1. + dist2 / (radius * radius));
      ray = mat2(-.7374, .6755, -.6755, -.7374) * ray;
    }
    return min(.53, amount * (2.15 / float(AO_TAPS)));
  }

  // Integrate a soft spotlight in the dust between the camera and the first
  // opaque surface. The light follows the inspection camera like a softbox.
  float airlight(float depth, float jitter) {
    vec2 xy = (screen - .5) * vec2(resolution.x / resolution.y, 1.);
    float distanceToSurface = clipRange.x + clipRange.y * depth;
    float lengthInAir = clamp((distanceToSurface - focus) / span + .52, 0., 1.4);
    vec3 beam = normalize(vec3(.52, -1., .38));
    vec3 origin = vec3(-.5, .83, .24);
    float light = 0.;
    float stride = lengthInAir / float(AIR_TAPS);
    for (int i = 0; i < AIR_TAPS; i++) {
      vec3 samplePos = vec3(xy, (float(i) + jitter) * stride) - origin;
      float axial = dot(samplePos, beam);
      vec3 radial = samplePos - axial * beam;
      float width = .075 + .42 * max(0., axial);
      vec3 cone = radial / width;
      float density = 1. - smoothstep(.1, 1., dot(cone, cone));
      float fin = abs(fract(2.62 * cone.x + .29 * cone.y + .67) - .5);
      float louvers = 1. - .67 * smoothstep(.12, .43, fin);
      light += density * louvers / (1. + 1.75 * axial * axial);
    }
    return light * stride * .76;
  }

  void main() {
    vec4 pixel = texture2D(paint, screen);
    vec3 rgb = pixel.rgb / max(pixel.a, .0001);
    float depth = texture2D(depthMap, screen).r;
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
    float ao = occlusion(depth, jitter);
    rgb *= 1. - ao * vec3(1., .95, .84);
    // Preserve status colors, cooling recesses and warming the key light.
    float luma = dot(rgb, vec3(.213, .715, .072));
    rgb = mix(vec3(luma), rgb, 1.055);
    rgb *= mix(vec3(.96, 1.025, 1.085), vec3(1.06, 1.02, .96), smoothstep(.08, .78, luma));
    rgb = max(rgb, vec3(0.));
    float haze = airlight(depth, jitter);
    float alpha = mix(pixel.a, 1., haze);
    vec3 lit = mix(rgb * pixel.a, vec3(.14, .42, .81), haze);
    gl_FragColor = vec4(lit / max(alpha, .0001), alpha);
    #include <colorspace_fragment>
    #include <premultiplied_alpha_fragment>
  }
`;

// One geometry pass and one full-screen pass. No idle animation loop,
// external maps, normal prepass, or context-wide lighting overrides.
export function createLabStudio(renderer, scene, camera) {
  const compact = window.matchMedia("(pointer: coarse)").matches || navigator.hardwareConcurrency <= 4;
  const resolution = new THREE.Vector2();
  const target = new THREE.WebGLRenderTarget(1, 1, {
    samples: Math.min(renderer.capabilities.maxSamples, 4),
    colorSpace: THREE.SRGBColorSpace,
    depthTexture: new THREE.DepthTexture(1, 1),
  });
  const uniforms = {
    resolution: { value: resolution },
    paint: { value: target.texture },
    depthMap: { value: target.depthTexture },
    clipRange: { value: new THREE.Vector2() },
    focus: { value: 0 }, span: { value: 0 },
  };
  const shader = new THREE.ShaderMaterial({
    defines: { AO_TAPS: compact ? 6 : 12, AIR_TAPS: compact ? 6 : 10 },
    depthWrite: false, depthTest: false, blending: THREE.NoBlending,
    premultipliedAlpha: renderer.getContextAttributes()?.premultipliedAlpha,
    uniforms,
    vertexShader: `
      varying vec2 screen;
      void main() {
        screen = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }
    `,
    fragmentShader: finishPass,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shader);
  quad.frustumCulled = false;
  return {
    render() {
      renderer.getDrawingBufferSize(resolution);
      const pixels = resolution.x * resolution.y;
      if (!pixels) return;
      // Limit multisample attachments on high-DPI and memory-constrained screens.
      const budget = compact ? 700000 : 1450000;
      if (pixels > budget) resolution.multiplyScalar(Math.sqrt(budget / pixels)).round();
      target.setSize(resolution.x, resolution.y);
      uniforms.clipRange.value.set(camera.near, camera.far - camera.near);
      uniforms.focus.value = camera.position.length();
      uniforms.span.value = (camera.top - camera.bottom) / camera.zoom;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(quad, camera);
    },
    dispose() {
      target.dispose();
      quad.geometry.dispose();
      shader.dispose();
    },
  };
}
