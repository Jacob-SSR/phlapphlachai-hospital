import test from "node:test";
import assert from "node:assert/strict";
import { hospitalLocation } from "../lib/location.mjs";
test("directions require actual coordinates; blank values never become a false zero location", () => {
  for (const values of [
    ["", ""],
    [" ", "100"],
    [undefined, "100"],
    ["NaN", "100"],
    ["91", "100"],
    ["15", "181"],
  ])
    assert.equal(hospitalLocation(...values), null);
  const location = hospitalLocation("15.5", "103.25");
  assert.equal(location.lat, 15.5);
  assert.equal(
    new URL(location.directionsUrl).searchParams.get("destination"),
    "15.5,103.25",
  );
});
