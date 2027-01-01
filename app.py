
import hashlib
from pathlib import Path
import os
import secrets
import accounts

from datetime import timedelta

from flask import (
    Flask,
    Response,
    abort,
    jsonify,
    render_template,
    request,
    redirect,
    url_for,
    session
)

from google_sheets import map_players, viewer_status

from master import master_bp
from player import player_bp


app = Flask(__name__)

app.secret_key = os.environ.get("FLASK_SECRET_KEY") or secrets.token_hex(32)

app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=(
        os.environ.get("SESSION_COOKIE_SECURE", "false").lower()
        == "true"
    ),
    PERMANENT_SESSION_LIFETIME=timedelta(hours=8)
)


# --------------------------------
# ПОДКЛЮЧЕНИЕ ПРОФИЛЕЙ
# --------------------------------

app.register_blueprint(master_bp)
app.register_blueprint(player_bp)


# --------------------------------
# ПРОВЕРКА АВТОРИЗАЦИИ
# --------------------------------

def is_logged_in():

    return session.get("player_id") is not None


def get_profile_url():

    if session.get("is_master") is True:
        return url_for("master.master")

    return url_for("player.player_page")


# Keep binary responses below the Serverless Containers limit, even with
# base64 transport overhead. All parts share a content-specific cache key.
MAP_FILE = Path(app.static_folder) / "art" / "map.webp"
MAP_PART_SIZE = 2_000_000
MAP_VERSION = hashlib.sha256(MAP_FILE.read_bytes()).hexdigest()[:20]
MAP_PART_COUNT = (MAP_FILE.stat().st_size + MAP_PART_SIZE - 1) // MAP_PART_SIZE


@app.template_global()
def map_part_urls():
    return [url_for("map_part", version=MAP_VERSION, index=i)
            for i in range(MAP_PART_COUNT)]


@app.get("/map-parts/<version>/<int:index>")
def map_part(version, index):
    if version != MAP_VERSION or not 0 <= index < MAP_PART_COUNT:
        abort(404)
    with MAP_FILE.open("rb") as source:
        source.seek(index * MAP_PART_SIZE)
        data = source.read(MAP_PART_SIZE)
    return Response(data, mimetype="application/octet-stream", headers={
        "Cache-Control": "public, max-age=31536000, immutable"
    })


# --------------------------------
# ГЛАВНАЯ СТРАНИЦА — ВХОД
# --------------------------------

@app.route("/")
def index():

    if is_logged_in():
        return redirect(get_profile_url())

    return render_template("index.html", registered=session.pop("registered", ""))


# --------------------------------
# ОБРАБОТКА ВХОДА
# --------------------------------

@app.route("/register", methods=["GET", "POST"])
def register():
    if is_logged_in():
        return redirect(get_profile_url())
    if request.method == "GET":
        return render_template("index.html", registering=True)
    name = request.form.get("login", "").strip()
    vk = request.form.get("vk", "")
    try:
        accounts.register(name, request.form.get("password", ""), vk)
    except ValueError as exc:
        return render_template("index.html", registering=True, error=str(exc), name=name, vk=vk), 400
    except Exception:
        return render_template("index.html", registering=True, name=name, vk=vk,
                               error="Не удалось подтвердить регистрацию. Проверьте вход или повторите позже."), 503
    session["registered"] = name
    return redirect(url_for("index"))


@app.route("/login", methods=["POST"])
def login():

    login_value = request.form.get("login", "").strip()
    password_value = request.form.get("password", "")

    if not login_value or not password_value:

        return render_template(
            "index.html",
            error="Введите логин и пароль."
        )

    try:

        player = accounts.authenticate(login_value, password_value)
        is_master = bool(player and player["master"])

    except Exception:

        app.logger.exception(
            "Ошибка проверки данных авторизации"
        )

        return render_template(
            "index.html",
            error="Не удалось проверить данные. Попробуйте позже."
        ), 500

    if player is None:

        return render_template(
            "index.html",
            error="Неверный логин или пароль."
        )

    if not player["player_id"]:

        return render_template(
            "index.html",
            error="У аккаунта не указан Player_ID."
        )

    session.clear()

    session["player_id"] = player["player_id"]
    session["player_name"] = player["name"]
    session["is_master"] = is_master
    if is_master:
        session["master_color"] = player.get("color", "")
    session.permanent = True

    return redirect(get_profile_url())


# --------------------------------
# ПОЗИЦИИ ИГРОКОВ
# --------------------------------

@app.get("/api/map/players")
def get_map_players():
    if not is_logged_in():
        return jsonify(success=False), 401
    try:
        players = map_players(session["player_id"])
    except Exception:
        app.logger.exception("Ошибка обновления позиций игроков")
        return jsonify(success=False), 503
    response = jsonify(success=True, players=players, viewer=viewer_status(session["player_id"]))
    response.headers["Cache-Control"] = "private, no-store"
    return response


@app.route("/logout")
def logout():

    session.clear()

    return redirect(url_for("index"))


# --------------------------------
# ЗАПУСК ПРИЛОЖЕНИЯ
# --------------------------------

if __name__ == "__main__":

    app.run(
        debug=True,
        use_reloader=False
    )
