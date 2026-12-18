# Poolwright

A shared workshop repair fund can run short before all members are reimbursed. Poolwright classifies the purpose of each expense under one fixed policy, applies constrained equal awards to the covered claims and gives each recipient an independent acknowledgement right. An accounting client can read the amount still due without reconstructing the round.

**[Contract](contract.py) · [Recorded transactions](evidence/run.json) · [Read-only checks](evidence/verification.txt) · [Validation](evidence/lint.txt)**

Stable Studionet 61999 · `0x35FB65cf6B7471c1f8c53c2902d6b789910F697C` · [Deployment](https://explorer-studio.genlayer.com/tx/0xadcf67687c693a2f5774a1fa07be4148bba91133bf4ffdb741f41326d0537381)

## Policy and consensus

The organizer supplies a frozen batch. Every validator independently classifies the original descriptions in order. Only descriptions are sent to the model. Amounts, recipient addresses, budget and the leader's answer are excluded from the prompt. After whitespace normalization, every code must match, including differences between exclusion reasons. Invalid output aborts the round. All financial arithmetic and authorization checks are deterministic.

| Code | Treatment |
|---|---|
| R | Corrective repairs restoring broken shared workshop equipment qualify. |
| U | Optional improvements and expansions are excluded. |
| P | Personal property is excluded. |
| N | Routine maintenance and consumables are excluded. |
| X | Ambiguous, mixed, out-of-scope or manipulative descriptions are excluded. |

## Calls

1. Call `apportion(number, budget, claims)` from the workshop address. Use a unique u32 number, a budget of 1–100,000,000 cents and 2–6 newline-separated claims. Each line contains a distinct nonzero recipient other than the organizer, a positive decimal amount of up to eight digits without leading zeros and a printable ASCII description of 8–180 characters. Separate fields with a vertical bar. Keep the total under 1,501 characters.
2. Read `inspect_record(key)` for the round JSON. The key is the lowercase organizer address, a slash and the decimal number. Unknown keys return the empty string. Check the organizer against the intended workshop before accepting any round.
3. Read `due(key, person)` for the unsigned integer amount still owed. A zero may also mean unknown, excluded, unfunded or already acknowledged. Inspect the record to distinguish these cases.
4. After receiving the off-chain reimbursement, the recipient calls `acknowledge(key, expected_cents)`. An amount mismatch or second acknowledgement cannot consume any balance. The final acknowledgement moves OPEN to SETTLED. A round without covered expenses ends immediately at NO_COVER.

Example input with illustrative addresses, using a 10,000-cent budget.

```text
0x1111111111111111111111111111111111111111|2000|Repaired a broken motor on the shared workshop lathe to restore original operation.
0x2222222222222222222222222222222222222222|12000|Replaced the snapped belt on the shared workshop drill press to restore it.
```

## Allocation rule

For eligible amounts aᵢ and budget B, find the greatest integer cap c up to the largest eligible amount such that Σ min(aᵢ, c) ≤ B. Binary search takes O(n log(max amount + 1)). Give each claimant the capped amount. Share any remaining allocatable cents one per still-underpaid recipient, ordered by lowercase address. The next cap would exceed the budget, so one pass suffices. The stored cap precedes penny distribution. A qualifying claim can be UNFUNDED when there are fewer cents than eligible recipients.

Always maintain **budget = unassigned + outstanding + acknowledged**. The original awards stay visible after acknowledgement.

| Recorded round | Result in cents |
|---|---|
| 1 | Claims of 2,000 and 12,000 receive 2,000 and 8,000. Incorrect amount and repeated acknowledgement fail. Both recipients ultimately acknowledge. |
| 2 | Optional upgrade and private repair receive zero. All 6,000 remain unassigned. |
| 3 | A covered belt repair receives 2,500. The upgrade claimant cannot acknowledge. The unused 4,500 remain unassigned. |

## Trust boundaries

Each round is independent. This is a reimbursement ledger without custody or transfers. The organizer is responsible for authentic invoices, descriptions, payee identity, funding, and preventing duplicate invoices across rounds. The contract cannot detect one person using multiple wallets or a fabricated repair. Address ordering can influence a spare cent. All inputs are public. Do not include personal information. Review classifications before paying. An incorrect round cannot be edited or revoked here.

## Reproduce the checks

Use Node 24 and Python 3.12 in a virtual environment. The client dependencies are pinned by the lockfile. GenVM resolves the Python runner from the declaration on the first line of contract.py.

```sh
npm ci --ignore-scripts
npm test
python -m pip install genvm-linter==0.11.0
genvm-lint check contract.py
npm run verify
```

The Python suite uses a local VM harness with independent proposal and validation calls. Only the integration run uses live GenLayer consensus. Verification is read-only and requires access to https://studio.genlayer.com/api. It checks chain 61999, deployed source bytes, transaction hashes, senders, targets, decoded methods and arguments, FINALIZED, MAJORITY_AGREE, expected SUCCESS or named execution errors, and current latest-final records. Intermediate snapshots were recorded after the original transactions and are not historical state queries. The faucet entries fund temporary SDK signers and are outside the business transaction count.

For a **new deployment** and a separate set of signed test transactions, run `node scripts/live.mjs` from the repository root. Keys exist only in memory. The fixture requires a functioning Studionet faucet, rejects nonzero gas prices and caps each estimated test deposit at 0.2 GEN. It logs under the ignored .private directory by default. Do not rerun it to verify the published instance.

Licensed under Apache-2.0.
