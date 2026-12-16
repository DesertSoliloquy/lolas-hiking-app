# US trails data

The trails layer comes from the USGS National Transportation Dataset, which is public domain.
USGS publishes one GeoPackage per state at
`https://prd-tnm.s3.amazonaws.com/StagedProducts/Tran/GPKG/`.

## How to rebuild it

1. On GitHub, open the **Actions** tab.
2. Click **Build US trails**, then **Run workflow**.
3. Type the state codes separated by spaces, for example `CO NM UT AZ`, and click **Run workflow**.

The run downloads each state, builds the files, stores them as the release named `trails-data`, and
then republishes the website so it serves them under `trails/`. Every run replaces the whole set,
so list every state you want each time.

## What gets built

- `trails.pmtiles`: every trail line, for the map. The map reads only the small parts it needs.
- `XX-index.json`: one list per state (name, number, uses, length, location), for search.
- `cells/*.json`: full-detail trail lines in half-degree squares. Saving a trail on a phone
  downloads only the square that holds it. No server script is needed.
- `states.json`: which states are included and when they were built.

Segments with the same name whose ends touch (within 25 m) are joined into one trail.

## Size limit

GitHub Pages sites are limited to about 1 GB. Colorado and New Mexico together take about 140 MB, so
roughly the western states will fit. The whole country will need your own web host (milestone 4).

## Run it on a computer

You need Python 3 and tippecanoe. Then: `python3 build_all.py OUT_FOLDER CO NM`.
