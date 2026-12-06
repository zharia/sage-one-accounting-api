(() => {
  const toggle = document.querySelector(".menu-toggle");
  const nav = document.querySelector("#primary-nav");
  if (toggle && nav) {
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
      nav.classList.toggle("open", open);
    });
    nav.querySelectorAll("a").forEach((link) =>
      link.addEventListener("click", () => {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", "Open navigation");
      }),
    );
  }
  const year = document.querySelector("#year");
  if (year) year.textContent = String(new Date().getFullYear());
  const copy = document.querySelector("[data-copy='install']");
  if (copy)
    copy.addEventListener("click", async () => {
      const original = copy.textContent;
      try {
        await navigator.clipboard.writeText("pnpm add @bytemoney/sage-one-accounting-api");
        copy.textContent = "COPIED";
        window.setTimeout(() => {
          copy.textContent = original;
        }, 1600);
      } catch {
        copy.textContent = "COPY UNAVAILABLE";
        window.setTimeout(() => {
          copy.textContent = original;
        }, 1800);
      }
    });
})();
