import re
import unittest
from pathlib import Path

from app import app


class MapPartsTest(unittest.TestCase):
    def test_map_for_both_roles(self):
        client = app.test_client()
        original = (Path(app.static_folder) / "art/map.webp").read_bytes()
        for role in ("player", "master"):
            with self.subTest(role=role):
                with client.session_transaction() as state:
                    state.update(player_id="1", is_master=role == "master")
                page = client.get("/" + role)
                self.assertEqual(page.status_code, 200)
                urls = re.search(r'data-parts="([^"]+)"', page.text)[1].split()
                self.assertEqual(len(urls), 3)
                chunks = []
                for url in urls:
                    response = client.get(url)
                    self.assertEqual(response.status_code, 200)
                    self.assertLessEqual(len(response.data), 2_000_000)
                    self.assertTrue(response.cache_control.public)
                    chunks.append(response.data)
                self.assertTrue(b"".join(chunks) == original)
                self.assertEqual(client.get(urls[0][:-1] + "99").status_code, 404)
                self.assertEqual(client.get("/map-parts/stale/0").status_code, 404)
