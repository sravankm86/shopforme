"""Offline v4 migration tests (synthetic data only)."""
import unittest
from migrate_family import key, signature, prepare, validate, counts

class MigrationTests(unittest.TestCase):
    def setUp(self):
        self.schema={"tables":[{"name":"My Wardrobe","fields":[{"name":"Item","type":"singleLineText"}]},
          {"name":"Outfits","fields":[{"name":"Outfit","type":"singleLineText"},{"name":"Wardrobe Items","type":"multipleRecordLinks","links_to":"My Wardrobe"}]}]}
        self.source={"My Wardrobe":{"id":"tblpiece","fields":[{"name":"Item","type":"singleLineText"},{"name":"Photos","type":"multipleAttachments"}]},
          "Outfits":{"id":"tbllook","fields":[{"name":"Outfit","type":"singleLineText"},{"name":"Wardrobe Items","type":"multipleRecordLinks"},{"name":"Locked","type":"checkbox"},{"name":"Reject","type":"checkbox"},{"name":"No.","type":"autoNumber"},{"name":"On-person image signature","type":"singleLineText"}]}}
        self.dest={t:{"fields":v["fields"]+[{"name":"Users"},{"name":"Scoped key"},{"name":"Migration key"}]} for t,v in self.source.items()}
        self.rows={"My Wardrobe":[{"id":"oldpiece","fields":{"Item":"Shirt","Photos":[{"url":"https://example.invalid/private","filename":"photo.jpg","size":123,"type":"image/jpeg"}]}}],
          "Outfits":[{"id":"oldlook","fields":{"Outfit":"Home 3","Wardrobe Items":["oldpiece"],"Locked":True,"No.":17,"On-person image signature":signature({"Wardrobe Items":["oldpiece"]})}}]}
    def test_scope_key(self):
        self.assertNotEqual(key(["user-a"],"Home 3"),key(["user-b"],"Home 3"))
        self.assertEqual(key(["b","a"],"x"),key(["a","b"],"x"))
        self.assertNotEqual(key([],"x"),key(["a"],"x"))
    def test_preflight(self):
        p,issues=prepare(self.schema,self.source,self.dest,self.rows,"source","usr","stable")
        self.assertFalse(issues)
        _,f,l,media=p["Outfits"][0]
        self.assertEqual(f["Users"],["usr"]);self.assertEqual(f["No."],17)
        self.assertTrue(f["Locked"]);self.assertEqual(l["Wardrobe Items"],["oldpiece"])
        self.assertNotIn("On-person image signature",f)
        self.assertEqual(p["My Wardrobe"][0][3]["Photos"],[("photo.jpg",123,"image/jpeg")])
    def test_missing_link(self):
        self.rows["Outfits"][0]["fields"]["Wardrobe Items"]=["unknown"]
        with self.assertRaises(ValueError):prepare(self.schema,self.source,self.dest,self.rows,"source","usr","stable")
    def test_validation(self):
        p,_=prepare(self.schema,self.source,self.dest,self.rows,"source","usr","stable")
        mapping={"oldpiece":"newpiece","oldlook":"newlook"}
        actual={}
        for t,items in p.items():
            actual[t]=[]
            for old,v,links,media in items:
                f=dict(v)
                for n,ids in links.items():f[n]=[mapping[x] for x in ids]
                for n in media:f[n]=old["fields"][n]
                if t=="Outfits":f["On-person image signature"]=signature(f)
                actual[t].append({"id":mapping[old["id"]],"fields":f})
        self.assertFalse(validate(self.rows,p,actual,mapping)["failures"])
        actual["Outfits"][0]["fields"]["Locked"]=False
        self.assertTrue(validate(self.rows,p,actual,mapping)["failures"])
    def test_counts(self):
        self.assertEqual(counts(self.rows["Outfits"]),{"total":1,"live":1,"locked":1,"rejected":0,"retired":0})
if __name__=="__main__":unittest.main()
