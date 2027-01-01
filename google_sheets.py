import os
import time
import json
import requests
from threading import Lock

from datetime import datetime
from pathlib import Path
from functools import lru_cache

import gspread



# --------------------------------
# НАСТРОЙКИ
# --------------------------------

BASE_DIR = Path(__file__).resolve().parent

CREDENTIALS_FILE = Path(
    os.environ.get(
        "GOOGLE_APPLICATION_CREDENTIALS",
        BASE_DIR / "service_account.json"
    )
)

# JSON авторизации из переменной окружения.
# В Yandex Cloud передаётся напрямую в настройках контейнера.

CREDENTIALS_JSON = os.environ.get(
    "GOOGLE_SERVICE_ACCOUNT_JSON"
)

SPREADSHEET_ID = "198xm5KrUsmvhweVEzz_ka487uVrxTMrq2WpEQapCPQk"

MAP_COLUMNS = 18
MAP_ROWS = 12
FINISHES = frozenset("40 64 87 117 169".split())
CHOICES = frozenset("23 50 81 93 105 133 172".split())
ROUTE_CELLS = 7
ROUTE_MOVES = ROUTE_CELLS - 1  # Стартовая сота уже входит в маршрут.

CONNECTION_ATTEMPTS = 3
CONNECTION_RETRY_DELAY = 2


# --------------------------------
# ПОДКЛЮЧЕНИЕ К GOOGLE SHEETS
# --------------------------------

@lru_cache(maxsize=1)
def connect_to_google_sheets():

    last_error = None

    for attempt in range(1, CONNECTION_ATTEMPTS + 1):

        try:

            # Облачный вариант: JSON из переменной окружения

            if CREDENTIALS_JSON:

                credentials = json.loads(CREDENTIALS_JSON)

                client = gspread.service_account_from_dict(
                    credentials
                )

            # Локальный вариант: JSON-файл

            else:

                if not CREDENTIALS_FILE.exists():
                    raise FileNotFoundError(
                        f"Не найден файл авторизации: {CREDENTIALS_FILE}"
                    )

                client = gspread.service_account(
                    filename=str(CREDENTIALS_FILE)
                )

            # Тайм-аут: 10 секунд на подключение, 30 секунд на ответ

            client.set_timeout((10, 30))

            return client.open_by_key(SPREADSHEET_ID)

        except Exception as error:

            last_error = error

            print(
                f"Ошибка подключения к Google Sheets "
                f"(попытка {attempt}/{CONNECTION_ATTEMPTS}): {error}"
            )

            if attempt < CONNECTION_ATTEMPTS:
                time.sleep(CONNECTION_RETRY_DELAY * attempt)

    raise last_error


# --------------------------------
# ЧТЕНИЕ GOOGLE SHEETS С ПОВТОРАМИ
# --------------------------------

def get_all_records_with_retry(worksheet):

    last_error = None

    for attempt in range(1, CONNECTION_ATTEMPTS + 1):

        try:

            return worksheet.get_all_records()

        except requests.exceptions.RequestException as error:

            last_error = error

            print(
                f"Ошибка чтения листа «{worksheet.title}» "
                f"(попытка {attempt}/{CONNECTION_ATTEMPTS}): {error}"
            )

            if attempt < CONNECTION_ATTEMPTS:
                time.sleep(CONNECTION_RETRY_DELAY * attempt)

    raise last_error

# --------------------------------
# ПОЛУЧЕНИЕ ЛИСТОВ
# --------------------------------

@lru_cache(maxsize=1)
def get_worksheets():

    spreadsheet = connect_to_google_sheets()

    sheets = {sheet.title: sheet for sheet in spreadsheet.worksheets()}
    return {
        "players": sheets["Игроки"],
        "cells": sheets["Клетки"],
        "game_data": sheets["Игровые данные"],
        "tasks": sheets["Задания"],
        "paths": sheets["Пути"]
    }


