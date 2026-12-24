import * as THREE from "three";

// ─── Tunable constants ────────────────────────────────────────────────────────
const REVEAL_RADIUS      = 6.0;  // world units — radius of permanent/camera reveal spheres
const TEMP_REVEAL_RADIUS = 2.5;  // world units — radius of tap reveal spheres (smaller)
const SAMPLE_DIST        = 0.2;  // world units the camera must move before a new sample
const TEX_W              = 192;  // voxel volume width  (X) — matches 2D resolution for smooth trail
const TEX_H              = 64;   // voxel volume height (Y) — gallery is not very tall
const TEX_D              = 192;  // voxel volume depth  (Z) — matches 2D resolution for smooth trail
const FADE_IN_DUR_MS     = 1800;  // ms for permanent reveals to fade in
const TEMP_FADE_IN_MS    = 300;  // ms for tap reveals to fade in
const TEMP_REVEAL_DUR    = 4.0;  // seconds for tap reveals to fade out (default)
const GOLD_DUR_MS        = 9000; // ms for gold expansion to fade out after a permanent reveal
const GOLD_EDGE_WIDTH    = 0.7; // 0..1 — width of the persistent gold ring
const GOLD_EDGE_MULT     = 5.7;  // 0..1 — brightness of the persistent gold edge ring
// Tap/mouse reveals and the gold burst each need their own voxel volume, sampled by every
// environment pixel. The exhibition doesn't use them, so they are compiled out. Set to true
// to bring them back (then enable features.tapReveal / goldRing). The permanent gold edge
// ring is separate and always on.
const TRANSIENT_REVEALS  = false;
// Low-power devices: each change re-uploads the whole ~2.3 MB volume, so do it less often.
const LOW_POWER_SAMPLE_DIST = 0.6; // world units (reveal radius is 6, so the trail stays smooth)
const LOW_POWER_FADE_MS     = 50;  // minimum gap between fade-in repaints
// ─── Edge noise mode ──────────────────────────────────────────────────────────
const NOISE_MODE         = 'gpu'; // 'cpu' | 'gpu'
// CPU mode — noise baked into voxel volume at paint time (voxel-grid aligned)
const NOISE_TILE_SCALE   = 10;    // integer — multiply voxel coords before wrapping; higher = finer/denser tiles
const NOISE_EDGE_START   = 0.65;  // 0..1 — nd threshold where noise begins (lower = wider noisy band)
const NOISE_STRENGTH_MIN = 0.65;  // 0..1 — minimum brightness multiplier at noisy edges
const NOISE_STRENGTH_MAX = 1.00;  // 0..1 — maximum brightness multiplier at noisy edges (should stay ≤ 1)
// GPU mode — noise applied per-fragment in shader using world-space XZ (surface-aligned)
const GPU_NOISE_TILE_SCALE = 0.1;   // tiles per world unit — higher = more repetitions/finer
const GPU_NOISE_STRENGTH   = 0.5;  // 0..1 — how far noise displaces the reveal threshold (higher = more jagged)
const GPU_EDGE_HARDNESS    = 0.02; // 0..0.5 — 0 = perfectly hard step, 0.5 = fully soft gradient
const DEBUG_SHOW_NOISE     = false; // true = render raw noise texture as surface colour (gpu mode only)
const DEBUG_FOG            = false; // true = use DEBUG_FOG_COLOR instead of production fog colour
const DEBUG_FOG_COLOR      = 0x800000; // red — visible debug fog
//const PRODUCTION_FOG_COLOR = 0xefefef; // white — production fog
const PRODUCTION_FOG_COLOR = 0xefefef; // white — production fog
// false = fog blended into diffuseColor (unrevealed areas still lit by scene lights)
// true  = fog applied flat after lighting (unrevealed areas are pure unlit grey)
const UNLIT_FOG            = true;
// 0.0 = fully flat/unlit fog colour, 1.0 = fully lit by scene lights.
// Small values (0.05–0.2) give a subtle ambient glow in unrevealed areas.
const FOG_LIT_BLEND        = 0.2;
// Gold ring normal map
const GOLD_NORMAL_TILE_SCALE = .25; // tiles per world unit
const GOLD_NORMAL_STRENGTH   = 4.0;  // 0 = off, higher = stronger bump
// ─────────────────────────────────────────────────────────────────────────────
// World-space bounds the voxel volume covers. Adjust to match your scene extents.
// XZ covers the horizontal footprint; Y covers vertical (height) range.
const WORLD_MIN_X  = -50;   // ──┐
const WORLD_SIZE_X =  100;  //   ├─ horizontal XZ bounds (world units)
const WORLD_MIN_Z  = -50;   //   │
const WORLD_SIZE_Z =  100;  // ──┘
const WORLD_MIN_Y  = 0;    // ──┐ vertical Y bounds
const WORLD_SIZE_Y =  30;   // ──┘ covers -6 → +14 world units

