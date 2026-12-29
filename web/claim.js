// Runs on the page Stripe sends buyers back to. The Worker has already checked
// the payment; this remembers it in the browser, where the checker reads it.
(function () {
  var raw = document.body.getAttribute("data-unlock");
  if (raw) {
    try { localStorage.setItem("ss-pack", raw); }
    catch (e) {
      var p = document.createElement("p");
      p.className = "alert";
      p.textContent = "This browser does not let sites remember anything, so it cannot be unlocked. Turn off private browsing, or open this link in another browser.";
      document.querySelector("h1").after(p);
    }
  }
  document.querySelectorAll("[data-copy]").forEach(function (b) {
    b.addEventListener("click", function () {
      var code = document.getElementById(b.getAttribute("data-copy")), said = b.textContent;
      navigator.clipboard.writeText(code.textContent).then(function () { b.textContent = "Copied"; setTimeout(function () { b.textContent = said; }, 1500); }, function () {
        var r = document.createRange(); r.selectNodeContents(code); var s = getSelection(); s.removeAllRanges(); s.addRange(r);
      });
    });
  });
})();
