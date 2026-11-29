# Search Interface Study — Nova Search

A static, no-build-step front end for a research experiment comparing three search
interface conditions:

1. **Traditional results** — a ranked list of results (title, display URL, source, snippet).
2. **AI summary** — an AI-generated summary answering the query, labeled as AI-generated, with no source links.
3. **AI summary with sources** — the same summary with inline citation markers and a linked list of sources.

All three conditions are rendered from one shared codebase (`index.html` / `css/styles.css` / `js/app.js`)
so that layout, typography, spacing, and branding are identical across conditions — the only thing that
changes is the manipulation itself (results list vs. summary vs. summary + citations/sources).

The engine is branded as the fictional "Nova Search" in the page title only — the header itself carries
no logo or wordmark, just the search bar, category tabs, and avatar placeholder, so there's no product
mark of any kind (real or fictional) for participants to react to.

## Live demo

https://cquigle5.github.io/RAG-AI-Overview/ (hosted via GitHub Pages; the repo is public since it
contains no real participant data, only placeholder content — swap in real data in a private deployment
before running an actual study).

## Running it

No build step or server-side code is required. Any static file server works, for example:

```powershell
python -m http.server 8000
```

Then open `http://localhost:8000/?condition=1`.

Opening `index.html` directly via `file://` will *not* work, because the browser blocks the
`fetch()` call that loads `data/sample-data.json`. Always serve it over HTTP(S).

## URL parameters

| Parameter | Values | Purpose |
|---|---|---|
| `condition` | `1`, `2`, or `3` | Which experimental condition to render. Defaults to `1` if missing or invalid. |
| `pid` | any string | Participant ID, attached to every logged event. Defaults to `"anonymous"`. |
| `q` | any string (URL-encoded) | Optional. Pre-fills the search box and runs that query automatically on load. Participants can still type and submit a new query afterward — the search box is a live input, not display-only. |
| `debug` | `1` | Shows an on-screen panel listing every logged event in real time, plus an "Export JSON" button that downloads the full event log. |
| `dev` | `1` | Shows a small floating condition switcher (buttons `1`/`2`/`3`) pinned to the top-left corner, for quickly flipping between conditions while doing UI work. It's dev-only scaffolding — never shown to participants unless `dev=1` is in the URL, and it's not part of the logged interaction data. |

Example: `index.html?condition=3&pid=P042&q=benefits%20of%20urban%20green%20spaces&debug=1`

### How query matching works

Participants type into the same search box in every condition. On submit, the typed text is matched
(case-insensitive, exact match first, then substring match) against the `query` field of each entry in
`data/sample-data.json`'s `queries` array. If a match is found, that entry's results/summary/sources are
rendered. If nothing matches, a "No results found" message is shown and a `query_no_match` event is logged.

This means the study is driven by whatever queries exist in the JSON file — add more entries to
`queries` to support more search terms.

## Data file: `data/sample-data.json`

The sample file contains two placeholder queries and five placeholder articles. Replace its contents
with real data once the RAG pipeline is ready — the schema below must stay the same, since `js/app.js`
reads these exact field names.