# --------------------------------
# ПРОВЕРКА ЛОГИЧЕСКОГО ЗНАЧЕНИЯ
# --------------------------------

def is_true_flag(value):

    if isinstance(value, bool):
        return value

    return str(value).strip().upper() in (
        "TRUE",
        "1",
        "ДА",
        "YES"
    )


# --------------------------------
# ПРОВЕРКА ФЛАГА МАСТЕРА
# --------------------------------

def is_master_flag(value):

    return is_true_flag(value)


# --------------------------------
# НОРМАЛИЗАЦИЯ PLAYER_ID
# --------------------------------

def normalize_player_id(value):

    if value is None:
        return ""

    result = str(value).strip()

    if result.endswith(".0"):
        result = result[:-2]

    return result

# --------------------------------
# ПОИСК ПЕРВОЙ СВОБОДНОЙ СТРОКИ
# --------------------------------

def next_row(records):
    # Строки с пустыми ключами могут содержать флажки FALSE.
    for index, record in enumerate(records, 2):
        if not any(str(record.get(key, "")).strip() for key in ("Player_ID", "Cell_ID")):
            return index
    return len(records) + 2


def find_master_by_credentials(login, password):

    worksheets = get_worksheets()
    worksheet = worksheets["players"]

    records = get_all_records_with_retry(worksheet)

    for record in records:

        player_login = str(
            record.get("Логин", "")
        ).strip()

        player_password = str(
            record.get("Пароль", "")
        )

        if (
            player_login == login
            and player_password == password
            and is_master_flag(record.get("Мастер", False))
        ):

            return {
                "player_id": normalize_player_id(
                    record.get("Player_ID", "")
                ),
                "color": str(record.get("Цвет игрока") or "").strip(),
                "name": str(
                    record.get("Имя игрока", "")
                ).strip()
            }

    return None


# --------------------------------
# ЗАГРУЗКА СПИСКА ИГРОКОВ ДЛЯ МАСТЕРА
# --------------------------------

def load_master_players(current_player_id):

    worksheets = get_worksheets()

    player_records = worksheets["players"].get_all_records()
    task_records = worksheets["tasks"].get_all_records()

    current_player_id = normalize_player_id(
        current_player_id
    )

    submitted_counts = {}
    rejected_counts = {}

    for task in task_records:

        player_id = normalize_player_id(
            task.get("Player_ID", "")
        )

        if not player_id:
            continue

        is_submitted = is_true_flag(
            task.get("Сдано", False)
        )

        is_rejected = is_true_flag(
            task.get("Отклонено", False)
        )

        if is_submitted:

            submitted_counts[player_id] = (
                submitted_counts.get(player_id, 0) + 1
            )

        if is_rejected:

            rejected_counts[player_id] = (
                rejected_counts.get(player_id, 0) + 1
            )

    players = []

    for record in player_records:

        player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        if not player_id:
            continue

        if player_id == current_player_id:
            continue

        name = str(
            record.get("Имя игрока", "")
        ).strip()

        if not name:
            name = f"Игрок {player_id}"

        color = str(
            record.get("Цвет игрока", "")
        ).strip()

        is_master = is_master_flag(
            record.get("Мастер", False)
        )

        players.append({
            "player_id": player_id,
            "name": name,
            "is_master": is_master,
            "color": color if color else "#ffffff",
            "accepted_count": submitted_counts.get(player_id, 0),
            "pending_count": rejected_counts.get(player_id, 0)
        })

    return players


# --------------------------------
# ЗАГРУЗКА КЛЕТОК
# --------------------------------

def variants(record):
    cid = str(record["Cell_ID"]).strip()
    if cid not in CHOICES:
        return {}
    return {f"{cid}.{i}": str(record.get(f"Задание {i}") or "").strip()
            for i in (1, 2)}


