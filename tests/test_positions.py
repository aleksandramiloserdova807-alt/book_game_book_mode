import unittest
from unittest.mock import patch

import google_sheets as game


class PositionsTest(unittest.TestCase):
    def setUp(self):
        for key, value in (("_roster", None), ("_positions", {}), ("_refresh_at", 0)):
            override = patch.object(game, key, value)
            override.start()
            self.addCleanup(override.stop)
        connection = patch.object(game, "connect_to_google_sheets")
        self.read = connection.start().return_value.values_batch_get
        self.addCleanup(connection.stop)
        self.read.return_value = {"valueRanges": [{"values": [
            ["Player_ID", "Имя игрока", "Мастер", "Цвет игрока"],
            ["1", "Аня", "FALSE", "#ff0000"],
            ["2", "Вера", "FALSE", "#00ff00"],
            ["3", "Мастер", "TRUE", "#ffffff"],
            ["4", "Без хода", "FALSE"],
        ]}, {"values": [
            ["Player_ID", "Порядок", "Cell_ID", "Дата перехода"],
            ["1", "2", "99", "2027-01-01 12:15:00"],
            ["2", "1", "99", "2027-01-01 12:10:00"],
            ["1", "1", "98", "2027-01-01 12:00:00"],
            ["3", "1", "90", "2027-01-01 12:00:00"],
        ]}]}

    def test_latest_cell_and_first_arrival(self):
        self.assertEqual(game.map_players("3"), [
            {"name": "Вера", "color": "#00ff00", "cell_id": "99", "order": 1},
            {"name": "Аня", "color": "#ff0000", "cell_id": "99", "order": 2},
        ])
        self.assertEqual([p["name"] for p in game.map_players("2")], ["Аня"])
        self.assertEqual(self.read.call_count, 1)

    def test_update_shared_by_all_viewers(self):
        game.map_players("3")
        game.update_position("1", color="#777777", position={
            "cell_id": "100", "order": 3, "arrival": ("2027-01-01 12:16:00", 6)
        })
        for viewer in ("2", "3", "4"):
            player = game.map_players(viewer)[-1]
            self.assertEqual((player["cell_id"], player["color"]), ("100", "#777777"))
        self.assertEqual(self.read.call_count, 1)

    def test_outage_preserves_snapshot_and_limits_retries(self):
        current = game.map_players("3")
        game._refresh_at = 0
        self.read.side_effect = TimeoutError
        with self.assertRaises(TimeoutError):
            game.map_players("3")
        self.assertEqual(game.map_players("3"), current)
        self.assertEqual(self.read.call_count, 2)
