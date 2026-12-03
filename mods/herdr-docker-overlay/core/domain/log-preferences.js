// Preferences belong to a Docker container name, which survives Compose recreation.
export function logPreferences(value, name) {
  const entry = value && typeof value === "object" && !Array.isArray(value)
    && Object.hasOwn(value, name) ? value[name] : null;
  return {
    timestamps: entry?.timestamps !== false,
    wrap: entry?.wrap !== false,
  };
}

export function setLogPreference(value, name, key, enabled) {
  const previous = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return { ...previous, [name]: { ...logPreferences(previous, name), [key]: enabled } };
}