def assignment(cell, variant):
    if not cell:
        return "Текст задания не найден."
    if variant:
        return f"{variant} — " + cell["variants"].get(variant, "Текст задания не найден.")
    return cell["original_task"]


def load_cells(records=None):
    if records is None:
        records = get_worksheets()["cells"].get_all_records()

    cells = []

    for record in records:

        options = variants(record)
        original = str(record.get("Задание") or "").strip()
        cells.append({
            "original_task": original,
            "variants": options,
            "cell_id": record["Cell_ID"],
            "column": record["Столбец"],
            "row": record["Строка"],
            "task_title": str(record.get("Название задания") or "").strip(),
            "task": "\n\n".join(f"{key} — {value}" for key, value in options.items())
                    if options else original
        })

    if len(cells) != MAP_COLUMNS * MAP_ROWS:
        raise ValueError(
            f"Ожидалось {MAP_COLUMNS * MAP_ROWS} клеток, "
            f"получено {len(cells)}."
        )

    return cells


# --------------------------------
# ЗАГРУЗКА СПИСКА МАСТЕРОВ
# --------------------------------

def load_player_masters():

    worksheets = get_worksheets()

    records = worksheets["players"].get_all_records()

    masters = []

    for record in records:

        if not is_master_flag(record.get("Мастер", False)):
            continue

        player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        if not player_id:
            continue

        name = str(
            record.get("Имя игрока", "")
        ).strip()

        if not name:
            name = f"Мастер {player_id}"

        masters.append({
            "player_id": player_id,
            "name": name,
            "color": str(
                record.get("Цвет игрока", "")
            ).strip() or "#ffffff"
        })

    return masters


# --------------------------------
# ЗАГРУЗКА ЛИЧНЫХ ЗАДАНИЙ УЧАСТНИКА
# --------------------------------

def read_game_tables():
    # Один свежий снимок для проверки хода, выбора строк и ответа игроку.
    names = ("Пути", "Задания", "Клетки")
    result = connect_to_google_sheets().values_batch_get(
        [f"'{name}'" for name in names]
    )
    tables = {}
    for name, sheet in zip(names, result["valueRanges"], strict=True):
        values = sheet.get("values", [])
        if not values or not values[0]:
            raise ValueError(f"В листе «{name}» нет заголовков.")
        headers = values[0]
        if len(set(headers)) != len(headers):
            raise ValueError(f"В листе «{name}» повторяются заголовки.")
        # Sheets не возвращает пустые ячейки в конце строки.
        records = [dict(zip(headers, row)) for row in values[1:]]
        tables[name] = (headers, records)
    return tables


def player_state(player_id, tables):
    path = load_player_path(player_id, tables["Пути"][1])
    tasks = build_player_tasks(
        player_id, path, tables["Задания"][1], tables["Клетки"][1]
    )
    current = path["current_cell_id"]
    choices = {}
    cells = load_cells(tables["Клетки"][1])
    finish = route_finish(path, cells)
    starts = route_plans(cells) if current is None else {}
    if current is None:
        choices = {str(c["cell_id"]): c["variants"] for c in cells
                   if c["variants"] and str(c["cell_id"]) in starts}
    elif current != finish and tasks and tasks[-1]["submitted"]:
        origin = next((c for c in cells if str(c["cell_id"]) == current), None)
        if origin:
            choices = {str(c["cell_id"]): c["variants"] for c in cells
                       if c["variants"] and str(c["cell_id"]) not in path["visited_cells"]
                       and are_cells_neighbors(origin, c)}
    return {**path, "tasks": tasks, "count": len(tasks), "starts": sorted(starts, key=int),
            "routes": starts, "finish": finish, "choices": choices}


