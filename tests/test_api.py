import pytest
from fastapi.testclient import TestClient

from app.api import app
from app.data import FEATURES

SONG = {
    "genres": ["pop"], "danceability": 0.65, "energy": 0.6, "loudness": -6, "speechiness": 0.05,
    "acousticness": 0.2, "instrumentalness": 0, "liveness": 0.12, "valence": 0.5, "tempo": 118,
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def get(client, path, **params):
    answer = client.get(path, params=params)
    assert answer.status_code == 200, answer.text
    return answer.json()


def test_overview_matches_the_notebook(client):
    data = get(client, "/api/overview")
    assert (data["songs"], data["hits"], len(data["genres"])) == (81043, 3015, 114)
    assert round(data["audio_r2"], 2) == 0.14


def test_search_ignores_case_accents_and_word_order(client):
    ids = {s["id"] for s in get(client, "/api/songs/search", q="beyonce cuff")}
    assert ids and ids == {s["id"] for s in get(client, "/api/songs/search", q="CUFF Beyoncé")}


def test_search_treats_symbols_as_plain_text(client):
    assert get(client, "/api/songs/search", q=".*") != get(client, "/api/songs/search", q="a")
    assert get(client, "/api/songs/search", q="   ") == []


def test_search_puts_exact_titles_first(client):
    assert get(client, "/api/songs/search", q="halo")[0]["title"].casefold() == "halo"


def test_every_search_result_opens(client):
    for hit in get(client, "/api/songs/search", q="love", limit=20):
        song = get(client, f"/api/songs/{hit['id']}")
        assert set(song["features"]) == set(FEATURES)
        assert all(0 <= p <= 100 for p in song["percentiles"].values())


def test_every_genre_opens(client):
    for row in get(client, "/api/genres"):
        genre = get(client, f"/api/genres/{row['genre']}")
        assert sum(genre["groups"].values()) == pytest.approx(100)


def test_unknown_names_are_404(client):
    assert client.get("/api/genres/nope").status_code == 404
    assert client.get("/api/songs/nope").status_code == 404


@pytest.mark.parametrize("name", FEATURES)
def test_feature_shares_add_up(client, name):
    data = get(client, f"/api/features/{name}")
    assert sum(data["all"]) == pytest.approx(100)
    assert sum(data["hits"]) == pytest.approx(100)
    assert len(data["fifths"]) == 5


def test_clusters(client):
    groups = get(client, "/api/clusters")["groups"]
    assert len(groups) == 7
    assert groups[0]["group"] == "Dance and feel-good"
    points = get(client, "/api/clusters/points", count=500)
    assert {len(v) for v in points.values()} == {500}


def test_prediction_is_a_sensible_range(client):
    out = client.post("/api/predict", json=SONG).json()
    assert 0 <= out["low"] <= out["estimate"] <= out["high"] <= 100
    assert 0 <= out["hit_chance"] <= 1


def test_genre_changes_the_prediction(client):
    pop = client.post("/api/predict", json=SONG).json()["estimate"]
    iranian = client.post("/api/predict", json=SONG | {"genres": ["iranian"]}).json()["estimate"]
    assert pop > iranian + 10


@pytest.mark.parametrize("bad", [{"genres": []}, {"genres": ["nope"]}, {"energy": 2}, {"tempo": 0}])
def test_bad_predictions_are_refused(client, bad):
    assert client.post("/api/predict", json=SONG | bad).status_code == 422


def test_website_is_served(client):
    page = client.get("/")
    assert page.status_code == 200
    assert "Basslyne" in page.text