// ─── Shared GLSL injection ────────────────────────────────────────────────────
// Uses sampler3D + texture() — requires WebGL 2 / GLSL ES 3.00 (Three.js default).
// GPU cost: 3 × texture() lookups per fragment — O(1) regardless of reveal count.
const _vertexPreamble = "varying vec3 vWorld;\n";
const _vertexInject   = `#include <begin_vertex>
vWorld = (modelMatrix * vec4(position, 1.0)).xyz;`;

// Uses Data3DTexture (sampler3D) for true trilinear interpolation — no slice boundary
// artefacts. Requires GLSL ES 3.00 (WebGL 2), which Three.js r152+ uses by default.
// The precision declaration is injected manually because Three.js doesn't add it for
// custom sampler3D uniforms — this was the root cause of the original shader error.
const _fragUniforms = /* glsl */`
precision highp sampler3D;
uniform sampler3D uRevealTex;
uniform sampler3D uRevealTexTemp;
uniform sampler3D uRevealTexGold;
uniform vec2      uWorldMinXZ;
uniform vec2      uWorldSizeXZ;
uniform float     uWorldMinY;
uniform float     uWorldSizeY;
uniform vec3      uFogColor;
uniform vec3      uGoldColor;
uniform float     uGoldEdgeWidth;
uniform float     uGoldEdgeMult;
varying vec3      vWorld;
uniform sampler2D uGoldNormalMap;
uniform float     uGoldNormalTileScale;
uniform float     uGoldNormalStrength;
` + (NOISE_MODE === 'gpu' ? /* glsl */`
uniform sampler2D uNoiseTex;
uniform float     uNoiseTileScale;
uniform float     uNoiseStrength;
uniform float     uEdgeHardness;
uniform float     uDebugNoise;
` : '');

const _fragReveal = /* glsl */`
#include <color_fragment>

// Normalised 3D UVW — clamped so out-of-bounds geometry stays hidden
vec3 _uvw = clamp(vec3(
  (vWorld.x - uWorldMinXZ.x) / uWorldSizeXZ.x,
  (vWorld.y - uWorldMinY)    / uWorldSizeY,
  (vWorld.z - uWorldMinXZ.y) / uWorldSizeXZ.y
), 0.0, 1.0);

float _settled    = texture(uRevealTex,     _uvw).r;
float _settledRaw = _settled;
${TRANSIENT_REVEALS ? `
float _temp    = texture(uRevealTexTemp, _uvw).r;
float _gold    = texture(uRevealTexGold, _uvw).r;
` : `
const float _temp = 0.0;
const float _gold = 0.0;
`}
` + (NOISE_MODE === 'gpu' ? /* glsl */`
// GPU noise — displace threshold with noise, then threshold for hard/soft edge
float _noiseSample = texture(uNoiseTex, fract(vWorld.xz * uNoiseTileScale)).r;
float _noised      = _settled + (_noiseSample - 0.5) * uNoiseStrength;
_settled = smoothstep(0.5 - uEdgeHardness, 0.5 + uEdgeHardness, _noised);
` : '') + /* glsl */`
// Persistent gold ring — uses raw pre-noise gradient so edge width is always visible
// Gold band just inside the hard reveal edge: _settled keeps the outer edge hard,
// _settledRaw fades the band inward so GOLD_EDGE_WIDTH actually controls thickness
float _edge    = _settled * smoothstep(uGoldEdgeWidth, 0.0, _settledRaw);

float _goldAmt  = clamp(_gold + _edge * uGoldEdgeMult, 0.0, 1.0);
// Gold ring punches through fog so it's visible at the hidden boundary
float _reveal   = max(_settled, max(_temp, max(_gold, _goldAmt)));
vec3  _colored  = mix(diffuseColor.rgb, uGoldColor, max(_goldAmt, _temp));

${UNLIT_FOG
  ? 'diffuseColor.rgb = _colored;'
  : 'diffuseColor.rgb = mix(uFogColor, _colored, _reveal);'
}
` + (NOISE_MODE === 'gpu' ? /* glsl */`
// Debug — show raw noise texture as surface colour
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_noiseSample), uDebugNoise);
` : '');

