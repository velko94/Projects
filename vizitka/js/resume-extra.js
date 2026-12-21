// resume-extra.js
document.addEventListener("DOMContentLoaded", () => {
  // Collapse long experience lists (skips lists that already have a toggle)
  document.querySelectorAll("#experience .exp-list").forEach((list) => {
    const total = list.children.length;
    if (total <= 6) return;
    if (list.classList.contains("is-collapsed") || list.nextElementSibling?.classList.contains("exp-toggle")) return;
    list.classList.add("is-collapsed");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "exp-toggle";
    btn.textContent = "Show all " + total + " points";
    btn.addEventListener("click", () => {
      const collapsed = list.classList.toggle("is-collapsed");
      btn.textContent = collapsed ? "Show all " + total + " points" : "Show less";
    });
    list.after(btn);
  });
  // Remove duplicate toggles if the older snippet in resume.js also added one
  document.querySelectorAll("#experience .exp-list").forEach((list) => {
    let next = list.nextElementSibling;
    while (next && next.classList.contains("exp-toggle") && next.nextElementSibling?.classList.contains("exp-toggle")) {
      next.nextElementSibling.remove();
    }
  });
  // PDF previews without toolbar and scrollbar (resume.js rewrites the data attribute)
  document.querySelectorAll(".cert-card[data-cert-type='pdf'] .cert-pdf-frame").forEach((obj) => {
    const src = obj.closest(".cert-card").dataset.certSrc;
    obj.setAttribute("data", src + "#toolbar=0&navpanes=0&scrollbar=0&view=Fit");
  });
});