def build_player_tasks(player_id, player_path, task_records, cell_records):
    player_id = normalize_player_id(player_id)
    path = player_path["path"]

    if not path:
        return []

    # Cell_ID в порядке прохождения маршрута

    route_cell_ids = [
        str(item["cell_id"]).strip()
        for item in path
        if str(item["cell_id"]).strip()
    ]

    # Создаём словарь текстов заданий по Cell_ID

    cell_tasks = {normalize_player_id(r["Cell_ID"]): r for r in cell_records}

    # Создаём словарь записей заданий игрока

    player_tasks = {}

    for record in task_records:

        task_player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        if task_player_id != player_id:
            continue

        cell_id = normalize_player_id(
            record.get("Cell_ID", "")
        )

        if cell_id:
            player_tasks[cell_id] = record

    # Формируем список строго по маршруту из листа «Пути»

    tasks = []

    for cell_id in route_cell_ids:

        record = player_tasks.get(cell_id)

        if record is None:
            continue

        task_url = str(
            record.get("Ссылка на задание", "")
        ).strip()

        accepted_date = str(
            record.get("Дата принятия", "")
        ).strip()

        submitted_date = str(
            record.get("Дата сдачи", "")
        ).strip()

        is_submitted = is_true_flag(
            record.get("Сдано", False)
        )

        is_accepted = is_true_flag(
            record.get("Принято", False)
        )

        is_rejected = is_true_flag(record.get("Отклонено", False))

        if is_rejected:
           status = "Отклонено"

        elif is_submitted and is_accepted:
            status = "Выполнено"
        
        elif is_submitted:
            status = "Ожидает проверки"
            
        else:
            status = "В работе"

        source = cell_tasks.get(cell_id, {})
        variant = str(record.get("Вариант") or "").strip()
        title = str(source.get("Название задания") or "").strip()
        tasks.append({
            "cell_id": cell_id,
            "variant": variant,
            "task_title": f"{variant} · {title or 'Сота ' + cell_id}" if variant else title,
            "task_text": variants(source).get(variant, "") if variant and source
                         else str(source.get("Задание") or "").strip(),
            "task_url": task_url,
            "accepted_date": accepted_date,
            "submitted_date": submitted_date,
            "submitted": is_submitted,
            "accepted": is_accepted,
            "rejected": is_rejected,
            "status": status
        })

    return tasks




# --------------------------------
# ПОИСК ИГРОКА ПО ЛОГИНУ И ПАРОЛЮ
# --------------------------------

def find_player_by_credentials(login, password):

    worksheets = get_worksheets()
    records = worksheets["players"].get_all_records()

    for record in records:

        player_login = str(
            record.get("Логин", "")
        ).strip()

        player_password = str(
            record.get("Пароль", "")
        )

        if (
            player_login == login
            and player_password == password
            and not is_master_flag(record.get("Мастер", False))
        ):

            return {
                "player_id": normalize_player_id(
                    record.get("Player_ID", "")
                ),
                "name": str(
                    record.get("Имя игрока", "")
                ).strip()
            }

    return None

# --------------------------------
# ПАЛИТРА ЦВЕТОВ ИГРОКА
# --------------------------------

PLAYER_COLORS = [
    "#F44336", "#E91E63", "#9C27B0", "#673AB7",
    "#3F51B5", "#2196F3", "#03A9F4", "#00BCD4",
    "#009688", "#4CAF50", "#8BC34A", "#CDDC39",
    "#FFEB3B", "#FFC107", "#FF9800", "#FF5722",
    "#795548", "#9E9E9E", "#607D8B", "#263238",
    "#B71C1C", "#880E4F", "#4A148C", "#311B92",
    "#1A237E", "#0D47A1", "#01579B", "#006064",
    "#004D40", "#1B5E20", "#33691E", "#827717",
    "#F9A825", "#E65100", "#BF360C", "#455A64"
]


# --------------------------------
# ПОЛУЧЕНИЕ ЦВЕТА ИГРОКА
# --------------------------------


