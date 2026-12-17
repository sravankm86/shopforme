"""Offline regression tests. No credentials, real images or network."""
import tempfile
import unittest
from pathlib import Path
from upload_tryon import publish, signature, Stop, IMAGE, SIG, AGENT

class FakeBase:
    attachment_id = "fldimage"
    def __init__(self, fields=None):
        self.fields = fields or {}
        self.writes = []
        self.fail_check = False
        self.count = 0
    def check(self, record, expected_sig, occasion, expected_refs):
        self.count += 1
        if self.fail_check and self.count > 1:
            raise Stop("Look changed")
        return dict(self.fields)
    def upload(self, record, filename, data, mime):
        self.writes.append("upload")
        new = {"id": "attnew", "filename": filename}
        self.fields[IMAGE] = self.fields.get(IMAGE, []) + [new]
        return {"id": record, "fields": {self.attachment_id: self.fields[IMAGE]}}
    def save(self, record, fields):
        self.writes.append(fields)
        self.fields.update(fields)

class Tests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.file = Path(self.temp.name) / "fixture.png"
        self.file.write_bytes(b"\x89PNG\r\n\x1a\nmock")
        self.sig = 'v1:[["a","b"],["c"],[]]'
    def tearDown(self):
        self.temp.cleanup()
    def run_publish(self, base, refresh=False):
        publish(base, "recfixture", self.sig, "Event", ["a", "b", "c"], "TestAgent", self.file, refresh)
    def test_signature(self):
        self.assertEqual(signature({"Wardrobe Items":["b","a","b"],"Warm layer":["c"]}), self.sig)
    def test_first(self):
        base = FakeBase()
        self.run_publish(base)
        self.assertEqual(base.writes[1], {IMAGE:[{"id":"attnew"}],SIG:self.sig,AGENT:"TestAgent"})
    def test_existing_skip(self):
        base = FakeBase({IMAGE:[{"id":"attold"}], SIG:self.sig})
        with self.assertRaises(Stop): self.run_publish(base)
        self.assertEqual(base.writes, [])
    def test_refresh(self):
        base = FakeBase({IMAGE:[{"id":"attold"}], SIG:self.sig})
        self.run_publish(base, True)
        self.assertEqual(base.fields[IMAGE], [{"id":"attnew"}])
    def test_changed_after_upload(self):
        base = FakeBase()
        base.fail_check = True
        with self.assertRaises(Stop): self.run_publish(base)
        self.assertEqual(base.writes, ["upload"])
        self.assertNotIn(SIG, base.fields)
    def test_multiple_refuse(self):
        base = FakeBase({IMAGE:[{"id":"a"},{"id":"b"}]})
        with self.assertRaises(Stop): self.run_publish(base)
        self.assertFalse(base.writes)

if __name__ == "__main__":
    unittest.main()
