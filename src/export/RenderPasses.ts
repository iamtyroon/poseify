// Render passes for reference-image export.
//
// Each pass re-renders the posed scene with an override material, so all five
// exports share one camera and one pose and are guaranteed to line up with
// each other and with the Regular pass.

import * as THREE from "three";

export type RenderPass =
  | "regular"
  | "openpose"
  | "openpose-hands"
  | "depth"
  | "canny"
  | "normals";

export const RENDER_PASSES: readonly RenderPass[] = [
  "regular",
  "openpose",
  "openpose-hands",
  "depth",
  "canny",
  "normals",
];

export const PASS_LABELS: Readonly<Record<RenderPass, string>> = {
  regular: "Regular",
  openpose: "OpenPose",
  "openpose-hands": "OpenPose (hands)",
  depth: "Depth",
  canny: "Canny",
  normals: "Normals",
};

export interface ExportOptions {
  width: number;
  height: number;
  transparent: boolean;
  hideHelpers: boolean;
  /**
   * Draw the 32 finger keypoints on the OpenPose pass.
   *
   * Optional and defaulting off so every existing caller keeps the body-only
   * output that ControlNet conditioning expects. The pass name carries the
   * distinction instead ("openpose" vs "openpose-hands") because the two
   * differ in payload and in pixels, and a filename should say which.
   */
  includeHands?: boolean;
}

export const DEFAULT_EXPORT: ExportOptions = {
  width: 2048,
  height: 2048,
  transparent: false,
  hideHelpers: true,
};

export interface PassContext {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
}

/** Hide the given objects, returning a function that restores them. */
export function hideAll(
  objects: THREE.Object3D[],
  hidden: boolean,
): () => void {
  const previous = objects.map((o) => o.visible);
  for (const o of objects) o.visible = !hidden;
  return () => {
    objects.forEach((o, i) => {
      o.visible = previous[i];
    });
  };
}

/** View-space normals mapped from [-1,1] to RGB, following the posed skin. */
export function createNormalMaterial(): THREE.MeshNormalMaterial {
  return new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
}

/** Nearest and farthest distance from the camera of anything visible. */
export function depthRange(scene: THREE.Object3D, camera: THREE.Camera): [number, number] {
  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let near = Infinity;
  let far = 0;
  scene.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const { count } = o.geometry.getAttribute("position");
    for (let i = 0; i < count; i += 1) {
      // Follows the posed skin, not the rest pose.
      const depth = -o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse).z;
      if (depth <= 0) continue;
      near = Math.min(near, depth);
      far = Math.max(far, depth);
    }
  });
  return near < far ? [near, far] : [0, 1];
}

/**
 * Depth the way ControlNet expects it: nearest white, farthest dark, spread
 * over what is in the scene. The farthest point stays above black so it still
 * stands out from an empty background.
 */
export function createDepthMaterial([near, far]: readonly [number, number]): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uNear: { value: near }, uFar: { value: far } },
    vertexShader: [
      "#include <common>",
      "#include <skinning_pars_vertex>",
      "varying float vDepth;",
      "void main() {",
      "  #include <skinbase_vertex>",
      "  #include <begin_vertex>",
      "  #include <skinning_vertex>",
      "  #include <project_vertex>",
      "  vDepth = -mvPosition.z;",
      "}",
    ].join("\n"),
    fragmentShader: [
      "uniform float uNear;",
      "uniform float uFar;",
      "varying float vDepth;",
      "void main() {",
      "  float d = mix( 1.0, 0.15, clamp( ( vDepth - uNear ) / ( uFar - uNear ), 0.0, 1.0 ) );",
      "  gl_FragColor = vec4( vec3( d ), 1.0 );",
      "}",
    ].join("\n"),
    side: THREE.DoubleSide,
  });
}

const SOBEL_FRAGMENT = [
  "uniform sampler2D tDiffuse;",
  "uniform vec2 uTexel;",
  "uniform float uThreshold;",
  "varying vec2 vUv;",
  "float luma( vec2 uv ) {",
  "  vec3 c = texture2D( tDiffuse, uv ).rgb;",
  "  return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );",
  "}",
  "void main() {",
  "  float tl = luma( vUv + uTexel * vec2( -1.0,  1.0 ) );",
  "  float t  = luma( vUv + uTexel * vec2(  0.0,  1.0 ) );",
  "  float tr = luma( vUv + uTexel * vec2(  1.0,  1.0 ) );",
  "  float l  = luma( vUv + uTexel * vec2( -1.0,  0.0 ) );",
  "  float r  = luma( vUv + uTexel * vec2(  1.0,  0.0 ) );",
  "  float bl = luma( vUv + uTexel * vec2( -1.0, -1.0 ) );",
  "  float b  = luma( vUv + uTexel * vec2(  0.0, -1.0 ) );",
  "  float br = luma( vUv + uTexel * vec2(  1.0, -1.0 ) );",
  "  float gx = -tl + tr - 2.0 * l + 2.0 * r - bl + br;",
  "  float gy = -tl - 2.0 * t - tr + bl + 2.0 * b + br;",
  "  float mag = length( vec2( gx, gy ) );",
  "  gl_FragColor = vec4( vec3( step( uThreshold, mag ) ), 1.0 );",
  "}",
].join("\n");

const QUAD_VERTEX = [
  "varying vec2 vUv;",
  "void main() {",
  "  vUv = uv;",
  "  gl_Position = vec4( position.xy, 0.0, 1.0 );",
  "}",
].join("\n");

/**
 * Sobel edge detection over a luminance render of the scene.
 *
 * three has no built-in sobel pass, so the scene is rendered with a flat
 * material into a render target and then convolved with a 3x3 kernel.
 */
export class CannyPass {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(
    -1,
    1,
    1,
    -1,
    0,
    1,
  );
  private readonly quadGeometry = new THREE.PlaneGeometry(2, 2);
  private readonly material: THREE.ShaderMaterial;
  private readonly edgeMaterial: THREE.MeshNormalMaterial;

  constructor(width: number, height: number) {
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.UnsignedByteType,
      depthBuffer: true,
    });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.target.texture },
        uTexel: { value: new THREE.Vector2(1 / width, 1 / height) },
        uThreshold: { value: 0.45 },
      },
      vertexShader: QUAD_VERTEX,
      fragmentShader: SOBEL_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    });
    // Normals, not flat white: edges inside a body and between figures show too.
    this.edgeMaterial = new THREE.MeshNormalMaterial();
    this.quadScene.add(new THREE.Mesh(this.quadGeometry, this.material));
  }

  /** Render `scene` through a luminance pass, then convolve it into edges. */
  render(ctx: PassContext, helpers: THREE.Object3D[]): void {
    const restore = hideAll(helpers, true);
    const previousBackground = ctx.scene.background;
    ctx.scene.background = new THREE.Color(0x000000);
    ctx.scene.overrideMaterial = this.edgeMaterial;
    ctx.renderer.setRenderTarget(this.target);
    ctx.renderer.clear();
    ctx.renderer.render(ctx.scene, ctx.camera);
    ctx.scene.overrideMaterial = null;
    ctx.scene.background = previousBackground;
    restore();
    ctx.renderer.setRenderTarget(null);
    ctx.renderer.render(this.quadScene, this.quadCamera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.edgeMaterial.dispose();
    this.quadGeometry.dispose();
  }
}
