// SPDX-License-Identifier: MIT
(() => {
  const toc = document.querySelector(".api-toc");
  if (!toc) return;

  const desktop = window.matchMedia("(min-width: 900px)");
  function sync() {
    toc.open = desktop.matches;
  }
  sync();
  desktop.addEventListener("change", sync);
})();
