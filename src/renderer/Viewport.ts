import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { SceneEnvironment } from "../scene/SceneEnvironment";
import { DepthPreview } from "./DepthPreview";
import { CameraRig, DEFAULT_CAMERA_POSE } from "./CameraRig";

/** How long after the last input to keep drawing every frame: covers damping and camera moves. */
const AWAKE_MS = 1000;
/** Gap between draws at rest. Not zero, so a model that finishes loading still shows up. */
const REST_FRAME_MS = 200;
const INPUT_EVENTS = ["pointermove", "pointerdown", "pointerup", "wheel", "keydown", "input"] as const;

// Owns the WebGL renderer, scene, camera and orbit controls.
// Kept framework-free so later milestone systems attach without a Vue dependency.
export class Viewport {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly controls: OrbitControls;
  readonly environment: SceneEnvironment;

  private readonly container: HTMLElement;
  private readonly resizeObserver: ResizeObserver;
  private frameHandle = 0;
  private awakeUntil = 0;
  private readonly listeners = new AbortController();
  private readonly depthPreview: DepthPreview;
  readonly cameraRig: CameraRig;

  constructor(container: HTMLElement) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x161617);

    this.camera = new THREE.PerspectiveCamera(
      DEFAULT_CAMERA_POSE.fov,
      this.aspect(),
      0.05,
      500,
    );
    // Set through CameraRig's shared default so Reset cannot drift from the
    // opening view.
    this.camera.position.fromArray(DEFAULT_CAMERA_POSE.position);


    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.fromArray(DEFAULT_CAMERA_POSE.target);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.update();

    this.environment = new SceneEnvironment(this.camera);
    this.environment.attach(this.scene);
    this.depthPreview = new DepthPreview(this.scene, this.camera);
    this.cameraRig = new CameraRig(
      this.camera,
      this.controls,
      this.renderer.domElement,
    );
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.resize();
  }

  private aspect(): number {
    const { clientWidth, clientHeight } = this.container;
    return clientHeight === 0 ? 1 : clientWidth / clientHeight;
  }

  resize(): void {
    const { clientWidth, clientHeight } = this.container;
    if (clientWidth === 0 || clientHeight === 0) return;
    const aspect = clientWidth / clientHeight;
    // A view taller than wide crops the sides (closing the phone's library
    // sheet does this), so step back or in to keep the same width in view.
    const step = Math.min(1, this.camera.aspect) / Math.min(1, aspect);
    const { target } = this.controls;
    this.camera.position.sub(target).multiplyScalar(step).add(target);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(clientWidth, clientHeight, false);
    // Resizing clears the canvas; redraw now so opening a panel does not flash.
    this.renderer.render(this.scene, this.camera);
  }

  start(): void {
    const wake = (): void => { this.awakeUntil = performance.now() + AWAKE_MS; };
    for (const type of INPUT_EVENTS) {
      window.addEventListener(type, wake, { capture: true, passive: true, signal: this.listeners.signal });
    }
    wake();
    let previous = performance.now();
    const loop = (): void => {
      this.frameHandle = requestAnimationFrame(loop);
      const now = performance.now();
      if (now > this.awakeUntil && now - previous < REST_FRAME_MS) return;
      // Clamped so a backgrounded tab does not jump the animation forward by
      // however long it was hidden.
      const delta = Math.min((now - previous) / 1000, 0.1);
      previous = now;
      if (this.onFrame?.(delta)) wake();
      this.cameraRig.step();
      this.renderer.render(this.scene, this.camera);
    };
    loop();
  }

  /** Called every rendered frame with the elapsed seconds. True while something is animating. */
  onFrame: ((deltaSeconds: number) => boolean) | null = null;

  /** True while the viewport is showing the depth override. */
  get previewingDepth(): boolean {
    return this.depthPreview.active;
  }

  /**
   * Turn the live depth preview on or off.
   *
   * Uses the same shader the depth export pass uses, so what the artist
   * previews is exactly what gets exported. Returns the new state.
   */
  setDepthPreview(on: boolean): boolean {
    return this.depthPreview.set(on);
  }

  stop(): void {
    cancelAnimationFrame(this.frameHandle);
  }

  dispose(): void {
    this.stop();
    this.listeners.abort();
    // A preview left on at teardown would leak its material.
    this.depthPreview.dispose();
    this.resizeObserver.disconnect();
    this.environment.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

