// سلوك عام بسيط: عدّ الأيام الباقية حتى الموعد النهائي.
(function () {
  "use strict";
  function daysUntil(iso) {
    var p = iso.split("-").map(Number);
    var target = Date.UTC(p[0], p[1] - 1, p[2]);
    var now = new Date();
    var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((target - today) / 86400000);
  }
  var EN = document.documentElement.lang === "en";
  function labelEn(n) {
    if (n > 1) return n + " days left";
    if (n === 1) return "tomorrow";
    if (n === 0) return "today";
    if (n === -1) return "passed yesterday";
    return "passed " + (-n) + " days ago";
  }
  function label(n) {
    if (EN) return labelEn(n);
    if (n > 10) return "باقٍ " + n + " يوماً";
    if (n > 2) return "باقٍ " + n + " أيام";
    if (n === 2) return "باقٍ يومان";
    if (n === 1) return "غداً";
    if (n === 0) return "اليوم";
    if (n === -1) return "انقضى أمس";
    if (n === -2) return "انقضى قبل يومين";
    if (n >= -10) return "انقضى قبل " + (-n) + " أيام";
    return "انقضى قبل " + (-n) + " يوماً";
  }
  document.querySelectorAll("[data-days-until]").forEach(function (el) {
    var n = daysUntil(el.getAttribute("data-days-until"));
    if (isNaN(n)) return;
    el.textContent = el.textContent.trim() + " · " + label(n);
  });
})();
