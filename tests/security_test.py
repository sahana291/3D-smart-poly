"""Automated security & dual-database verification suite for SMARTPOLY."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import importlib
import io
import json
import logging
import os
from pathlib import Path
import posixpath
import sqlite3
import sys
import tempfile
import threading
import time
from urllib.parse import unquote, urlsplit

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


class _ASGIMessageResponse:
    def __init__(self, status_code: int, headers: list[tuple[bytes, bytes]], body: bytes):
        self.status_code = status_code
        self.headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in headers}
        self.content = body

    def json(self):
        return json.loads(self.content.decode("utf-8"))


class _PureASGIAppClient:
    """Zero-extra-dependency ASGI test client with persistent background loop for .venv."""

    def __init__(self, app):
        self.app = app
        self._loop = None
        self._thread = None
        self._lifespan_in = None
        self._lifespan_out = None
        self._lifespan_fut = None

    def __enter__(self):
        ready = threading.Event()

        def _run_loop():
            self._loop = asyncio.new_event_loop()
            asyncio.set_event_loop(self._loop)
            ready.set()
            self._loop.run_forever()
            self._loop.close()

        self._thread = threading.Thread(target=_run_loop, daemon=True)
        self._thread.start()
        ready.wait()

        async def _start_lifespan():
            self._lifespan_in = asyncio.Queue()
            self._lifespan_out = asyncio.Queue()
            scope = {"type": "lifespan", "asgi": {"version": "3.0"}}
            self._lifespan_task = asyncio.create_task(
                self.app(scope, self._lifespan_in.get, self._lifespan_out.put)
            )
            await self._lifespan_in.put({"type": "lifespan.startup"})
            msg = await self._lifespan_out.get()
            assert msg["type"] == "lifespan.startup.complete", f"Lifespan startup failed: {msg}"

        asyncio.run_coroutine_threadsafe(_start_lifespan(), self._loop).result(timeout=5)
        return self

    def __exit__(self, _exc_type, _exc, _tb):
        async def _stop_lifespan():
            await self._lifespan_in.put({"type": "lifespan.shutdown"})
            await self._lifespan_out.get()
            await self._lifespan_task

        try:
            asyncio.run_coroutine_threadsafe(_stop_lifespan(), self._loop).result(timeout=5)
        finally:
            self._loop.call_soon_threadsafe(self._loop.stop)
            self._thread.join(timeout=5)

    def request(self, method: str, url: str, headers=None, json_body=None, content=None):
        fut = asyncio.run_coroutine_threadsafe(
            self._async_request(method, url, headers=headers, json_body=json_body, content=content),
            self._loop,
        )
        return fut.result(timeout=5)

    def get(self, url: str, headers=None):
        return self.request("GET", url, headers=headers)

    def options(self, url: str, headers=None):
        return self.request("OPTIONS", url, headers=headers)

    def post(self, url: str, headers=None, json=None, content=None):
        return self.request("POST", url, headers=headers, json_body=json, content=content)

    def put(self, url: str, headers=None):
        return self.request("PUT", url, headers=headers)

    def delete(self, url: str, headers=None):
        return self.request("DELETE", url, headers=headers)

    async def _async_request(self, method: str, url: str, headers=None, json_body=None, content=None):
        parsed = urlsplit(url)
        norm_path = posixpath.normpath(unquote(parsed.path or "/"))
        if not norm_path.startswith("/"):
            norm_path = "/" + norm_path

        body_bytes = b""
        hdrs = {k.lower(): v for k, v in (headers or {}).items()}
        if json_body is not None:
            body_bytes = json.dumps(json_body).encode("utf-8")
            hdrs.setdefault("content-type", "application/json")
        elif content is not None:
            body_bytes = content if isinstance(content, bytes) else str(content).encode("utf-8")

        if body_bytes and "content-length" not in hdrs:
            hdrs["content-length"] = str(len(body_bytes))
        hdrs.setdefault("host", "testserver")

        raw_headers = [(k.encode("latin-1"), str(v).encode("latin-1")) for k, v in hdrs.items()]
        scope = {
            "type": "http",
            "asgi": {"version": "3.0"},
            "http_version": "1.1",
            "method": method.upper(),
            "scheme": "http",
            "path": norm_path,
            "raw_path": norm_path.encode("ascii", errors="ignore"),
            "query_string": parsed.query.encode("ascii", errors="ignore"),
            "root_path": "",
            "headers": raw_headers,
            "client": ("127.0.0.1", 50000),
            "server": ("testserver", 80),
        }

        delivered = False

        async def receive():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": body_bytes, "more_body": False}
            return {"type": "http.disconnect"}

        status_code = 500
        resp_headers = []
        resp_body = bytearray()

        async def send(message):
            nonlocal status_code, resp_headers
            if message["type"] == "http.response.start":
                status_code = message["status"]
                resp_headers = message.get("headers", [])
            elif message["type"] == "http.response.body":
                resp_body.extend(message.get("body", b""))

        await self.app(scope, receive, send)
        return _ASGIMessageResponse(status_code, resp_headers, bytes(resp_body))


def make_client(app):
    try:
        import httpx  # noqa: F401
        from fastapi.testclient import TestClient

        return TestClient(app)
    except ImportError:
        return _PureASGIAppClient(app)


def load_fresh_api(env_overrides: dict[str, str]):
    for key in [
        "SMARTPOLY_ENV",
        "SMARTPOLY_ADMIN_TOKEN",
        "SMARTPOLY_ALLOWED_ORIGINS",
        "SMARTPOLY_DB_PATH",
        "DATABASE_URL",
        "SMARTPOLY_PG_HOST",
        "SMARTPOLY_PG_PORT",
        "SMARTPOLY_PG_USER",
        "SMARTPOLY_PG_PASSWORD",
        "SMARTPOLY_PG_DATABASE",
        "SMARTPOLY_PG_SSLMODE",
        "PGHOST",
        "PGPORT",
        "PGUSER",
        "PGPASSWORD",
        "PGDATABASE",
        "PGSSLMODE",
        "SMARTPOLY_WRITE_RATE_LIMIT",
        "SMARTPOLY_READ_RATE_LIMIT",
        "SMARTPOLY_TRUST_PROXY",
        "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR",
        "SMARTPOLY_MAX_SENSOR_ROWS",
        "SMARTPOLY_RETENTION_HOURS",
        "SMARTPOLY_DB_POOL_MIN",
        "SMARTPOLY_DB_POOL_MAX",
        "SMARTPOLY_DB_POOL_TIMEOUT",
    ]:
        os.environ.pop(key, None)
    os.environ.update(env_overrides)

    for mod_name in ["api", "simulation_runner", "database"]:
        if mod_name in sys.modules:
            del sys.modules[mod_name]

    import database
    import simulation_runner
    import api

    importlib.reload(database)
    importlib.reload(simulation_runner)
    importlib.reload(api)
    return database, simulation_runner, api


class _FakePGCursor:
    def __init__(self, state: dict, lock: threading.Lock, pool=None, delay_s: float = 0.0):
        self.state = state
        self._lock = lock
        self._pool = pool
        self._delay_s = delay_s
        self.rowcount = 0
        self._last_rows = []
        self.executed = []
        self.is_closed = False

    def execute(self, sql, params=None):
        assert not self.is_closed, "Cannot execute on closed cursor"
        assert "?" not in sql, f"Postgres SQL must use %s placeholders, found '?': {sql}"
        if self._delay_s > 0:
            time.sleep(self._delay_s)
        self.executed.append((sql, params))
        norm = " ".join(sql.strip().lower().split())
        self._last_rows = []
        self.rowcount = 0

        with self._lock:
            if norm.startswith("select id from plant_growth"):
                self._last_rows = [{"id": 1}] if self.state["growth"] else []
            elif norm.startswith("insert into plant_growth"):
                now_dt = datetime.now(timezone.utc)
                self.state["growth"] = {
                    "id": 1,
                    "plant_type": "Tulsi",
                    "current_stage": "SEEDLING",
                    "stage_number": 1,
                    "growth_percentage": 0.0,
                    "simulated_height_cm": 2.5,
                    "scale_factor": 0.18,
                    "simulation_age_seconds": 0.0,
                    "simulation_start_timestamp": now_dt,
                    "last_growth_update": now_dt,
                    "next_growth_update": now_dt,
                    "reset_counter": int(params[-2]) if params and len(params) >= 2 and isinstance(params[-2], int) else 0,
                    "data_source": "ACCELERATED PLANT GROWTH SIMULATION",
                    "is_measured": False,
                }
                self.rowcount = 1
            elif norm.startswith("select coalesce(reset_counter, 0)"):
                rc = self.state["growth"]["reset_counter"] if self.state["growth"] else 0
                self._last_rows = [{"rc": rc}]
            elif norm.startswith("select * from plant_growth"):
                self._last_rows = [dict(self.state["growth"])] if self.state["growth"] else []
            elif norm.startswith("update plant_growth"):
                if self.state["growth"]:
                    self.state["growth"]["current_stage"] = params[1]
                self.rowcount = 1
            elif norm.startswith("insert into sensor_readings"):
                next_id = len(self.state["sensors"]) + 1
                self.state["sensors"].append(
                    {
                        "id": next_id,
                        "node_id": params[0],
                        "temperature": params[1],
                        "humidity": params[2],
                        "light": params[3],
                        "soil_moisture": params[4],
                        "fan_status": params[5],
                        "timestamp": datetime.now(timezone.utc),
                    }
                )
                self.rowcount = 1
            elif norm.startswith("select id, node_id,") and "from sensor_readings order by id desc limit 1" in norm:
                self._last_rows = [dict(self.state["sensors"][-1])] if self.state["sensors"] else []
            elif norm.startswith("select id, node_id,") and "from sensor_readings order by id desc limit %s" in norm:
                lim = int(params[0])
                self._last_rows = [dict(r) for r in reversed(self.state["sensors"])][:lim]
            elif norm.startswith("select key, value, updated_at from system_status"):
                self._last_rows = [dict(v) for v in self.state["status"].values()]
            elif norm == "set transaction read only":
                self.state["read_only_checked"] = True
            elif norm.startswith("select 1 as ok, current_database()"):
                self._last_rows = [{"ok": 1, "db_name": "postgres"}]
            elif norm.startswith("delete from sensor_readings where timestamp <"):
                self.rowcount = 0
            elif norm.startswith("delete from sensor_readings where id not in"):
                keep = int(params[0])
                if len(self.state["sensors"]) > keep:
                    removed = len(self.state["sensors"]) - keep
                    self.state["sensors"] = self.state["sensors"][-keep:]
                    self.rowcount = removed

    def executemany(self, sql, seq):
        for params in seq:
            self.execute(sql, params)
            if "insert into system_status" in sql.lower():
                with self._lock:
                    self.state["status"][params[0]] = {
                        "key": params[0],
                        "value": params[1],
                        "updated_at": datetime.now(timezone.utc),
                    }

    def fetchone(self):
        return self._last_rows[0] if self._last_rows else None

    def fetchall(self):
        return list(self._last_rows)

    def close(self):
        if not self.is_closed:
            self.is_closed = True
            if self._pool is not None:
                with self._pool._lock:
                    self._pool.open_cursors = max(0, self._pool.open_cursors - 1)


class _FakePGPool:
    def __init__(self, maxconn: int = 5, query_delay_s: float = 0.0, fail_cursor_once: bool = False):
        self.maxconn = maxconn
        self.query_delay_s = query_delay_s
        self.fail_cursor_once = fail_cursor_once
        self.state = {"sensors": [], "status": {}, "growth": None}
        self._lock = threading.Lock()
        self.checked_out = set()
        self.peak_checked_out = 0
        self.open_cursors = 0
        self.discarded_count = 0
        self.rollback_count = 0
        self.commit_count = 0
        self.closed = False

    class _Conn:
        def __init__(self, pool):
            self._pool = pool
            self.closed = 0

        def cursor(self, cursor_factory=None):
            with self._pool._lock:
                if self._pool.fail_cursor_once:
                    self._pool.fail_cursor_once = False
                    raise RuntimeError("Simulated cursor allocation failure")
                self._pool.open_cursors += 1
            return _FakePGCursor(
                self._pool.state, self._pool._lock, pool=self._pool, delay_s=self._pool.query_delay_s
            )

        def commit(self):
            with self._pool._lock:
                self._pool.commit_count += 1

        def rollback(self):
            with self._pool._lock:
                self._pool.rollback_count += 1

        def close(self):
            self.closed = 1

    def getconn(self):
        from psycopg2.pool import PoolError

        with self._lock:
            if len(self.checked_out) >= self.maxconn:
                raise PoolError("connection pool exhausted")
            conn = self._Conn(self)
            self.checked_out.add(id(conn))
            self.peak_checked_out = max(self.peak_checked_out, len(self.checked_out))
            return conn

    def putconn(self, conn, close=False):
        with self._lock:
            cid = id(conn)
            assert cid in self.checked_out, "Connection returned twice or not owned by pool!"
            self.checked_out.remove(cid)
            if close:
                conn.closed = 1
                self.discarded_count += 1

    def closeall(self):
        self.closed = True


def run_tests():
    saved_env = os.environ.copy()
    try:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            dev_db = tmp_path / "dev_smartpoly.db"

            # 1. DEVELOPMENT MODE TESTS (SQLite)
            db, _sim, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "development",
                    "SMARTPOLY_DB_PATH": str(dev_db),
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )
            assert db.get_db_backend() == "sqlite"
            db.create_table()
            db.set_system_metadata("SIMULATION", "sensor_simulator.py -> receiver.py")
            db.insert_sensor_data(
                {
                    "node_id": "ZONE_01",
                    "temperature": 33.4,
                    "humidity": 62.1,
                    "light": 1450,
                    "soil_moisture": 48.5,
                    "fan_status": "ON",
                }
            )

            # Verify SQLite WAL mode enabled
            conn = db.get_connection()
            journal = conn.execute("PRAGMA journal_mode").fetchone()[0]
            conn.close()
            assert journal.lower() == "wal", f"Expected WAL mode, got {journal}"
            print("PASS: SQLite WAL concurrency mode verified")

            with make_client(api_mod.app) as client:
                assert client.get("/docs").status_code == 200
                status_res = client.get("/api/system/status")
                assert status_res.status_code == 200
                status_json = status_res.json()
                assert "database_path" not in status_json
                assert status_json["database_backend"] == "sqlite"
                assert status_json["reset_requires_auth"] is False

                # Security headers check
                assert status_res.headers["x-content-type-options"] == "nosniff"
                assert status_res.headers["x-frame-options"] == "DENY"
                assert status_res.headers["referrer-policy"] == "strict-origin-when-cross-origin"
                assert status_res.headers["cache-control"] == "no-store"

                # Read telemetry & growth
                assert client.get("/api/sensors/latest").status_code == 200
                assert client.get("/api/sensors/history?limit=10").status_code == 200
                assert client.get("/api/plant/growth").status_code == 200

                # SQLi / malformed query param -> sanitized 422
                sqli_res = client.get("/api/sensors/history?limit=1%20OR%201=1")
                assert sqli_res.status_code == 422
                assert sqli_res.json() == {"detail": "Invalid request parameters."}

                # Method not allowed
                assert client.delete("/api/sensors/latest").status_code == 405
                assert client.put("/api/plant/growth/reset").status_code == 405

                # Path traversal
                assert client.get("/api/sensors/../../etc/passwd").status_code == 404

                # Dev reset works with 1 click
                r_dev = client.post("/api/plant/growth/reset")
                assert r_dev.status_code == 200

                # Unexpected body on reset rejected
                r_body = client.post("/api/plant/growth/reset", json={"unexpected": True})
                assert r_body.status_code == 400

                # Oversized body rejected (413)
                r_big = client.post("/api/plant/growth/reset", content=b"x" * 5000)
                assert r_big.status_code == 413
            print("PASS: Development mode endpoints, headers, SQLi/method/size checks verified")

            # Backup test
            backup_dir = tmp_path / "backups"
            snap = db.backup_database(backup_dir=backup_dir, retain=3)
            assert snap.exists()
            b_conn = sqlite3.connect(snap)
            count = b_conn.execute("SELECT COUNT(*) FROM sensor_readings").fetchone()[0]
            b_conn.close()
            assert count == 1
            print("PASS: SQLite online backup snapshot verified")

            # Payload validation (ESP32 strict bounds)
            valid_clean = db.validate_sensor_payload(
                {
                    "node_id": "ESP32_01",
                    "temperature": 29.5,
                    "humidity": 65,
                    "light": 1200,
                    "soil_moisture": 51.2,
                    "fan_status": "OFF",
                },
                strict_fields=True,
            )
            assert valid_clean["node_id"] == "ESP32_01"

            bad_payloads = [
                {"node_id": "../evil", "temperature": 25, "humidity": 50, "light": 1000, "soil_moisture": 40},
                {"temperature": float("nan"), "humidity": 50, "light": 1000, "soil_moisture": 40},
                {"temperature": 250.0, "humidity": 50, "light": 1000, "soil_moisture": 40},
                {"temperature": 25.0, "humidity": 120, "light": 1000, "soil_moisture": 40},
                {"temperature": 25.0, "humidity": 50, "light": 1000, "soil_moisture": -2},
                {"temperature": 25.0, "humidity": 50, "light": 1000, "soil_moisture": 40, "extra": "attack"},
                {"temperature": 25.0, "humidity": 50, "light": 1000, "soil_moisture": 40, "fan_status": "HACK"},
            ]
            for bad in bad_payloads:
                try:
                    db.validate_sensor_payload(bad, strict_fields=True)
                    raise AssertionError(f"Expected validation failure for {bad}")
                except ValueError:
                    pass
            print("PASS: ESP32 strict payload validation and bounds rejection verified")

            # 2. SENSOR RETENTION POLICY TESTS (SQLite)
            for idx in range(14):
                db.insert_sensor_data(
                    {
                        "node_id": "ZONE_01",
                        "temperature": 26.0 + idx * 0.2,
                        "humidity": 60.0,
                        "light": 1000,
                        "soil_moisture": 50.0,
                        "fan_status": "OFF",
                    }
                )
            assert db.prune_sensor_history(max_rows=0, retention_hours=0.0) == 0
            deleted_cap = db.prune_sensor_history(max_rows=5, retention_hours=0.0)
            assert deleted_cap == 10, f"Expected 10 deleted (15 total -> keep 5), got {deleted_cap}"
            remaining = db.get_recent_sensor_readings(limit=50)
            assert len(remaining) == 5

            old_ts = (datetime.now(timezone.utc) - timedelta(hours=12)).strftime("%Y-%m-%d %H:%M:%S")
            with db.db_cursor(commit=True) as (_c, cur):
                cur.execute(
                    "INSERT INTO sensor_readings (node_id, temperature, humidity, light, soil_moisture, fan_status, timestamp) "
                    "VALUES (?, ?, ?, ?, ?, ?, ?)",
                    ("ZONE_01", 29.0, 55.0, 800, 45.0, "OFF", old_ts),
                )
            deleted_age = db.prune_sensor_history(max_rows=0, retention_hours=2.0)
            assert deleted_age == 1, f"Expected 1 old row deleted, got {deleted_age}"
            print("PASS: Configurable sensor-history retention policy verified")

            # 3. PRODUCTION FAIL-CLOSED WITHOUT DATABASE_URL (NO SQLITE FALLBACK)
            db, _sim, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "SMARTPOLY_ADMIN_TOKEN": "super-strong-prod-token-9876543210abcdef",
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )
            assert db.get_db_backend() == "unconfigured"
            try:
                db.create_table()
                raise AssertionError("Expected RuntimeError when DATABASE_URL is missing in production")
            except RuntimeError as exc:
                assert "SQLite fallback is disabled" in str(exc)
            print("PASS: Production refuses SQLite fallback when DATABASE_URL is missing")

            # 4. PRODUCTION MODE WITH POSTGRESQL, CLOUDFLARE PAGES CORS & ADMIN TOKEN
            token = "super-strong-prod-token-9876543210abcdef"
            prod_pg_dsn = "postgresql://postgres.ref:prodSecret@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            db, _sim, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "SMARTPOLY_ADMIN_TOKEN": token,
                    "SMARTPOLY_ALLOWED_ORIGINS": '"https://3d-smart-poly.pages.dev/", *, https://smartpoly.example.com',
                    "DATABASE_URL": prod_pg_dsn,
                    "SMARTPOLY_WRITE_RATE_LIMIT": "3",
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "true",
                }
            )
            assert api_mod._resolve_allowed_origins() == [
                "https://3d-smart-poly.pages.dev",
                "https://smartpoly.example.com",
            ]
            # Verify CORSMiddleware is outermost (user_middleware[0]) and allow_credentials=False
            assert api_mod.app.user_middleware[0].cls.__name__ == "CORSMiddleware"
            assert api_mod.app.user_middleware[0].kwargs.get("allow_credentials") is False

            prod_fake_pool = _FakePGPool()
            db._PG_POOL = prod_fake_pool
            db._PG_POOL_DSN = db.normalize_postgres_dsn(prod_pg_dsn)
            db.create_table()
            db.insert_sensor_data(
                {
                    "node_id": "ZONE_01",
                    "temperature": 27.5,
                    "humidity": 60.0,
                    "light": 900,
                    "soil_moisture": 50.0,
                    "fan_status": "OFF",
                }
            )

            with make_client(api_mod.app) as client:
                # OpenAPI/Docs disabled in production
                assert client.get("/docs").status_code == 404
                assert client.get("/redoc").status_code == 404
                assert client.get("/openapi.json").status_code == 404

                # HSTS, strict API CSP & Cloudflare Pages CORS on all GET telemetry endpoints
                cf_origin = "https://3d-smart-poly.pages.dev"
                for path in ("/api/system/status", "/api/sensors/latest", "/api/sensors/history?limit=10", "/api/plant/growth"):
                    res = client.get(path, headers={"Origin": cf_origin})
                    assert res.status_code == 200, f"Unexpected status on {path}: {res.status_code}"
                    assert res.headers.get("access-control-allow-origin") == cf_origin
                    assert "Origin" in res.headers.get("vary", "")

                st = client.get("/api/system/status", headers={"Origin": cf_origin})
                assert st.json()["reset_requires_auth"] is True
                assert st.json()["database_backend"] == "postgres"
                assert "database_path" not in st.json()
                assert "strict-transport-security" in st.headers
                assert st.headers["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"

                st_custom = client.get("/api/system/status", headers={"Origin": "https://smartpoly.example.com"})
                assert st_custom.headers.get("access-control-allow-origin") == "https://smartpoly.example.com"

                # OPTIONS preflight checks (GET & POST with X-Admin-Token)
                opt_get = client.options(
                    "/api/sensors/latest",
                    headers={
                        "Origin": cf_origin,
                        "Access-Control-Request-Method": "GET",
                    },
                )
                assert opt_get.status_code == 200
                assert opt_get.headers.get("access-control-allow-origin") == cf_origin
                assert "GET" in opt_get.headers.get("access-control-allow-methods", "")

                opt_post = client.options(
                    "/api/plant/growth/reset",
                    headers={
                        "Origin": cf_origin,
                        "Access-Control-Request-Method": "POST",
                        "Access-Control-Request-Headers": "content-type,x-admin-token",
                    },
                )
                assert opt_post.status_code == 200
                assert opt_post.headers.get("access-control-allow-origin") == cf_origin
                assert "POST" in opt_post.headers.get("access-control-allow-methods", "")
                allow_hdrs = opt_post.headers.get("access-control-allow-headers", "").lower()
                assert "content-type" in allow_hdrs and "x-admin-token" in allow_hdrs

                # Disallowed origin blocked by CORS
                evil_st = client.get("/api/system/status", headers={"Origin": "https://evil.attacker"})
                assert "access-control-allow-origin" not in evil_st.headers

                # Unauthorized reset blocked (401)
                assert client.post("/api/plant/growth/reset").status_code == 401
                assert client.post("/api/plant/growth/reset", headers={"X-Admin-Token": "wrong"}).status_code == 401

                # Authorized reset succeeds (200)
                assert client.post("/api/plant/growth/reset", headers={"X-Admin-Token": token}).status_code == 200

                # Rate limit triggers (limit=3 -> 4th hit returns 429) and STILL preserves ACAO header!
                r_rl = client.post(
                    "/api/plant/growth/reset",
                    headers={"Origin": cf_origin, "X-Admin-Token": token},
                )
                assert r_rl.status_code == 429
                assert "retry-after" in r_rl.headers
                assert r_rl.headers.get("access-control-allow-origin") == cf_origin

                # Verify single managed background simulator started cleanly in production lifespan
                assert api_mod._SIMULATOR_ACTIVE is True
                time.sleep(0.25)
                assert len(db.get_recent_sensor_readings(limit=10)) >= 2
            assert api_mod._SIMULATOR_ACTIVE is False
            assert prod_fake_pool.closed is True
            print("PASS: Production mode OpenAPI disable, Cloudflare Pages CORS, auth, rate limit & managed simulator verified")

            # 5. PRODUCTION FAIL-CLOSED WITHOUT TOKEN
            db, _sim, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "DATABASE_URL": prod_pg_dsn,
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )
            db._PG_POOL = prod_fake_pool
            db._PG_POOL_DSN = db.normalize_postgres_dsn(prod_pg_dsn)
            with make_client(api_mod.app) as client:
                r_fc = client.post("/api/plant/growth/reset")
                assert r_fc.status_code == 403
            print("PASS: Production fail-closed reset (403 when admin token unset) verified")

            # 5. POSTGRESQL DUAL-ADAPTER, RESERVED-CHAR URI PARSING & CREDENTIAL ISOLATION
            bracket_dsn = (
                "postgresql://postgres.ref:[my-Pass]@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            )
            norm_bracket = db.normalize_postgres_dsn(bracket_dsn)
            assert norm_bracket == (
                "postgresql://postgres.ref:%5Bmy-Pass%5D@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            )
            assert db._resolve_pg_sslmode(bracket_dsn) == "require"
            assert db._resolve_pg_sslmode(bracket_dsn + "?sslmode=verify-full") is None

            complex_dsn = (
                "postgres://postgres.ref:p@ss#1:2[x]@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
            )
            norm_complex = db.normalize_postgres_dsn(complex_dsn)
            assert norm_complex == (
                "postgresql://postgres.ref:p%40ss%231%3A2%5Bx%5D@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
            )

            # Must not double-encode an already encoded password
            already_encoded_dsn = (
                "postgresql://postgres.ref:p%40ss%231%3A2%5Bx%5D@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            )
            assert db.normalize_postgres_dsn(already_encoded_dsn) == already_encoded_dsn

            # Separate credential builder must quote reserved chars once and preserve host/port
            built_uri = db.build_postgres_url(
                host="aws-1-ap-northeast-1.pooler.supabase.com",
                port=5432,
                user="postgres.ref",
                password="p@ss#1:2[x]",
                database="postgres",
                sslmode="require",
            )
            assert built_uri == (
                "postgresql://postgres.ref:p%40ss%231%3A2%5Bx%5D@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
            )
            assert db.build_postgres_url(
                host="aws-1-ap-northeast-1.pooler.supabase.com",
                port=5432,
                user="postgres.ref",
                password="p%40ss%231%3A2%5Bx%5D",
                database="postgres",
            ) == already_encoded_dsn

            # Password containing "sslmode=disable" must not bypass TLS requirement
            tricky_ssl_dsn = (
                "postgresql://postgres.ref:sslmode=disable@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            )
            assert db._resolve_pg_sslmode(tricky_ssl_dsn) == "require"

            pg_dsn = "postgresql://postgres.ref:super@secret#[pass]:1@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            db, sim_mod, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "SMARTPOLY_ADMIN_TOKEN": token,
                    "DATABASE_URL": pg_dsn,
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )
            assert db.get_db_backend() == "postgres"
            assert db._resolve_pg_sslmode(pg_dsn) == "require"
            assert db._resolve_pg_sslmode("postgresql://u:p@localhost:5432/db") == "prefer"
            print("PASS: PostgreSQL URI normalization (brackets, @, #, :, no double-encoding, SSL) verified")

            # Verify separate credential env-var URI construction uses quote(..., safe="")
            sep_db, _sep_sim, _sep_api = load_fresh_api(
                {
                    "SMARTPOLY_PG_HOST": "aws-1-ap-northeast-1.pooler.supabase.com",
                    "SMARTPOLY_PG_PORT": "5432",
                    "SMARTPOLY_PG_USER": "postgres.ref",
                    "SMARTPOLY_PG_PASSWORD": "[p@ss#1:2]",
                    "SMARTPOLY_PG_DATABASE": "postgres",
                }
            )
            assert sep_db._get_database_url() == (
                "postgresql://postgres.ref:%5Bp%40ss%231%3A2%5D@"
                "aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
            )
            print("PASS: Separate PG env-var URI builder verified")

            # Restore DATABASE_URL config with fake pool for full PG adapter checks
            db, sim_mod, api_mod = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "SMARTPOLY_ADMIN_TOKEN": token,
                    "DATABASE_URL": pg_dsn,
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )

            fake_pool = _FakePGPool()
            db._PG_POOL = fake_pool
            db._PG_POOL_DSN = db.normalize_postgres_dsn(pg_dsn)

            db.create_table()
            db.set_system_metadata("SIMULATION", "sensor_simulator.py -> api.py (managed)")
            db.insert_sensor_data(
                {"node_id": "ZONE_01", "temperature": 33.2, "humidity": 65.0, "light": 1400, "soil_moisture": 52.0, "fan_status": "ON"}
            )
            pg_latest = db.get_latest_sensor_reading()
            assert pg_latest["fan_status"] == "ON"
            assert isinstance(pg_latest["timestamp"], str) and pg_latest["timestamp"].endswith("+00:00")

            pg_growth = db.get_plant_growth()
            assert pg_growth["is_measured"] is False
            assert isinstance(pg_growth["simulation_start_timestamp"], str)

            # Retention SQL on PG adapter
            db.insert_sensor_data(
                {"node_id": "ZONE_01", "temperature": 27.1, "humidity": 61.0, "light": 1100, "soil_moisture": 50.0, "fan_status": "OFF"}
            )
            assert db.prune_sensor_history(max_rows=1, retention_hours=1.0) == 1

            # Verify real SimulationEngine fan hysteresis progression (armed after 60s)
            eng = sim_mod.SimulationEngine()
            eng.initialize_from_db()
            eng.simulation_age_seconds = 65.0
            eng.fan_status = "OFF"
            orig_gen = sim_mod.generate_sensor_data
            try:
                temps = iter([33.0, 30.0, 28.0, 30.0])
                sim_mod.generate_sensor_data = lambda: {
                    "node_id": "ZONE_01",
                    "temperature": next(temps),
                    "humidity": 60.0,
                    "light": 1200,
                    "soil_moisture": 50.0,
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }
                assert eng.step()["fan_status"] == "ON"
                assert eng.step()["fan_status"] == "ON"   # hold between 28 and 32
                assert eng.step()["fan_status"] == "OFF"
                assert eng.step()["fan_status"] == "OFF"  # hold between 28 and 32
            finally:
                sim_mod.generate_sensor_data = orig_gen

            with make_client(api_mod.app) as client:
                pg_st = client.get("/api/system/status")
                assert pg_st.status_code == 200
                body_text = pg_st.content.decode("utf-8")
                assert "super@secret" not in body_text
                assert "super%40secret" not in body_text
                assert "supabase.com" not in body_text
                assert pg_st.json()["database_backend"] == "postgres"
                assert client.get("/api/sensors/latest").status_code == 200
                assert client.get("/api/plant/growth").status_code == 200
            assert fake_pool.closed is True
            print("PASS: PostgreSQL dual-adapter (%s SQL, TIMESTAMPTZ normalization, SSL, pool shutdown, secret isolation) verified")

            # 6. MIGRATION DRY-RUN READ-ONLY CONNECTIVITY CHECKS
            if "migrate_sqlite_to_postgres" in sys.modules:
                del sys.modules["migrate_sqlite_to_postgres"]
            import migrate_sqlite_to_postgres

            # Case A: Dry-run with fake PG pool -> verifies read-only check executes without writes
            fake_pool.closed = False
            fake_pool.state["read_only_checked"] = False
            db._PG_POOL = fake_pool
            db._PG_POOL_DSN = db.normalize_postgres_dsn(pg_dsn)
            dry_pg = migrate_sqlite_to_postgres.migrate_sqlite_to_postgres(dev_db, dry_run=True)
            assert dry_pg["pg_connection_verified"] is True
            assert dry_pg["pg_check_status"] == "verified"
            assert fake_pool.state.get("read_only_checked") is True
            assert fake_pool.closed is True

            # Case B: Dry-run without DATABASE_URL -> explicitly reports not_configured
            db_no_pg, _s, _a = load_fresh_api({"SMARTPOLY_DB_PATH": str(dev_db)})
            importlib.reload(migrate_sqlite_to_postgres)
            dry_no_pg = migrate_sqlite_to_postgres.migrate_sqlite_to_postgres(dev_db, dry_run=True)
            assert dry_no_pg["pg_connection_verified"] is False
            assert dry_no_pg["pg_check_status"] == "not_configured"
            print("PASS: Migration --dry-run read-only PostgreSQL connectivity checks verified")

            # 7. POOL CONCURRENCY, EXCEPTION LEAK PREVENTION & EXHAUSTION LOGGING TESTS
            stress_pool = _FakePGPool(maxconn=2, query_delay_s=0.015)
            db_pg, sim_pg, api_pg = load_fresh_api(
                {
                    "SMARTPOLY_ENV": "production",
                    "SMARTPOLY_ADMIN_TOKEN": token,
                    "DATABASE_URL": pg_dsn,
                    "SMARTPOLY_DB_POOL_MIN": "1",
                    "SMARTPOLY_DB_POOL_MAX": "2",
                    "SMARTPOLY_DB_POOL_TIMEOUT": "3.0",
                    "SMARTPOLY_ENABLE_BACKGROUND_SIMULATOR": "false",
                }
            )
            db_pg._PG_POOL = stress_pool
            db_pg._PG_POOL_DSN = db_pg.normalize_postgres_dsn(pg_dsn)
            db_pg.create_table()
            db_pg.insert_sensor_data(
                {"node_id": "ZONE_01", "temperature": 31.2, "humidity": 60.0, "light": 1100, "soil_moisture": 48.0, "fan_status": "OFF"}
            )
            db_pg.set_system_metadata("SIMULATION", "sensor_simulator.py -> api.py (managed)")

            # Run 16 concurrent mixed reads + simulation ticks across maxconn=2 pool
            eng_stress = sim_pg.SimulationEngine()
            eng_stress.initialize_from_db()

            def _worker(idx: int):
                mode = idx % 4
                if mode == 0:
                    return api_pg.read_latest_sensor()["temperature"]
                if mode == 1:
                    return api_pg.read_system_status()["database_backend"]
                if mode == 2:
                    return api_pg.read_sensor_history(limit=5)["count"]
                return eng_stress.step()["fan_status"]

            with ThreadPoolExecutor(max_workers=12) as ex:
                results = list(ex.map(_worker, range(24)))
            assert len(results) == 24
            assert stress_pool.peak_checked_out <= 2
            assert len(stress_pool.checked_out) == 0, f"Connection leak detected: {stress_pool.checked_out}"
            assert stress_pool.open_cursors == 0, f"Cursor leak detected: {stress_pool.open_cursors}"
            assert db_pg._ACTIVE_CHECKOUTS == 0

            # Exception during cursor allocation AND exception inside SQL must still return connection & close cursor
            stress_pool.fail_cursor_once = True
            try:
                with db_pg.db_cursor(commit=False):
                    pass
                raise AssertionError("Expected simulated cursor failure")
            except RuntimeError:
                pass
            assert len(stress_pool.checked_out) == 0
            assert stress_pool.open_cursors == 0

            try:
                with db_pg.db_cursor(commit=True) as (_c, cur):
                    cur.execute("SELECT 1 AS ok, current_database() AS db_name")
                    raise ValueError("Simulated SQL processing error")
            except ValueError:
                pass
            assert len(stress_pool.checked_out) == 0
            assert stress_pool.open_cursors == 0
            assert stress_pool.rollback_count >= 1

            # Pool exhaustion timeout returns HTTP 503 and logs safely without exposing credentials
            os.environ["SMARTPOLY_DB_POOL_TIMEOUT"] = "0.25"
            log_stream = io.StringIO()
            log_handler = logging.StreamHandler(log_stream)
            db_pg.logger.addHandler(log_handler)
            hold_barrier = threading.Event()
            release_holders = threading.Event()
            holders_ready = 0
            holders_lock = threading.Lock()

            def _hold_conn():
                nonlocal holders_ready
                with db_pg.db_cursor(commit=False):
                    with holders_lock:
                        holders_ready += 1
                        if holders_ready == 2:
                            hold_barrier.set()
                    release_holders.wait(timeout=3.0)

            try:
                with make_client(api_pg.app) as client:
                    with ThreadPoolExecutor(max_workers=2) as hold_ex:
                        f1 = hold_ex.submit(_hold_conn)
                        f2 = hold_ex.submit(_hold_conn)
                        assert hold_barrier.wait(timeout=2.0), "Holders failed to acquire pool slots"
                        busy_res = client.get("/api/sensors/latest")
                        assert busy_res.status_code == 503
                        assert busy_res.json() == {"detail": "Database temporarily busy. Please retry."}
                        release_holders.set()
                        f1.result(timeout=2.0)
                        f2.result(timeout=2.0)
            finally:
                release_holders.set()
                db_pg.logger.removeHandler(log_handler)

            log_text = log_stream.getvalue()
            assert "pool exhausted" in log_text.lower()
            assert "super@secret" not in log_text
            assert "super%40secret" not in log_text
            assert "postgresql://" not in log_text
            assert len(stress_pool.checked_out) == 0
            assert stress_pool.open_cursors == 0
            assert stress_pool.closed is True
            print("PASS: Concurrent pool queue, exception return, 503 handling & safe exhaustion logs verified")

        print("ALL_SECURITY_TESTS_PASSED")
    finally:
        os.environ.clear()
        os.environ.update(saved_env)


if __name__ == "__main__":
    run_tests()
