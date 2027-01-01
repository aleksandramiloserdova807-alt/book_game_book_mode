import unittest
from unittest.mock import patch, Mock

from app import app
import google_sheets as game
from accounts import vk_profile
from test_moves import FakeBook


class Members:
    row_count = 1000

    def __init__(self):
        self.rows = [
            ["Player_ID", "Имя игрока", "Мастер", "Цвет игрока", "Логин", "Пароль",
             "Текущая клетка", "Дата последнего перемещения", "Активен", "ВК", "Одобрен", "Основной"],
            ["0", "Главный", True, "", "owner", "pass", "", "", "", "vk.ru/owner", True, True],
            ["3", "Мастер", True, "", "other", "pass", "", "", "", "", True, False],
            ["", "", False, "", "", "", "", "", "", "", False, False],
        ]

    def get_all_values(self):
        return self.rows

    def get_all_records(self):
        return [dict(zip(self.rows[0], row)) for row in self.rows[1:]]

    def update(self, range_name, values, raw):
        assert raw
        self.rows[int(range_name[1:])-1] = values[0]

    def batch_update(self, updates, raw):
        for item in updates:
            cell = item["range"]
            self.rows[int(cell[1:])-1][ord(cell[0])-65] = item["values"][0][0]


class RegistrationTest(unittest.TestCase):
    def setUp(self):
        self.members = Members()
        self.book = FakeBook()
        tasks = Mock()
        tasks.get_all_records.return_value = []
        for obj, change in (
            ("get_worksheets", Mock(return_value={"players": self.members, "tasks": tasks})),
            ("connect_to_google_sheets", Mock(return_value=self.book)),
            ("_refresh_at", 0), ("_roster", None), ("_positions", {})
        ):
            ctx = patch.object(game, obj, change)
            ctx.start()
            self.addCleanup(ctx.stop)
        self.client = app.test_client()
        self.data = {"login":"Читатель", "password":"001234", "vk":"https://m.vk.ru/id4321?from=link"}

    def login(self, name, password="pass"):
        client = app.test_client()
        result = client.post("/login", data={"login":name, "password":password})
        self.assertEqual(result.status_code, 302)
        return client

    def test_registration(self):
        response = self.client.post("/register", data=self.data, follow_redirects=True)
        self.assertIn("Заявка отправлена", response.text)
        self.assertEqual(self.members.rows[3][5], self.data["password"])
        self.assertEqual(self.members.rows[3][9], "https://vk.com/id4321")
        self.assertEqual(self.members.rows[3][0], 4)
        user = self.login("Читатель", "001234")
        self.assertFalse(user.get("/api/player/tasks").json["approved"])
        for action in ("select-cell", "move", "submit-task"):
            self.assertEqual(user.post("/api/player/"+action, json={"cell_id":"81"}).status_code, 403)
        self.assertFalse(self.book.writes)
        self.assertEqual(user.post("/api/players/4/approve", json={}).status_code, 403)
        master = self.login("other")
        roster = master.get("/api/players").json
        self.assertFalse(roster["primary"])
        self.assertFalse(roster["players"][-1]["approved"])
        self.assertNotIn("Пароль", str(roster))
        self.assertEqual(master.post("/api/players/4/promote", json={}).status_code, 403)
        self.assertTrue(master.post("/api/players/4/approve", json={}).json["success"])
        self.assertEqual(len(user.get("/api/player/tasks").json["starts"]), 82)
        self.assertEqual(user.post("/api/player/select-cell", json={"cell_id":"81","variant":"81.2"}).status_code, 200)
        owner = self.login("owner")
        self.assertTrue(owner.get("/api/players").json["primary"])
        self.assertTrue(owner.post("/api/players/4/promote", json={}).json["success"])
        self.assertFalse(self.members.rows[3][-1])
        self.assertEqual(user.post("/api/player/move", json={"cell_id":"80"}).status_code, 403)
        self.assertTrue(self.login("Читатель","001234").get("/api/players").json["success"])

    def test_plain_password_is_written_as_text(self):
        password = "=00123+4"
        self.client.post("/register", data={**self.data, "password": password})
        self.assertEqual(self.members.rows[3][5], password)
        self.login(self.data["login"], password)
        self.assertNotIn(password, self.login("owner").get("/api/players").text)

    def test_legacy_login(self):
        from werkzeug.security import generate_password_hash
        self.members.rows[1][5] = "kr-hash:" + generate_password_hash("before")
        self.login("owner", "before")
        self.assertIn("Неверный логин", self.client.post("/login", data={
            "login": "owner", "password": "other"}).text)

    def test_role_recheck(self):
        self.client.post("/register", data=self.data)
        owner = self.login("owner")
        self.members.rows[1][-1] = False
        self.assertEqual(owner.post("/api/players/4/promote", json={}).status_code, 403)
        self.members.rows[1][-1] = True
        self.assertEqual(owner.post("/api/players/4/promote", json={}).status_code, 200)
        self.assertTrue(self.members.rows[3][10])

    def test_validation(self):
        for bad in ("", "https://vk.com.evil/id5", "https://vk.com@evil.com/name",
                    "https://vk.com/wall-1_33", "javascript:alert(1)"):
            self.assertFalse(vk_profile(bad))
        for key, value in [("login","OWNER"), ("vk","vk.com/owner"), ("password"," ")]:
            response = self.client.post("/register", data={**self.data, key:value})
            self.assertEqual(response.status_code, 400)

    def test_map_link(self):
        self.book.values_batch_get = Mock(return_value={"valueRanges":[
            {"values":[self.members.rows[0][:4], ["4","Маша",False,"#123456"]]},
            {"values":[["Player_ID","Порядок","Cell_ID"], ["4","1","81"]]},
            {"values":[["ВК","Одобрен"], ["vk.ru/id4321", True]]}]})
        self.assertEqual(game.map_players("0")[0]["vk"], "https://vk.com/id4321")
        self.assertEqual(game.load_player_masters()[0]["vk"], "https://vk.com/owner")
