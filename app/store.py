"""Everything the API answers from: the saved models, the songs, and the notebook's results."""

import json
import unicodedata
from functools import lru_cache
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from app.data import FEATURES, HIT, ROOT
from app.train import MODEL_DIR


def fold(text: str) -> str:
    """Lower-case and drop accents, so 'beyonce' finds 'Beyoncé'."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


class Store:
    def __init__(self, model_dir: Path = MODEL_DIR, results_dir: Path = ROOT / "results"):
        self.report = json.loads((model_dir / "report.json").read_text())
        self.models = joblib.load(model_dir / "models.joblib")
        saved = joblib.load(model_dir / "songs.joblib")
        self.songs = pd.DataFrame(saved["songs"])
        self.song_genres = pd.DataFrame(saved["song_genres"])
        self.centres = saved["centres"]
        self.pca_loadings = saved["pca_loadings"]
        self.pca_variance = saved["pca_variance"]
        self.traits = pd.read_csv(results_dir / "hit_traits.csv")
        self.fifths = pd.read_csv(results_dir / "hit_rate_by_fifth.csv")

        self.search_text = (self.songs.track_name + " " + self.songs.artists).map(fold)
        self.title_text = self.songs.track_name.map(fold)
        self.row_of = {track: i for i, track in enumerate(self.songs.track_id)}
        self.genres_of = self.song_genres.groupby("song").track_genre.apply(list)
        self.percentiles = self.songs[FEATURES].rank(pct=True) * 100
        self.means, self.sds = self.songs[FEATURES].mean(), self.songs[FEATURES].std()
        self.tagged = self.song_genres.join(self.songs, on="song")
        self.genre_table = self._genre_table()

    def _genre_table(self) -> pd.DataFrame:
        by_genre = self.tagged.groupby("track_genre")
        table = by_genre.agg(
            songs=("song", "size"), popularity=("popularity", "mean"), hit_rate=("hit", "mean"))
        table["hit_rate"] *= 100
        return table.join((by_genre[FEATURES].mean() - self.means) / self.sds)

    # Songs

    def brief(self, row: int) -> dict:
        s = self.songs.iloc[row]
        return {
            "id": s.track_id, "title": s.track_name, "artists": s.artists.replace(";", ", "),
            "popularity": int(s.popularity), "genres": self.genres_of[row], "group": s.group,
        }

    def search(self, query: str, limit: int) -> list[dict]:
        words = list(dict.fromkeys(fold(query).split()))[:10]
        if not words:
            return []
        match = np.ones(len(self.songs), dtype=bool)
        for word in words:
            match &= self.search_text.str.contains(word, regex=False).to_numpy()
        rows = np.flatnonzero(match)
        # Exact titles first. Rows are already in order of popularity.
        exact = (self.title_text.iloc[rows] == " ".join(words)).to_numpy()
        rows = np.concatenate([rows[exact], rows[~exact]])[:limit]
        return [self.brief(int(r)) for r in rows]

    def song(self, track_id: str) -> dict | None:
        row = self.row_of.get(track_id)
        if row is None:
            return None
        s = self.songs.iloc[row]
        return self.brief(row) | {
            "album": s.album_name,
            "minutes": s.duration_ms / 60_000,
            "explicit": bool(s.explicit), "key": int(s.key), "mode": int(s["mode"]),
            "time_signature": int(s.time_signature),
            "features": {f: float(s[f]) for f in FEATURES},
            "percentiles": {f: float(self.percentiles.at[row, f]) for f in FEATURES},
            "blind_estimate": float(np.clip(s.blind_estimate, 0, 100)),
            "blind_chance": float(s.blind_chance),
            "x": float(s.x), "y": float(s.y),
        }

    # Pages

    @lru_cache
    def overview(self) -> dict:
        audio, _, both = self.report["scores"]
        return {
            "songs": len(self.songs), "hits": int(self.songs.hit.sum()),
            "hit_rate": float(self.songs.hit.mean() * 100), "hit_threshold": HIT,
            "genres": [
                {"genre": g, "popularity": float(r.popularity), "hit_rate": float(r.hit_rate), "songs": int(r.songs)}
                for g, r in self.genre_table.iterrows()
            ],
            "audio_r2": audio["r2"], "both_r2": both["r2"],
            "traits": self.traits.to_dict("records"),
            "groups": self.groups(),
        }

    @lru_cache
    def groups(self) -> list[dict]:
        by_group = self.songs.groupby("group")
        shares = pd.crosstab(self.tagged.track_genre, self.tagged.group, normalize="index")
        lift = shares / self.tagged.group.value_counts(normalize=True)
        return sorted((
            {
                "group": name, "songs": len(part), "hit_rate": float(part.hit.mean() * 100),
                "popularity": float(part.popularity.mean()),
                "x": float(part.x.mean()), "y": float(part.y.mean()),
                "typical_genres": lift[name].nlargest(5).index.tolist(),
                "examples": [self.brief(int(r)) for r in part.index[:4]],
                "profile": self.centres[name],
            }
            for name, part in by_group
        ), key=lambda g: -g["hit_rate"])

    def genre(self, name: str) -> dict | None:
        if name not in self.genre_table.index:
            return None
        row = self.genre_table.loc[name]
        part = self.tagged[self.tagged.track_genre == name]
        by_hits = self.genre_table.hit_rate.rank(ascending=False, method="min")
        fingerprint = self.genre_table[FEATURES]
        distance = ((fingerprint - fingerprint.loc[name]) ** 2).sum(axis=1).pow(0.5).drop(name)
        return {
            "genre": name, "songs": int(row.songs), "popularity": float(row.popularity),
            "hit_rate": float(row.hit_rate), "hit_rank": int(by_hits[name]),
            "fingerprint": {f: float(row[f]) for f in FEATURES},
            "typical": {f: float(v) for f, v in part[FEATURES].median().items()}
            | {"minutes": float(part.duration_ms.median() / 60_000)},
            "sounds_like": distance.nsmallest(4).index.tolist(),
            "groups": {g: float(v * 100) for g, v in part.group.value_counts(normalize=True).items()},
            "top_songs": [self.brief(int(r)) for r in part.nlargest(6, "popularity").song],
        }

    @lru_cache
    def features(self) -> dict:
        between = self.tagged.groupby("track_genre")[FEATURES].transform("mean")
        explained = between.var() / self.tagged[FEATURES].var() * 100
        order = ["popularity", *FEATURES]
        corr = self.songs[order].corr(method="spearman")
        return {
            "genre_explains": {f: float(explained[f]) for f in FEATURES},
            "correlation": {"names": order, "values": corr.round(3).to_numpy().tolist()},
        }

    @lru_cache
    def feature(self, name: str) -> dict:
        column, hit = self.songs[name], self.songs.hit
        low, high = column.quantile([0.002, 0.998])
        edges = np.linspace(low, high, 31)
        clipped = column.clip(low, high)
        ranked = self.genre_table[name].sort_values()
        return {
            "feature": name, "edges": edges.tolist(),
            "all": (np.histogram(clipped, edges)[0] / len(column) * 100).tolist(),
            "hits": (np.histogram(clipped[hit], edges)[0] / hit.sum() * 100).tolist(),
            "median": float(column.median()), "hit_median": float(column[hit].median()),
            "fifths": self.fifths[self.fifths.feature == name].hit_rate.tolist(),
            "lowest": [{"genre": g, "z": float(v)} for g, v in ranked.head(6).items()],
            "highest": [{"genre": g, "z": float(v)} for g, v in ranked.tail(6)[::-1].items()],
        }

    @lru_cache(maxsize=2)  # each answer is large, so keep only a couple
    def map_points(self, count: int) -> dict:
        part = self.songs.sample(min(count, len(self.songs)), random_state=0)
        return {
            "x": part.x.round(3).tolist(), "y": part.y.round(3).tolist(), "group": part.group.tolist(),
            "title": part.track_name.tolist(), "artists": part.artists.str.replace(";", ", ").tolist(),
            "popularity": part.popularity.tolist(), "id": part.track_id.tolist(),
        }

    # Predictor

    def predict(self, song: dict) -> dict:
        columns = self.models["columns"]
        row = pd.DataFrame(np.zeros((1, len(columns)), dtype="float32"), columns=columns)
        for name in [*FEATURES, "key", "mode", "time_signature", "explicit"]:
            row[name] = np.float32(song[name])
        row["duration_ms"] = np.float32(song["minutes"] * 60_000)
        row[song["genres"]] = np.float32(1)

        estimate = float(np.clip(self.models["popularity"].predict(row)[0], 0, 100))
        chance = float(self.models["hit"].predict_proba(row)[0, 1])
        bands = self.report["error_bands"]
        centres = [b["centre"] for b in bands]
        low = np.interp(estimate, centres, [b["low"] for b in bands])
        high = np.interp(estimate, centres, [b["high"] for b in bands])

        scaled = self.models["scaler"].transform(pd.DataFrame([{f: song[f] for f in FEATURES}]))
        x, y = self.models["pca"].transform(scaled)[0]
        return {
            "estimate": estimate, "low": float(min(low, estimate)), "high": float(max(high, estimate)),
            "hit_chance": chance, "average_hit_chance": float(self.songs.hit.mean()),
            "beats": float((self.songs.popularity < estimate).mean() * 100),
            "group": self.models["group_names"][int(self.models["kmeans"].predict(scaled)[0])],
            "x": float(x), "y": float(y),
        }