```jsonc
{
  "queries": [
    {
      "id": "q1",                 // unique id for this query/trial
      "query": "search text",     // the query string participants' input is matched against

      // Condition 1 only — one object per traditional search result
      "results": [
        {
          "id": "r1",              // unique result id (used in logging)
          "article_id": "a1",      // which article this result opens (see "articles" below)
          "title": "...",
          "url": "https://...",          // full URL (not navigated to — kept for realism/export)
          "display_url": "example.test › path",  // what's shown under the title
          "source_name": "Example News",
          "snippet": "..."
        }
      ],

      // Conditions 2 and 3
      "summary": {
        "text": "...",                   // the AI summary body text
        "ai_label": "AI-generated overview"  // label shown on the badge
      },

      // Condition 3 only — where inline citation markers get inserted into summary.text
      "citations": [
        {
          "marker": "1",          // what's displayed in the superscript marker
          "source_id": "s1",      // which entry in "sources" this points to
          "position": 97          // character offset into summary.text where the marker is inserted
        }
      ],

      // Condition 3 only — the linked source list under/beside the summary
      "sources": [
        {
          "id": "s1",             // referenced by citations[].source_id
          "article_id": "a1",     // which article this source opens
          "title": "...",
          "url": "https://...",
          "display_url": "example.test › path",
          "source_name": "Example News",
          "snippet": "..."        // optional one-line teaser shown on the source card; falls back to source_name if omitted
        }
      ]
    }
  ],

  // Shared across all conditions. A result (condition 1) and a source (condition 3) that share
  // the same article_id open the exact same article, which is the point: the underlying content
  // is identical, only the surrounding interface differs.
  "articles": [
    {
      "id": "a1",
      "title": "...",
      "source_name": "Example News",
      "author": "Jordan Patel",
      "date": "2026-03-14",
      "body": "Paragraph one.\n\nParagraph two.\n\nParagraph three."  // split on blank lines into <p> tags
    }
  ]
}
```

Notes for whoever builds the RAG data:

- `citations[].position` is a character index into the *raw* `summary.text` string (before any HTML
  escaping). If a position falls outside the string length it's clamped to the nearest valid spot, so an
  approximate value won't break rendering, but accurate positions will look better.
- Every `result.article_id` / `source.id`'s `article_id` must exist in `articles`, or clicking it shows
  an "Article not found" placeholder instead of crashing.
- Condition 2 intentionally ignores `citations` and `sources` even if present — it only reads `summary.text`
  and `summary.ai_label`. You can keep one combined data file for all three conditions; nothing needs to
  be duplicated or condition-specific beyond what's listed above.

## AI overview design (conditions 2 & 3)

The AI summary block matches the Figma file (`AI-Overview`, node `1:2`): no card border around the summary
text itself, a bold inline label (`summary.ai_label`) leading into the paragraph, a full-width pill-shaped
"See More" / "See Less" button with a chevron that flips on toggle, and — for condition 3 — a bordered
sources panel to the side where each entry has a gray "Picture" placeholder box, matching the mockup
exactly (no real thumbnails are fetched). Traditional search results render in the same unordered,
unnumbered list used by condition 1, directly below the AI overview in both conditions 2 and 3.

The summary starts collapsed (3 lines, CSS line-clamp) and expands to full text on click; expand/collapse
is logged as `ai_overview_expand` / `ai_overview_collapse` since that interaction is itself part of what's
being tested. One simplification from the Figma mockup: its "Key Features" bullet list was Google's own
static description of the AI Overviews feature (mockup placeholder content), not a structured field our
data model has — since `summary.text` is a single generated string, there's no bullet list to render. If
the RAG output naturally splits into discrete points, add a `summary.bullets: string[]` field and update
`buildAiOverviewBlock` in `js/app.js` to render them.

## Article view

Clicking a result (condition 1) or a citation marker / source (condition 3) opens the article in-page —
it swaps the results/summary view for an article view inside the same document; nothing navigates to an
external page or a new tab, so participants never leave the study environment. A "Back to results" button
returns to the results/summary view and restores focus to the results heading for keyboard/screen-reader
users.

## Interaction logging

Every event is:

1. Pushed to `window.__eventLog` (an in-page array you can inspect live, e.g. in the browser console).
2. Sent via `window.parent.postMessage({ source: "nova-search-experiment", event }, "*")` if the page is
   embedded in an iframe (e.g. inside Qualtrics) — so the parent page can collect events without any
   shared backend.
3. Rendered live in the on-screen debug panel when `?debug=1` is set.

Each event has the shape:

```json
{
  "type": "result_click",
  "timestamp": "2026-11-29T18:42:11.384Z",
  "pid": "P042",
  "condition": 1,
  "detail": { "item_id": "r1", "article_id": "a1" }
}
```

Event types logged:

