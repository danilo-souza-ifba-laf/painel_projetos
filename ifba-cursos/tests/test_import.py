import copy, io, json, sys, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'python'))
from emec_import import normalize, ValidationError
import server
BASE=json.loads((Path(__file__).resolve().parents[1]/'dist/examples/emec-exemplo.json').read_text())
class ImportTests(unittest.TestCase):
 def setUp(self): self.data=copy.deepcopy(BASE)
 def test_valid(self): self.assertTrue(normalize(self.data)['valid'])
 def test_duplicate_atomic(self):
  self.data['courses'].append(self.data['courses'][0]); r=normalize(self.data)
  self.assertFalse(r['valid']); self.assertEqual(r['courses'],[])
 def test_wrong_ies(self):
  self.data['courses'][0]['ies_code']='1'; self.assertFalse(normalize(self.data)['valid'])
 def test_generic_vagas_not_accepted(self):
  r=self.data['courses'][0]; r['vagas']=r.pop('annual_authorized_seats'); self.assertFalse(normalize(self.data)['valid'])
 def test_values(self):
  for value in [True,-1,1.5,'10.5',100001,None]:
   with self.subTest(value=value):
    d=copy.deepcopy(self.data);d['courses'][0]['annual_authorized_seats']=value; self.assertFalse(normalize(d)['valid'])
 def test_zero_is_valid(self):
  self.data['courses'][0]['annual_authorized_seats']=0;self.assertTrue(normalize(self.data)['valid'])
 def test_sources(self):
  for source in ['http://emec.mec.gov.br','https://emec.mec.gov.br.evil.test/','https://evil.test','javascript:alert(1)']:
   d=copy.deepcopy(self.data);d['courses'][0]['emec_source_url']=source;self.assertFalse(normalize(d)['valid'])
 def test_dates(self):
  for day in ['2026-02-30','2999-01-01','not-a-date']:
   d=copy.deepcopy(self.data);d['courses'][0]['emec_checked_at']=day;self.assertFalse(normalize(d)['valid'])
 def test_aliases(self):
  r=self.data['courses'][0];r['Vagas anuais autorizadas']=r.pop('annual_authorized_seats');r['data_consulta']='28/10/2026';r.pop('emec_checked_at');self.assertTrue(normalize(self.data)['valid'])
 def test_empty(self):
  with self.assertRaises(ValidationError):normalize([])
 def test_conflicting_aliases(self):
  self.data['courses'][0]['vagas_anuais_autorizadas']=999;self.assertFalse(normalize(self.data)['valid'])
class ServiceTests(unittest.TestCase):
 def call(self,path='/api/emec/validate',method='POST',origin='http://localhost:8000',allowed=True):
  raw=json.dumps(BASE).encode(); env={'PATH_INFO':path,'REQUEST_METHOD':method,'HTTP_ORIGIN':origin,'CONTENT_LENGTH':str(len(raw)),'CONTENT_TYPE':'application/json','wsgi.input':io.BytesIO(raw)}; state={}
  def start(status,headers):state.update(status=status,headers=dict(headers))
  with patch.object(server,'manager',return_value=allowed): body=b''.join(server.application(env,start))
  return state,body
 def test_authorized(self):
  state,body=self.call();self.assertTrue(state['status'].startswith('200'));self.assertTrue(json.loads(body)['valid'])
 def test_unauthorized(self):self.assertTrue(self.call(allowed=False)[0]['status'].startswith('403'))
 def test_cors(self):self.assertTrue(self.call(origin='https://evil.test')[0]['status'].startswith('403'))
 def test_traversal(self):self.assertTrue(self.call('/../python/server.py','GET')[0]['status'].startswith('404'))
 def test_static(self):self.assertTrue(self.call('/gestao.html','GET')[0]['status'].startswith('200'))
if __name__=='__main__':unittest.main()
