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

export function keyboardBrightness(raw = {}) {
  const direct = Number(raw.brightNess);
  if (Number.isInteger(direct)) return direct;
  const ac = Number(raw.ACBrightness);
  return Number.isInteger(ac) ? ac : null;
}

export function keyboardView(raw = {}) {
  return {
    supported: raw.type === "SingleZone" && raw.solution === "EC" && raw.SingleZonePowerSupport === true,
    type: raw.type ?? null,
    solution: raw.solution ?? null,
    brightness: keyboardBrightness(raw),
    maximum: KEYBOARD_BRIGHTNESS_MAX,
    powerStatus: raw.powerStatus ?? null,
  };
}

/** Dedicated brightness frame verified on this SingleZone/EC machine. */
export function keyboardBrightnessPayload(level) {
  if (level !== KEYBOARD_BRIGHTNESS_OFF && level !== KEYBOARD_BRIGHTNESS_MAX) {
    const error = new Error("Only keyboard brightness 0 and 4 are supported");
    error.code = "invalid_brightness";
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
