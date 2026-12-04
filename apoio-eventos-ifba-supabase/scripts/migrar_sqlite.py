"""Gera SQL para importar os dados da versão anterior num banco de destino vazio."""
import argparse
import json
import sqlite3
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sqlite", type=Path)
parser.add_argument("saida", type=Path)
args = parser.parse_args()
with sqlite3.connect(args.sqlite.resolve().as_uri() + "?mode=ro", uri=True) as db:
    db.execute("begin")
    rows = db.execute("select kind,id,data from records order by kind,id").fetchall()
    version = int(db.execute("select coalesce(max(version),0) from revisions").fetchone()[0])

def literal(value):
    return "convert_from(decode('" + value.encode("utf-8").hex() + "','hex'),'UTF8')"

with args.saida.open("x", encoding="utf-8") as sql:
    print("""begin;
lock table apoio_eventos.controle, apoio_eventos.registros in access exclusive mode;
do $$ begin
 if exists(select 1 from apoio_eventos.registros)
 or exists(select 1 from apoio_eventos.controle where versao<>0) then
 raise exception 'O destino já contém dados'; end if; end $$;""", file=sql)
    for kind, key, data in rows:
        json.loads(data)
        print(f"insert into apoio_eventos.registros values ({literal(kind)}, {literal(key)}, {literal(data)}::jsonb);", file=sql)
    print(f"update apoio_eventos.controle set versao={max(version, 1)} where unico;\ncommit;", file=sql)
print(f"{len(rows)} registros preparados.")
