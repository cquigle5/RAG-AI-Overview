(function () {
  "use strict";

  // ---------- URL params ----------
  var params = new URLSearchParams(window.location.search);
  var condition = parseInt(params.get("condition"), 10);
  if ([1, 2, 3].indexOf(condition) === -1) condition = 1;
  var pid = params.get("pid") || "anonymous";
  var debugMode = params.get("debug") === "1";
  var devMode = params.get("dev") === "1";
  var presetQuery = params.get("q") || "";

  var CHEVRON_SVG = '<svg class="chevron" viewBox="0 0 53 53" aria-hidden="true" focusable="false"><path d="M27.825 26.5L17.6667 16.3417L20.7583 13.25L34.0083 26.5L20.7583 39.75L17.6667 36.6583L27.825 26.5Z" fill="currentColor"/></svg>';

  // ---------- State ----------
  var dataset = null;
  var currentQueryRecord = null;
  var currentView = "results"; // "results" | "article"
  var articleOpenedAt = null;
  var articleOpenMeta = null;
  var loggedScrollThresholds = {};

  window.__eventLog = window.__eventLog || [];

  // ---------- DOM refs ----------
  var searchForm = document.getElementById("search-form");
  var searchInput = document.getElementById("search-input");
  var resultsView = document.getElementById("results-view");
  var resultsContainer = document.getElementById("results-container");
  var articleView = document.getElementById("article-view");
  var articleContent = document.getElementById("article-content");
  var backButton = document.getElementById("back-button");
  var debugPanel = document.getElementById("debug-panel");
  var debugLog = document.getElementById("debug-log");
  var debugExportBtn = document.getElementById("debug-export");

  // ---------- Logging ----------
  function log(type, detail) {
    var event = {
      type: type,
      timestamp: new Date().toISOString(),
      pid: pid,
      condition: condition,
      detail: detail || {}
    };
    window.__eventLog.push(event);

    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ source: "search-experiment", event: event }, "*");
      } catch (e) {
        /* ignore postMessage errors (e.g. cross-origin restrictions) */
      }
    }

    if (debugMode) renderDebugLine(event);
    return event;
  }

  function renderDebugLine(event) {
    var line = document.createElement("div");
    line.textContent = JSON.stringify(event);
    debugLog.appendChild(line);
    debugLog.scrollTop = debugLog.scrollHeight;
  }

  function setupDebugPanel() {
    if (!debugMode) return;
    debugPanel.hidden = false;
    debugExportBtn.addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(window.__eventLog, null, 2)], { type: "application/json" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "search-experiment-event-log-" + pid + ".json";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    });
  }

  function setupDevPanel() {
    if (!devMode) return;
    var panel = document.createElement("div");
    panel.className = "dev-panel";
    var label = document.createElement("span");
    label.textContent = "Condition:";
    panel.appendChild(label);
    [1, 2, 3].forEach(function (n) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = String(n);
      if (n === condition) btn.className = "active";
      btn.addEventListener("click", function () {
        var p = new URLSearchParams(window.location.search);
        p.set("condition", String(n));
        window.location.search = p.toString();
      });
      panel.appendChild(btn);
    });
    document.body.appendChild(panel);
  }

  // ---------- Scroll depth tracking ----------
  var scrollTicking = false;
  function onScroll() {
    if (scrollTicking) return;
    scrollTicking = true;
    window.requestAnimationFrame(function () {
      scrollTicking = false;
      var doc = document.documentElement;
      var scrollable = doc.scrollHeight - window.innerHeight;
      var percent = scrollable <= 0 ? 100 : Math.min(100, Math.round(((window.scrollY) / scrollable) * 100));
      [25, 50, 75, 100].forEach(function (threshold) {
        var key = currentView + ":" + threshold;
        if (percent >= threshold && !loggedScrollThresholds[key]) {
          loggedScrollThresholds[key] = true;
          log("scroll_depth", { view: currentView, threshold: threshold, article_id: articleOpenMeta ? articleOpenMeta.article_id : null });
        }
      });
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });

  function resetScrollTracking() {
    loggedScrollThresholds = {};
    window.scrollTo(0, 0);
  }

  // ---------- Escaping ----------
  function esc(str) {
    var div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  // ---------- Query matching ----------
  function findQueryRecord(text) {
    if (!dataset || !dataset.queries) return null;
    var normalized = text.trim().toLowerCase();
    if (!normalized) return null;

    var exact = dataset.queries.find(function (q) {
      return q.query.trim().toLowerCase() === normalized;
    });
    if (exact) return exact;

    var partial = dataset.queries.find(function (q) {
      var qn = q.query.trim().toLowerCase();
      return qn.indexOf(normalized) !== -1 || normalized.indexOf(qn) !== -1;
    });
    return partial || null;
  }

  function getArticle(articleId) {
    if (!dataset || !dataset.articles) return null;
    return dataset.articles.find(function (a) { return a.id === articleId; }) || null;
  }

  function getSourceById(queryRecord, sourceId) {
    if (!queryRecord || !queryRecord.sources) return null;
    return queryRecord.sources.find(function (s) { return s.id === sourceId; }) || null;
  }

  // ---------- Rendering: results ----------
  function renderResults() {
    resultsContainer.innerHTML = "";

    if (!currentQueryRecord) {
      var empty = document.createElement("p");
      empty.className = "no-results";
      empty.textContent = searchInput.value.trim()
        ? "No results found for \"" + searchInput.value.trim() + "\". Try a different query."
        : "Type a query above and press search to begin.";
      resultsContainer.appendChild(empty);
      return;
    }

    var echo = document.createElement("p");
    echo.className = "query-echo";
    echo.textContent = "Results for “" + currentQueryRecord.query + "”";
    resultsContainer.appendChild(echo);

    if (condition === 1) {
      renderCondition1(currentQueryRecord);
    } else if (condition === 2) {
      renderCondition2(currentQueryRecord);
    } else {
      renderCondition3(currentQueryRecord);
    }
  }

  function buildResultsList(qr) {
    var list = document.createElement("ul");
    list.className = "results-list";
    list.setAttribute("aria-label", "Search results");

    (qr.results || []).forEach(function (result) {
      var item = document.createElement("li");
      item.className = "result-item";
      item.innerHTML =
        '<div class="result-source-row">' +
          '<span class="result-favicon" aria-hidden="true"></span>' +
          '<span>' + esc(result.source_name) + '</span>' +
          '<span class="result-url">' + esc(result.display_url) + '</span>' +
        '</div>' +
        '<a href="#" class="result-title" data-article-id="' + esc(result.article_id || result.id) + '">' + esc(result.title) + '</a>' +
        '<p class="result-snippet">' + esc(result.snippet) + '</p>';

      var link = item.querySelector(".result-title");
      link.addEventListener("click", function (e) {
        e.preventDefault();
        var articleId = result.article_id || result.id;
        log("result_click", { item_id: result.id, article_id: articleId });
        openArticle(articleId, { origin_type: "result", origin_id: result.id });
      });

      list.appendChild(item);
    });

    return list;
  }

  function buildAiOverviewBlock(qr, withCitations) {
    var wrap = document.createElement("div");
    wrap.className = "ai-overview";

    var title = document.createElement("h2");
    title.className = "ai-overview-title";
    title.textContent = "AI Overview";
    title.setAttribute("aria-label", "AI Overview (" + (qr.summary.ai_label || "AI-generated") + ")");
    wrap.appendChild(title);

    var textEl = document.createElement("p");
    textEl.className = "ai-overview-text is-collapsed";
    textEl.id = "ai-overview-text";
    textEl.innerHTML = withCitations ? buildSummaryWithCitations(qr) : esc(qr.summary.text);
    wrap.appendChild(textEl);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ai-expand-btn";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "ai-overview-text");
    btn.innerHTML = '<span class="ai-expand-label">See More</span>' + CHEVRON_SVG;
    btn.addEventListener("click", function () {
      var isCollapsedNow = textEl.classList.toggle("is-collapsed");
      var expanded = !isCollapsedNow;
      btn.setAttribute("aria-expanded", String(expanded));
      btn.querySelector(".ai-expand-label").textContent = expanded ? "See Less" : "See More";
      log(expanded ? "ai_overview_expand" : "ai_overview_collapse", { query_id: qr.id });
    });
    wrap.appendChild(btn);

    if (withCitations) {
      textEl.querySelectorAll(".citation-marker").forEach(function (markerEl) {
        markerEl.addEventListener("click", function (e) {
          e.preventDefault();
          var sourceId = markerEl.dataset.sourceId;
          var source = getSourceById(qr, sourceId);
          var articleId = source ? (source.article_id || source.id) : sourceId;
          log("citation_click", { marker: markerEl.dataset.marker, source_id: sourceId, article_id: articleId });
          openArticle(articleId, { origin_type: "citation", origin_id: sourceId });
        });
      });
    }

    return wrap;
  }

  function buildSourcesPanel(qr) {
    var sourcesPanel = document.createElement("nav");
    sourcesPanel.className = "sources-panel";
    sourcesPanel.setAttribute("aria-label", "Sources");

    (qr.sources || []).forEach(function (source) {
      var a = document.createElement("a");
      a.href = "#";
      a.className = "source-card";
      a.dataset.sourceId = source.id;
      a.innerHTML =
        '<div class="source-card-text">' +
          '<div class="result-source-row">' +
            '<span class="result-favicon" aria-hidden="true"></span>' +
            '<span class="result-url">' + esc(source.display_url || source.url) + '</span>' +
          '</div>' +
          '<span class="source-title">' + esc(source.title) + '</span>' +
          '<p class="source-snippet">' + esc(source.snippet || source.source_name) + '</p>' +
        '</div>' +
        '<span class="source-picture" aria-hidden="true">Picture</span>';
      a.addEventListener("click", function (e) {
        e.preventDefault();
        log("source_click", { source_id: source.id, article_id: source.article_id || source.id });
        openArticle(source.article_id || source.id, { origin_type: "source", origin_id: source.id });
      });
      sourcesPanel.appendChild(a);
    });

    return sourcesPanel;
  }

  function renderCondition1(qr) {
    resultsContainer.appendChild(buildResultsList(qr));
  }

  function renderCondition2(qr) {
    resultsContainer.appendChild(buildAiOverviewBlock(qr, false));
    resultsContainer.appendChild(buildResultsList(qr));
  }

  function renderCondition3(qr) {
    var layout = document.createElement("div");
    layout.className = "ai-overview-layout has-sources";

    var leftCol = document.createElement("div");
    leftCol.className = "ai-overview-column";
    leftCol.appendChild(buildAiOverviewBlock(qr, true));
    leftCol.appendChild(buildResultsList(qr));
    layout.appendChild(leftCol);

    layout.appendChild(buildSourcesPanel(qr));
    resultsContainer.appendChild(layout);
  }

  function buildSummaryWithCitations(qr) {
    var text = qr.summary.text || "";
    var citations = (qr.citations || []).slice().sort(function (a, b) { return a.position - b.position; });

    var html = "";
    var cursor = 0;
    citations.forEach(function (c) {
      var pos = Math.max(cursor, Math.min(text.length, c.position));
      html += esc(text.slice(cursor, pos));
      html += '<a href="#" class="citation-marker" data-marker="' + esc(c.marker) + '" data-source-id="' + esc(c.source_id) + '" aria-label="Citation ' + esc(c.marker) + '">' + esc(c.marker) + '</a>';
      cursor = pos;
    });
    html += esc(text.slice(cursor));
    return html;
  }

  // ---------- Article view ----------
  function openArticle(articleId, originMeta) {
    var article = getArticle(articleId);
    if (!article) {
      articleContent.innerHTML = '<p class="no-results">Article not found.</p>';
    } else {
      var paragraphs = String(article.body || "")
        .split(/\n\s*\n/)
        .map(function (p) { return "<p>" + esc(p.trim()) + "</p>"; })
        .join("");
      articleContent.innerHTML =
        '<h1 id="article-heading" tabindex="-1">' + esc(article.title) + '</h1>' +
        '<p class="article-meta">' + esc(article.source_name) + (article.author ? " &middot; " + esc(article.author) : "") + (article.date ? " &middot; " + esc(article.date) : "") + '</p>' +
        '<div class="article-body">' + paragraphs + '</div>';
    }

    resultsView.hidden = true;
    articleView.hidden = false;
    currentView = "article";
    resetScrollTracking();

    articleOpenedAt = Date.now();
    articleOpenMeta = Object.assign({ article_id: articleId }, originMeta);
    log("article_view_start", articleOpenMeta);

    var heading = document.getElementById("article-heading");
    if (heading) heading.focus();
  }

  function closeArticle() {
    if (articleOpenMeta) {
      var duration = Date.now() - articleOpenedAt;
      log("article_view_end", Object.assign({ duration_ms: duration }, articleOpenMeta));
    }
    articleOpenMeta = null;
    articleOpenedAt = null;

    articleView.hidden = true;
    resultsView.hidden = false;
    currentView = "results";
    resetScrollTracking();

    log("return_to_results", {});
    var heading = document.getElementById("results-heading");
    if (heading) heading.focus();
  }

  backButton.addEventListener("click", closeArticle);

  // ---------- Search ----------
  function runSearch(text) {
    currentQueryRecord = findQueryRecord(text);
    if (currentQueryRecord) {
      log("query_matched", { query_id: currentQueryRecord.id, query_text: text });
    } else {
      log("query_no_match", { query_text: text });
    }
    renderResults();
    resetScrollTracking();
  }

  searchForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var text = searchInput.value;
    log("search_submitted", { query_text: text });
    runSearch(text);
  });

  // ---------- End of session ----------
  window.addEventListener("pagehide", function () {
    if (articleOpenMeta) {
      var duration = Date.now() - articleOpenedAt;
      log("article_view_end", Object.assign({ duration_ms: duration, reason: "page_unload" }, articleOpenMeta));
    }
    log("session_end", {});
  });

  // ---------- Init ----------
  function init() {
    setupDebugPanel();
    setupDevPanel();
    log("page_load", { url: window.location.href });
    log("condition_shown", { condition: condition });

    fetch("data/sample-data.json")
      .then(function (r) { return r.json(); })
      .then(function (data) {
        dataset = data;
        log("data_loaded", { query_count: (data.queries || []).length, article_count: (data.articles || []).length });

        if (presetQuery) {
          searchInput.value = presetQuery;
          runSearch(presetQuery);
        } else {
          renderResults();
        }
      })
      .catch(function (err) {
        log("data_load_error", { message: String(err) });
        resultsContainer.innerHTML = '<p class="no-results">Could not load search data.</p>';
      });
  }

  init();
})();
