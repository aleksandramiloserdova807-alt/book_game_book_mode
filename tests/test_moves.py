import unittest
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from unittest.mock import patch

import google_sheets as game


class FakeBook:
    def __init__(self):
        self.reads = 0
        self.writes = []
        self.rows = {
            "Пути": [["Player_ID", "Порядок", "Cell_ID", "Дата перехода"]],
            "Задания": [
                ["Player_ID", "Cell_ID", "Ссылка на задание", "Дата принятия",
                 "Дата сдачи", "Сдано", "Принято", "Отклонено", "Вариант"],
                ["", "", "", "", "", "FALSE", "FALSE"]
            ],
            "Клетки": [["Cell_ID", "Столбец", "Строка", "Задание", "Задание 1", "Задание 2"]] + [
                [str(i + 1), str(i % 18 + 1), str(i // 18 + 1), f"Задание {i+1}", "Первое", "Второе"]
                for i in range(216)
            ]
        }

    def values_batch_get(self, ranges):
        self.reads += 1
        return {"valueRanges": [{"values": deepcopy(self.rows[r.strip("'")])} for r in ranges]}

    def values_batch_update(self, body):
        self.writes.append(body)
        for item in body["data"]:
            sheet, index = item["range"].split("!A")
            rows = self.rows[sheet.strip("'")]
            i = int(index) - 1
            rows[i:i+1] = item["values"]


class MoveTests(unittest.TestCase):
    def setUp(self):
        self.book = FakeBook()
        connection = patch.object(game, "connect_to_google_sheets", return_value=self.book)
        connection.start()
        self.addCleanup(connection.stop)

    def test_move(self):
        game.select_player_start_cell("3", "182")
        self.assertEqual(len(self.book.rows["Задания"]), 2)
        self.book.rows["Задания"][1][5] = "TRUE"
        result = game.move_player_to_cell("3", "183")
        self.assertEqual(self.book.reads, 2)
        self.assertEqual([len(w["data"]) for w in self.book.writes], [2, 2])
        self.assertEqual(result["visited_cells"], ["182", "183"])
        self.assertEqual(result["tasks"][-1]["task_text"], "Задание 183")
        self.assertEqual(result["current_cell_id"], "183")
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "183")
        self.assertEqual(len(self.book.writes), 2)

    def test_validation_before_write(self):
        game.select_player_start_cell("3", "182")
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "183")
        self.book.rows["Задания"][1][5] = "TRUE"
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "216")
        self.book.rows["Клетки"][183][3] = ""
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "183")
        self.assertEqual(len(self.book.writes), 1)

    def test_failure_does_not_retry_write(self):
        with patch.object(self.book, "values_batch_update", side_effect=TimeoutError) as write:
            with self.assertRaises(TimeoutError):
                game.select_player_start_cell("3", "182")
            write.assert_called_once()
            self.assertEqual(len(write.call_args.args[0]["data"]), 2)

    def test_read_failure(self):
        with patch.object(self.book, "values_batch_get", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                game.select_player_start_cell("3", "182")
        self.assertEqual(self.book.writes, [])

    def test_concurrent_start(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(game.select_player_start_cell, "3", "182") for _ in range(2)]
        self.assertEqual(sum(j.exception() is None for j in jobs), 1)
        self.assertEqual(len(self.book.writes), 1)

    def test_starts(self):
        state = game.player_state("3", game.read_game_tables())
        self.assertEqual(len(state["starts"]), 82)
        self.assertEqual(set(state["starts"]), set(state["routes"]))
        self.assertTrue(all(plan["length"] == 7 for plan in state["routes"].values()))
        for invalid in game.FINISHES | {"1", "181", "80"}:
            with self.assertRaises(ValueError):
                game.select_player_start_cell("3", invalid)
        self.assertFalse(self.book.writes)

    def test_all_plans_against_breadth_first_search(self):
        cells = game.load_cells(game.read_game_tables()["Клетки"][1])
        edges = {a["cell_id"]: [b["cell_id"] for b in cells if game.are_cells_neighbors(a, b)]
                 for a in cells}
        plans = game.route_plans(cells)
        for start in edges:
            queue = [start]
            distance = {start: 0}
            for node in queue:
                for nxt in edges[node]:
                    if nxt not in distance:
                        distance[nxt] = distance[node] + 1
                        queue.append(nxt)
            ends = [int(f) for f in game.FINISHES if distance[f] == 6]
            if start in game.FINISHES or not ends:
                self.assertNotIn(start, plans)
            else:
                self.assertEqual(plans[start], {"length": 7, "finish": str(min(ends))})

    def test_previous_longer_route_keeps_its_finish(self):
        self.book.rows["Пути"].append(["3", 1, "181", ""])
        self.book.rows["Задания"][1] = ["3", "181", "", "", "", True]
        self.assertEqual(game.player_state("3", game.read_game_tables())["finish"], "169")
        self.assertEqual(game.move_player_to_cell("3", "182")["finish"], "169")

    def test_other_finish_is_passable(self):
        state = game.select_player_start_cell("3", "41")
        self.assertEqual(state["finish"], "64")
        for target in ("40", "39"):
            self.book.rows["Задания"][-1][5] = True
            game.move_player_to_cell("3", target)
        self.assertEqual(game.player_state("3", game.read_game_tables())["finish"], "64")

    def test_choice_on_start(self):
        preview = game.player_state("3", game.read_game_tables())
        self.assertIn("81.1", preview["choices"]["81"])
        state = game.select_player_start_cell("3", "81", "81.1")
        self.assertEqual(state["finish"], preview["routes"]["81"]["finish"])
        self.assertEqual(state["task"], "Первое")

    def test_seven_cells_including_start_and_finish(self):
        route = "182 183 184 185 186 187 169".split()
        game.select_player_start_cell("3", route[0])
        for cell in route[1:]:
            self.book.rows["Задания"][-1][5] = True
            result = game.move_player_to_cell("3", cell)
        self.assertEqual(result["visited_cells"], route)
        self.assertEqual(result["current_cell_id"], result["finish"])
        self.book.rows["Задания"][-1][5] = True
        with self.assertRaisesRegex(ValueError, "финиша"):
            game.move_player_to_cell("3", "170")

    def test_choice(self):
        self.book.rows["Пути"].append(["3", 1, "80", ""])
        self.book.rows["Задания"][1] = ["3", "80", "", "", "", True]
        state = game.player_state("3", game.read_game_tables())
        self.assertEqual(state["choices"]["81"], {"81.1": "Первое", "81.2": "Второе"})
        for invalid in ("", "81.3", "23.1"):
            with self.assertRaises(ValueError):
                game.move_player_to_cell("3", "81", invalid)
        self.assertFalse(self.book.writes)
        result = game.move_player_to_cell("3", "81", "81.2")
        self.assertEqual(result["current_cell_id"], "81")
        self.assertEqual(result["task"], "Второе")
        state = game.player_state("3", game.read_game_tables())
        self.assertEqual(state["tasks"][-1]["variant"], "81.2")
        self.assertEqual(state["tasks"][-1]["task_text"], "Второе")
        self.assertEqual(game.assignment(game.load_cells(game.read_game_tables()["Клетки"][1])[80], "81.2"),
                         "81.2 — Второе")

    def test_finish(self):
        self.book.rows["Пути"].append(["3", 1, "40", ""])
        self.book.rows["Задания"][1] = ["3", "40", "", "", "", True]
        with self.assertRaisesRegex(ValueError, "финиша"):
            game.move_player_to_cell("3", "41")
        self.assertFalse(self.book.writes)
