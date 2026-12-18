import assert from "node:assert/strict";
import { lab } from "./studionet.mjs";
const { deploy, owner, delegate, partner, tx, read } = lab("contract.py");
await deploy();
const key = (i) => owner.address + "/" + i;
const last = new Map();
async function run(
  id,
  label,
  method,
  args,
  status,
  actor = owner,
  expectedError,
) {
  return tx(
    label,
    method,
    args,
    async () => {
      const row = await read("inspect_record", key(id));
      if (expectedError) assert.deepEqual(row, last.get(id));
      assert.equal(row.state, status);
      last.set(id, row);
      return row;
    },
    { actor, expectedError },
  );
}
const repair =
  "Repaired a broken motor on the shared workshop lathe to restore original operation.";
const belt =
  "Replaced the snapped belt on the shared workshop drill press to restore it.";
const luxury =
  "Optional upgrade to add new features to a working shared workshop saw.";
const privateItem = "Repaired my personal bicycle for private use at home.";
const batch = (i, budget, a, b, state) =>
  run(
    i,
    "round" + i,
    "apportion",
    [i, budget, delegate.address + "|" + a + "\n" + partner.address + "|" + b],
    state,
  );
const ack = (i, label, actor, amount, state, error) =>
  run(i, label, "acknowledge", [key(i), amount], state, actor, error);
await batch(1, 10000, "2000|" + repair, "12000|" + belt, "OPEN");
await ack(1, "wrongAmount", delegate, 1999, "OPEN", "AMOUNT_CHANGED");
await ack(1, "small", delegate, 2000, "OPEN");
await ack(1, "duplicate", delegate, 2000, "OPEN", "NOT_DUE");
await ack(1, "large", partner, 8000, "SETTLED");
await batch(2, 6000, "3000|" + luxury, "4500|" + privateItem, "NO_COVER");
await batch(3, 7000, "2500|" + belt, "4000|" + luxury, "OPEN");
await ack(3, "excluded", partner, 4000, "OPEN", "NOT_DUE");
await ack(3, "covered", delegate, 2500, "SETTLED");
