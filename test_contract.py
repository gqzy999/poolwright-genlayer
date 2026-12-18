"""Local harness. No network or transaction claims."""
import json
import sys
import unittest
from types import SimpleNamespace as NS, ModuleType

sdk = ModuleType("genlayer")
sdk.u32 = int
sdk.Address = str
sdk.TreeMap = dict


class Return:
    def __init__(self, value):
        self.calldata = value


def consensus(propose, validate):
    value = propose()
    if not validate(Return(value)):
        raise ValueError("DISAGREE")
    return value


sdk.gl = gl = NS(Contract=object, public=NS(write=lambda f:f, view=lambda f:f),
                 message=NS(sender_address="owner"),
                 nondet=NS(web=NS()), vm=NS(UserError=ValueError, Return=Return,
                                             run_nondet_unsafe=consensus))
sys.modules["genlayer"] = sdk
import contract as c


class Funds(unittest.TestCase):
    def setUp(self):
        self.book = c.Poolwright()
        gl.message.sender_address = "owner"
        self.people = ["0x"+i*40 for i in "123"]
        self.claims = "\n".join(p+"|"+str(n)+"|Shared lathe repair"
                                for p,n in zip(self.people,[3,9,9]))
        self.key = "owner/1"
        gl.nondet.exec_prompt = lambda _: "RRR"

    def test_against_cent_by_cent_oracle(self):
        from itertools import product
        for amounts in product(range(6), repeat=3):
            for budget in range(1, 18):
                want = [0]*3
                for _ in range(budget):
                    active = [i for i in range(3) if want[i] < amounts[i]]
                    if not active:
                        break
                    i = min(active, key=lambda i: (want[i], self.people[i]))
                    want[i] += 1
                for order in [(0,1,2), (2,0,1)]:
                    _, got = c.divide([amounts[i] for i in order], budget,
                                      [self.people[i] for i in order])
                    self.assertEqual(got, [want[i] for i in order])

    def test_non_replay(self):
        b = self.book
        b.apportion(1, 12, self.claims)
        with self.assertRaisesRegex(ValueError, "EXISTS"):
            b.apportion(1, 21, self.claims)
        with self.assertRaisesRegex(ValueError, "NOT_DUE"):
            b.acknowledge(self.key, 3)
        for person, amount in zip(self.people, [3,5,4]):
            gl.message.sender_address = person
            self.assertEqual(b.due(self.key, person), amount)
            with self.assertRaisesRegex(ValueError, "AMOUNT_CHANGED"):
                b.acknowledge(self.key, amount+1)
            b.acknowledge(self.key, amount)
            self.assertEqual(b.due(self.key, person), 0)
            with self.assertRaises(ValueError):
                b.acknowledge(self.key, amount)
            r = json.loads(b.inspect_record(self.key))
            self.assertEqual(r["outstanding"] + r["acknowledged"] + r["unassigned"], 12)
        self.assertEqual(r["state"], "SETTLED")

    def test_exclusions(self):
        gl.nondet.exec_prompt = lambda _: "XNU"
        self.book.apportion(1, 10, self.claims)
        record = json.loads(self.book.inspect_record(self.key))
        self.assertEqual(record["state"], "NO_COVER")
        self.assertEqual(record["unassigned"], 10)

    def test_invalid(self):
        for pair, error in [(["RRR","RPR"], "DISAGREE"), (["RR"]*2, "INVALID_CODES")]:
            gl.nondet.exec_prompt = lambda _: pair.pop()
            with self.assertRaisesRegex(ValueError, error):
                self.book.apportion(1, 2, self.claims)
        with self.assertRaisesRegex(ValueError, "DUPLICATE"):
            self.book.apportion(1, 2, self.claims.replace(self.people[1], self.people[0]))
        with self.assertRaisesRegex(ValueError, "COUNT"):
            self.book.apportion(1, 2, "")
        self.assertFalse(self.book.inspect_record(self.key))

    def test_one_cent_and_unfunded(self):
        self.book.apportion(1, 1, self.claims)
        r = json.loads(self.book.inspect_record(self.key))
        self.assertEqual([x["status"] for x in r["entries"]], ["DUE","UNFUNDED","UNFUNDED"])
        self.assertEqual(r["cap"], 0)
        gl.message.sender_address = self.people[-1]
        with self.assertRaisesRegex(ValueError, "NOT_DUE"):
            self.book.acknowledge(self.key, 0)

    def test_prompt_outage_and_limit(self):
        def unavailable(_):
            raise RuntimeError("model unavailable")
        gl.nondet.exec_prompt = unavailable
        with self.assertRaises(RuntimeError):
            self.book.apportion(1, 17, self.claims)
        self.assertFalse(self.book.inspect_record(self.key))
        with self.assertRaisesRegex(ValueError, "BUDGET"):
            self.book.apportion(1, 0, self.claims)
        self.assertEqual(c.divide([99999999]*6, 100000000, list("abcdef")),
                         (16666666, [16666667]*4 + [16666666]*2))
