// Shared tradign.com shell.
//
// Renders the header and footer once for every page so the static pages stay
// no-build and easy to serve as static files, mirroring the Velator landing
// site. The document uses native scrolling and a sticky header.
(function () {
  "use strict";

  // One row per tool as each ships. See docs/design.md for the order.
  var tools = [
    ["Position size", "index.html"],
    ["Calculator", "calculator/index.html"],
  ];

  // The views inside each page, in deck order.
  var sections = [
    ["Formulas", "index.html#formulas"],
    ["Method", "index.html#method"],
    ["FAQ", "index.html#faq"],
  ];

  var calculatorSections = [
    ["Formulas", "calculator/index.html#formulas"],
    ["FAQ", "calculator/index.html#faq"],
  ];

  function currentSections() {
    if (isPage("calculator/index.html")) return calculatorSections;
    if (isPage("index.html")) return sections;
    return [];
  }

  var VELATOR = "https://velator.ai";
  var INCLINE = "https://inclineltd.com";

  // Social row in the footer. One configured public link per platform.
  var SOCIAL = [
    ["GitHub", "https://github.com/tradign/website", "currentColor"],
    ["YouTube", "https://www.youtube.com/@ashishkaloge", "#ff0000"],
    ["Instagram", "https://www.instagram.com/ashishkaloge/", "url(#ig-grad)"],
    ["LinkedIn", "https://www.linkedin.com/in/ashishkaloge/", "#0a66c2"],
    ["X", "https://x.com/ashishkaloge", "currentColor"],
    ["Reddit", "https://www.reddit.com/user/ashishkaloge/", "#ff4500"],
  ];

  // 24x24 glyphs, one path each.
  var SOCIAL_PATHS = {
    GitHub:
      "M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 " +
      "0-.27-.01-1-.02-1.96-3.2.69-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 " +
      "1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 " +
      "0-1.26.45-2.29 1.19-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 " +
      "3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.8 1.18 1.83 1.18 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 " +
      "1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.73 18.27.5 12 .5Z",
    YouTube:
      "M23.5 6.2a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.51A3.02 3.02 0 0 0 .5 6.2C0 8.08 0 12 0 12s0 " +
      "3.92.5 5.8a3.02 3.02 0 0 0 2.12 2.14c1.88.51 9.38.51 9.38.51s7.5 0 9.38-.51A3.02 3.02 0 0 0 23.5 17.8c.5-1.88.5-5.8.5-5.8s0-3.92-.5-5.8ZM9.6 15.57V8.43L15.82 12 9.6 15.57Z",
    Instagram:
      "M12 2.16c3.2 0 3.58.01 4.85.07 1.17.05 1.8.25 2.23.41.56.22.96.48 1.38.9.42.42.68.82.9 1.38.16.42.36 " +
      "1.06.41 2.23.06 1.27.07 1.65.07 4.85s-.01 3.58-.07 4.85c-.05 1.17-.25 1.8-.41 2.23-.22.56-.48.96-.9 " +
      "1.38-.42.42-.82.68-1.38.9-.42.16-1.06.36-2.23.41-1.27.06-1.65.07-4.85.07s-3.58-.01-4.85-.07c-1.17-.05-1.8-.25-2.23-.41a3.7 " +
      "3.7 0 0 1-1.38-.9 3.7 3.7 0 0 1-.9-1.38c-.16-.42-.36-1.06-.41-2.23C2.17 15.58 2.16 15.2 2.16 12s.01-3.58.07-4.85c.05-1.17.25-1.8.41-2.23.22-.56.48-.96.9-1.38.42-.42.82-.68 " +
      "1.38-.9.42-.16 1.06-.36 2.23-.41C8.42 2.17 8.8 2.16 12 2.16ZM12 0C8.74 0 8.33.01 7.05.07 5.78.13 4.9.33 4.14.63a5.9 5.9 0 0 0-2.13 " +
      "1.38A5.9 5.9 0 0 0 .63 4.14c-.3.76-.5 1.64-.56 2.91C.01 8.33 0 8.74 0 12s.01 3.67.07 4.95c.06 1.27.26 2.15.56 2.91.3.79.72 1.46 1.38 " +
      "2.13a5.9 5.9 0 0 0 2.13 1.38c.76.3 1.64.5 2.91.56C8.33 23.99 8.74 24 12 24s3.67-.01 4.95-.07c1.27-.06 2.15-.26 2.91-.56a5.9 5.9 0 0 0 " +
      "2.13-1.38 5.9 5.9 0 0 0 1.38-2.13c.3-.76.5-1.64.56-2.91.06-1.28.07-1.69.07-4.95s-.01-3.67-.07-4.95c-.06-1.27-.26-2.15-.56-2.91a5.9 5.9 " +
      "0 0 0-1.38-2.13A5.9 5.9 0 0 0 19.86.63c-.76-.3-1.64-.5-2.91-.56C15.67.01 15.26 0 12 0Zm0 5.84a6.16 6.16 0 1 0 0 12.32 6.16 6.16 0 0 0 " +
      "0-12.32ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm7.85-10.41a1.44 1.44 0 1 1-2.88 0 1.44 1.44 0 0 1 2.88 0Z",
    LinkedIn:
      "M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 " +
      "1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.07 2.07 0 1 1 0-4.13 2.07 2.07 0 0 1 0 " +
      "4.13Zm1.78 13.02H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z",
    X:
      "M18.24 2.25h3.31l-7.23 8.26L23.06 21.75h-6.66l-5.21-6.82-5.97 6.82H1.9l7.73-8.84L1.25 2.25h6.83l4.71 " +
      "6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z",
    Reddit:
      "M24 11.78a2.55 2.55 0 0 0-4.32-1.83 12.5 12.5 0 0 0-6.8-2.16l1.16-3.65 3.1.73a1.83 1.83 0 1 0 .2-1.44l-3.63-.86a.72.72 " +
      "0 0 0-.86.49l-1.47 4.62a12.5 12.5 0 0 0-7.06 2.2 2.55 2.55 0 1 0-2.8 4.15 4.9 4.9 0 0 0-.06.77c0 3.9 4.55 7.06 " +
      "10.16 7.06s10.16-3.16 10.16-7.06a4.9 4.9 0 0 0-.06-.76A2.55 2.55 0 0 0 24 11.78ZM7.1 13.6a1.83 1.83 0 1 1 3.66 0 1.83 " +
      "1.83 0 0 1-3.66 0Zm9.9 4.8c-1.24 1.25-3.62 1.34-4.32 1.34-.7 0-3.08-.09-4.32-1.34a.47.47 0 0 1 .67-.67c.78.79 " +
      "2.46 1.07 3.65 1.07 1.19 0 2.87-.28 3.66-1.07a.47.47 0 1 1 .66.67Zm-.13-2.97a1.83 1.83 0 1 1 0-3.66 1.83 1.83 0 0 1 0 3.66Z",
  };

  function currentPrefix() {
    var script =
      document.currentScript || document.querySelector('script[src*="site.js"]');
    var src = script ? script.getAttribute("src") || "" : "";
    src = src.split("#")[0].split("?")[0];
    return src.replace(/_tools\/js\/site\.js$/, "");
  }

  var prefix = currentPrefix();

  function href(path) {
    return /^https?:\/\//.test(path) ? path : prefix + path;
  }

  function pagePath() {
    return decodeURIComponent(
      window.location.pathname.replace(/\/$/, "/index.html")
    );
  }

  /**
   * Whether `path` is the page being viewed. Resolving it against the current
   * URL matters: a bare suffix test treats every directory's index.html as the
   * site root, so /calculator/index.html would claim to be the home page and
   * inherit its view anchors.
   */
  function isPage(path) {
    if (/^https?:\/\//.test(path)) return false;
    try {
      var target = new URL(href(path), window.location.href).pathname;
      return decodeURIComponent(target) === pagePath();
    } catch (error) {
      return pagePath().endsWith(path);
    }
  }

  /**
   * A link to a view. On the page that owns it this must be a bare fragment:
   * "index.html#method" differs from the current URL whenever the calculator
   * has written its inputs into the query string, and the browser would
   * reload the page and throw those inputs away.
   */
  function sectionHref(path) {
    var parts = path.split("#");
    if (isPage(parts[0])) return "#" + parts[1];
    return href(parts[0]) + "#" + parts[1];
  }

  // The unplated compass clock keeps the shared shell light while preserving
  // the same geometry and red hand as the plated favicon.
  function markSvg() {
    return (
      '<svg class="logo-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">' +
      '<path class="mark-lit" d="M32 1 L32 12 L28.9 12 Z"/>' +
      '<path class="mark-shade" d="M32 1 L35.1 12 L32 12 Z"/>' +
      '<path class="mark-lit" d="M32 1 L32 12 L28.9 12 Z" transform="rotate(90 32 32)"/>' +
      '<path class="mark-shade" d="M32 1 L35.1 12 L32 12 Z" transform="rotate(90 32 32)"/>' +
      '<path class="mark-lit" d="M32 1 L32 12 L28.9 12 Z" transform="rotate(180 32 32)"/>' +
      '<path class="mark-shade" d="M32 1 L35.1 12 L32 12 Z" transform="rotate(180 32 32)"/>' +
      '<path class="mark-lit" d="M32 1 L32 12 L28.9 12 Z" transform="rotate(270 32 32)"/>' +
      '<path class="mark-shade" d="M32 1 L35.1 12 L32 12 Z" transform="rotate(270 32 32)"/>' +
      '<path class="mark-lit" d="M32 5.5 L32 12 L29.8 12 Z" transform="rotate(45 32 32)"/>' +
      '<path class="mark-shade" d="M32 5.5 L34.2 12 L32 12 Z" transform="rotate(45 32 32)"/>' +
      '<path class="mark-lit" d="M32 5.5 L32 12 L29.8 12 Z" transform="rotate(135 32 32)"/>' +
      '<path class="mark-shade" d="M32 5.5 L34.2 12 L32 12 Z" transform="rotate(135 32 32)"/>' +
      '<path class="mark-lit" d="M32 5.5 L32 12 L29.8 12 Z" transform="rotate(225 32 32)"/>' +
      '<path class="mark-shade" d="M32 5.5 L34.2 12 L32 12 Z" transform="rotate(225 32 32)"/>' +
      '<path class="mark-lit" d="M32 5.5 L32 12 L29.8 12 Z" transform="rotate(315 32 32)"/>' +
      '<path class="mark-shade" d="M32 5.5 L34.2 12 L32 12 Z" transform="rotate(315 32 32)"/>' +
      '<circle class="mark-ring" cx="32" cy="32" r="19.5" fill="none" stroke-width="5"/>' +
      '<path class="mark-lit" d="M32 17 L34.2 33.4 L29.8 33.4 Z" transform="rotate(-60 32 32)"/>' +
      '<g transform="rotate(60 32 32)">' +
      '<path class="mark-minute-lit" d="M32 6 L32 33.4 L29.9 33.4 Z"/>' +
      '<path class="mark-minute-shade" d="M32 6 L34.1 33.4 L32 33.4 Z"/>' +
      "</g>" +
      '<circle class="mark-lit" cx="32" cy="32" r="2.6"/>' +
      "</svg>"
    );
  }

  function outSvg() {
    return (
      '<svg class="nav-out" viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M14 4h6v6"/><path d="M20 4 11 13"/>' +
      '<path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
    );
  }

  function logoHtml() {
    return (
      '<a class="logo" href="' +
      href("index.html") +
      '" data-home aria-label="tradign home">' +
      markSvg() +
      "<span>tradign</span></a>"
    );
  }

  /** The social row, rendered from the configured links above. */
  function socialHtml() {
    var icons = SOCIAL.map(function (item) {
      var name = item[0];
      var url = item[1];
      var fill = item[2];
      var svg =
        '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
        '<path fill="' +
        fill +
        '" d="' +
        SOCIAL_PATHS[name] +
        '"/></svg>';

      return (
        '<a class="social-link" href="' +
        url +
        '" target="_blank" rel="noopener" aria-label="' +
        name +
        '">' +
        svg +
        "</a>"
      );
    }).join("");

    // Instagram's mark is a gradient rather than a flat colour, so the stops
    // are defined once here and referenced by the icon above.
    return (
      '<svg class="social-defs" aria-hidden="true" focusable="false">' +
      '<defs><linearGradient id="ig-grad" x1="0%" y1="100%" x2="100%" y2="0%">' +
      '<stop offset="0%" stop-color="#ffdd55"/>' +
      '<stop offset="30%" stop-color="#ff543e"/>' +
      '<stop offset="65%" stop-color="#c837ab"/>' +
      '<stop offset="100%" stop-color="#6559ca"/>' +
      "</linearGradient></defs></svg>" +
      '<div class="social">' +
      icons +
      "</div>"
    );
  }

  function renderHeader(root) {
    root.classList.add("header");
    root.innerHTML =
      '<div class="header-inner container">' +
      logoHtml() +
      '<nav class="nav" aria-label="Main">' +
      '<a class="nav-link" href="' +
      href("calculator/index.html") +
      '"' +
      (isPage("calculator/index.html") ? ' aria-current="page"' : "") +
      ">Calculator</a>" +
      // The view anchors only exist on the page that owns them.
      currentSections()
        .map(function (item) {
          return (
            '<a class="nav-link nav-link--section" href="' +
            sectionHref(item[1]) +
            '">' +
            item[0] +
            "</a>"
          );
        })
        .join("") +
      '<a class="nav-link nav-link--project" href="' +
      VELATOR +
      '" target="_blank" rel="noopener">Velator' +
      outSvg() +
      "</a>" +
      "</nav>" +
      "</div>";
  }

  // Brand block, link columns, watermark, base row: the same shape as the
  // Incline and Velator footers so the family reads as one hand.
  var footerCols = [
    ["Tools", tools],
    ["Home page", sections],
    [
      "Project",
      [
        ["Velator", VELATOR],
        ["Incline", INCLINE],
      ],
    ],
  ];

  function renderFooter(root) {
    root.classList.add("footer");

    var cols = footerCols
      .map(function (col) {
        var links = col[1]
          .map(function (link) {
            var external = /^https?:\/\//.test(link[1]);
            var to = link[1].indexOf("#") > -1 ? sectionHref(link[1]) : href(link[1]);
            return (
              '<a href="' +
              to +
              '"' +
              (external ? ' target="_blank" rel="noopener"' : "") +
              ">" +
              link[0] +
              "</a>"
            );
          })
          .join("");
        return (
          '<div class="footer-col"><span class="footer-col-title">' +
          col[0] +
          "</span>" +
          links +
          "</div>"
        );
      })
      .join("");

    root.innerHTML =
      '<div class="container">' +
      '<div class="footer-top">' +
      "<div>" +
      logoHtml() +
      '<p class="footer-tag">Free browser-based trading calculators. This ' +
      "source has no signup, ads, analytics integration or calculator API. " +
      "Shared URLs contain the inputs used " +
      "to reproduce a calculation.</p>" +
      socialHtml() +
      "</div>" +
      '<nav class="footer-cols" aria-label="Footer">' +
      cols +
      "</nav>" +
      "</div>" +
      '<div class="footer-word" aria-hidden="true">tradign</div>' +
      '<div class="footer-base">' +
      "<span>&copy; 2026 tradign. Not financial advice.</span>" +
      '<span>Built by <a href="' +
      VELATOR +
      '" target="_blank" rel="noopener">Velator</a>' +
      ".</span>" +
      "</div>" +
      "</div>";
  }

  /**
   * The wordmark returns this page to the top without reloading or discarding
   * the calculator query. Off this page it stays an ordinary link home.
   */
  function initHome() {
    document.querySelectorAll("[data-home]").forEach(function (link) {
      link.addEventListener("click", function (event) {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        if (!isPage(link.getAttribute("href").split("#")[0])) return;

        event.preventDefault();
        window.scrollTo({
          top: 0,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
        });

        // Drop a stale #section from the address without touching the inputs
        // the calculator keeps in the query string.
        if (window.location.hash) {
          try {
            window.history.replaceState(
              null,
              "",
              window.location.pathname + window.location.search
            );
          } catch (error) {
            // A restrictive browser context can reject replaceState. Scrolling
            // still worked and the calculation remains intact.
          }
        }
      });
    });
  }

  var header = document.querySelector("[data-site-header]");
  if (header) renderHeader(header);

  var footer = document.querySelector("[data-site-footer]");
  if (footer) renderFooter(footer);

  initHome();
})();
