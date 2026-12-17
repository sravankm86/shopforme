"""Offline regression tests. No credentials, real images or network."""
import tempfile
import unittest
from pathlib import Path
from upload_tryon import publish, signature, signature_matches, legacy_signature, note_hash, Stop, IMAGE, SIG, AGENT, NOTE

class FakeBase:
    attachment_id = "fldimage"
    def __init__(self, fields=None):
        self.fields = {"Wardrobe Items": ["a", "b"], "Warm layer": ["c"], **(fields or {})}
        self.writes = []
        self.fail_check = False
        self.count = 0
    def check(self, record, expected_sig, occasion, expected_refs):
        self.count += 1
        if self.fail_check and self.count > 1:
            raise Stop("Look changed")
        if signature(self.fields) != expected_sig:
            raise Stop("Look or note changed")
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
        self.sig = 'v2:[["a","b"],["c"],[],""]'
    def tearDown(self):
        self.temp.cleanup()
    def run_publish(self, base, refresh=False, expected_sig=None):
        publish(base, "recfixture", expected_sig or self.sig, "Event", ["a", "b", "c"], "TestAgent", self.file, refresh)
    def test_signature(self):
        self.assertEqual(signature({"Wardrobe Items":["b","a","b"],"Warm layer":["c"]}), self.sig)
    def test_note_signature_and_legacy_compatibility(self):
        fields = {"Wardrobe Items": ["a", "b"], "Warm layer": ["c"]}
        legacy = legacy_signature(fields)
        self.assertTrue(signature_matches({**fields, SIG: legacy}))
        self.assertFalse(signature_matches({**fields, NOTE: "shirt untucked", SIG: legacy}))
        self.assertFalse(signature_matches({**fields, "Warm layer": [], SIG: legacy}))
        self.assertEqual(note_hash("hello"), "a430d84680aabd0b")
        self.assertEqual(note_hash(""), "")
        self.assertEqual(note_hash("é 🧥"), "da9948206d62cbde")
        with_note = {**fields, NOTE: "shirt untucked"}
        stored = signature(with_note)
        self.assertTrue(signature_matches({**with_note, SIG: stored}))
        self.assertFalse(signature_matches({**with_note, NOTE: "shirt tucked", SIG: stored}))
        self.assertFalse(signature_matches({**with_note, NOTE: "", SIG: stored}))
        self.assertFalse(signature_matches({**with_note, NOTE: "shirt untucked ", SIG: stored}))

    def test_legacy_no_note_skips_and_refresh_upgrades(self):
        base = FakeBase({IMAGE: [{"id": "attold"}], SIG: 'v1:[["a","b"],["c"],[]]'})
        with self.assertRaises(Stop): self.run_publish(base)
        self.assertEqual(base.writes, [])
        self.run_publish(base, True)
        self.assertEqual(base.fields[SIG], self.sig)

    def test_legacy_with_note_regenerates(self):
        base = FakeBase({IMAGE: [{"id": "attold"}], SIG: 'v1:[["a","b"],["c"],[]]', NOTE: "shirt untucked"})
        current_sig = signature(base.fields)
        self.run_publish(base, expected_sig=current_sig)
        self.assertEqual(base.fields[SIG], current_sig)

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
