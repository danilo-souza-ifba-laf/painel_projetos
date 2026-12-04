"""WSGI: serve o site e executa o normalizador Python após autenticação Supabase.
Desenvolvimento: python python/server.py
Produção: PYTHONPATH=python gunicorn server:application --bind 127.0.0.1:8000
"""
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from wsgiref.simple_server import make_server
from emec_import import normalize, ValidationError, MAX_BYTES

ROOT=Path(__file__).resolve().parents[1]/'dist'
SUPABASE_URL=os.environ.get('SUPABASE_URL','').rstrip('/')
SUPABASE_KEY=os.environ.get('SUPABASE_PUBLISHABLE_KEY','')
ALLOWED_ORIGINS=set(x.strip() for x in os.environ.get('ALLOWED_ORIGINS','http://localhost:8000,http://127.0.0.1:8000').split(',') if x.strip())

def manager(token):
    if not SUPABASE_URL or not SUPABASE_KEY:
        raise RuntimeError('Configure SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY no servidor.')
    u=urlsplit(SUPABASE_URL)
    if u.scheme!='https' and u.hostname not in ('localhost','127.0.0.1'):
        raise RuntimeError('A conexão Supabase deve usar HTTPS.')
    if not token.startswith('Bearer ') or len(token)>16000:
        return False
    headers={'apikey':SUPABASE_KEY,'Authorization':token,'Content-Type':'application/json'}
    try:
        # A API Auth verifica a assinatura e a validade do token.
        with urlopen(Request(SUPABASE_URL+'/auth/v1/user',headers=headers),timeout=15) as response:
            user=json.load(response)
        if not user.get('id'): return False
        request=Request(SUPABASE_URL+'/rest/v1/rpc/catalog_is_manager',data=b'{}',headers=headers,method='POST')
        with urlopen(request,timeout=15) as response:
            return json.load(response) is True
    except HTTPError as exc:
        if exc.code in (401,403): return False
        raise RuntimeError('Não foi possível verificar a permissão no Supabase.') from exc
    except (URLError,TimeoutError,ValueError) as exc:
        raise RuntimeError('Supabase indisponível para verificar a permissão.') from exc

def application(environ,start_response):
    method=environ.get('REQUEST_METHOD','GET'); path=environ.get('PATH_INFO','/')
    origin=environ.get('HTTP_ORIGIN','')
    headers=[('X-Content-Type-Options','nosniff'),('Referrer-Policy','strict-origin-when-cross-origin')]
    def respond(status,data,json_response=True):
        body=json.dumps(data,ensure_ascii=False).encode() if json_response else data
        h=headers+[('Content-Type','application/json; charset=utf-8' if json_response else mimetypes.guess_type(path)[0] or 'application/octet-stream'),('Content-Length',str(len(body))),('Cache-Control','no-store')]
        start_response(status,h);return [b'' if method=='HEAD' else body]
    if path.startswith('/api/'):
        if origin and origin not in ALLOWED_ORIGINS: return respond('403 Forbidden',{'error':'Origem não autorizada.'})
        if origin: headers.extend([('Access-Control-Allow-Origin',origin),('Vary','Origin')])
        if method=='OPTIONS':
            headers.extend([('Access-Control-Allow-Methods','POST, OPTIONS'),('Access-Control-Allow-Headers','Authorization, Content-Type')])
            return respond('204 No Content',b'',False)
        if path!='/api/emec/validate' or method!='POST': return respond('404 Not Found',{'error':'Rota inexistente.'})
        try:
            length=int(environ.get('CONTENT_LENGTH','0'))
            if not 0<length<=MAX_BYTES: return respond('413 Content Too Large',{'error':'JSON vazio ou maior que 2 MB.'})
            if 'application/json' not in environ.get('CONTENT_TYPE',''): return respond('415 Unsupported Media Type',{'error':'Envie application/json.'})
            if not manager(environ.get('HTTP_AUTHORIZATION','')): return respond('403 Forbidden',{'error':'Entre com uma conta de gestor autorizada.'})
            payload=json.loads(environ['wsgi.input'].read(length).decode('utf-8-sig'))
            result=normalize(payload)
            return respond('200 OK' if result['valid'] else '422 Unprocessable Entity',result)
        except (ValidationError,ValueError,UnicodeError) as exc:
            return respond('400 Bad Request',{'error':str(exc)})
        except RuntimeError as exc:
            return respond('503 Service Unavailable',{'error':str(exc)})
    if method not in ('GET','HEAD'): return respond('405 Method Not Allowed',{'error':'Método não permitido.'})
    relative=unquote(path).lstrip('/') or 'index.html'
    target=(ROOT/relative).resolve()
    if not target.is_relative_to(ROOT.resolve()) or any(p.startswith('.') for p in Path(relative).parts) or not target.is_file():
        return respond('404 Not Found',{'error':'Arquivo não encontrado.'})
    path=str(target)
    return respond('200 OK',target.read_bytes(),False)

if __name__=='__main__':
    port=int(os.environ.get('PORT','8000'))
    print(f'Desenvolvimento: http://127.0.0.1:{port}/gestao.html')
    with make_server('127.0.0.1',port,application) as server:
        server.serve_forever()
