import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { artModelUrl } from "./artImage.js";

const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();

// Decoder is self-hosted (public/draco, copied from three's own examples/jsm/libs/draco/gltf)
// so the building never depends on a third-party host being reachable.
dracoLoader.setDecoderPath(import.meta.env.BASE_URL + "draco/");
gltfLoader.setDRACOLoader(dracoLoader);

// The timeout measures a *stall* (no bytes arriving), not total time — a slow phone
// connection that is still downloading must never be restarted.
// Generous because browsers queue requests: on slow links a file may legitimately wait
// a while for its first byte, and Draco decoding also happens after the last byte.
const STALL_TIMEOUT_MS = 60_000;
const MAX_RETRIES       = 2;      // 3 total attempts

/**
 * Load a GLTF/GLB model with automatic timeout and retry on stalled connections.
 * @param {string} url - The URL or path to the GLTF/GLB file
 * @param {Function} onProgress - Optional progress callback (event) => {}
 * @returns {Promise<Object>} The loaded GLTF object { scene, scenes, animations, asset, parser, etc. }
 */
export async function loadGLTF(url, onProgress = null) {
  const src = artModelUrl(url);
  if (src === url) return loadWithRetry(url, onProgress);
  try {
    return await loadWithRetry(src, onProgress, 0);
  } catch (err) {
    console.warn(`[GLTFLoader] optimised copy failed, using original: ${url}`, err.message);
    return loadWithRetry(url, onProgress);
  }
}

function loadWithRetry(url, onProgress, maxRetries = MAX_RETRIES) {
  const attempt = () => new Promise((resolve, reject) => {
    let timer;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => reject(new Error(`[GLTFLoader] stalled: ${url}`)), STALL_TIMEOUT_MS);
    };
    arm();
    gltfLoader.load(
      url,
      (gltf) => { clearTimeout(timer); resolve(gltf); },
      (e) => { arm(); onProgress?.(e); },
      (err)  => { clearTimeout(timer); reject(err);  }
    );
  });

  let retriesLeft = maxRetries;
  const run = async () => {
    try {
      return await attempt();
    } catch (err) {
      if (retriesLeft-- > 0) {
        console.warn(`[GLTFLoader] retrying (${maxRetries - retriesLeft}/${maxRetries}): ${url}`, err.message);
        await new Promise(r => setTimeout(r, 2000));
        return run();
      }
      throw err;
    }
  };
  return run();
}

/**
 * Load a GLTF/GLB model and get just the scene
 * @param {string} url - The URL or path to the GLTF/GLB file
 * @param {Function} onProgress - Optional progress callback (event) => {}
 * @returns {Promise<THREE.Group>} The scene object ready to add to your Three.js scene
 */
export async function loadGLTFScene(url, onProgress = null) {
  const gltf = await loadGLTF(url, onProgress);
  return gltf.scene;
}

/**
 * Load a GLTF/GLB model and get animations
 * @param {string} url - The URL or path to the GLTF/GLB file
 * @param {Function} onProgress - Optional progress callback (event) => {}
 * @returns {Promise<Object>} Object with { scene, animations }
 */
export async function loadGLTFWithAnimations(url, onProgress = null) {
  const gltf = await loadGLTF(url, onProgress);
  return {
    scene: gltf.scene,
    animations: gltf.animations
  };
}

export default loadGLTF;
