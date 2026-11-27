from flask import Flask, render_template, request, jsonify, Response
from database import get_db_connection
from monitor import monitor_api
from psycopg2.extras import RealDictCursor
from psycopg2.errors import UniqueViolation
from apscheduler.schedulers.background import BackgroundScheduler
from contextlib import closing
from urllib.parse import urlsplit
from threading import Lock
import socket
import ipaddress
import csv
import io

app = Flask(__name__)
scheduler = BackgroundScheduler()
monitor_lock = Lock()


def query(sql, params=(), fetch=True):
    with closing(get_db_connection()) as conn:
        with conn:
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                cur.execute(sql, params)
                return cur.fetchall() if fetch else None


def valid_url(url):
    try:
        parsed = urlsplit(url)

        if parsed.scheme not in ("http", "https"):
            return False

        if not parsed.hostname or parsed.username or parsed.password:
            return False

        if parsed.port not in (None, 80, 443):
            return False

        addresses = socket.getaddrinfo(
            parsed.hostname, None
        )

        return bool(addresses) and all(
            ipaddress.ip_address(item[4][0]).is_global
            for item in addresses
        )

    except (ValueError, OSError):
        return False


def run_check(api_id, url):
    if not valid_url(url):
        raise ValueError("Only public HTTP/HTTPS APIs are allowed.")

    return monitor_api(api_id, url)


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/list")
def list_apis():
    rows = query("""
        SELECT a.*,
               COALESCE(l.status, 'PENDING') AS status,
               l.status_code,
               l.response_time,
               l.checked_at
        FROM apis a
        LEFT JOIN LATERAL (
            SELECT *
            FROM api_logs
            WHERE api_id = a.id
            ORDER BY checked_at DESC, id DESC
            LIMIT 1
        ) l ON TRUE
        ORDER BY a.id DESC
    """)

    return jsonify(rows)


@app.route("/api/add", methods=["POST"])
def add_api():
    data = request.get_json(silent=True) or {}

    name = str(data.get("name", "")).strip()
    url = str(data.get("url", "")).strip()

    try:
        interval = int(data.get("check_interval", 60))
    except (ValueError, TypeError):
        return jsonify(error="Invalid interval"), 400

    if not name or len(name) > 100:
        return jsonify(error="Enter a valid API name"), 400

    if len(url) > 2048 or not valid_url(url):
        return jsonify(error="Enter a valid public API URL"), 400

    if not 30 <= interval <= 86400:
        return jsonify(error="Interval must be 30-86400 seconds"), 400

    try:
        rows = query("""
            INSERT INTO apis (name, url, check_interval)
            VALUES (%s, %s, %s)
            RETURNING id
        """, (name, url, interval))

        return jsonify(
            message="API added successfully",
            id=rows[0]["id"]
        ), 201

    except UniqueViolation:
        return jsonify(error="API already exists"), 409


@app.route("/api/delete/<int:api_id>", methods=["DELETE"])
def delete_api(api_id):
    with monitor_lock:
        rows = query("""
            DELETE FROM apis
            WHERE id = %s
            RETURNING id
        """, (api_id,))

    if not rows:
        return jsonify(error="API not found"), 404

    return jsonify(message="API deleted successfully")


@app.route("/api/check/<int:api_id>", methods=["POST"])
def check_now(api_id):
    with monitor_lock:
        rows = query("""
            SELECT id, url FROM apis WHERE id = %s
        """, (api_id,))

        if not rows:
            return jsonify(error="API not found"), 404

        try:
            result = run_check(api_id, rows[0]["url"])
            return jsonify(result)

        except ValueError as e:
            return jsonify(error=str(e)), 400


@app.route("/api/history/<int:api_id>")
def history(api_id):
    rows = query("""
        SELECT *
        FROM api_logs
        WHERE api_id = %s
        ORDER BY checked_at DESC, id DESC
        LIMIT 100
    """, (api_id,))

    return jsonify(rows)


@app.route("/api/stats")
def stats():
    rows = query("""
        SELECT
            COUNT(*) AS total_checks,
            COUNT(*) FILTER (
                WHERE status = 'UP'
            ) AS successful_checks,
            COUNT(*) FILTER (
                WHERE status = 'DOWN'
            ) AS failed_checks,
            COALESCE(
                ROUND(AVG(response_time)::numeric, 2), 0
            ) AS average_response
        FROM api_logs
    """)

    result = dict(rows[0])

    result["average_response"] = float(
        result["average_response"]
    )

    total = result["total_checks"]
    successful = result["successful_checks"]

    result["uptime"] = round(
        successful / total * 100, 2
    ) if total else None

    result["total_apis"] = query("""
        SELECT COUNT(*) AS count FROM apis
    """)[0]["count"]

    return jsonify(result)


@app.route("/api/export")
def export_csv():
    rows = query("""
        SELECT a.name, l.status_code,
               l.response_time, l.status,
               l.checked_at
        FROM api_logs l
        JOIN apis a ON a.id = l.api_id
        ORDER BY l.checked_at DESC
    """)

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow([
        "API Name",
        "HTTP Status",
        "Response Time (ms)",
        "Status",
        "Checked At"
    ])

    for row in rows:
        name = row["name"]

        if name.lstrip().startswith(("=", "+", "-", "@")):
            name = "'" + name

        writer.writerow([
            name,
            row["status_code"],
            row["response_time"],
            row["status"],
            row["checked_at"]
        ])

    return Response(
        output.getvalue(),
        mimetype="text/csv",
        headers={
            "Content-Disposition":
            "attachment; filename=pulseapi_report.csv"
        }
    )


def automatic_monitoring():
    if not monitor_lock.acquire(blocking=False):
        return

    try:
        rows = query("""
            SELECT a.id, a.url
            FROM apis a
            LEFT JOIN LATERAL (
                SELECT MAX(checked_at) AS last_check
                FROM api_logs
                WHERE api_id = a.id
            ) l ON TRUE
            WHERE l.last_check IS NULL
               OR l.last_check <= CURRENT_TIMESTAMP
                  - a.check_interval * INTERVAL '1 second'
        """)

        for api in rows:
            try:
                run_check(api["id"], api["url"])
            except Exception:
                app.logger.exception(
                    "Automatic API check failed"
                )

    finally:
        monitor_lock.release()


if __name__ == "__main__":
    scheduler.add_job(
        automatic_monitoring,
        "interval",
        seconds=10,
        max_instances=1,
        coalesce=True
    )

    scheduler.start()

    try:
        app.run(
            host="127.0.0.1",
            port=5001,
            debug=False,
            use_reloader=False
        )
    finally:
        scheduler.shutdown(wait=False)