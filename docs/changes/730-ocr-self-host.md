# 730. Serve the photo text reader from the app

[Issue #730](https://github.com/sirloinbh/workout-memo/issues/730)

Reading an InBody photo did not work in production: tesseract.js loads its worker, engine and language data from a CDN,
and the Content Security Policy (CSP) allows only the app's own files. The app now serves all of them.

## What is served

They load only when a photo is read.

| File                                     | Size        | Source                                                                |
| ---------------------------------------- | ----------- | --------------------------------------------------------------------- |
| Worker and engine loader (JavaScript)    | 58 KiB gzip | `tesseract.js` and `tesseract.js-core` 7.0.0, already in the lockfile |
| Engine (`tesseract-core-simd-lstm.wasm`) | 2.9 MB      | the same package                                                      |
| `frontend/public/ocr/kor.traineddata.gz` | 1.1 MB      | [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) 4.1.0 |
| `frontend/public/ocr/eng.traineddata.gz` | 2.0 MB      | the same                                                              |

- The language data is Apache-2.0 (`frontend/public/ocr/LICENSE.txt`). `ocr.test.ts` compares its SHA-256 with the official
  files. The browser keeps the data after the first photo.
- `frontend/public/ocr/worker.js` starts the reader, because the build gives the engine file a hashed name that the
  library cannot find alone.
- No npm package was added. `tesseract.js-core` is not listed in `frontend/package.json`: it comes with tesseract.js, so
  the two versions always match.
- The CSP already allowed WebAssembly for this app (project-standards#1822).

## Choices

- **Language data:** `tessdata_fast`, not the `best_int` data that the library takes by default. On 24 invented sheets
  (72 values, clean text in three fonts and two sizes), it gave no wrong value:

  | Data and languages | Korean labels: right / wrong / empty | English labels: right / wrong / empty |
  | ------------------ | ------------------------------------ | ------------------------------------- |
  | fast, kor+eng      | 20 / 0 / 16                          | 36 / 0 / 0                            |
  | best_int, kor+eng  | 11 / 6 / 19                          | 36 / 0 / 0                            |
  | fast, kor          | 22 / 9 / 5                           | 0 / 0 / 36                            |

- **One engine build:** the SIMD one. Tailwind CSS 4 already needs browsers that run it.
- A failed start now shows a reason; before, the message was "undefined".

## Bundle budget

The budget counts every `.js` file of the build. The total goes from 495.7 to 553.7 KiB; the entry chunk stays at 222.5
KiB. The owner approved a total budget of 565 KiB on 2026-12-30 (entry unchanged at 249).

## Checks

- `e2e/inbody-photo.spec.ts` builds the app, serves it with the CSP of `frontend/nginx.conf`, reads an invented sheet and
  checks the four values and that no request leaves the app.
- `ocr.test.ts` and `inbody-import.test.tsx`.

## Limits

- Korean labels are often not recognized (16 of 36 above). The value stays empty and the user types it.
- A photo of a real result sheet was not tried, by rule: tests use invented images only.