def load_player_color(player_id):

    worksheet = get_worksheets()["players"]

    normalized_id = normalize_player_id(player_id)

    records = worksheet.get_all_records()

    for record in records:

        record_player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        if record_player_id == normalized_id:

            return str(
                record.get("Цвет игрока", "") or ""
            ).strip()

    raise ValueError(
        f"Игрок с Player_ID {normalized_id} не найден."
    )



# --------------------------------
# ПОЗИЦИИ НА КАРТЕ
# --------------------------------

# Все вкладки одного процесса читают один снимок. Успешные ходы и смена
# цвета обновляют его сразу. Периодическое чтение учитывает ручные правки.
_positions_lock = Lock()
_roster = None
_positions = {}
_refresh_at = 0


def read_positions():
    result = connect_to_google_sheets().values_batch_get(
        ["'Игроки'!A:D", "'Пути'"]
    )
    players, paths = [item["values"] for item in result["valueRanges"]]
    if not {"Player_ID", "Имя игрока", "Цвет игрока", "Мастер"} <= set(players[0]):
        raise ValueError("Проверьте столбцы A:D листа «Игроки».")
    roster = {}
    for row in players[1:]:
        data = dict(zip(players[0], row))
        uid = normalize_player_id(data.get("Player_ID"))
        if uid and not is_master_flag(data.get("Мастер")):
            roster[uid] = {
                "name": str(data.get("Имя игрока", "")).strip() or "Игрок",
                "color": str(data.get("Цвет игрока", "")).strip() or "#ffffff"
            }

    positions = {}
    for index, row in enumerate(paths[1:], 2):
        data = dict(zip(paths[0], row))
        uid = normalize_player_id(data.get("Player_ID"))
        if uid not in roster:
            continue
        try:
            order = int(data["Порядок"])
            cell = int(data["Cell_ID"])
        except (ValueError, KeyError, TypeError):
            continue
        if uid not in positions or order >= positions[uid]["order"]:
            positions[uid] = {
                "cell_id": str(cell), "order": order,
                "arrival": (str(data.get("Дата перехода", "")), index)
            }
    return roster, positions


def update_position(uid, *, color=None, position=None):
    global _refresh_at
    with _positions_lock:
        if _roster is None or uid not in _roster:
            _refresh_at = 0
            return
        if color is not None:
            _roster[uid]["color"] = color
        if position is not None:
            _positions[uid] = position


def map_players(viewer_id):
    global _roster, _positions, _refresh_at
    with _positions_lock:
        if time.monotonic() >= _refresh_at:
            try:
                _roster, _positions = read_positions()
            except Exception:
                # Не повторять запрос к Sheets при каждом опросе браузера.
                _refresh_at = time.monotonic() + 60
                raise
            _refresh_at = time.monotonic() + 15
        if _roster is None:
            raise RuntimeError("Позиции игроков временно недоступны.")
        viewer_id = normalize_player_id(viewer_id)
        ordered = sorted(_positions.items(), key=lambda item: item[1]["arrival"])
        return [
            {**_roster[uid], "cell_id": pos["cell_id"], "order": pos["order"]}
            for uid, pos in ordered if uid != viewer_id
        ]


def save_player_color(player_id, color):

    color = str(color).strip().upper()

    if color not in PLAYER_COLORS:
        raise ValueError("Недопустимый цвет.")

    worksheet = get_worksheets()["players"]

    headers = worksheet.row_values(1)

    try:
        player_id_column = headers.index("Player_ID") + 1
        color_column = headers.index("Цвет игрока") + 1
    except ValueError:
        raise ValueError(
            "В листе «Игроки» отсутствует столбец Player_ID "
            "или Цвет игрока."
        )

    player_ids = worksheet.col_values(player_id_column)

    normalized_id = normalize_player_id(player_id)

    for row_number, value in enumerate(player_ids[1:], start=2):

        if normalize_player_id(value) == normalized_id:

            worksheet.update_cell(
                row_number,
                color_column,
                color
            )

            update_position(normalized_id, color=color)
            return color

    raise ValueError(
        f"Игрок с Player_ID {normalized_id} не найден."
    )


