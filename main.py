from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, RedirectResponse
import sqlglot
from sqlglot import exp
import httpx
import asyncio
from pathlib import Path

# Resolved from this file rather than the process CWD, so the server serves the
# project's own assets no matter which directory uvicorn was launched from.
BASE_DIR = Path(__file__).resolve().parent

app = FastAPI(title="Database 3D Library Parser")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# The browser partitions localStorage by scheme + host + port, so reaching this
# same server as http://localhost:8000 and as http://127.0.0.1:8000 produces two
# entirely separate stores: two saved schemas, two sets of notes, two query
# histories, neither aware of the other. Users hit this without ever realising —
# they open the app by a different name than last time and their library appears
# to have vanished.
#
# The README documents 127.0.0.1, so that is the canonical origin and everything
# else redirects to it. This is the only place it can be enforced: the front end
# cannot fix an origin it has already been loaded under.
CANONICAL_HOST = "127.0.0.1"


@app.middleware("http")
async def canonical_origin_redirect(request, call_next):
    hostname = request.url.hostname
    # Leave non-loopback names alone: if this is ever served on a LAN address or
    # behind a proxy, forcing 127.0.0.1 would redirect the client to its own machine.
    if hostname in ("localhost", "::1", "0.0.0.0") and hostname != CANONICAL_HOST:
        target = request.url.replace(hostname=CANONICAL_HOST)
        # 307 keeps the method and body intact, so a redirected POST /upload
        # still arrives as a POST with its file.
        return RedirectResponse(str(target), status_code=307)
    return await call_next(request)