| `type` | When | `detail` fields |
|---|---|---|
| `page_load` | Page finishes loading | `url` |
| `condition_shown` | Immediately after `page_load` | `condition` |
| `data_loaded` | `data/sample-data.json` finishes loading | `query_count`, `article_count` |
| `data_load_error` | The data file fails to load | `message` |
| `search_submitted` | Participant submits the search box | `query_text` |
| `query_matched` | Submitted text matches a query in the data file | `query_id`, `query_text` |
| `query_no_match` | Submitted text matches nothing | `query_text` |
| `result_click` | Condition 1 — a result is clicked | `item_id`, `article_id` |
| `ai_overview_expand` | Conditions 2/3 — the "See More" button expands the summary | `query_id` |
| `ai_overview_collapse` | Conditions 2/3 — the "See Less" button collapses the summary | `query_id` |
| `citation_click` | Condition 3 — an inline citation marker is clicked | `marker`, `source_id`, `article_id` |
| `source_click` | Condition 3 — a source list entry is clicked | `source_id`, `article_id` |
| `article_view_start` | An article view opens | `article_id`, `origin_type` (`result`/`citation`/`source`), `origin_id` |
| `article_view_end` | The participant returns from the article (back button, or page unload) | `article_id`, `origin_type`, `origin_id`, `duration_ms`, `reason` (only on unload) |
| `return_to_results` | Back button pressed, after `article_view_end` | — |
| `scroll_depth` | The participant scrolls past 25/50/75/100% of the current view, once each | `view` (`results`/`article`), `threshold`, `article_id` |
| `session_end` | The page is about to unload (`pagehide`) | — |

`window.__eventLog` is never cleared automatically — export it (via the debug panel's "Export JSON"
button, or by reading `window.__eventLog` directly) before navigating away if you need it outside
`postMessage`.

## Embedding in Qualtrics

1. Host the three files (`index.html`, `css/`, `js/`, `data/`) somewhere reachable over HTTPS (GitHub
   Pages, S3, your own server — anywhere that serves static files).
2. In Qualtrics, add a **Text/Graphic** question block and switch to the HTML editor, then insert an
   `<iframe>` pointed at the hosted page with the condition and participant ID filled in, e.g.:

   ```html
   <iframe
     src="https://your-host.example/index.html?condition=${e://Field/Condition}&pid=${e://Field/ResponseID}"
     style="width:100%; min-height:900px; border:0;">
   </iframe>
   ```

   Qualtrics piped text (`${e://Field/...}`) can fill in `condition` and `pid` per respondent/block.
3. Add Qualtrics JavaScript to the question (Question JS: "Edit Question" → JavaScript) to listen for
   logged events and store them, e.g.:

   ```javascript
   Qualtrics.SurveyEngine.addOnload(function () {
     var that = this;
     window.addEventListener("message", function (e) {
       if (!e.data || e.data.source !== "nova-search-experiment") return;
       // Accumulate events and write them to an embedded data field on submit,
       // or append to a Qualtrics embedded data field directly here.
       var log = JSON.parse(Qualtrics.SurveyEngine.getEmbeddedData("interaction_log") || "[]");
       log.push(e.data.event);
       Qualtrics.SurveyEngine.setEmbeddedData("interaction_log", JSON.stringify(log));
     });
   });
   ```

4. Make sure an `interaction_log` embedded data field exists in the survey flow so Qualtrics has
   somewhere to write it.

## Accessibility & responsiveness

- Semantic landmarks (`header`, `nav`, `main`, `article`, `aside`), a skip-to-content link, and a visible
  focus ring (`:focus-visible`).
- All interactive elements are real `<button>`/`<a>` elements reachable and operable by keyboard; opening
  and closing the article view moves focus to the new view's heading.
- Color choices meet standard text-contrast guidelines against the white background.
- Layout is a single responsive column below 720px width (the condition-3 sources panel moves under the
  summary instead of beside it), and the header collapses the wordmark to just the logo icon on small
  screens.

## File structure

```
index.html
css/styles.css
js/app.js
data/sample-data.json
mockup/condition-mockup.png   # original layout reference mockup
README.md
```
