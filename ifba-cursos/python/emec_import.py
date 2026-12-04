#!/usr/bin/env python3
"""Normaliza JSON de consulta ao e-MEC. Não acessa nem raspa o e-MEC.
Uso: python emec_import.py entrada.json --output normalizado.json
"""
import argparse
import datetime as dt
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

MAX_RECORDS = 500
MAX_BYTES = 2 * 1024 * 1024

class ValidationError(ValueError):
    pass

def key(value):
    text = unicodedata.normalize('NFKD', str(value))
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in text if not unicodedata.combining(c)).lower())

ALIASES = {
 'ies_code': ['ies_code', 'codigo_ies', 'codigo_instituicao'],
 'emec_code': ['emec_code', 'codigo_curso', 'codigo_emec', 'codigo_do_curso'],
 'emec_name': ['emec_name', 'nome_curso', 'nome_do_curso', 'curso'],
 'campus': ['campus', 'nome_campus', 'unidade'],
 'municipality': ['municipality', 'municipio', 'cidade'],
 'degree': ['degree', 'grau', 'grau_academico'],
 'modality': ['modality', 'modalidade', 'formato_de_oferta'],
 'annual_authorized_seats': ['annual_authorized_seats', 'vagas_anuais_autorizadas', 'numero_de_vagas_anuais_autorizadas'],
 'emec_status': ['emec_status', 'situacao', 'situacao_de_funcionamento'],
 'emec_source_url': ['emec_source_url', 'url_emec', 'fonte_url'],
 'emec_checked_at': ['emec_checked_at', 'data_consulta', 'consultado_em'],
}
DEGREES = {key(v):v for v in ['Bacharelado','Licenciatura','Tecnológico','Área Básica de Ingresso (ABI)']}
DEGREES.update({'tecnologo':'Tecnológico','tecnologia':'Tecnológico','abi':'Área Básica de Ingresso (ABI)'})
MODALITIES = {key(v):v for v in ['Presencial','A distância','Semipresencial']}
MODALITIES['ead'] = 'A distância'

def fields(record):
    result={}
    for raw, value in record.items():
        normalized=key(raw)
        if normalized in result:
            raise ValidationError('Campos duplicados após normalização: '+str(raw))
        result[normalized]=value
    out={}
    for target, aliases in ALIASES.items():
        present=[result[key(alias)] for alias in aliases if key(alias) in result]
        if present:
            if any(v != present[0] for v in present):
                raise ValidationError('Campos conflitantes: '+target)
            out[target]=present[0]
    return out

def text(value, label, minimum=0, maximum=180):
    if not isinstance(value,str):
        raise ValidationError(label+': informe texto.')
    value=value.strip()
    if not minimum <= len(value) <= maximum:
        raise ValidationError(label+': tamanho inválido.')
    return value

def numeric_code(value, label):
    if isinstance(value,bool) or not isinstance(value,(str,int)):
        raise ValidationError(label+': código inválido.')
    s=str(value).strip()
    if not re.fullmatch(r'[0-9]{1,12}',s):
        raise ValidationError(label+': use apenas dígitos.')
    return str(int(s))

