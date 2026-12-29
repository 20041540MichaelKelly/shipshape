// Runs on the page Stripe sends buyers back to. The Worker has already checked
// the payment and unlocked this browser with a cookie; this says so when the
// browser did not take it.
(function () {
  var ref = document.body.getAttribute("data-ref");
  if (ref && document.cookie.indexOf(ref) === -1) {
    var p = document.createElement("p");
    p.className = "alert";
    p.textContent = "This browser blocks cookies, so it cannot be unlocked. Allow them for this site and reload the page, or open this link in another browser.";
    document.querySelector("h1").after(p);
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
