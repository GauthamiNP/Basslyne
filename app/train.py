"""Train the models and save everything the API serves.

    python -m app.train
    python -m app.train --check   # only check that the saved models fit this scikit-learn

Takes a minute or two. Every score comes from cross-validation in which the training songs share
no credited artist, featured ones included, with the songs the model is judged on.
"""

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.cluster import KMeans
from sklearn.decomposition import PCA
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.metrics import (
    average_precision_score,
    mean_absolute_error,
    precision_recall_curve,
    r2_score,
    roc_auc_score,
)
from sklearn.model_selection import GroupKFold, cross_val_predict
from sklearn.preprocessing import StandardScaler

from app.data import DATA_FILE, EXTRAS, FEATURES, ROOT, audio_inputs, genre_inputs, load_songs

MODEL_DIR = ROOT / "models"
FORMAT = 2  # raise this when the saved contents change shape
SEED = 0
K = 7
# Each group is named after its most extreme feature, so names don't depend on k-means numbering.
GROUP_RULES = [
    ("Spoken word", "speechiness", 1),
    ("Live and lively", "liveness", 1),
    ("Quiet instrumentals", "loudness", -1),
    ("Electronic instrumentals", "instrumentalness", 1),
    ("Dance and feel-good", "danceability", 1),
    ("Soft and acoustic", "acousticness", 1),
    ("Loud and intense", "energy", 1),
]


def artist_folds(songs: pd.DataFrame, n: int = 5) -> list[tuple[np.ndarray, np.ndarray]]:
    """Train and test rows for each fold, with no credited artist on both sides.

    Grouping by lead artist alone lets a featured artist appear on both sides. Collaborations link
    about 41% of all songs into one chain, so they can't be split into even groups. Instead, each
    fold leaves out the training songs that share any artist with its test songs.
    """
    credits = songs.artists.str.split(";").explode().str.strip()
    folds = []
    for fit_rows, test_rows in GroupKFold(n).split(songs, groups=songs.lead_artist):
        tested = set(credits[credits.index.isin(songs.index[test_rows])])
        shares = credits.isin(tested).groupby(level=0).any().reindex(songs.index).to_numpy()
        folds.append((fit_rows[~shares[fit_rows]], test_rows))
    return folds


def name_groups(centres: pd.DataFrame) -> dict[int, str]:
    names, left = {}, centres.copy()
    for label, feature, sign in GROUP_RULES:
        cluster = int((left[feature] * sign).idxmax())
        names[cluster] = label
        left = left.drop(index=cluster)
    return names


def error_bands(actual: np.ndarray, predicted: np.ndarray, bins: int = 10) -> list[dict]:
    """The 10th to 90th percentile of true popularity, for songs with similar estimates."""
    edges = np.unique(np.quantile(predicted, np.linspace(0, 1, bins + 1)))
    which = np.clip(np.searchsorted(edges, predicted, side="right") - 1, 0, len(edges) - 2)
    bands = []
    for b in range(len(edges) - 1):
        inside = which == b
        low, high = np.quantile(actual[inside], [0.1, 0.9])
        bands.append({
            "from": float(edges[b]), "to": float(edges[b + 1]), "centre": float(predicted[inside].mean()),
            "low": float(low), "high": float(high),
        })
    return bands


def precision_recall(hit: np.ndarray, chance: np.ndarray, points: int = 120) -> list[dict]:
    precision, recall, thresholds = precision_recall_curve(hit, chance)
    # Evenly spaced in recall, so the curve keeps its shape with few points. Very low recall
    # rests on a handful of songs, so the curve starts at 1%.
    wanted = np.linspace(1, 0.01, points)
    # Several thresholds can find the same hits. The highest one does it with the fewest wrong picks.
    distinct = np.flatnonzero(np.diff(recall) != 0)
    picks = np.unique([distinct[np.argmin(np.abs(recall[distinct] - r))] for r in wanted])
    return [
        {
            "threshold": float(thresholds[i]), "precision": float(precision[i]), "recall": float(recall[i]),
            "flagged": int((chance >= thresholds[i]).sum()),
        }
        for i in picks
    ]


def calibration(hit: np.ndarray, chance: np.ndarray) -> list[dict]:
    edges = [0, 0.01, 0.03, 0.1, 0.2, 0.3, 0.5, 1.0001]
    out = []
    for low, high in zip(edges, edges[1:]):
        inside = (chance >= low) & (chance < high)
        if inside.sum() >= 30:
            out.append({
                "from": low, "to": min(high, 1), "songs": int(inside.sum()),
                "predicted": float(chance[inside].mean()), "actual": float(hit[inside].mean()),
            })
    return out


