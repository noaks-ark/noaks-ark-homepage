import {
  AmbientLight,
  Box3,
  BoxGeometry,
  ColorManagement,
  Group,
  LinearSRGBColorSpace,
  MathUtils,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PointLight,
  Scene,
  SpotLight,
  Vector3,
  WebGLRenderer,
} from "three";
import { FontLoader, type Font } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { crtConfig } from "../crt/config";
import { ROWS, runsOf, widthOf } from "./bannerGlyphs";

/**
 * The 3D hero text: extruded, faceted letters lit by four coloured lights.
 * Ported from the "MURIDAE" hero of the old portfolio.
 *
 * A narrow screen gets the block letters of Banner.tsx instead, extruded into
 * boxes under the same lights.
 *
 * This is the only module that imports three, so Banner3d loads it lazily.
 */

export interface HeroScene {
  /** One mesh per line, stacked and centred. */
  setLines(lines: string[]): void;
  /**
   * The block letters of Banner.tsx on one row. The canvas must have the
   * shape of blockRegion(text); the front faces then land where the flat
   * banner puts its blocks.
   */
  setBlocks(text: string): void;
  /** Where the text should tilt to, in radians. It eases there. */
  setTarget(yaw: number, pitch: number): void;
  /** Call when the canvas changes size. */
  resize(): void;
  destroy(): void;
}

/** Largest tilt in degrees: left/right, up, down. */
export const TILT = { yaw: 5, up: 5, down: 5 };

/**
 * The old portfolio put `filter: saturate(1000%)` on its canvas. The CRT
 * painter ignores CSS filters, so the material does the same job itself.
 */
const SATURATE = 7.3;
/** Values the dev panel (heroDebug.ts) can change while the page runs. */
const tuning = { saturate: { value: SATURATE }, ease: 0 };
/** Share of the canvas the text may fill: width, height. The rest is room to tilt. */
const FILL = { width: 0.8, height: 0.8 };
const LINE_GAP = 0.14;
const TEXT_FOV = 35;

/** One cell of a block letter, in scene units. A block is 1 cell wide and 2 tall. */
const CELL = 0.055;
const BLOCK_DEPTH = CELL;
/**
 * How far the back of a block sits right of and below its front, in cells.
 * These are the offsets of .banner-shadow, so the sides of the blocks fill
 * the place of the flat banner's shadow.
 */
const BLOCK_SIDE = { x: 0.5, y: 0.6 };
/**
 * A long lens for the blocks. A wide one would bend the sides of the outer
 * letters towards the middle by more than BLOCK_SIDE.
 */
const BLOCK_FOV = 3;

/** The area the block letters cover, in cells: the letters plus their sides. */
export const blockRegion = (text: string) => ({
  width: widthOf(text) + BLOCK_SIDE.x,
  height: ROWS * 2 + BLOCK_SIDE.y,
});
/** How far the tilt moves towards its target each frame (0-1). */
const EASE = 0.2;
tuning.ease = EASE;

const loadFont = (url: string) =>
  new Promise<Font>((resolve, reject) => new FontLoader().load(url, resolve, undefined, reject));

