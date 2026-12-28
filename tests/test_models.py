import json

import numpy as np
import pandas as pd
import pytest

from app import train
from app.data import ROOT, load_songs


@pytest.fixture(scope="module")
def songs():
    return load_songs()


@pytest.fixture(scope="module")
def report():
    return json.loads((train.MODEL_DIR / "report.json").read_text())


def test_one_row_per_song(songs):
    table, song_genres = songs
    assert not table.duplicated(["track_name", "artists"]).any()
    assert table.track_id.is_unique
    assert set(song_genres.song) == set(table.song)


def test_cleaning_keeps_the_most_popular_release(tmp_path):
    base = {
        "artists": "A", "album_name": "x", "track_name": "Song", "duration_ms": 200_000, "explicit": False,
        "danceability": .5, "energy": .5, "key": 1, "loudness": -5, "mode": 1, "speechiness": .1,
        "acousticness": .1, "instrumentalness": 0, "liveness": .1, "valence": .5, "tempo": 120, "time_signature": 4,
    }
    rows = [
        base | {"track_id": "old", "popularity": 0, "track_genre": "rock"},
        base | {"track_id": "hit", "popularity": 80, "track_genre": "pop"},
        base | {"track_id": "silent", "track_name": "Rain", "popularity": 9, "tempo": 0, "track_genre": "sleep"},
    ]
    pd.DataFrame(rows).to_csv(tmp_path / "d.csv")
    table, song_genres = load_songs(tmp_path / "d.csv")
    assert table.track_id.tolist() == ["hit"]
    assert set(song_genres.track_genre) == {"rock", "pop"}


def test_no_credited_artist_is_on_both_sides(songs):
    table, _ = songs
    credits = table.artists.map(lambda names: {name.strip() for name in names.split(";")})
    folds = train.artist_folds(table)
    for fit, test in folds:
        assert not set().union(*credits.iloc[fit]) & set().union(*credits.iloc[test])
    assert sorted(np.concatenate([test for _, test in folds])) == list(range(len(table)))


def test_featured_artists_count_as_shared():
    table = pd.DataFrame({
        "artists": ["A", "B;A", "B", "C", "D", "E"],
        "lead_artist": ["A", "B", "B", "C", "D", "E"],
    })
    for fit, test in train.artist_folds(table):
        if 0 in test:
            assert 1 not in fit
            assert 1 in test or 2 in fit


def test_scores_match_the_notebook(report):
    notebook = pd.read_csv(ROOT / "results" / "models.csv").set_index("model")
    for row in report["scores"]:
        assert row["r2"] == pytest.approx(notebook.r2[row["model"]], abs=0.01)
        assert row["hit_auc"] == pytest.approx(notebook.hit_auc[row["model"]], abs=0.01)


def test_model_finds_hits_better_than_chance(report):
    base = report["hits"] / report["songs"]
    assert report["scores"][-1]["average_precision"] > 5 * base


def test_precision_recall_on_a_known_case():
    curve = train.precision_recall(np.array([0, 0, 1, 1]), np.array([.1, .4, .35, .8]))
    best = max(curve, key=lambda p: p["threshold"])
    assert (best["precision"], best["recall"], best["flagged"]) == (1, 0.5, 1)


def test_groups_get_seven_different_names():
    centres = pd.DataFrame(np.eye(7, 9), columns=train.FEATURES)
    assert len(set(train.name_groups(centres).values())) == 7


def test_models_from_another_sklearn_are_not_trusted(tmp_path):
    for name in ("models.joblib", "songs.joblib"):
        (tmp_path / name).touch()
    saved = {"format": train.FORMAT, "sklearn": "0.0"}
    (tmp_path / "report.json").write_text(json.dumps(saved))
    assert not train.is_current(tmp_path)
    saved["sklearn"] = train.sklearn.__version__
    (tmp_path / "report.json").write_text(json.dumps(saved))
    assert train.is_current(tmp_path)
