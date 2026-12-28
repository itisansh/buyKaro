// Announcement bar: auto-dismisses after a few seconds (or via its close
// button) and stays dismissed for the rest of the browsing session, so it
// does not keep taking vertical space on every page.
(function () {
  var bar = document.querySelector(".announcement");
  if (!bar) return;

  var KEY = "buykaro-announcement-dismissed";
  try {
    if (sessionStorage.getItem(KEY)) {
      bar.remove();
      return;
    }
  } catch (e) { /* storage unavailable: still auto-dismiss below */ }

  function dismiss() {
    try { sessionStorage.setItem(KEY, "1"); } catch (e) { /* ignore */ }
    bar.classList.add("announcement-hide");
    setTimeout(function () { bar.remove(); }, 500);
  }

  var closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "announcement-close";
  closeBtn.setAttribute("aria-label", "Dismiss announcement");
  closeBtn.textContent = "\u00d7";
  closeBtn.addEventListener("click", dismiss);
  bar.appendChild(closeBtn);

  setTimeout(dismiss, 4000);
})();