def importance(model, X: pd.DataFrame, y: pd.Series, n_audio: int) -> list[dict]:
    """How much R² falls when one input is shuffled. The genre columns are shuffled together."""
    rng = np.random.default_rng(SEED)
    base = r2_score(y, model.predict(X))
    blocks = {c: [c] for c in X.columns[:n_audio]} | {"genre": list(X.columns[n_audio:])}
    out = []
    for name, columns in blocks.items():
        drops = []
        for _ in range(3):
            shuffled = X.copy()
            shuffled[columns] = X[columns].to_numpy()[rng.permutation(len(X))]
            drops.append(base - r2_score(y, model.predict(shuffled)))
        out.append({"input": name, "drop": float(np.mean(drops))})
    return sorted(out, key=lambda d: -d["drop"])


def train(data_file: Path = DATA_FILE, out: Path = MODEL_DIR, log=print) -> None:
    log("Reading the dataset...")
    songs, song_genres = load_songs(data_file)
    audio, genre = audio_inputs(songs), genre_inputs(songs, song_genres)
    both = pd.concat([audio, genre], axis=1)
    hit = songs.hit.to_numpy()
    folds = artist_folds(songs)

    scores, curves = [], {}
    for name, X in {"Audio only": audio, "Genre only": genre, "Audio + genre": both}.items():
        log(f"Testing the model: {name}...")
        estimate = cross_val_predict(
            HistGradientBoostingRegressor(random_state=SEED), X, songs.popularity, cv=folds)
        chance = cross_val_predict(
            HistGradientBoostingClassifier(random_state=SEED), X, songs.hit,
            method="predict_proba", cv=folds)[:, 1]
        scores.append({
            "model": name,
            "r2": r2_score(songs.popularity, estimate),
            "mae": mean_absolute_error(songs.popularity, estimate),
            "hit_auc": roc_auc_score(hit, chance),
            "average_precision": average_precision_score(hit, chance),
        })
        curves[name] = precision_recall(hit, chance)
    # The loop ends on the audio + genre model, which is the one the site uses.
    songs["blind_estimate"], songs["blind_chance"] = estimate, chance

    log("Measuring what the model relies on...")
    fit_rows, test_rows = folds[0]
    held_out = HistGradientBoostingRegressor(random_state=SEED).fit(
        both.iloc[fit_rows], songs.popularity.iloc[fit_rows])
    ranked = importance(held_out, both.iloc[test_rows], songs.popularity.iloc[test_rows], audio.shape[1])

    log("Training the final models on every song...")
    popularity_model = HistGradientBoostingRegressor(random_state=SEED).fit(both, songs.popularity)
    hit_model = HistGradientBoostingClassifier(random_state=SEED).fit(both, songs.hit)

    log("Grouping songs by sound...")
    scaler = StandardScaler().fit(songs[FEATURES])
    Z = scaler.transform(songs[FEATURES])
    kmeans = KMeans(K, n_init=10, random_state=SEED).fit(Z)
    centres = pd.DataFrame(kmeans.cluster_centers_, columns=FEATURES)
    names = name_groups(centres)
    pca = PCA(2, random_state=SEED).fit(Z)
    songs["group"] = pd.Series(kmeans.labels_).map(names)
    songs[["x", "y"]] = pca.transform(Z)

    out.mkdir(parents=True, exist_ok=True)
    joblib.dump({
        "popularity": popularity_model, "hit": hit_model, "scaler": scaler, "kmeans": kmeans,
        "pca": pca, "group_names": names, "columns": list(both.columns), "genres": list(genre.columns),
    }, out / "models.joblib", compress=3)
    joblib.dump({
        "songs": songs.drop(columns=["track_genre", "song", "lead_artist"]).to_dict("list"),
        "song_genres": song_genres.to_dict("list"),
        "centres": centres.rename(index=names).to_dict("index"),
        "pca_loadings": {f: pca.components_[:, i].tolist() for i, f in enumerate(FEATURES)},
        "pca_variance": pca.explained_variance_ratio_.tolist(),
    }, out / "songs.joblib", compress=3)
    (out / "report.json").write_text(json.dumps({
        "format": FORMAT,
        "sklearn": sklearn.__version__,
        "trained_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "songs": len(songs), "hits": int(hit.sum()), "genres": genre.shape[1],
        "inputs": {"audio": FEATURES + EXTRAS, "genre_columns": genre.shape[1]},
        "scores": scores, "precision_recall": curves,
        "calibration": calibration(hit, songs.blind_chance.to_numpy()),
        "importance": ranked,
        "error_bands": error_bands(songs.popularity.to_numpy(float), songs.blind_estimate.to_numpy()),
    }, indent=1))
    log(f"Saved to {out}")


def is_current(out: Path = MODEL_DIR) -> bool:
    """Saved models only load reliably in the scikit-learn version that wrote them."""
    try:
        report = json.loads((out / "report.json").read_text())
    except (OSError, ValueError):
        return False
    files = all((out / f).exists() for f in ("models.joblib", "songs.joblib"))
    return files and report.get("format") == FORMAT and report.get("sklearn") == sklearn.__version__


if __name__ == "__main__":
    if "--check" in sys.argv[1:]:
        sys.exit(None if is_current() else "The saved models don't match this scikit-learn. Run: python -m app.train")
    train()
