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
                 "Дата сдачи", "Сдано", "Принято", "Отклонено"],
                ["", "", "", "", "", "FALSE", "FALSE"]
            ],
            "Клетки": [["Cell_ID", "Столбец", "Строка", "Задание"]] + [
                [str(i + 1), str(i % 18 + 1), str(i // 18 + 1), f"Задание {i+1}"]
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
        game.select_player_start_cell("3", "60")
        self.assertEqual(len(self.book.rows["Задания"]), 2)
        self.book.rows["Задания"][1][5] = "TRUE"
        result = game.move_player_to_cell("3", "61")
        self.assertEqual(self.book.reads, 2)
        self.assertEqual([len(w["data"]) for w in self.book.writes], [2, 2])
        self.assertEqual(result["visited_cells"], ["60", "61"])
        self.assertEqual(result["tasks"][-1]["task_text"], "Задание 61")
        self.assertEqual(result["current_cell_id"], "61")
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "61")
        self.assertEqual(len(self.book.writes), 2)

    def test_validation_before_write(self):
        game.select_player_start_cell("3", "60")
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "61")
        self.book.rows["Задания"][1][5] = "TRUE"
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "216")
        self.book.rows["Клетки"][61][3] = ""
        with self.assertRaises(ValueError):
            game.move_player_to_cell("3", "61")
        self.assertEqual(len(self.book.writes), 1)

    def test_failure_does_not_retry_write(self):
        with patch.object(self.book, "values_batch_update", side_effect=TimeoutError) as write:
            with self.assertRaises(TimeoutError):
                game.select_player_start_cell("3", "60")
            write.assert_called_once()
            self.assertEqual(len(write.call_args.args[0]["data"]), 2)

    def test_read_failure(self):
        with patch.object(self.book, "values_batch_get", side_effect=TimeoutError):
            with self.assertRaises(TimeoutError):
                game.select_player_start_cell("3", "60")
        self.assertEqual(self.book.writes, [])

    def test_concurrent_start(self):
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(game.select_player_start_cell, "3", "60") for _ in range(2)]
        self.assertEqual(sum(j.exception() is None for j in jobs), 1)
        self.assertEqual(len(self.book.writes), 1)
