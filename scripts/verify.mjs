import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { abi } from "genlayer-js";
import { reader, rpc } from "../chain.js";
import { installTransport, leader } from "../transport.js";
installTransport();
const get = (p) => JSON.parse(readFileSync(p));
const run = get("evidence/run.json");
const { address } = run;
assert.equal(run.chainId, 61999);
assert.equal(run.rpc, rpc);
assert.equal(Number(await reader.getChainId()), 61999);
const source = readFileSync("contract.py");
assert.equal(
  createHash("sha256").update(source).digest("hex"),
  run.sourceSha256,
);
assert.deepEqual(Buffer.from(await reader.getContractCode(address)), source);
console.log("61999 · exact deployed bytes", address, run.sourceSha256);
const used = new Set();
async function receipt(entry, expected) {
  const { hash, sender, method, args } = entry;
  assert(!used.has(hash));
  used.add(hash);
  const tx = await reader.getTransaction({ hash });
  assert.equal(tx.hash.toLowerCase(), hash);
  assert.equal(tx.from_address.toLowerCase(), sender);
  const result = leader(tx);
  const fields = {
    status: tx.statusName,
    consensus: tx.result_name,
    execution: result.execution_result,
  };
  assert.deepEqual(fields, {
    status: "FINALIZED",
    consensus: "MAJORITY_AGREE",
    execution: expected ? "ERROR" : "SUCCESS",
  });
  if (expected)
    assert.equal(
      result.result.payload?.readable ?? result.result.payload,
      expected,
    );
  if (method === "deploy")
    assert.equal(tx.data.contract_address.toLowerCase(), address.toLowerCase());
  else {
    assert.equal(tx.to_address.toLowerCase(), address.toLowerCase());
    const call = abi.calldata.decode(
      Buffer.from(tx.data.calldata.base64, "base64"),
    );
    assert.equal(call.get(""), method);
    const norm = (x) =>
      typeof x === "number"
        ? BigInt(x)
        : typeof x === "string" && /^0x[a-f0-9]{40}$/i.test(x)
          ? x.toLowerCase()
          : x;
    assert.deepEqual(call.get("args").map(norm), args.map(norm));
  }
  console.log(
    method,
    hash,
    ...Object.values(fields),
    ...(expected ? [expected] : []),
  );
  return fields;
}
const state = async (key) =>
  JSON.parse(
    await reader.readContract({
      address,
      functionName: "inspect_record",
      args: [key],
      transactionHashVariant: "latest-final",
    }),
  );
const key = (i) => run.owner + "/" + i;
async function check(spec) {
  assert.deepEqual(
    Object.keys(run.steps),
    spec.map((s) => s[0]),
  );
  const snapshots = new Map();
  for (const [label, id, method, who, status, error] of spec) {
    const step = run.steps[label];
    assert.equal(step.verified, true);
    assert.equal(step.method, method);
    assert.equal(step.sender, run[who]);
    const fields = await receipt(step, error);
    for (const [field, value] of Object.entries(fields))
      assert.equal(step[field], value);
    if (!id) continue;
    assert.equal(step.readback.key, key(id));
    assert.equal(step.readback.state, status);
    if (typeof step.args[0] === "number") assert.equal(step.args[0], id);
    else assert.equal(step.args[0], key(id));
    if (error) {
      assert.equal(step.error, error);
      assert.deepEqual(step.readback, snapshots.get(id));
    }
    snapshots.set(id, step.readback);
  }
  const rows = [];
  for (const [id, last] of snapshots) {
    const current = await state(key(id));
    assert.deepEqual(current, last);
    console.log("latest-final", current.key, current.state);
    rows.push(current);
  }
  return rows;
}
const rows = await check([
  ["deployment", 0, "deploy", "owner"],
  ["round1", 1, "apportion", "owner", "OPEN"],
  ["wrongAmount", 1, "acknowledge", "delegate", "OPEN", "AMOUNT_CHANGED"],
  ["small", 1, "acknowledge", "delegate", "OPEN"],
  ["duplicate", 1, "acknowledge", "delegate", "OPEN", "NOT_DUE"],
  ["large", 1, "acknowledge", "partner", "SETTLED"],
  ["round2", 2, "apportion", "owner", "NO_COVER"],
  ["round3", 3, "apportion", "owner", "OPEN"],
  ["excluded", 3, "acknowledge", "partner", "OPEN", "NOT_DUE"],
  ["covered", 3, "acknowledge", "delegate", "SETTLED"],
]);
for (const [i, row] of rows.entries()) {
  assert.equal(row.organizer, run.owner);
  assert.equal(row.budget, [10000, 6000, 7000][i]);
  assert.equal(row.unassigned, [0, 6000, 4500][i]);
  assert.equal(row.outstanding, 0);
  assert.equal(row.acknowledged + row.unassigned, row.budget);
  assert.deepEqual(
    row.entries.map((x) => x.person),
    [run.delegate, run.partner],
  );
  assert.equal(row.entries.map((x) => x.code).join(""), ["RR", "UP", "RU"][i]);
  assert.deepEqual(
    row.entries.map((x) => x.award),
    [
      [2000, 8000],
      [0, 0],
      [2500, 0],
    ][i],
  );
  assert.deepEqual(run.steps["round" + (i + 1)].args, [
    i + 1,
    row.budget,
    row.entries.map((x) => [x.person, x.amount, x.note].join("|")).join("\n"),
  ]);
  for (const e of row.entries) {
    assert.equal(e.status, e.award ? "ACKNOWLEDGED" : "EXCLUDED");
    const debt = await reader.readContract({
      address,
      functionName: "due",
      args: [row.key, e.person],
      transactionHashVariant: "latest-final",
    });
    assert.equal(Number(debt), 0);
  }
}
assert.equal(run.steps.small.readback.outstanding, 8000);
console.log("Budget conservation and all outstanding balances verified");
