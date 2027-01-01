"""Регистрация и права участников на листе «Игроки»."""
import re
from threading import Lock
from urllib.parse import urlsplit

from werkzeug.security import check_password_hash, generate_password_hash

import google_sheets as sheets

_lock = Lock()
HASH_PREFIX = "kr-hash:"
WAITING = "Заявка на рассмотрении. Выбрать соту можно после одобрения мастером."


def vk_profile(value):
    raw = str(value or "").strip()
    if not raw or len(raw) > 1024 or not raw.isprintable():
        return ""
    try:
        url = urlsplit(raw if "://" in raw else "https://" + raw)
    except ValueError:
        return ""
    if url.scheme not in ("http", "https") or not re.fullmatch(
            r"(?:(?:m|www)\.)?vk\.(?:com|ru)", url.netloc.lower()):
        return ""
    slug = url.path.strip("/")
    if url.path not in ("/" + slug, "/" + slug + "/") or not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,99}", slug):
        return ""
    if re.fullmatch(r"(?:feed|im|login|away\.php|friends|settings|join|(?:club|public|event|wall|photo|video)-?\d+.*)", slug, re.I):
        return ""
    return "https://vk.com/" + slug


def directory():
    ws = sheets.get_worksheets()["players"]
    headers, *rows = ws.get_all_values()
    required = {"Player_ID", "Имя игрока", "Логин", "Пароль", "Цвет игрока",
                "Мастер", "Основной", "Одобрен", "ВК"}
    if not required.issubset(headers):
        raise RuntimeError("Проверьте заголовки листа «Игроки».")
    return ws, headers, [dict(zip(headers, row)) for row in rows]


def uid(row):
    return sheets.normalize_player_id(row.get("Player_ID"))


def rights(row):
    master = sheets.is_true_flag(row.get("Мастер"))
    return {"approved": sheets.is_true_flag(row.get("Одобрен")),
            "master": master, "primary": master and sheets.is_true_flag(row.get("Основной"))}


def account(records, player_id):
    return next((row for row in records if uid(row) == str(player_id)), {})


def access(player_id):
    return rights(account(directory()[2], player_id))


def authenticate(login, password):
    for row in directory()[2]:
        if not uid(row) or row.get("Логин", "").strip() != login:
            continue
        saved = row.get("Пароль", "")
        valid = (check_password_hash(saved[len(HASH_PREFIX):], password)
                 if saved.startswith(HASH_PREFIX) else saved == password)
        if valid and saved:
            return dict(player_id=uid(row), name=row["Имя игрока"],
                        color=row.get("Цвет игрока", ""), **rights(row))
    return None


def register(name, password, vk):
    name = name.strip()
    link = vk_profile(vk)
    if not name or len(name) > 80 or not name.isprintable():
        raise ValueError("Укажите имя длиной до 80 символов.")
    if not password.strip() or len(password) > 512:
        raise ValueError("Введите пароль длиной до 512 символов.")
    if not link:
        raise ValueError("Укажите ссылку на личную страницу ВК, например https://vk.com/id12345.")
    with _lock:
        ws, headers, records = directory()
        for row in records:
            if name.casefold() in (row.get("Логин", "").strip().casefold(),
                                   row.get("Имя игрока", "").strip().casefold()):
                raise ValueError("Это имя уже занято. Выберите другое.")
            if vk_profile(row.get("ВК")).casefold() == link.casefold():
                raise ValueError("Эта страница ВК уже указана в другой заявке или профиле.")
        number = max((int(uid(r)) for r in records if uid(r).isascii() and uid(r).isdigit()), default=-1) + 1
        index = next((i for i, r in enumerate(records, 2) if not any(
            r.get(k) for k in ("Player_ID", "Имя игрока", "Логин", "Пароль", "ВК"))
            and not any(rights(r).values())), len(records) + 2)
        values = {"Player_ID": number, "Имя игрока": name, "Логин": name, "ВК": link,
                  "Пароль": HASH_PREFIX + generate_password_hash(password),
                  "Мастер": False, "Одобрен": False, "Основной": False}
        if index > ws.row_count:
            ws.add_rows(100)
        ws.update(range_name=f"A{index}", values=[[values.get(k) for k in headers]], raw=True)


def decide(actor, target, action):
    with _lock:
        ws, headers, records = directory()
        role = rights(account(records, actor))
        if not role["master"] or (action == "promote" and not role["primary"]):
            raise PermissionError("Недостаточно прав.")
        row = account(records, target)
        if not row or actor == target or rights(row)["master"]:
            raise ValueError("Выберите игрока.")
        if action not in ("approve", "promote"):
            raise ValueError("Неизвестное действие.")
        index = records.index(row) + 2
        fields = ["Одобрен"] + (["Мастер"] if action == "promote" else [])
        ws.batch_update([{"range": sheets.gspread.utils.rowcol_to_a1(index, headers.index(key)+1),
                          "values": [[True]]} for key in fields], raw=True)
        sheets.invalidate_roster()
