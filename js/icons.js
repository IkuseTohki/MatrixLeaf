// アイコン(SVGスプライト)。HTMLに埋め込まず、読み込み時に挿入する(file:// でも動作)
const ICON_PATHS = {
  up: "M12 19V5M5 12l7-7 7 7",
  dn: "M12 5v14M19 12l-7 7-7-7",
  tr: "M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14",
  ed: "M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4z",
  cp: "M9 9h11v11H9zM5 15V4h11",
  pl: "M12 5v14M5 12h14",
  al: "M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 001.7 3h16.6A2 2 0 0022 18L13.7 3.9a2 2 0 00-3.4 0z",
  ck: "M5 13l4 4L19 7",
  cd: "M6 9l6 6 6-6",
  ex: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  x: "M6 6l12 12M18 6L6 18",
  un: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  re: "M15 14l5-5-5-5M20 9H10a6 6 0 000 12h3",
  in: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8h.01M11 12h1v5",
};

(function injectIconSprite() {
  const symbols = Object.entries(ICON_PATHS)
    .map(
      ([id, d]) =>
        `<symbol id="${id}" viewBox="0 0 24 24"><path d="${d}"/></symbol>`,
    )
    .join("");

  document.body.insertAdjacentHTML(
    "afterbegin",
    `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${symbols}</defs></svg>`,
  );
})();

function iconSvg(name) {
  return `<svg class="ic" aria-hidden="true"><use href="#${name}"/></svg>`;
}