function _injectReveal(shader, mat, texture, tempTexture, goldTexture, noiseTexture, goldNormalTexture) {
  mat.userData.shader = shader;

  shader.uniforms.uRevealTex      = { value: texture };
  shader.uniforms.uRevealTexTemp  = { value: tempTexture };
  shader.uniforms.uRevealTexGold  = { value: goldTexture };
  shader.uniforms.uWorldMinXZ     = { value: new THREE.Vector2(WORLD_MIN_X, WORLD_MIN_Z) };
  shader.uniforms.uWorldSizeXZ    = { value: new THREE.Vector2(WORLD_SIZE_X, WORLD_SIZE_Z) };
  shader.uniforms.uWorldMinY      = { value: WORLD_MIN_Y };
  shader.uniforms.uWorldSizeY     = { value: WORLD_SIZE_Y };
  shader.uniforms.uFogColor       = { value: new THREE.Color(DEBUG_FOG ? DEBUG_FOG_COLOR : PRODUCTION_FOG_COLOR) };
  shader.uniforms.uGoldColor      = { value: new THREE.Color(0xffe263) };
  shader.uniforms.uGoldEdgeWidth  = { value: GOLD_EDGE_WIDTH };
  shader.uniforms.uGoldEdgeMult   = { value: GOLD_EDGE_MULT };

  if (NOISE_MODE === 'gpu') {
    shader.uniforms.uNoiseTex       = { value: noiseTexture };
    shader.uniforms.uNoiseTileScale = { value: GPU_NOISE_TILE_SCALE };
    shader.uniforms.uNoiseStrength  = { value: GPU_NOISE_STRENGTH };
    shader.uniforms.uEdgeHardness   = { value: GPU_EDGE_HARDNESS };
    shader.uniforms.uDebugNoise     = { value: DEBUG_SHOW_NOISE ? 1.0 : 0.0 };
  }

  shader.vertexShader = _vertexPreamble + shader.vertexShader;
  shader.vertexShader = shader.vertexShader.replace(
    "#include <begin_vertex>", _vertexInject
  );

  shader.fragmentShader = _fragUniforms + shader.fragmentShader;
  shader.fragmentShader = shader.fragmentShader.replace(
    "#include <color_fragment>", _fragReveal
  );

  // UNLIT_FOG: apply fog flat after all lighting so unrevealed areas are pure unlit grey.
  // Three.js r160 uses #include <opaque_fragment> (not output_fragment) to write gl_FragColor.
  if (UNLIT_FOG) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
       float _litLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
       vec3 _fogTarget = mix(uFogColor, vec3(_litLuma), ${FOG_LIT_BLEND.toFixed(4)});
       gl_FragColor.rgb = mix(_fogTarget, gl_FragColor.rgb, _reveal);`
    );
  }

  // Drive PBR roughness/metalness in gold areas — _goldAmt is in scope above.
  // Only MeshStandardMaterial has these chunks — guard so Lambert materials are unaffected.
  shader.uniforms.uGoldNormalMap       = { value: goldNormalTexture ?? null };
  shader.uniforms.uGoldNormalTileScale = { value: GOLD_NORMAL_TILE_SCALE };
  shader.uniforms.uGoldNormalStrength  = { value: GOLD_NORMAL_STRENGTH };

  if (shader.fragmentShader.includes("#include <normal_fragment_maps>")) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
       // Same samples as in color_fragment, which runs earlier in main()
       float _goldN    = _gold;
       float _tempN    = _temp;
       float _settledN = _settledRaw;
       float _edgeN    = _settledN * smoothstep(uGoldEdgeWidth, 0.0, _settledN);
       float _goldMask = clamp(_goldN + _edgeN * uGoldEdgeMult + _tempN, 0.0, 1.0);
       vec3 _triBlend = pow(abs(normal), vec3(4.0));
       _triBlend /= (_triBlend.x + _triBlend.y + _triBlend.z + 0.0001);
       vec2 _sXZ = texture(uGoldNormalMap, fract(vWorld.xz * uGoldNormalTileScale)).rg;
       vec2 _sXY = texture(uGoldNormalMap, fract(vWorld.xy * uGoldNormalTileScale)).rg;
       vec2 _sYZ = texture(uGoldNormalMap, fract(vWorld.yz * uGoldNormalTileScale)).rg;
       vec3 _nXZ = vec3(_sXZ.r * 2.0 - 1.0, 0.0,              _sXZ.g * 2.0 - 1.0);
       vec3 _nXY = vec3(_sXY.r * 2.0 - 1.0, _sXY.g * 2.0 - 1.0, 0.0            );
       vec3 _nYZ = vec3(0.0,              _sYZ.r * 2.0 - 1.0, _sYZ.g * 2.0 - 1.0);
       vec3 _nrmlOffset  = _nXZ * _triBlend.y + _nXY * _triBlend.z + _nYZ * _triBlend.x;
       float _revealN    = max(_settledN, _tempN);
       normal = normalize(normal + _nrmlOffset * _goldMask * _revealN * uGoldNormalStrength);`
    );
  }

  if (shader.fragmentShader.includes("#include <roughnessmap_fragment>")) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <roughnessmap_fragment>",
      `#include <roughnessmap_fragment>
       roughnessFactor = mix(roughnessFactor, 0.05, _goldAmt);`
    );
  }
  if (shader.fragmentShader.includes("#include <metalnessmap_fragment>")) {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <metalnessmap_fragment>",
      `#include <metalnessmap_fragment>
       metalnessFactor = mix(metalnessFactor, 1.0, _goldAmt);`
    );
  }
}
// ─────────────────────────────────────────────────────────────────────────────

