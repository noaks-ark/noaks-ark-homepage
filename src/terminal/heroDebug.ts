import GUI from "lil-gui";
import type { AmbientLight, Light, MeshStandardMaterial, PointLight, SpotLight } from "three";

/**
 * Dev-only panel for the hero text: every light, the material, the colour
 * boost and the tilt. "Copy values" puts the current values on the clipboard
 * as JSON, ready to paste back into the code as the new defaults.
 *
 * heroScene.ts loads this only when import.meta.env.DEV is true.
 */
export interface HeroDebugParts {
  ambient: AmbientLight;
  point: PointLight;
  spots: [SpotLight, SpotLight];
  material: MeshStandardMaterial;
  tuning: { saturate: { value: number }; ease: number };
  tilt: { yaw: number; up: number; down: number };
  /** Draws one frame. */
  request(): void;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
/** The largest z a light slider reaches. */
const MAX_Z = 100;
const SPOT_KEYS = ["spot", "spot2"] as const;

export function attachHeroDebug(parts: HeroDebugParts) {
  const { ambient, point, spots, material, tuning, tilt, request } = parts;
  const gui = new GUI({ title: "Hero text", width: 300 });
  gui.onChange(request);
  // Starts collapsed: click the title to open it.
  gui.close();

  // lil-gui edits a "#rrggbb" string; the light keeps its own Color.
  const colours = { ambient: "", point: "", spot: "", spot2: "", material: "" };
  const readColours = () => {
    colours.ambient = `#${ambient.color.getHexString()}`;
    colours.point = `#${point.color.getHexString()}`;
    spots.forEach((spot, i) => {
      colours[SPOT_KEYS[i]] = `#${spot.color.getHexString()}`;
    });
    colours.material = `#${material.color.getHexString()}`;
  };
  readColours();
  const colour = (folder: GUI, key: keyof typeof colours, target: Light | MeshStandardMaterial) =>
    folder
      .addColor(colours, key)
      .name("colour")
      .onChange((value: string) => target.color.set(value));

  const ambientFolder = gui.addFolder("Ambient light (sides, shadows)");
  colour(ambientFolder, "ambient", ambient);
  ambientFolder.add(ambient, "intensity", 0, 4, 0.01);

  const pointFolder = gui.addFolder("Point light (front, far)");
  colour(pointFolder, "point", point);
  pointFolder.add(point, "intensity", 0, 4, 0.01);
  pointFolder.add(point.position, "x", -10, 10, 0.1);
  pointFolder.add(point.position, "y", -10, 10, 0.1);
  pointFolder.add(point.position, "z", -10, MAX_Z, 0.1);

  spots.forEach((spot, i) => {
    const spotFolder = gui.addFolder(`Spot light ${i + 1}`);
    colour(spotFolder, SPOT_KEYS[i], spot);
    spotFolder.add(spot, "intensity", 0, 6, 0.01);
    spotFolder.add(spot.position, "x", -10, 10, 0.1);
    spotFolder.add(spot.position, "y", -10, 10, 0.1);
    spotFolder.add(spot.position, "z", 0.5, MAX_Z, 0.1);
    spotFolder.add(spot, "angle", 0.05, Math.PI / 2, 0.01);
    spotFolder.add(spot, "penumbra", 0, 1, 0.01);
    spotFolder.add(spot, "decay", 0, 2, 0.01);
  });

  const materialFolder = gui.addFolder("Material");
  colour(materialFolder, "material", material);
  materialFolder.add(material, "roughness", 0, 1, 0.01);
  materialFolder.add(material, "metalness", 0, 1, 0.01);
  materialFolder.add(tuning.saturate, "value", 0, 12, 0.1).name("saturate");

  const motionFolder = gui.addFolder("Tilt");
  motionFolder.add(tilt, "yaw", 0, 20, 0.5).name("left/right (deg)");
  motionFolder.add(tilt, "up", 0, 20, 0.5).name("up (deg)");
  motionFolder.add(tilt, "down", 0, 20, 0.5).name("down (deg)");
  motionFolder.add(tuning, "ease", 0.01, 1, 0.01).name("ease per frame");

  const values = () => {
    readColours();
    const position = (light: PointLight | SpotLight) => light.position.toArray().map(round);
    const spotValues = (i: 0 | 1) => ({
      colour: colours[SPOT_KEYS[i]],
      intensity: round(spots[i].intensity),
      position: position(spots[i]),
      angle: round(spots[i].angle),
      penumbra: round(spots[i].penumbra),
      decay: round(spots[i].decay),
    });
    return {
      ambient: { colour: colours.ambient, intensity: round(ambient.intensity) },
      point: { colour: colours.point, intensity: round(point.intensity), position: position(point) },
      spot: spotValues(0),
      spot2: spotValues(1),
      material: {
        colour: colours.material,
        roughness: round(material.roughness),
        metalness: round(material.metalness),
      },
      saturate: round(tuning.saturate.value),
      tilt: { ...tilt },
      ease: round(tuning.ease),
    };
  };

  const actions = {
    copy() {
      const json = JSON.stringify(values(), null, 2);
      console.log(json);
      navigator.clipboard.writeText(json).then(
        () => flash("Copied"),
        () => flash("See the console"),
      );
    },
  };
  const copyButton = gui.add(actions, "copy").name("Copy values");
  let timer = 0;
  const flash = (label: string) => {
    copyButton.name(label);
    window.clearTimeout(timer);
    timer = window.setTimeout(() => copyButton.name("Copy values"), 1500);
  };

  return {
    destroy() {
      window.clearTimeout(timer);
      gui.destroy();
    },
  };
}