# --------------------------------
# ЗАГРУЗКА МАРШРУТА ИГРОКА
# --------------------------------

def load_player_path(player_id, records=None):
    if records is None:
        records = get_worksheets()["paths"].get_all_records()

    player_id = normalize_player_id(player_id)

    path = []

    for record in records:

        record_player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        if record_player_id != player_id:
            continue

        path.append({
            "order": int(record.get("Порядок", 0)),
            "cell_id": str(record.get("Cell_ID", "")).strip(),
            "date": str(record.get("Дата перехода", "")).strip()
        })

    path.sort(key=lambda item: item["order"])

    current_cell_id = (
        path[-1]["cell_id"] if path else None
    )

    return {
        "path": path,
        "current_cell_id": current_cell_id,
        "visited_cells": [
            item["cell_id"] for item in path
        ]
    }


# --------------------------------
# ПРОВЕРКА СОСЕДСТВА КЛЕТОК
# --------------------------------

def are_cells_neighbors(current_cell, target_cell):

    current_column = int(current_cell["column"])
    current_row = int(current_cell["row"])

    target_column = int(target_cell["column"])
    target_row = int(target_cell["row"])

    row_difference = target_row - current_row
    column_difference = target_column - current_column

    # Соседство в пределах одной строки

    if row_difference == 0:
        return abs(column_difference) == 1

    # Соседство по диагонали

    if abs(row_difference) != 1:
        return False

    # Нечётная строка (нумерация с 1):
    # соседние строки имеют клетки с колонками c и c-1.

    if current_row % 2 == 1:
        return column_difference in (0, -1)

    # Чётная строка:
    # соседние строки имеют клетки с колонками c и c+1.

    return column_difference in (0, 1)


# --------------------------------
# ПЕРЕХОД ИГРОКА НА НОВУЮ КЛЕТКУ
# --------------------------------


# --------------------------------
# ЗАПИСЬ ТОЧКИ В МАРШРУТ ИГРОКА
# --------------------------------

# В одном процессе две одновременные заявки не займут одну строку.
_move_lock = Lock()


def route_plans(cells, *, existing_start=None):
    # На полной карте чётные строки сдвинуты вправо. В кубических координатах
    # самая большая разность по трём осям равна длине кратчайшего пути в ходах.
    coords = {}
    for cell in cells:
        z = int(cell["row"]) - 1
        x = int(cell["column"]) - 1 - z // 2
        coords[str(cell["cell_id"])] = (x, -x-z, z)

    plans = {}
    for cid, pos in coords.items():
        if cid in FINISHES or (existing_start is not None and cid != existing_start):
            continue
        candidates = []
        for end in FINISHES:
            moves = max(abs(a-b) for a, b in zip(pos, coords[end]))
            # Уже начатые маршруты сохраняют прежнюю цель, даже если путь длиннее.
            if moves == ROUTE_MOVES or (cid == existing_start and moves > ROUTE_MOVES):
                candidates.append((moves, int(end)))
        if candidates:
            # При равенстве расстояний всегда выбираем меньший номер.
            moves, end = min(candidates)
            plans[cid] = {"finish": str(end), "length": moves + 1}
    return plans


def route_finish(path, cells):
    if not path["path"]:
        return None
    start = path["path"][0]["cell_id"]
    # Сохраняем завершённый статус старых маршрутов со стартом на крестике.
    if start in FINISHES:
        return start
    return route_plans(cells, existing_start=start)[start]["finish"]


def select_player_start_cell(player_id, cell_id, variant=""):
    return save_move(player_id, cell_id, start=True, variant=variant)


def move_player_to_cell(player_id, target_cell_id, variant=""):
    return save_move(player_id, target_cell_id, start=False, variant=variant)