export function makeProximityRevealMaterial(system, { color = 0x808080, normalMap = null, side = THREE.FrontSide } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, normalMap, side, roughness: 1.0, metalness: 0.0 });
  mat.onBeforeCompile = (shader) => _injectReveal(shader, mat, system.texture, system.tempTexture, system.goldTexture, system.noiseTexture, system.goldNormalTexture);
  system.registerMaterial(mat);
  return mat;
}

export function applyProximityRevealToMaterial(mat, system) {
  if (mat.userData._proximityRevealApplied) return;
  mat.userData._proximityRevealApplied = true;

  const _prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (_prev) _prev(shader, renderer);
    _injectReveal(shader, mat, system.texture, system.tempTexture, system.goldTexture, system.noiseTexture, system.goldNormalTexture);
  };

  mat.needsUpdate = true;
  system.registerMaterial(mat);
}


export class ProximityRevealSystem {
  constructor({ isLowPower = false } = {}) {
    this._sampleDist = isLowPower ? LOW_POWER_SAMPLE_DIST : SAMPLE_DIST;
    this._fadeGapMs  = isLowPower ? LOW_POWER_FADE_MS : 0;
    this._lastFadeAt = 0;
    this._materials  = [];
    this._lastCamPos = null;
    this._prevCamPos = new THREE.Vector3(); // camera position on the previous frame
    this.enabled     = true;

    // ─── Feature flags — toggle at runtime or from a settings page ───────────
    this.features = {
      cameraTrail:     true,  // permanent colour trail left by camera movement
      permanentFadeIn: true,  // permanent reveals fade in smoothly instead of popping
      edgeNoise:       true,  // organic noise on the edges of permanent reveals
      tapReveal:       TRANSIENT_REVEALS,  // click/tap on environment paints a temporary reveal
      goldRing:        TRANSIENT_REVEALS,  // gold expansion burst + persistent edge ring on permanent reveals
      mouseTrail:      TRANSIENT_REVEALS,  // mouse movement paints temporary reveals while idle
    };
    // ─────────────────────────────────────────────────────────────────────────

    this._activeFade  = [];
    this._activeTemp  = [];
    this._goldReveals = [];

    // CPU noise — image decoded on canvas, sampled on XZ plane per voxel in _paint()
    this._noiseData = null;
    this._noiseSize = 0;
    const img = new Image();
    img.src = import.meta.env.BASE_URL + 'art/textures/noise.png';
    img.onload = () => {
      const size = img.naturalWidth;
      const c    = document.createElement('canvas');
      c.width = c.height = size;
      c.getContext('2d').drawImage(img, 0, 0);
      const px = c.getContext('2d').getImageData(0, 0, size, size).data;
      this._noiseSize = size;
      this._noiseData = new Uint8Array(size * size);
      for (let i = 0; i < this._noiseData.length; i++) this._noiseData[i] = px[i * 4];
    };
    img.onerror = () => console.warn('[ProximityReveal] noiseTest.png not found — using hash fallback');

    // GPU noise — THREE.Texture sampled per-fragment in the shader (used only in 'gpu' mode)
    this.noiseTexture = new THREE.TextureLoader().load(
      import.meta.env.BASE_URL + 'art/textures/noise.png',
      undefined, undefined,
      () => console.warn('[ProximityReveal] noise.png failed to load')
    );
    this.noiseTexture.wrapS = this.noiseTexture.wrapT = THREE.RepeatWrapping;

    // Gold ring normal map — world-space XZ, perturbs normals in gold areas
    this.goldNormalTexture = new THREE.TextureLoader().load(
      import.meta.env.BASE_URL + 'art/textures/noisev2_nrml.png',
      undefined, undefined,
      () => console.warn('[ProximityReveal] noisev2_nrml.png failed to load')
    );
    this.goldNormalTexture.wrapS = this.goldNormalTexture.wrapT = THREE.RepeatWrapping;

    // Data3DTexture — true trilinear interpolation, no slice boundary artefacts.
    // precision highp sampler3D; is injected in the GLSL preamble to satisfy WebGL 2.
    const make3DTex = (data) => {
      const tex = new THREE.Data3DTexture(data, TEX_W, TEX_H, TEX_D);
      tex.format         = THREE.RedFormat;
      tex.type           = THREE.UnsignedByteType;
      tex.magFilter      = THREE.LinearFilter;
      tex.minFilter      = THREE.LinearFilter;
      tex.unpackAlignment = 1;
      tex.needsUpdate    = true;
      return tex;
    };

    // Permanent reveal — never decreases
    this._texData = new Uint8Array(TEX_W * TEX_H * TEX_D);
    this.texture  = make3DTex(this._texData);

    // Temporary (tap/click) reveal — cleared and repainted each frame
    this._tempData   = TRANSIENT_REVEALS ? new Uint8Array(TEX_W * TEX_H * TEX_D) : null;
    this.tempTexture = TRANSIENT_REVEALS ? make3DTex(this._tempData) : null;

    // Gold expansion — cleared and repainted each frame while active
    this._goldData   = TRANSIENT_REVEALS ? new Uint8Array(TEX_W * TEX_H * TEX_D) : null;
    this.goldTexture = TRANSIENT_REVEALS ? make3DTex(this._goldData) : null;
  }

