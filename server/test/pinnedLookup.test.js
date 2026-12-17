import test from "node:test";
import assert from "node:assert/strict";
import { createPinnedLookup } from "../src/monitoring/pinnedLookup.js";

test("pinned DNS lookup supports both Node callback result shapes", () => {
  const lookup = createPinnedLookup("203.0.113.10");

  lookup("health.example", { all: true }, (error, records) => {
    assert.ifError(error);
    assert.deepEqual(records, [{ address: "203.0.113.10", family: 4 }]);
  });

  lookup("health.example", { all: false }, (error, address, family) => {
    assert.ifError(error);
    assert.equal(address, "203.0.113.10");
    assert.equal(family, 4);
  });
});