# Dev convenience: index.html/js/**/styles.css change on almost every request
# during active work, but browsers cache them aggressively by default (no
# Cache-Control header from StaticFiles otherwise), which was serving stale JS
# after edits even on a hard reload. The large downloaded assets under
# /objects/ don't change, so leave those to the browser's normal caching.
@app.middleware("http")
async def no_cache_for_app_shell(request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path in ("/", "/index.html", "/styles.css") or path.startswith("/js/"):
        response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    return response

# Cliente HTTP assíncrono reutilizável com timeout longo
async_client = httpx.AsyncClient(timeout=120.0)

# Evento de startup para pré-carregar o modelo Ollama na memória RAM/VRAM
@app.on_event("startup")
async def warmup_ollama():
    try:
        print("A efetuar warm-up do Ollama Llama 3.2...")
        await async_client.post(
            "http://127.0.0.1:11434/api/generate",
            json={"model": "llama3.2", "prompt": "hi", "stream": False, "options": {"num_predict": 1}}
        )
        print("Ollama pré-carregado com sucesso!")
    except Exception as e:
        print(f"Aviso: Não foi possível pré-carregar o Ollama no startup: {e}")


def _sqlite_safe_type(node):
    # SQLite's CREATE TABLE grammar only allows numbers inside a type's parens
    # (e.g. VARCHAR(100)), so a MySQL/Postgres ENUM('a', 'b') type renders as
    # invalid SQLite syntax and breaks the whole script. Downgrade it to TEXT.
    if isinstance(node, exp.DataType) and node.this == exp.DataType.Type.ENUM:
        return exp.DataType.build("TEXT")
    return node


def build_sqlite_script(parsed_statements) -> list:
    # Transpiles the already-parsed statements into real, executable SQLite so the
    # frontend can load them into sql.js and give users an actual queryable database
    # (sample data, indexes, views, and a practice SQL console) instead of just a
    # static diagram. Each statement is converted independently so one unsupported
    # statement can't take the rest of the script down with it.
    statements = []
    for statement in parsed_statements:
        if not statement:
            continue
        try:
            safe_statement = statement.transform(_sqlite_safe_type)
            statements.append(safe_statement.sql(dialect="sqlite") + ";")
        except Exception as e:
            print(f"Aviso: não foi possível converter uma instrução para SQLite: {e}")
    return statements


def parse_sql_to_schema(sql_text: str) -> dict:
    tables = []

    try:
        parsed_statements = sqlglot.parse(sql_text)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Erro de sintaxe SQL: {str(e)}")

    sqlite_statements = build_sqlite_script(parsed_statements)

    for statement in parsed_statements:
        if not statement or not isinstance(statement, exp.Create):
            continue
        
        table_expr = statement.this
        if not table_expr or not isinstance(table_expr, exp.Schema):
            continue
            
        table_name = table_expr.this.name if table_expr.this else "tabela_desconhecida"
        columns = []
        relations = []
        
        for expression in table_expr.expressions:
            if isinstance(expression, exp.ColumnDef):
                col_name = expression.this.name if expression.this else ""
                col_type = str(expression.kind) if expression.kind else "VARCHAR"
                
                is_pk = False
                is_not_null = False
                is_unique = False
                is_auto_increment = False
                default_value = None
                for constraint in expression.find_all(exp.ColumnConstraint):
                    kind = constraint.kind
                    if isinstance(kind, exp.PrimaryKeyColumnConstraint):
                        is_pk = True
                    elif isinstance(kind, exp.NotNullColumnConstraint):
                        is_not_null = True
                    elif isinstance(kind, exp.UniqueColumnConstraint):
                        is_unique = True
                    elif isinstance(kind, (exp.AutoIncrementColumnConstraint, exp.GeneratedAsIdentityColumnConstraint)):
                        is_auto_increment = True
                    elif isinstance(kind, exp.DefaultColumnConstraint) and kind.this is not None:
                        default_value = kind.this.sql()

                columns.append({
                    "name": col_name,
                    "type": col_type,
                    "is_pk": is_pk,
                    "is_nullable": not (is_pk or is_not_null),
                    "is_unique": is_unique,
                    "is_auto_increment": is_auto_increment,
                    "default": default_value
                })
                
            elif isinstance(expression, exp.ForeignKey):
                try:
                    target_schema = expression.find(exp.Schema)
                    target_table = target_schema.this.name if target_schema and target_schema.this else ""
                    
                    fk_cols = [ident.name for ident in expression.expressions if isinstance(ident, exp.Identifier)]
                    fk_name = fk_cols[0] if fk_cols else ""
                    
                    if target_table:
                        relations.append({
                            "target_table": target_table,
                            "foreign_key": fk_name
                        })
                except Exception:
                    continue

        tables.append({
            "name": table_name,
            "columns": columns,
            "relations": relations
        })

    return {"tables": tables, "sqlite_statements": sqlite_statements}


@app.post("/api/parse-sql")
async def parse_sql(file: UploadFile = File(...)):
    if not file.filename.endswith(".sql"):
        raise HTTPException(status_code=400, detail="O ficheiro tem de ser .sql")
    
    content = await file.read()
    
    try:
        sql_text = content.decode("utf-8")
    except UnicodeDecodeError:
        sql_text = content.decode("latin-1")
    
    try:
        schema_json = parse_sql_to_schema(sql_text)
        return schema_json
    except Exception as e:
        print(f"Erro interno no parsing: {e}")
        raise HTTPException(status_code=500, detail=f"Erro ao processar o ficheiro SQL: {str(e)}")


@app.post("/api/chat-table")
async def chat_table(data: dict):
    table_name = data.get("table_name", "")
    columns = data.get("columns", [])
    tables = data.get("tables")  # optional: whole-schema context, for the database-wide quiz
    history = data.get("history", [])
    message = data.get("message", "")
    mode = data.get("mode", "chat")

    if tables:
        schema_desc = "; ".join(
            f"{t.get('name')} (" + ", ".join(f"{c.get('name')} {c.get('type')}" for c in t.get("columns", [])) + ")"
            for t in tables
        )
        relation_lines = [
            f"{t.get('name')}.{r.get('foreign_key')} -> {r.get('target_table')}"
            for t in tables for r in t.get("relations", [])
        ]
        relations_desc = "; ".join(relation_lines) if relation_lines else "nenhuma relacao explicita"
        subject = (
            f"a base de dados completa, com as tabelas: {schema_desc}. "
            f"As relacoes (chaves estrangeiras) entre tabelas sao: {relations_desc}"
        )
    else:
        col_desc = ", ".join(
            f"{c.get('name')} ({c.get('type')}{' - chave primaria' if c.get('is_pk') else ''})"
            for c in columns
        )
        subject = f"a tabela '{table_name}', que tem as colunas: {col_desc}"

    if mode == "quiz":
        system_prompt = (
            f"Estas a conduzir um pequeno questionario educativo sobre {subject}. "
            f"Faz UMA pergunta de cada vez (sobre o proposito das tabelas, tipos de coluna, chaves "
            f"primarias/estrangeiras, restricoes como NOT NULL ou UNIQUE, ou relacoes entre tabelas). "
            f"Depois de o utilizador responder, diz de forma curta se a resposta esta certa e porque, "
            f"e so depois faz a proxima pergunta. Mantem cada mensagem curta (2-4 frases) e faz "
            f"sempre apenas uma pergunta de cada vez."
        )
    elif mode == "sql":
        system_prompt = (
            f"Estas a ajudar o utilizador a escrever consultas SQLite validas para {subject}. "
            f"O utilizador descreve em linguagem natural o que quer fazer; tu respondes com a "
            f"consulta SQL correspondente dentro de um bloco de codigo markdown (```sql ... ```), "
            f"usando apenas os nomes de tabelas/colunas reais do esquema acima, seguida de uma "
            f"explicacao muito curta (1-2 frases) do que a consulta faz. Se o pedido for ambiguo, "
            f"faz a melhor suposicao razoavel em vez de pedir esclarecimentos. Nunca sugiras "
            f"DROP, DELETE ou UPDATE sem o utilizador pedir explicitamente uma dessas operacoes."
        )
    else:
        system_prompt = (
            f"Estas a ajudar a explicar o esquema de uma base de dados em portugues simples, sobre "
            f"{subject}. Responde as perguntas do utilizador de forma curta, clara e directa."
        )

    messages = [{"role": "system", "content": system_prompt}]
    for turn in history:
        role = turn.get("role")
        content = turn.get("content")
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    messages.append({"role": "user", "content": message})

    try:
        response = await async_client.post(
            "http://127.0.0.1:11434/api/chat",
            json={
                "model": "llama3.2",
                "messages": messages,
                "stream": False,
                "options": {
                    "num_predict": 220 if mode == "sql" else 150,
                    "num_ctx": 1024,
                    "temperature": 0.3
                }
            }
        )
        res_data = response.json()
        reply = res_data.get("message", {}).get("content", "Sem resposta do modelo.")
        return {"reply": reply}
    except httpx.TimeoutException:
        return {"reply": "O Ollama demorou a responder. Tenta novamente em alguns segundos."}
    except Exception as e:
        print(f"Erro na ligacao ao Ollama (chat): {e}")
        return {"reply": f"Erro de ligacao ao Ollama: {str(e)}"}


@app.post("/api/explain-relation")
async def explain_relation(data: dict):
    table_from = data.get("from_table", "")
    table_to = data.get("to_table", "")
    fk = data.get("foreign_key", "")
    
    prompt = f"Explica em 2 frases simples em português porque a tabela '{table_from}' se liga a '{table_to}' via '{fk}'."
    
    try:
        # Pedido HTTP Não-Bloqueante Assíncrono com httpx
        response = await async_client.post(
            "http://127.0.0.1:11434/api/generate",
            json={
                "model": "llama3.2", 
                "prompt": prompt, 
                "stream": False,
                "options": {
                    "num_predict": 50,      # Resposta super rápida e curta
                    "num_ctx": 256,         # Contexto mínimo para não ocupar RAM
                    "temperature": 0.1
                }
            }
        )
        res_data = response.json()
        return {"explanation": res_data.get("response", "Sem resposta do modelo.")}
    except httpx.TimeoutException:
        return {"explanation": "O Ollama demorou a responder. Tenta novamente em alguns segundos."}
    except Exception as e:
        print(f"Erro na ligação ao Ollama: {e}")
        return {"explanation": f"Erro de ligação ao Ollama: {str(e)}"}


# Servir o Frontend diretamente
#
# Only the directories below are public. This used to be a single
# `app.mount("/", StaticFiles(directory="."))`, which served the entire project
# root: `GET /main.py` returned this file, and `GET /.git/config` handed out the
# repository itself, history included. On loopback that is invisible; the moment
# this is hosted anywhere it is a full source-and-history leak.
#
# Listing the public directories explicitly inverts the default, so anything
# added to the project later is private until someone deliberately publishes it.
# The three files at the root that the page needs are served by name.
PUBLIC_DIRS = ("js", "objects", "samples")
PUBLIC_FILES = {
    "/": "index.html",
    "/index.html": "index.html",
    "/styles.css": "styles.css",
}


def _serve_root_file(name: str):
    async def handler():
        return FileResponse(BASE_DIR / name)
    return handler


for route, filename in PUBLIC_FILES.items():
    app.get(route, include_in_schema=False)(_serve_root_file(filename))

for directory in PUBLIC_DIRS:
    app.mount(f"/{directory}", StaticFiles(directory=BASE_DIR / directory), name=directory)