  registerMaterial(mat) {
    this._materials.push(mat);
  }

  // ─── Core 3D voxel painter ─────────────────────────────────────────────────
  // Paints a smooth ellipsoidal sphere into any voxel Uint8Array.
  // max-value semantics — pixels only increase, so partial alpha accumulates correctly.
  // Noise samples on the XZ plane so edge variation is consistent regardless of height.
  _paint(data, worldX, worldY, worldZ, alpha = 1.0, noisy = false, radius = REVEAL_RADIUS) {
    const cx = Math.round((worldX - WORLD_MIN_X) / WORLD_SIZE_X * TEX_W);
    const cy = Math.round((worldY - WORLD_MIN_Y) / WORLD_SIZE_Y * TEX_H);
    const cz = Math.round((worldZ - WORLD_MIN_Z) / WORLD_SIZE_Z * TEX_D);

    const rx = (radius / WORLD_SIZE_X) * TEX_W;
    const ry = (radius / WORLD_SIZE_Y) * TEX_H;
    const rz = (radius / WORLD_SIZE_Z) * TEX_D;
    const ri = Math.ceil(Math.max(rx, ry, rz));

    for (let dz = -ri; dz <= ri; dz++) {
      const nz = cz + dz;
      if (nz < 0 || nz >= TEX_D) continue;
      for (let dy = -ri; dy <= ri; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= TEX_H) continue;
        for (let dx = -ri; dx <= ri; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= TEX_W) continue;

          // Normalised squared distance (ellipsoid — each axis scaled independently)
          const nd = (dx/rx)*(dx/rx) + (dy/ry)*(dy/ry) + (dz/rz)*(dz/rz);
          if (nd > 1.0) continue;

          const t = 1.0 - nd;
          let val = t * t * (3.0 - 2.0 * t) * alpha;

          // Edge noise on XZ plane — baked once on paint, zero GPU cost
          if (noisy && nd > NOISE_EDGE_START) {
            let sample;
            if (this._noiseData) {
              const tnx = ((nx * NOISE_TILE_SCALE % this._noiseSize) + this._noiseSize) % this._noiseSize;
              const tnz = ((nz * NOISE_TILE_SCALE % this._noiseSize) + this._noiseSize) % this._noiseSize;
              sample = this._noiseData[tnz * this._noiseSize + tnx] / 255;
            } else {
              sample = ((nx * 1664525 + nz * 1013904223) >>> 0) / 0xFFFFFFFF;
            }
            val *= NOISE_STRENGTH_MIN + sample * (NOISE_STRENGTH_MAX - NOISE_STRENGTH_MIN);
          }

          const byte = Math.round(val * 255);
          const idx  = nx + ny * TEX_W + nz * TEX_W * TEX_H;
          if (byte > data[idx]) data[idx] = byte;
        }
      }
    }
  }

  // ─── Permanent reveal ────────────────────────────────────────────────────
  addPermanentReveal(worldPos) {
    const { x, y, z } = worldPos;

    if (TRANSIENT_REVEALS && this.features.goldRing) {
      this._goldReveals.push({ x, y, z, t0: performance.now() });
    }

    if (this.features.permanentFadeIn) {
      const already = this._activeFade.some(
        f => Math.abs(f.x - x) < 0.5 && Math.abs(f.z - z) < 0.5
      );
      if (!already) this._activeFade.push({ x, y, z, t0: performance.now() });
    } else {
      this._paint(this._texData, x, y, z, 1.0, this.features.edgeNoise && NOISE_MODE === 'cpu');
      this.texture.needsUpdate = true;
    }
  }

  // ─── Area reveal (location completion) ───────────────────────────────────
  // One-shot fill of a large zone — called once when all artworks in a location are seen.
  addAreaReveal(worldX, worldY, worldZ, radius) {
    this._paint(this._texData, worldX, worldY, worldZ, 1.0, false, radius);
    this.texture.needsUpdate = true;
  }

  // ─── Temporary reveal (tap/click) ─────────────────────────────────────────
  addTemporaryReveal(worldPos, duration = TEMP_REVEAL_DUR) {
    if (!TRANSIENT_REVEALS || !this.features.tapReveal) return;
    this._activeTemp.push({
      x: worldPos.x, y: worldPos.y, z: worldPos.z,
      t0: performance.now(),
      dur: duration * 1000,
      fadeIn: TEMP_FADE_IN_MS
    });
  }

  // ─── Camera trail ─────────────────────────────────────────────────────────
  _paintCameraTrail(x, y, z) {
    this._paint(this._texData, x, y, z, 1.0, this.features.edgeNoise && NOISE_MODE === 'cpu');
    this.texture.needsUpdate = true;
  }

  // ─── Update (called every frame from World.update) ────────────────────────
  update(cameraPos) {
    if (!this.enabled || !cameraPos) return;

    if (this.features.cameraTrail) {
      if (!this._lastCamPos) {
        this._lastCamPos = cameraPos.clone();
        this._paintCameraTrail(cameraPos.x, cameraPos.y, cameraPos.z);
      } else if (this._lastCamPos.distanceTo(cameraPos) >= this._sampleDist) {
        this._lastCamPos.copy(cameraPos);
        this._paintCameraTrail(cameraPos.x, cameraPos.y, cameraPos.z);
      } else if (
        this._prevCamPos.distanceToSquared(cameraPos) < 1e-8 &&
        this._lastCamPos.distanceTo(cameraPos) >= SAMPLE_DIST
      ) {
        // Came to rest between coarse samples — finish the trail where the camera stopped
        this._lastCamPos.copy(cameraPos);
        this._paintCameraTrail(cameraPos.x, cameraPos.y, cameraPos.z);
      }
      this._prevCamPos.copy(cameraPos);
    }

    const now = performance.now();

    // Fade-in permanent reveals — only repaint when the quantised byte value changes
    if (this.features.permanentFadeIn && this._activeFade.length > 0 && now - this._lastFadeAt >= this._fadeGapMs) {
      this._lastFadeAt = now;
      let dirty = false;
      for (let i = this._activeFade.length - 1; i >= 0; i--) {
        const f     = this._activeFade[i];
        const alpha = Math.min((now - f.t0) / FADE_IN_DUR_MS, 1.0);
        const byte  = Math.round(alpha * 255);
        if (byte !== (f._lastByte ?? -1)) {
          f._lastByte = byte;
          this._paint(this._texData, f.x, f.y, f.z, alpha, this.features.edgeNoise && NOISE_MODE === 'cpu');
          dirty = true;
        }
        if (alpha >= 1.0) this._activeFade.splice(i, 1);
      }
      if (dirty) this.texture.needsUpdate = true;
    }

    // Gold expansion — fades out, leaving in-shader edge ring behind
    if (TRANSIENT_REVEALS && this.features.goldRing && this._goldReveals.length > 0) {
      this._goldData.fill(0);
      for (let i = this._goldReveals.length - 1; i >= 0; i--) {
        const g     = this._goldReveals[i];
        const alpha = Math.max(1.0 - (now - g.t0) / GOLD_DUR_MS, 0.0);
        if (alpha <= 0.0) { this._goldReveals.splice(i, 1); continue; }
        this._paint(this._goldData, g.x, g.y, g.z, alpha, false);
      }
      this.goldTexture.needsUpdate = true;
    }

    // Fade-in then fade-out temporary reveals
    if (TRANSIENT_REVEALS && this.features.tapReveal && this._activeTemp.length > 0) {
      this._tempData.fill(0);
      for (let i = this._activeTemp.length - 1; i >= 0; i--) {
        const t       = this._activeTemp[i];
        const elapsed = now - t.t0;
        const fadeIn  = Math.min(elapsed / t.fadeIn, 1.0);
        const fadeOut = Math.max(1.0 - elapsed / t.dur, 0.0);
        if (fadeOut <= 0.0) { this._activeTemp.splice(i, 1); continue; }
        this._paint(this._tempData, t.x, t.y, t.z, fadeIn * fadeOut, false, TEMP_REVEAL_RADIUS);
      }
      this.tempTexture.needsUpdate = true;
    }
  }
}
