import assert from "node:assert/strict";
import { logPreferences, setLogPreference } from "./log-preferences.js";

assert.deepEqual(logPreferences(null, "app"), { timestamps: true, wrap: true });
const first = setLogPreference({}, "app", "timestamps", false);
const second = setLogPreference(first, "db", "wrap", false);
assert.deepEqual(logPreferences(second, "app"), { timestamps: false, wrap: true });
assert.deepEqual(logPreferences(second, "db"), { timestamps: true, wrap: false });
assert.deepEqual(logPreferences(second, "other"), { timestamps: true, wrap: true });
assert.deepEqual(logPreferences(JSON.parse(JSON.stringify(second)), "app"), { timestamps: false, wrap: true });
assert.deepEqual(logPreferences({}, "toString"), { timestamps: true, wrap: true });