/** Resolves to null when WebGL or the font is unavailable. */
export async function createHeroScene(
  canvas: HTMLCanvasElement,
  fontUrl: string,
  content: { text: string; blocks: boolean },
): Promise<HeroScene | null> {
  let renderer: WebGLRenderer;
  let font: Font;
  try {
    font = await loadFont(fontUrl);
    // The lights use the theme colours as they are, like the old portfolio.
    ColorManagement.enabled = false;
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      // The CRT painter reads this canvas with drawImage after the frame has
      // been shown; without this a WebGL canvas reads back blank.
      preserveDrawingBuffer: true,
    });
  } catch {
    return null;
  }
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  // The old portfolio used 75 degrees on a full-window canvas. This canvas is
  // a short strip, so a narrower lens keeps the camera as far away (about 3).
  const camera = new PerspectiveCamera(TEXT_FOV, 1, 0.1, 100);

  // These values were tuned by eye with the dev panel (heroDebug.ts). They
  // are fixed colours.
  // Green fills the sides and shadows.
  const ambient = new AmbientLight(0x00ff64, 0.59);
  // The point light is black, so it adds no light. The dev panel can give it
  // a colour again.
  const point = new PointLight(0x000000, 4, 0, 0);
  point.position.set(0, 0.7, 100);
  // Two white spot lights, one on each side, light the front faces.
  // Distance 0 means no cutoff, so a spot light keeps its strength at any z.
  const spot = new SpotLight(0xffffff, 5, 0, Math.PI * 0.5, 1, 0);
  spot.position.set(9, 0, 20);
  const spot2 = new SpotLight(0xffffff, 5, 0, Math.PI * 0.5, 1, 0);
  spot2.position.set(-8, 0, 20);
  scene.add(ambient, point, spot, spot2);

  const material = new MeshStandardMaterial({ color: 0x3d3427, roughness: 0.6, metalness: 0.6 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSaturate = tuning.saturate;
    shader.fragmentShader =
      "uniform float uSaturate;\n" +
      shader.fragmentShader.replace(
        "#include <colorspace_fragment>",
        `#include <colorspace_fragment>
      float heroLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor.rgb = clamp(mix(vec3(heroLuma), gl_FragColor.rgb, uSaturate), 0.0, 1.0);`,
      );
  };

  const text = new Group();
  scene.add(text);
  const size = new Vector3();

  /** True while the block letters are showing. They fill the whole canvas. */
  let blocks = false;

  const clearText = () => {
    text.traverse((child) => {
      if (child instanceof Mesh) child.geometry.dispose();
    });
    text.clear();
  };

  const fitCamera = () => {
    const fill = blocks ? { width: 1, height: 1 } : FILL;
    camera.fov = blocks ? BLOCK_FOV : TEXT_FOV;
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const forWidth = size.x / fill.width / (2 * tan * camera.aspect);
    const forHeight = size.y / fill.height / (2 * tan);
    // The fronts of the blocks are at z = 0. The font text is centred there.
    camera.position.z = Math.max(forWidth, forHeight) + (blocks ? 0 : size.z / 2);
    camera.updateProjectionMatrix();
  };

  let frames = 0;
  let raf = 0;
  const pose = { yaw: 0, pitch: 0 };
  const target = { yaw: 0, pitch: 0 };

  const render = () => {
    raf = 0;
    pose.yaw += (target.yaw - pose.yaw) * tuning.ease;
    pose.pitch += (target.pitch - pose.pitch) * tuning.ease;
    const settled =
      Math.abs(target.yaw - pose.yaw) < 1e-4 && Math.abs(target.pitch - pose.pitch) < 1e-4;
    if (settled) {
      pose.yaw = target.yaw;
      pose.pitch = target.pitch;
    }
    text.rotation.set(pose.pitch, pose.yaw, 0);
    renderer.render(scene, camera);
    // Nothing in the DOM changes when WebGL draws. Changing an attribute tells
    // the CRT to copy the new picture.
    canvas.dataset.frame = String(++frames);
    if (!settled) request();
  };
  /** Draws on the next frame. The loop stops once the tilt has settled. */
  const request = () => {
    if (raf === 0) raf = requestAnimationFrame(render);
  };

  let debug: { destroy(): void } | null = null;
  let destroyed = false;

  const api: HeroScene = {
    setLines(next) {
      clearText();
      blocks = false;
      let top = 0;
      for (const line of next) {
        const geometry = new TextGeometry(line, {
          font,
          size: 0.5,
          depth: 0.2,
          curveSegments: 1, // faceted on purpose
          bevelEnabled: true,
          bevelThickness: 0.05,
          bevelSize: 0.03,
          bevelOffset: 0,
          bevelSegments: 1,
        });
        geometry.center();
        geometry.computeBoundingBox();
        const height = geometry.boundingBox!.max.y - geometry.boundingBox!.min.y;
        const mesh = new Mesh(geometry, material);
        mesh.position.y = top - height / 2;
        top -= height + LINE_GAP;
        text.add(mesh);
      }
      // Centre the stack on the origin, so it tilts about its middle.
      const total = -top - LINE_GAP;
      for (const mesh of text.children) mesh.position.y += total / 2;
      text.rotation.set(0, 0, 0);
      new Box3().setFromObject(text).getSize(size);
      fitCamera();
      request();
    },

    setBlocks(next) {
      clearText();
      blocks = true;
      const region = blockRegion(next);
      // Fronts at z = 0, backs pushed right and down.
      const sheared = new Group();
      sheared.matrixAutoUpdate = false;
      sheared.matrix = new Matrix4().makeShear(
        0,
        0,
        0,
        0,
        (-BLOCK_SIDE.x * CELL) / BLOCK_DEPTH,
        (BLOCK_SIDE.y * CELL) / BLOCK_DEPTH,
      );
      for (let row = 0; row < ROWS; row++) {
        for (const run of runsOf(next, row)) {
          const geometry = new BoxGeometry(run.length * CELL, 2 * CELL, BLOCK_DEPTH);
          geometry.translate(0, 0, -BLOCK_DEPTH / 2);
          const mesh = new Mesh(geometry, material);
          // Cells count from the top left of the region; the origin is its middle.
          mesh.position.x = (run.start + run.length / 2 - region.width / 2) * CELL;
          mesh.position.y = (region.height / 2 - (row * 2 + 1)) * CELL;
          sheared.add(mesh);
        }
      }
      text.add(sheared);
      // The blocks fill the canvas, so they never tilt.
      pose.yaw = pose.pitch = target.yaw = target.pitch = 0;
      text.rotation.set(0, 0, 0);
      size.set(region.width * CELL, region.height * CELL, BLOCK_DEPTH);
      fitCamera();
      request();
    },

    setTarget(yaw, pitch) {
      target.yaw = yaw;
      target.pitch = pitch;
      request();
    },

    resize() {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, crtConfig.maxDpr));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      fitCamera();
      request();
    },

    destroy() {
      destroyed = true;
      debug?.destroy();
      cancelAnimationFrame(raf);
      clearText();
      material.dispose();
      renderer.dispose();
    },
  };

  if (content.blocks) api.setBlocks(content.text);
  else api.setLines([content.text]);
  api.resize();

  // Dev only: a panel for trying light and colour values. The production
  // build drops this branch, and lil-gui with it. The host check also hides
  // the panel when the dev server is opened from another device.
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
  if (import.meta.env.DEV && local) {
    void import("./heroDebug").then(({ attachHeroDebug }) => {
      if (destroyed) return;
      debug = attachHeroDebug({
        ambient,
        point,
        spots: [spot, spot2],
        material, 
        tuning,
        tilt: TILT,
        request,
      });
    });
  }
  return api;
}