def validate_move(player_id, target_cell_id, player_path, task_records, cells):
    current_cell_id = player_path["current_cell_id"]

    if current_cell_id is None:
        raise ValueError(
            "Сначала выберите стартовую клетку."
        )

    if current_cell_id == route_finish(player_path, cells):
        raise ValueError("Вы уже достигли финиша.")

    # Проверяем, отправлено ли задание текущей клетки

    current_task = None

    for record in task_records:

        record_player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        record_cell_id = str(
            record.get("Cell_ID", "")
        ).strip()

        if (
            record_player_id == player_id
            and record_cell_id == current_cell_id
        ):
            current_task = record
            break

    if current_task is None:
        raise ValueError(
            "Для текущей клетки не найдено задание."
        )

    if not is_true_flag(current_task.get("Сдано", False)):
        raise ValueError(
            "Сначала отправьте задание текущей клетки."
        )

    # Запрещаем повторное посещение

    if target_cell_id in player_path["visited_cells"]:
        raise ValueError(
            "Эта клетка уже была посещена."
        )

    # Находим текущую и выбранную клетки

    current_cell = None
    target_cell = None

    for cell in cells:

        cell_id = str(cell["cell_id"]).strip()

        if cell_id == current_cell_id:
            current_cell = cell

        if cell_id == target_cell_id:
            target_cell = cell

    if current_cell is None:
        raise ValueError(
            "Текущая клетка игрока не найдена."
        )

    if target_cell is None:
        raise ValueError(
            "Выбранная клетка не найдена."
        )

    # Проверяем соседство

    if not are_cells_neighbors(current_cell, target_cell):
        raise ValueError(
            "Можно переходить только на соседнюю клетку."
        )


def prepare_row(tables, name, record):
    headers, records = tables[name]
    missing = record.keys() - set(headers)
    if missing:
        raise ValueError(f"В листе «{name}» нет столбцов {', '.join(sorted(missing))}.")
    index = next_row(records)
    records[index - 2:index - 1] = [record]
    return {
        "range": f"'{name}'!A{index}",
        "values": [[record.get(header, "") for header in headers]]
    }


def save_move(player_id, cell_id, *, start, variant=""):
    player_id = normalize_player_id(player_id)
    cell_id = str(cell_id).strip()
    if not player_id or not cell_id:
        raise ValueError("Не указан игрок или клетка.")

    with _move_lock:
        tables = read_game_tables()
        path = load_player_path(player_id, tables["Пути"][1])
        tasks = tables["Задания"][1]
        cells = load_cells(tables["Клетки"][1])
        if start:
            if path["current_cell_id"] is not None:
                raise ValueError("Стартовая клетка уже выбрана.")
        else:
            validate_move(player_id, cell_id, path, tasks, cells)

        target = next((c for c in cells if str(c["cell_id"]).strip() == cell_id), None)
        if target is None:
            raise ValueError("Выбранная клетка не найдена.")
        if start and cell_id in FINISHES:
            raise ValueError("Эта сота зарезервирована для финиша.")
        if start and cell_id not in route_plans(cells):
            raise ValueError(f"Кратчайший маршрут должен включать ровно {ROUTE_CELLS} сот, считая старт и финиш.")
        options = target["variants"]
        if options and (not isinstance(variant, str) or variant not in options):
            raise ValueError("Выберите один из двух вариантов задания.")
        if not options and variant:
            raise ValueError("У этой соты нет вариантов задания.")
        task_text = options[variant] if options else target["task"]
        if not task_text:
            raise ValueError(f"Для клетки {cell_id} не задан текст задания.")

        order = len(path["path"]) + 1
        date = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        path_index = next_row(tables["Пути"][1])
        updates = [prepare_row(tables, "Пути", {
            "Player_ID": player_id, "Cell_ID": cell_id,
            "Порядок": order, "Дата перехода": date
        })]
        existing = next((t for t in tasks
                         if normalize_player_id(t.get("Player_ID")) == player_id
                         and normalize_player_id(t.get("Cell_ID")) == cell_id), None)
        if existing is None:
            updates.append(prepare_row(tables, "Задания", {
                "Player_ID": player_id, "Cell_ID": cell_id,
                "Ссылка на задание": "", "Дата принятия": "", "Дата сдачи": "",
                **({"Вариант": variant} if options else {}),
                "Сдано": False, "Принято": False
            }))
        elif is_true_flag(existing.get("Сдано")):
            raise ValueError("Задание по этой клетке уже отправлено.")

        elif options and str(existing.get("Вариант") or "") != variant:
            raise ValueError("Для этой соты уже есть другая запись задания.")

        # Готовим ответ до записи. После неё чтений и повторных записей нет.
        result = {
            "success": True, "player_id": player_id, "cell_id": cell_id,
            "task": task_text, "order": order, "date": date,
            "path_order": order, "path_date": date,
            **player_state(player_id, tables)
        }
        connect_to_google_sheets().values_batch_update({
            "valueInputOption": "USER_ENTERED", "data": updates
        })
        update_position(player_id, position={
            "cell_id": cell_id, "order": order, "arrival": (date, path_index)
        })
        return result


