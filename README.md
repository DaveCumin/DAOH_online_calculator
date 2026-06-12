# DAOH Online

A browser-based calculator for **Days Alive and Out of Hospital (DAOH)**.

DAOH is a patient-centred outcome measure that combines hospital length of stay,
re-admissions and mortality into a single value over a fixed follow-up window
(commonly 30, 90, 180 or 365 days from an index date).

This app lets a user upload a CSV of admission events, pick or upload index
dates, choose calculation options, and download per-patient DAOH results
together with summary statistics; all entirely in the browser. No data is
uploaded to a server.

## Features

- CSV upload with interactive column mapping (Patient ID, admission,
  discharge, optional date of death).
- Configurable date format (D/M/Y, M/D/Y, Y-M-D) with `/`, `-` or `.`
  separators.
- Three index-date strategies:
  - First admission per patient.
  - A single shared cohort date.
  - User-supplied CSV of index dates.
- Configurable DAOH period (any positive number of days).
- Three counting modes:
  - **Days**: any calendar day touched by an admission counts as in-hospital.
  - **Nights**: only midnight crossings count.
  - **Exact**: precise time between admission and discharge.
- Merge-gap threshold (hours) to coalesce closely-spaced admissions into a
  single episode.
- Optional "set DAOH = 0 if patient died in the window" rule.
- Per-patient editable index dates with automatic re-calculation.
- Paginated previews of input data, index dates and results.
- Summary statistics and one-click CSV export of results.

## Getting started (use it)

The app is a static single-page application. Either:

1. Open the hosted version [https://daoh.pages.dev](daoh.pages.dev), or
2. Build it locally (see below) and open `build/index.html` in a browser.

Then:

1. Upload your event CSV in the **Event data** panel.
2. Map the columns when prompted.
3. Choose an **index date** strategy in the **Index Dates** panel.
4. Adjust **Settings** (period, counting mode, merge gap, zero-if-dead).
5. Download results as CSV.

A small set of example CSVs is provided in [`_testData/`](./_testData) and can
be used to verify behaviour against known cases.

## Input format

### Event CSV

One row per admission episode. Columns are mapped after upload; any names are
accepted. The following fields are required:

| Field           | Description                                  |
| --------------- | -------------------------------------------- |
| Patient ID      | Unique identifier per patient                |
| Admission date  | Date (and optional time) of admission        |
| Discharge date  | Date (and optional time) of discharge        |
| Date of death   | Optional; blank means "still alive"          |

### Index CSV (optional)

If you choose **Upload Index Dates**, provide a CSV with at least a Patient ID
column and an Index Date column. Duplicate rows for the same patient keep
only the first occurrence.

## Output

Per patient:

- `PatientID`
- `IndexDate`
- `Nadmins` (number of merged admissions within the window)
- `DIH` (days in hospital)
- `DD` (days dead, within the window)
- `DAOH` (days alive and out of hospital)
- `DAOH(%)` (DAOH as a percentage of the period)

## Local development

This project uses [SvelteKit](https://svelte.dev/) with `adapter-static` and a
hash-based router, so the production build is a single static bundle that can
be hosted anywhere (GitHub Pages, S3, a local file, etc.).

```sh
# install dependencies
pnpm install   # or npm install / yarn

# start a dev server
pnpm dev       # or: pnpm dev --open

# produce a static production build in ./build
pnpm build

# preview the production build locally
pnpm preview
```

Type and lint checks:

```sh
pnpm check
pnpm lint
pnpm format
```

## Related software

A reference implementation of the same DAOH calculation is available as an R
package:

> Cumin, D. *DAOH: Days Alive and Out of Hospital calculator (R package).*
> Zenodo. [https://doi.org/10.5281/zenodo.20671491](https://doi.org/10.5281/zenodo.20671491)

The two implementations are intended to produce equivalent results; the test
CSVs under [`_testData/`](./_testData) are used to cross-check this.

## Citing this app

If you use DAOH Online in a publication, please cite both the R package above
and this web application.

## Privacy

All parsing, index-date generation and DAOH calculation happen in the
browser. The CSV you upload never leaves your machine.
