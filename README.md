# Basslyne

**Discover the science behind the sound.** What do popular songs have in common? Basslyne is an interactive website and a notebook that explore 81,043 Spotify songs across 114 genres.

![Overview page: one bar per genre, showing average popularity](docs/screenshots/overview.png)

## What it found

| Question | Answer |
|---|---|
| What makes songs popular? | Genre predicts popularity better than sound. Genre alone explains 39% of the differences, audio features alone 14%, and both together 41%. |
| Do genres sound different? | Yes. Genre accounts for 41-49% of the differences in six of nine features, but only 8% of tempo. |
| What are trending songs like? | Louder, more danceable, more often explicit, less acoustic and less instrumental. Most of this shrinks when compared within a genre. |
| Do songs form groups? | Seven overlapping ones. "Dance and feel-good" has the highest share of hits, 6.1%. |

A "hit" is a song with a Spotify popularity of 70 or more. The dataset has no dates, so it can't show real trends.

## Run it

You need Python 3.10 or newer. Anaconda works.

```
python3 run.py
```

The first run sets up a private environment in `.venv` and takes a few minutes. After that it starts in seconds. Your browser opens by itself, and Ctrl+C in the terminal stops it. On Windows, use `python run.py`.

If your scikit-learn version differs from the one that saved the models, Basslyne retrains them once, on its own.

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/GauthamiNP/Basslyne)

`render.yaml` describes the site for [Render](https://render.com/docs/free), and its free plan is enough. On that plan the site sleeps after 15 minutes without visitors, and the next visit takes a minute or two to wake it.

## Pages

| Page | What you can do |
|---|---|
| Overview | See the main findings, and pick any genre from the chart |
| Genre Explorer | See a genre's sound, its top songs, and compare it with another |
| Audio Features | See how energy, tempo and seven other measures relate to hits |
| Music Clusters | Explore a map of songs grouped by sound, and find any song on it |
| Popularity Predictor | Design a song, or change a real one, and see the estimate move |
| Song Comparison | Put two songs side by side |
| Model Insights | See how good the models are, with precision and recall for rare hits |
| Roadmap | See what could come next |

The search box at the top of every page finds songs and artists.

| | |
|---|---|
| ![Music Clusters page](docs/screenshots/clusters.png) | ![Popularity Predictor page](docs/screenshots/predictor.png) |
| ![Genre Explorer page](docs/screenshots/genres.png) | ![Model Insights page](docs/screenshots/insights.png) |

## How good is the predictor?

Every score is for artists the model had not seen in training. No credited artist, featured ones included, is on both the training and the test side.

That takes more than splitting by lead artist, which would leave 34% of songs sharing an artist with the training songs. Collaborations also link 41% of all songs into one chain, too big for a single fold. So the songs are split into five folds by lead artist, and each fold then leaves out the training songs that share any artist with its test songs. This drops 15-19% of the training songs per fold.

| Model | Popularity explained (R²) | Hit ranking (AUC) | Average precision for hits |
|---|---|---|---|
| Audio only | 0.14 | 0.74 | 0.09 |
| Genre only | 0.39 | 0.91 | 0.30 |
| Audio + genre | 0.41 | 0.91 | 0.32 |

Only 3.7% of songs are hits, so average precision is the honest score: random guessing gets 0.04. When the full model is set to find half of all hits, about one in three of its picks is right.

**Limits.** The model is too sure of itself at the top: of the songs it gave more than a 50% chance, 45% were hits. The dataset takes about 1,000 songs per genre and they weren't picked at random, so genre also reflects how each list was made. The model knows nothing about marketing, playlists or fame. It shows what goes together, not what causes a hit.

## How it works

```
app/        Python: clean the data, train the models, serve the API and the site
web/        The website: plain HTML, CSS and JavaScript, with no build step
models/     Saved models, song data and scores, written by app/train.py
results/    Result tables, written by the notebook
tests/      Tests for the data, models and API
data/       The dataset
Basslyne.ipynb   The original analysis
```

The API runs with the site. While it's running, `/docs` lists every address you can call, for example `/api/songs/search?q=blinding+lights`.

## Work on it

```
python3 -m venv .venv-dev && source .venv-dev/bin/activate
pip install -r requirements-dev.txt
python -m app.train     # retrain the models
pytest                  # run the tests
ruff check .            # check the code style
```

GitHub Actions does the same on every push to `main` and every pull request.

To run the notebook instead, use `pip install -r requirements-notebook.txt`, then `jupyter notebook Basslyne.ipynb`.

## Credits

Data: [Spotify Tracks Dataset](https://www.kaggle.com/datasets/maharshipandya/-spotify-tracks-dataset) by Maharshi Pandya. Fonts: Unbounded and Figtree, under the SIL Open Font License.
