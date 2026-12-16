document.addEventListener("DOMContentLoaded", () => {
  const CONTACT_EMAIL = "vrizov5@gmail.com";
  const PDF_PREVIEW_PARAMS = "#toolbar=0&navpanes=0&scrollbar=0&view=Fit";

  const $ = (id) => document.getElementById(id);
  const cvModal = $("cvModal");
  const closeCvBtn = $("closeCvBtn");
  const toast = $("toast");
  const certModal = $("certModal");
  const certModalTitle = $("certModalTitle");
  const certModalBody = $("certModalBody");
  const certModalRawLink = $("certModalRawLink");
  const closeCertBtn = $("certModalClose");
  const navLinks = document.querySelectorAll(".nav-link");
  const sections = document.querySelectorAll("main section[id]");
  let lastCertTrigger = null;

  // ---------- Toast ----------
  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(showToast.timeoutId);
    showToast.timeoutId = window.setTimeout(() => toast.classList.remove("show"), 2400);
  }

  // ---------- CV modal ----------
  function openCvModal() {
    if (!cvModal) return;
    cvModal.classList.add("open");
    cvModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    closeCvBtn?.focus();
  }

  function closeCvModal() {
    if (!cvModal) return;
    cvModal.classList.remove("open");
    cvModal.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
  }

  // Print the CV through an isolated frame, so the rest of the page (certificates, PDFs) cannot interfere
  async function printCv() {
    const source = document.querySelector("#cvModal .cv-body");
    if (!source) return;
    const clone = source.cloneNode(true);
    clone.querySelectorAll(".cv-phone").forEach((el) => {
      if (el.textContent.includes("_")) el.remove(); // unfilled placeholder never prints
    });
    const styles = [...document.querySelectorAll('link[rel="stylesheet"]')]
      .map((l) => `<link rel="stylesheet" href="${l.href}">`).join("");

    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
    document.body.appendChild(frame);

    const doc = frame.contentDocument;
    doc.open();
    doc.write(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><base href="${document.baseURI}"><title>Velko Rizov - CV</title>${styles}<style>@page{size:A4;margin:14mm}html{font-size:15px}body{background:#fff}.cv-body{padding:0}.cv-job{break-inside:avoid}</style></head><body></body></html>`);
    doc.close();
    doc.body.appendChild(doc.importNode(clone, true));

    await Promise.all([...doc.images].map((img) =>
      img.complete ? null : new Promise((resolve) => { img.onload = img.onerror = resolve; })
    ));
    await new Promise((resolve) => setTimeout(resolve, 500)); // let the stylesheets apply

    frame.contentWindow.onafterprint = () => frame.remove();
    window.setTimeout(() => frame.remove(), 120000);
    frame.contentWindow.focus();
    frame.contentWindow.print();
  }

  $("downloadCvBtn")?.addEventListener("click", openCvModal);
  $("secondaryCvBtn")?.addEventListener("click", openCvModal);
  closeCvBtn?.addEventListener("click", closeCvModal);
  $("printNowBtn")?.addEventListener("click", printCv);
  cvModal?.addEventListener("click", (event) => {
    if (event.target === cvModal) closeCvModal();
  });

  // ---------- Copy email ----------
  $("copyMailBtn")?.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      showToast(`Email copied: ${CONTACT_EMAIL}`);
    } catch {
      const field = document.createElement("textarea");
      field.value = CONTACT_EMAIL;
      field.setAttribute("readonly", "");
      field.style.position = "absolute";
      field.style.left = "-9999px";
      document.body.appendChild(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      showToast(copied ? `Email copied: ${CONTACT_EMAIL}` : CONTACT_EMAIL);
    }
  });

  // ---------- Sidebar: highlight the current section ----------
  function updateActiveNav() {
    let currentId = sections[0]?.id || "";
    const position = window.scrollY + 140;
    sections.forEach((section) => {
      if (position >= section.offsetTop) currentId = section.id;
    });
    navLinks.forEach((link) => {
      const targetId = (link.getAttribute("href") || "").replace(/^.*#/, "");
      const isActive = targetId === currentId && !link.getAttribute("href").startsWith("about.html");
      link.classList.toggle("active", isActive);
      if (isActive) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  window.addEventListener("scroll", updateActiveNav, { passive: true });
  window.addEventListener("resize", updateActiveNav, { passive: true });
  updateActiveNav();

  // ---------- Experience: collapse long lists ----------
  document.querySelectorAll("#experience .exp-list").forEach((list) => {
    const total = list.children.length;
    if (total <= 6) return;
    list.classList.add("is-collapsed");
    const label = `Show all ${total} points`;
    const button = document.createElement("button");
    button.type = "button";
    button.className = "exp-toggle";
    button.textContent = label;
    button.addEventListener("click", () => {
      const collapsed = list.classList.toggle("is-collapsed");
      button.textContent = collapsed ? label : "Show less";
    });
    list.after(button);
  });

  // ---------- Certificate cards: captions and PDF previews ----------
  document.querySelectorAll(".cert-card[data-cert-src]").forEach((card) => {
    const source = card.dataset.certSrc;
    const title = card.dataset.certTitle || "Certificate";
    const isPdf = card.dataset.certType?.toLowerCase() === "pdf";
    const button = card.querySelector(".cert-open-btn");
    const captionLink = card.querySelector("a.cert-caption");
    const frame = card.querySelector(".cert-pdf-frame");
    if (!source) return;

    button?.setAttribute("aria-label", `Enlarge ${title}`);
    if (captionLink) {
      captionLink.href = source;
      captionLink.textContent = isPdf ? `${title} (PDF)` : title;
    }
    if (frame && isPdf) {
      frame.setAttribute("data", source + PDF_PREVIEW_PARAMS);
      frame.setAttribute("aria-label", title);
    }
  });

  // ---------- Certificate lightbox ----------
  function openCertModal(card) {
    if (!certModal || !certModalTitle || !certModalBody || !certModalRawLink) return;
    const source = card.dataset.certSrc;
    const type = (card.dataset.certType || "image").toLowerCase();
    const title = card.dataset.certTitle || "Certificate";
    if (!source) {
      showToast("Certificate file is not configured.");
      return;
    }

    lastCertTrigger = card;
    certModalTitle.textContent = title;
    certModalRawLink.href = source;
    certModalBody.replaceChildren();

    if (type === "pdf") {
      const frame = document.createElement("iframe");
      frame.src = `${source}#toolbar=1&navpanes=0&view=FitH`;
      frame.title = title;
      frame.className = "cert-modal-pdf";
      certModalBody.appendChild(frame);
    } else {
      const image = document.createElement("img");
      image.src = source;
      image.alt = title;
      image.className = "cert-modal-img";
      image.title = "Click to zoom in or out";
      image.addEventListener("click", (event) => {
        event.stopPropagation();
        image.classList.toggle("is-zoomed");
      });
      image.addEventListener("error", () => showToast("Could not load the certificate image. Check the file name."));
      certModalBody.appendChild(image);
    }

    certModal.hidden = false;
    certModal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    closeCertBtn?.focus();
  }

  function closeCertModal() {
    if (!certModal || !certModalBody) return;
    certModal.hidden = true;
    certModal.setAttribute("aria-hidden", "true");
    certModalBody.replaceChildren();
    document.body.style.overflow = "";
    lastCertTrigger?.focus();
    lastCertTrigger = null;
  }

  document.addEventListener("click", (event) => {
    if (!(event.target instanceof Element)) return;
    const openButton = event.target.closest(".cert-open-btn");
    if (openButton) {
      event.preventDefault();
      event.stopPropagation();
      const card = openButton.closest(".cert-card[data-cert-src]");
      if (card) openCertModal(card);
      return;
    }
    const card = event.target.closest(".cert-card[data-cert-src]");
    if (!card || event.target.closest("a")) return;
    openCertModal(card);
  });

  closeCertBtn?.addEventListener("click", closeCertModal);
  certModal?.addEventListener("click", (event) => {
    if (event.target.hasAttribute("data-close-modal")) closeCertModal();
  });

  // ---------- Escape closes whichever modal is open ----------
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (certModal && !certModal.hidden) closeCertModal();
    else if (cvModal?.classList.contains("open")) closeCvModal();
  });
});
