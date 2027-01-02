import io
import unittest
from datetime import date
from openpyxl import Workbook, load_workbook
from openpyxl.utils import column_index_from_string
from fastapi import HTTPException
from system.base_import import COLUMN_MAP, parse_workbook

def workbook_bytes(rows, invalid_header=None, optional=True):
    wb=Workbook()
    ws=wb.active
    ws.title="BASE"
    for letter,field,label in COLUMN_MAP:
        if letter=="BB" and not optional: continue
        ws[letter+"1"]=invalid_header if letter=="U" and invalid_header else label
    mapping={field:letter for letter,field,_ in COLUMN_MAP}
    for i,record in enumerate(rows,start=2):
        for field,value in record.items():
            ws[mapping[field]+str(i)]=value
    output=io.BytesIO()
    wb.save(output)
    wb.close()
    return output.getvalue()

class BaseExcelTests(unittest.TestCase):
    def setUp(self):
        self.agent={"matricule":"CN1","nom_prenoms":"Agent test","fonction":"CSA","niveau":"CSA","management":"Collabo","client":"YAS","matricule_superieur":"CN2","date_embauche":"01/01/2026","numero_mvola":"0341234567","niveau_dialecte":"Courant"}
    def test_positions_and_values(self):
        rows,fields,sheet,sheets,warnings=parse_workbook(workbook_bytes([self.agent]))
        self.assertEqual(rows[0]["niveau"],"CSA")
        self.assertEqual(rows[0]["management"],"Collabo")
        self.assertEqual(rows[0]["client"],"YAS")
        self.assertEqual(rows[0]["date_embauche"],date(2026,1,1))
        self.assertEqual(rows[0]["numero_mvola"],"0341234567")
        self.assertEqual(rows[0]["niveau_dialecte"],"Courant")
        self.assertIn("sexe_enfant3",fields)
        self.assertEqual(sheet,"BASE")
    def test_malformed_imports_are_refused(self):
        for raw in [workbook_bytes([]), workbook_bytes([self.agent,self.agent]),
                    workbook_bytes([self.agent],invalid_header="Management"),
                    workbook_bytes([self.agent],optional=False),
                    workbook_bytes([{**self.agent,"date_embauche":"invalid"}]),
                    workbook_bytes([{**self.agent,"management":"invalid"}]),
                    workbook_bytes([{**self.agent,"niveau":None}]),
                    workbook_bytes([{**self.agent,"client":"=1+1"}]),
                    b"not Excel"]:
            with self.subTest(size=len(raw)),self.assertRaises(HTTPException):
                parse_workbook(raw)
    def test_sex3(self):
        rows,_,_,_,_=parse_workbook(workbook_bytes([{**self.agent,"sexe_enfant3":"F"}],optional=True))
        self.assertEqual(rows[0]["sexe_enfant3"],"F")

    def test_ignores_every_column_after_ce(self):
        wb=load_workbook(io.BytesIO(workbook_bytes([self.agent])))
        ws=wb["BASE"]
        ws["CF2"]="donnée sans en-tête"
        ws["CG1"]="Colonne supplémentaire"
        ws["CG2"]="=1+1"
        ws["CF3"]="ligne hors périmètre"
        ws["ZZ1"]="colonne très éloignée"
        output=io.BytesIO()
        wb.save(output)
        wb.close()
        rows,fields,_,_,_=parse_workbook(output.getvalue())
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["niveau_dialecte"],"Courant")
        self.assertEqual(len(fields),83)
