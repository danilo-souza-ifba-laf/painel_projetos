"""Cria as contas institucionais no Supabase Auth. Execute em computador local."""
import json
from getpass import getpass
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

config = (Path(__file__).resolve().parents[1] / "public/config.js").read_text(encoding="utf-8")
settings = json.loads(config.split("window.APOIO_CONFIG =", 1)[1].strip().rstrip(";"))
url = settings["url"].rstrip("/")
if urlparse(url).scheme != "https" or "SEU-PROJETO" in url:
    raise SystemExit("Preencha public/config.js com a URL HTTPS do seu projeto.")
print("Projeto de destino:", url)
key = getpass("Chave administrativa do projeto (secreta ou service_role): ").strip()
headers = {"apikey": key, "Content-Type": "application/json"}
if not key.startswith("sb_secret_"):
    headers["Authorization"] = "Bearer " + key

def admin(path, body=None):
    req = Request(url + "/auth/v1/admin/users" + path, headers=headers,
                  data=None if body is None else json.dumps(body).encode())
    try:
        with urlopen(req, timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        detail = json.loads(error.read())
        raise SystemExit(f"Supabase respondeu {error.code}: {detail.get('msg') or detail.get('message') or 'Confira a configuração.'}")

existing = {}
page = 1
while True:
    users = admin(f"?page={page}&per_page=100")["users"]
    existing.update({u.get("email", "").lower(): u for u in users})
    if len(users) < 100:
        break
    page += 1
for unit in ("proen", "prpgi", "proex"):
    email = settings["emails"][unit].strip().lower()
    user = existing.get(email)
    if user:
        if user.get("app_metadata", {}).get("apoio_eventos_unidade") != unit:
            raise SystemExit(f"O e-mail de {unit} já pertence a outra conta. Ajuste o mapeamento antes de continuar.")
        print(unit, "já configurado.")
        continue
    password = getpass(f"Senha escolhida para {unit}: ")
    admin("", {"email": email, "password": password, "email_confirm": True,
               "app_metadata": {"apoio_eventos_unidade": unit}})
    print(unit, "criado.")