def submit_player_task(player_id, cell_id, task_url):

    player_id = normalize_player_id(player_id)
    cell_id = str(cell_id).strip()
    task_url = str(task_url).strip()

    if not player_id:
        raise ValueError("Не указан Player_ID.")

    if not cell_id:
        raise ValueError("Не указан Cell_ID.")

    if not task_url:
        raise ValueError("Не указана ссылка на задание.")

    worksheet = get_worksheets()["tasks"]
    headers = worksheet.row_values(1)

    required_headers = [
        "Player_ID",
        "Cell_ID",
        "Ссылка на задание",
        "Дата сдачи",
        "Сдано",
        "Отклонено"
        ]

    for header in required_headers:
        if header not in headers:
            raise ValueError(
                f"В листе «Задания» отсутствует столбец «{header}»."
            )

    records = worksheet.get_all_records()

    for row_number, record in enumerate(records, start=2):

        record_player_id = normalize_player_id(
            record.get("Player_ID", "")
        )

        record_cell_id = str(
            record.get("Cell_ID", "")
        ).strip()

        if (
            record_player_id == player_id
            and record_cell_id == cell_id
        ):

            if is_true_flag(record.get("Сдано", False)):
                raise ValueError(
                    "Это задание уже отправлено на проверку."
                )

            submitted_date = datetime.now().strftime(
                "%Y-%m-%d %H:%M:%S"
            )

            url_column = headers.index("Ссылка на задание") + 1
            date_column = headers.index("Дата сдачи") + 1
            submitted_column = headers.index("Сдано") + 1
            rejected_column = headers.index("Отклонено") + 1

            worksheet.batch_update(
                [
                    {
                        "range": gspread.utils.rowcol_to_a1(
                            row_number, url_column
                        ),
                        "values": [[task_url]]
                    },
                    {
                        "range": gspread.utils.rowcol_to_a1(
                            row_number, date_column
                        ),
                        "values": [[submitted_date]]
                    },
                    {
                        "range": gspread.utils.rowcol_to_a1(
                            row_number, submitted_column
                        ),
                        "values": [["TRUE"]]
                    },
                    {
                        "range": gspread.utils.rowcol_to_a1(
                            row_number, rejected_column
                            ),
                        "values": [["FALSE"]]
                    }
                ],
                value_input_option="USER_ENTERED"
            )

            return {
                "success": True,
                "player_id": player_id,
                "cell_id": cell_id,
                "task_url": task_url,
                "submitted_date": submitted_date,
                "status": "Ожидает проверки"
            }

    raise ValueError(
        "Задание для этой клетки не найдено. Сначала выберите клетку."
    )


