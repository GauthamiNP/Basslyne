"""Load and clean the dataset. The rules match Basslyne.ipynb, section 1."""

from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
DATA_FILE = ROOT / "data" / "dataset.csv"
HIT = 70  # popularity at or above this counts as a hit
KEY = ["track_name", "artists"]
FEATURES = [
    "danceability", "energy", "loudness", "speechiness", "acousticness",
    "instrumentalness", "liveness", "valence", "tempo",
]
EXTRAS = ["duration_ms", "key", "mode", "time_signature", "explicit"]


def load_songs(path: Path = DATA_FILE) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Return (songs, song_genres).

    The raw file repeats songs under several genres and several track ids. `songs` has one
    row per title + artists, keeping the most popular release. `song_genres` has one row per
    song and genre label.
    """
    rows = pd.read_csv(path, index_col=0).dropna()
    valid = (
        (rows.tempo > 0) & (rows.time_signature > 0) & rows.duration_ms.between(30_000, 900_000)
    )
    songs = rows.sort_values(["popularity", "track_id"], ascending=[False, True]).drop_duplicates(KEY)
    songs = songs[valid.loc[songs.index]].reset_index(drop=True)
    songs["song"] = songs.index
    songs["lead_artist"] = songs.artists.str.split(";").str[0]
    songs["hit"] = songs.popularity >= HIT
    song_genres = rows[[*KEY, "track_genre"]].drop_duplicates().merge(
        songs[[*KEY, "song"]], on=KEY
    )[["song", "track_genre"]]
    return songs, song_genres


def audio_inputs(songs: pd.DataFrame) -> pd.DataFrame:
    return songs[FEATURES + EXTRAS].astype("float32")


def genre_inputs(songs: pd.DataFrame, song_genres: pd.DataFrame) -> pd.DataFrame:
    """One 0/1 column per genre, in alphabetical order."""
    table = pd.crosstab(song_genres.song, song_genres.track_genre).clip(upper=1)
    return table.reindex(songs.index, fill_value=0).astype("float32")
