document.addEventListener("DOMContentLoaded", () => {
  const CONTACT_EMAIL = "vrizov5@gmail.com";

  // General UI elements
  const cvModal = document.getElementById("cvModal");
  const downloadCvBtn = document.getElementById("downloadCvBtn");
  const secondaryCvBtn = document.getElementById("secondaryCvBtn");
  const closeCvBtn = document.getElementById("closeCvBtn");
  const printNowBtn = document.getElementById("printNowBtn");
  const copyMailBtn = document.getElementById("copyMailBtn");
  const toast = document.getElementById("toast");

  const navLinks = document.querySelectorAll(".nav-link");
  const sections = document.querySelectorAll("main .section");


  document.querySelectorAll(".cert-card[data-cert-src]").forEach((card) => {
    const source = card.dataset.certSrc;
    const title = card.dataset.certTitle || "Certificate";
    const isPdf = card.dataset.certType?.toLowerCase() === "pdf";
    const button = card.querySelector(".cert-open-btn");
    const captionLink = card.querySelector(".cert-caption");
    const obj = card.querySelector(".cert-pdf-frame");
    const projectsButton = document.querySelector('.hero-actions a[href="#projects"]');

projectsButton?.addEventListener("click", (event) => {
    const projectsSection = document.getElementById("projects");

    if (!projectsSection) return;

    event.preventDefault();

    projectsSection.scrollIntoView({
        behavior: "smooth",
        block: "start"
    });

    history.replaceState(null, "", "#projects");
});

    if (!source) return;

    if (button) {
      button.setAttribute("aria-label", `Enlarge ${title}`);
      button.setAttribute("type", "button");
    }

    if (captionLink) {
      captionLink.href = source;
      captionLink.textContent = isPdf ? `${title} (PDF)` : title;
    }

    if (obj && isPdf) {
      obj.setAttribute("data", `${source}#toolbar=1&navpanes=0`);
      obj.setAttribute("aria-label", title);
    }
  });

  // Certificate lightbox elements
  const certModal = document.getElementById("certModal");
  const certModalTitle = document.getElementById("certModalTitle");
  const certModalBody = document.getElementById("certModalBody");
  const certModalRawLink = document.getElementById("certModalRawLink");
  const closeCertBtn = document.getElementById("certModalClose");

  let lastCertTrigger = null;

  // Toast notification
  function showToast(message) {
    if (!toast) return;

    toast.textContent = message;
    toast.classList.add("show");

    window.clearTimeout(showToast.timeoutId);

    showToast.timeoutId = window.setTimeout(() => {
      toast.classList.remove("show");
    }, 2400);
  }

  // =========================
  // CV MODAL
  // =========================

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

  downloadCvBtn?.addEventListener("click", openCvModal);
  secondaryCvBtn?.addEventListener("click", openCvModal);
  closeCvBtn?.addEventListener("click", closeCvModal);

  printNowBtn?.addEventListener("click", () => {
    window.print();
  });

  cvModal?.addEventListener("click", (event) => {
    if (event.target === cvModal) {
      closeCvModal();
    }
  });

  // =========================
  // COPY EMAIL
  // =========================

  copyMailBtn?.addEventListener("click", async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable");
      }

      await navigator.clipboard.writeText(CONTACT_EMAIL);
      showToast(`Email copied: ${CONTACT_EMAIL}`);
    } catch {
      const temporaryInput = document.createElement("textarea");

      temporaryInput.value = CONTACT_EMAIL;
      temporaryInput.setAttribute("readonly", "");
      temporaryInput.style.position = "absolute";
      temporaryInput.style.left = "-9999px";

      document.body.appendChild(temporaryInput);
      temporaryInput.select();

      const copied = document.execCommand("copy");

      temporaryInput.remove();

      showToast(copied ? `Email copied: ${CONTACT_EMAIL}` : CONTACT_EMAIL);
    }
  });

  // =========================
  // SIDEBAR NAVIGATION
  // =========================

  function updateActiveNav() {
    let currentId = sections[0]?.id || "about";
    const scrollPosition = window.scrollY + 140;

    sections.forEach((section) => {
      if (scrollPosition >= section.offsetTop) {
        currentId = section.id;
      }
    });

    navLinks.forEach((link) => {
      const targetId = (link.getAttribute("href") || "").replace(/^#/, "");
      const isActive = targetId === currentId;

      link.classList.toggle("active", isActive);

      if (isActive) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  window.addEventListener("scroll", updateActiveNav, { passive: true });
  window.addEventListener("resize", updateActiveNav, { passive: true });

  updateActiveNav();

  // =========================
  // CERTIFICATE LIGHTBOX
  // =========================

  function openCertModal(card) {
    if (!certModal || !certModalTitle || !certModalBody || !certModalRawLink) {
      console.error("Certificate modal HTML elements are missing.");
      return;
    }

    const source = card.dataset.certSrc;
    const type = (card.dataset.certType || "image").toLowerCase();
    const title = card.dataset.certTitle || "Certificate";

    if (!source) {
      console.warn("Missing data-cert-src:", card);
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

        image.setAttribute(
          "aria-label",
          image.classList.contains("is-zoomed") ? "Zoom out" : "Zoom in"
        );
      });

      image.addEventListener("error", () => {
        showToast("Could not load certificate image. Check the file path.");
      });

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

  // =========================
  // CERTIFICATE CLICK HANDLERS
  // =========================

  document.addEventListener("click", (event) => {
    const openButton = event.target.closest(".cert-open-btn");
    const target = event.target;
    if (openButton) {
      event.preventDefault();
      event.stopPropagation();

      const card = openButton.closest(".cert-card[data-cert-src]");

      if (card) {
        openCertModal(card);
      } else {
        console.error("Plus button is not inside a certificate card.");
      }

      return;
    }
     if (!(target instanceof Element)) return;
      const card = event.target.closest(".cert-card[data-cert-src]");

    if (!card) return;
    if (event.target.closest("a")) return;

    openCertModal(card);
  });

  // Close certificate modal
  closeCertBtn?.addEventListener("click", closeCertModal);

  certModal?.addEventListener("click", (event) => {
    if (event.target.hasAttribute("data-close-modal")) {
      closeCertModal();
    }
  });

  // =========================
  // KEYBOARD SUPPORT
  // =========================

  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;

    if (certModal && !certModal.hidden) {
      closeCertModal();
    } else if (cvModal?.classList.contains("open")) {
      closeCvModal();
    }
  });

  // Experience: collapse long lists
document.querySelectorAll("#experience .exp-list").forEach((list) => {
  const total = list.children.length;
  if (total <= 6) return;
  list.classList.add("is-collapsed");
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "exp-toggle";
  btn.textContent = `Show all ${total} points`;
  btn.addEventListener("click", () => {
    const collapsed = list.classList.toggle("is-collapsed");
    btn.textContent = collapsed ? `Show all ${total} points` : "Show less";
  });
  list.after(btn);
});

  console.log("Velko portfolio JavaScript loaded successfully.");
});