def normalize(payload):
    defaults={}
    if isinstance(payload,dict):
        defaults=fields(payload)
        records=payload.get('courses',payload.get('cursos'))
        if records is None:
            raise ValidationError('Use uma lista JSON ou um objeto com a lista courses/cursos.')
    else:
        records=payload
    if not isinstance(records,list) or not 1<=len(records)<=MAX_RECORDS:
        raise ValidationError('O lote deve conter de 1 a 500 cursos.')
    normalized=[]; errors=[]; seen=set()
    for index, record in enumerate(records,1):
        try:
            if not isinstance(record,dict):
                raise ValidationError('Registro deve ser um objeto.')
            r={**{k:v for k,v in defaults.items() if k in ('ies_code','emec_source_url','emec_checked_at')},**fields(record)}
            for required in ['ies_code','emec_code','emec_name','campus','degree','modality','annual_authorized_seats','emec_source_url','emec_checked_at']:
                if required not in r or r[required] is None:
                    raise ValidationError('Campo obrigatório ausente: '+required)
            ies=numeric_code(r['ies_code'],'Instituição')
            if ies!='599':
                raise ValidationError('A instituição deve ser IFBA (599).')
            code=numeric_code(r['emec_code'],'Curso')
            if code in seen: raise ValidationError('Código duplicado: '+code)
            seen.add(code)
            degree=DEGREES.get(key(r['degree'])); modality=MODALITIES.get(key(r['modality']))
            if not degree or not modality: raise ValidationError('Grau ou modalidade não reconhecidos.')
            seats=r['annual_authorized_seats']
            if isinstance(seats,str):
                if re.fullmatch(r'\d{1,3}(\.\d{3})+',seats.strip()): seats=seats.strip().replace('.','')
                if not re.fullmatch(r'\d+',seats.strip()): raise ValidationError('Vagas anuais devem ser um número inteiro.')
                seats=int(seats)
            if isinstance(seats,bool) or not isinstance(seats,int) or not 0<=seats<=100000:
                raise ValidationError('Vagas anuais devem ser um inteiro entre 0 e 100000.')
            source=text(r['emec_source_url'],'Fonte',minimum=1,maximum=2000)
            u=urlsplit(source)
            if u.scheme!='https' or u.netloc!='emec.mec.gov.br' or re.search(r'\s',source):
                raise ValidationError('A fonte deve ser uma URL HTTPS do domínio emec.mec.gov.br.')
            date_value=text(r['emec_checked_at'],'Data',minimum=10,maximum=10)
            if re.fullmatch(r'\d{2}/\d{2}/\d{4}',date_value):
                date_value=dt.datetime.strptime(date_value,'%d/%m/%Y').date().isoformat()
            elif not re.fullmatch(r'\d{4}-\d{2}-\d{2}',date_value):
                raise ValidationError('Data deve ser AAAA-MM-DD ou DD/MM/AAAA.')
            checked=dt.date.fromisoformat(date_value)
            if checked>dt.datetime.now(dt.timezone(dt.timedelta(hours=-3))).date(): raise ValidationError('Data de consulta no futuro.')
            normalized.append({
                'ies_code':ies,'emec_code':code,'emec_name':text(r['emec_name'],'Nome',2),
                'campus':text(r['campus'],'Campus',2,100),'municipality':text(r.get('municipality',''),'Município',0,100),
                'degree':degree,'modality':modality,'annual_authorized_seats':seats,
                'emec_status':text(r.get('emec_status',''),'Situação',0,100),
                'emec_source_url':source,'emec_checked_at':checked.isoformat(),
            })
        except (ValidationError,ValueError) as exc:
            errors.append({'record':index,'error':str(exc)})
    if errors:
        return {'valid':False,'courses':[],'errors':errors,'count':len(records)}
    return {'valid':True,'courses':normalized,'errors':[],'count':len(normalized),'schema_version':1}

def read_json(path):
    raw=Path(path).read_bytes()
    if len(raw)>MAX_BYTES: raise ValidationError('Arquivo maior que 2 MB.')
    return json.loads(raw.decode('utf-8-sig'))

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input',help='JSON obtido/organizado a partir de consulta ao e-MEC')
    parser.add_argument('--output',required=True,help='Destino do JSON normalizado')
    args=parser.parse_args()
    try:
        result=normalize(read_json(args.input))
        if not result['valid']:
            print(json.dumps(result,ensure_ascii=False,indent=2),file=sys.stderr);return 2
        target=Path(args.output)
        if target.resolve()==Path(args.input).resolve(): raise ValidationError('Use um arquivo de saída diferente da entrada.')
        target.write_text(json.dumps({'schema_version':1,'courses':result['courses']},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(f'{result["count"]} curso(s) validado(s). Saída: {target}')
        return 0
    except (OSError,UnicodeError,ValueError) as exc:
        print('Erro: '+str(exc),file=sys.stderr);return 2

if __name__=='__main__':
    sys.exit(main())
