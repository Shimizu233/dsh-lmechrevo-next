export const KEYBOARD_BRIGHTNESS_OFF = 0;
export const KEYBOARD_BRIGHTNESS_MAX = 4;

const VENDOR_RAINBOW = [
  [255, 0, 0],
  [255, 165, 0],
  [255, 255, 0],
  [0, 255, 0],
  [0, 255, 255],
  [0, 0, 255],
  [255, 0, 255],
];

/**
 * @param {unknown} raw
 * @returns {number | null}
 */
export function keyboardBrightness(raw = {}) {
  const status = /** @type {import('./types.js').UnknownRecord} */ (raw);
  const direct = Number(status.brightNess);
  if (Number.isInteger(direct)) return direct;
  const ac = Number(status.ACBrightness);
  return Number.isInteger(ac) ? ac : null;
}

/**
 * @param {unknown} raw
 * @returns {import('./types.js').KeyboardStatusView}
 */
export function keyboardView(raw = {}) {
  const status = /** @type {import('./types.js').UnknownRecord} */ (raw);
  return {
    supported: status.type === "SingleZone" && status.solution === "EC" && status.SingleZonePowerSupport === true,
    type: status.type ?? null,
    solution: status.solution ?? null,
    brightness: keyboardBrightness(raw),
    maximum: KEYBOARD_BRIGHTNESS_MAX,
    powerStatus: status.powerStatus ?? null,
  };
}

/** Dedicated brightness frame verified on this SingleZone/EC machine. */
/** @param {import('./types.js').KeyboardBrightnessLevel} level */
export function keyboardBrightnessPayload(level) {
  if (level !== KEYBOARD_BRIGHTNESS_OFF && level !== KEYBOARD_BRIGHTNESS_MAX) {
    const error = new Error("Only keyboard brightness 0 and 4 are supported");
    /** @type {import('./types.js').PluginError} */ (error).code = "invalid_brightness";
    throw error;
  }
  return {
    MqttID: null,
    function: "SetLightingLevel",
    mode: "Lighting",
    effect: "Rainbow",
    light: String(level),
    speed: "1",
    direction: "None",
    nv_save: "SAVE",
    color: {
      isCircular: true,
      ColorBlocks: VENDOR_RAINBOW.length,
      ColorBuffer: VENDOR_RAINBOW.map(([R, G, B], ID) => ({ ID, R, G, B })),
    },
    backgroundcolor: 0,
    alphabet: null,
    solution: 0,
    level: 0,
    powerstatus: 0,
    type: 0,
    MonochromeIndex: "17",
    ManualIndex1: "1",
    ManualIndex2: "5",
    ManualIndex3: "9",
    ManualIndex4: "13",
    ManualIndex5: "21",
    ManualIndex6: "25",
    ManualInterval: "10",
    BreathingIndex: "1",
    DefaultData: "",
    AuroraSwitch: false,
  };
}
