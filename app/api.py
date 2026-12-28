"""The Basslyne API, which also serves the website. Interactive docs are at /docs."""

from contextlib import asynccontextmanager
from functools import lru_cache
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.data import ROOT
from app.store import Store


@lru_cache
def store() -> Store:
    return Store()


@asynccontextmanager
async def lifespan(_: FastAPI):
    store()  # load once at start, so the first visitor doesn't wait
    yield


app = FastAPI(title="Basslyne", description="Discover the science behind the sound.", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=2000)

Share = Annotated[float, Field(ge=0, le=1)]
Feature = Literal[
    "danceability", "energy", "loudness", "speechiness", "acousticness",
    "instrumentalness", "liveness", "valence", "tempo",
]


class SongInput(BaseModel):
    genres: Annotated[list[str], Field(min_length=1, max_length=10)]
    danceability: Share
    energy: Share
    loudness: Annotated[float, Field(ge=-60, le=5, description="Decibels")]
    speechiness: Share
    acousticness: Share
    instrumentalness: Share
    liveness: Share
    valence: Share
    tempo: Annotated[float, Field(ge=30, le=250, description="Beats per minute")]
    minutes: Annotated[float, Field(ge=0.5, le=15)] = 3.5
    explicit: bool = False
    key: Annotated[int, Field(ge=0, le=11)] = 0
    mode: Annotated[int, Field(ge=0, le=1)] = 1
    time_signature: Annotated[int, Field(ge=1, le=5)] = 4


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "songs": len(store().songs)}


@app.get("/api/overview")
def overview() -> dict:
    return store().overview()


@app.get("/api/songs/search")
def search(q: Annotated[str, Query(max_length=100)], limit: Annotated[int, Query(ge=1, le=50)] = 8) -> list[dict]:
    return store().search(q, limit)


@app.get("/api/songs/{track_id}")
def song(track_id: str) -> dict:
    found = store().song(track_id)
    if found is None:
        raise HTTPException(404, "No song has that id.")
    return found


@app.get("/api/genres")
def genres() -> list[dict]:
    return store().genre_table.rename_axis("genre").reset_index().to_dict("records")


@app.get("/api/genres/{name}")
def genre(name: str) -> dict:
    found = store().genre(name)
    if found is None:
        raise HTTPException(404, "No genre has that name.")
    return found


@app.get("/api/features")
def features() -> dict:
    return store().features()


@app.get("/api/features/{name}")
def feature(name: Feature) -> dict:
    return store().feature(name)


@app.get("/api/clusters")
def clusters() -> dict:
    s = store()
    return {"groups": s.groups(), "loadings": s.pca_loadings, "variance": s.pca_variance}


@app.get("/api/clusters/points")
def cluster_points(count: Annotated[int, Query(ge=100, le=20_000)] = 9000) -> dict:
    return store().map_points(count)


@app.post("/api/predict")
def predict(song: SongInput) -> dict:
    unknown = set(song.genres) - set(store().models["genres"])
    if unknown:
        raise HTTPException(422, f"Unknown genre: {', '.join(sorted(unknown))}")
    return store().predict(song.model_dump())


@app.get("/api/model")
def model() -> dict:
    return store().report


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
