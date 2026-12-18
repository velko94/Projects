/**
- Frontend application logic for the Smart Irrigation system.
- Built with Vanilla JavaScript, modular API wrapper, centralized auth handling,
- and dynamic UI rendering.
 */

const API_URL =
    window.APP_CONFIG?.API_URL ||
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
        ? "http://localhost:8001/api/v1"
        : `${window.location.origin}/api/v1`);

const ZONE_NAME_REGEX = /^[\p{L}\p{N} _-]+$/u;
const ZONES_CACHE_PREFIX = "cached_zones_";
const SLOW_REQUEST_DELAY_MS = 3000;

let zoneBeingRenamedId = null;
let zonePendingDeleteId = null;
let statusBannerTimer = null;

document.addEventListener("DOMContentLoaded", async () => {
    const confirmDeleteBtn = document.getElementById("confirm-delete-zone-btn");
    if (confirmDeleteBtn) {
        confirmDeleteBtn.addEventListener("click", handleConfirmDeleteZone);
    }

    const token = localStorage.getItem("access_token");
    const username = localStorage.getItem("username");

    if (token && username && !isTokenExpired(token)) {
        showLoggedInView(username);
    } else {
        setLoggedOutView();
    }
    await fetchZones();
});

function getCachedZones(user) {
    if (!user) return null;
    try {
        const raw = localStorage.getItem(`${ZONES_CACHE_PREFIX}${user}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
}

function setCachedZones(user, zonesArray) {
    if (!user) return;
    try {
        localStorage.setItem(`${ZONES_CACHE_PREFIX}${user}`, JSON.stringify(zonesArray));
    } catch {
    // Ignore storage quota or private-mode errors
    }
}

function clearCachedZones(user) {
    if (!user) return;
    try {
        localStorage.removeItem(`${ZONES_CACHE_PREFIX}${user}`);
    } catch {
    // Ignore storage errors
    }
}

function startSlowRequestIndicator(message = "Working on it (response is taking a moment)...") {
    const banner = document.getElementById("status-banner");
    let shown = false;

    const timerId = setTimeout(() => {
        if (!banner) return;
        shown = true;
        banner.textContent = message;
        banner.classList.remove("banner-error", "banner-success");
        banner.classList.add("banner-info");
        banner.style.display = "block";
    }, SLOW_REQUEST_DELAY_MS);

    return () => {
        clearTimeout(timerId);
        if (shown && banner && banner.classList.contains("banner-info")) {
            banner.style.display = "none";
            banner.textContent = "";
            banner.classList.remove("banner-info");
            const isLocalHost =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const stopSlowIndicator = startSlowRequestIndicator(
    isLocalHost ? "Creating account, please wait..." : "Registering via AWS, please wait..."
);
        }
    };
}

function showScreenMessage(message, isError = true) {
    const banner = document.getElementById("status-banner");
    if (!banner) return;

    banner.textContent = message;
    banner.classList.remove("banner-error", "banner-success", "banner-info");
    banner.classList.add(isError ? "banner-error" : "banner-success");
    banner.style.display = "block";

    if (statusBannerTimer) {
        clearTimeout(statusBannerTimer);
    }

   statusBannerTimer = setTimeout(() => {
        banner.style.display = "none";
        banner.textContent = "";
        banner.classList.remove("banner-error", "banner-success", "banner-info");
        statusBannerTimer = null;
    }, 2650);
}

async function notifyIfRateLimited(response) {
    if (response.status !== 429) return null;

    let message = "Too many attempts. Please try again later.";
    try {
        const data = await response.json();
        if (data && data.detail) {
            message = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
        }
    } catch  {
    // Ignore storage errors
    }

    showScreenMessage(message, true);
    return message;
}

/**
- Centralized API fetch wrapper.
- Automatically injects headers, handles authorization, and catches expired sessions.
 */
async function apiFetch(endpoint, options = {}) {
    const token = localStorage.getItem("access_token");

    const headers = {
        "Content-Type": "application/json",
        ...(options.headers || {})
    };

    if (token) {
        if (isTokenExpired(token)) {
            handleSessionExpiry();
            throw new Error("Session expired. Please log in again.");
        }
        headers["Authorization"] = `Bearer ${token}`;
    }

    const stopSlowIndicator = startSlowRequestIndicator();
    try {
        const response = await fetch(`${API_URL}${endpoint}`,
        {
            ...options,
            headers
        });

        if (response.status === 401) {
            handleSessionExpiry();
            throw new Error("Unauthorized access. Please log in.");
        }

        const rateLimitMsg = await notifyIfRateLimited(response);
        if (rateLimitMsg) {
            const err = new Error(rateLimitMsg);
            err.isRateLimit = true;
            throw err;
        }

        return response;
    } finally {
        stopSlowIndicator();
    }
}

/**
- Handles expired sessions by clearing storage and resetting UI state.
 */
function handleSessionExpiry() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("username");
    setLoggedOutView();
    openLoginModal();
}

function setLoggedOutView() {
    const loginTrigger = document.getElementById("login-trigger-section");
    const userInfo = document.getElementById("user-info");
    if (loginTrigger) loginTrigger.style.display = "block";
    if (userInfo) userInfo.style.display = "none";
}

function showLoggedInView(username) {
    const loginTrigger = document.getElementById("login-trigger-section");
    const userInfo = document.getElementById("user-info");
    const currentUsername = document.getElementById("current-username");

    if (loginTrigger) loginTrigger.style.display = "none";
    if (userInfo) userInfo.style.display = "flex";
    if (currentUsername) currentUsername.textContent = username;
}

// Modal Management Utility
function toggleModal(modalId, show = true) {
    const modal = document.getElementById(modalId);
    if (!modal) return;

    modal.style.display = show ? "block" : "none";

    if (show) {
        const errorEl = modal.querySelector(".error-msg, .success-msg, [id$='error']");
        if (errorEl) {
            errorEl.textContent = "";
            errorEl.style.color = "";
            errorEl.classList.remove("success-msg");
            errorEl.classList.add("error-msg");
        }

        const inputEl = modal.querySelector("input");
        if (inputEl) inputEl.value = "";
    }
}

function openLoginModal() { toggleModal("login-modal", true); }
function closeLoginModal() { toggleModal("login-modal", false); }

function openRegisterModal() { toggleModal("register-modal", true); }
function closeRegisterModal() { toggleModal("register-modal", false); }

function openAddZoneModal() { toggleModal("add-zone-modal", true); }
function closeAddZoneModal() { toggleModal("add-zone-modal", false); }

function openRenameZoneModal(zoneId, currentName = "") {
    zoneBeingRenamedId = zoneId;
    toggleModal("rename-zone-modal", true);
    const inputEl = document.getElementById("renameZoneInput");
    if (inputEl) {
        inputEl.value = currentName;
        inputEl.focus();
    }
}

function closeRenameZoneModal() {
    zoneBeingRenamedId = null;
    toggleModal("rename-zone-modal", false);
}

function openDeleteZoneModal(zoneId, zoneName = "") {
    zonePendingDeleteId = zoneId;
    const textEl = document.getElementById("delete-zone-text");
    if (textEl) {
        textEl.textContent = zoneName
            ? `Are you sure you want to delete "${zoneName}"?`
            : "Are you sure you want to delete this zone?";
    }
    toggleModal("delete-zone-modal", true);
}

function closeDeleteZoneModal() {
    zonePendingDeleteId = null;
    toggleModal("delete-zone-modal", false);
}

async function parseErrorResponse(response) {
    try {
        const errData = await response.json();
        if (typeof errData.detail === "string") {
            return errData.detail;
        }
        if (Array.isArray(errData.detail)) {
            return errData.detail.map(e => e.msg || JSON.stringify(e)).join(", ");
        }
        return "An unexpected error occurred.";
    } catch {
        return "Server connection error.";
    }
}

// Authentication Actions
async function registerUser() {
    const username = document.getElementById("reg-username").value;
    const passwordInput = document.getElementById("reg-password");
    const password = passwordInput.value;
    const errorDiv = document.getElementById("reg-error");
    errorDiv.style.color = "";
    errorDiv.classList.remove("success-msg");
    errorDiv.classList.add("error-msg");
    errorDiv.textContent = "";

    const isLocalHost =
        window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
    const stopSlowIndicator = startSlowRequestIndicator(
        isLocalHost ? "Creating account, please wait..." : "Registering via AWS, please wait..."
    );

    try {
        const response = await fetch(`${API_URL}/register`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username, password })
        });

        const rateLimitMsg = await notifyIfRateLimited(response);
        if (rateLimitMsg) {
            passwordInput.value = "";
            throw new Error(rateLimitMsg);
        }

        if (!response.ok) {
            const errorMsg = await parseErrorResponse(response);
            passwordInput.value = "";
            throw new Error(errorMsg);
        }

        stopSlowIndicator();

        errorDiv.style.color = "";
        errorDiv.classList.remove("error-msg");
        errorDiv.classList.add("success-msg");
        errorDiv.textContent = "Registration successful! Redirecting to login...";

        setTimeout(() => {
            closeRegisterModal();
            openLoginModal();
            document.getElementById("login-username").value = username;
            errorDiv.style.color = "";
            errorDiv.classList.remove("success-msg");
            errorDiv.classList.add("error-msg");
            errorDiv.textContent = "";
        }, 900);
    } catch (err) {
        errorDiv.style.color = "";
        errorDiv.classList.remove("success-msg");
        errorDiv.classList.add("error-msg");
        errorDiv.textContent = err.message;
    } finally {
        stopSlowIndicator();
    }
}

async function loginUser() {
    const usernameInput = document.getElementById("login-username").value;
    const passwordInput = document.getElementById("login-password");
    const errorDiv = document.getElementById("login-error");
    errorDiv.textContent = "";

    const stopSlowIndicator = startSlowRequestIndicator("Signing in, please wait...");
    try {
        const response = await fetch(`${API_URL}/login`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: usernameInput, password: passwordInput.value })
        });

        const rateLimitMsg = await notifyIfRateLimited(response);
        if (rateLimitMsg) {
            passwordInput.value = "";
            throw new Error(rateLimitMsg);
        }

        if (!response.ok) {
            const errorMsg = await parseErrorResponse(response);
            passwordInput.value = "";
            throw new Error(errorMsg);
        }

        const data = await response.json();
        localStorage.setItem("access_token", data.access_token);
        localStorage.setItem("username", usernameInput);

        showLoggedInView(usernameInput);
        closeLoginModal();

        document.getElementById("login-username").value = "";
        passwordInput.value = "";

        await fetchZones();
    } catch (err) {
        errorDiv.textContent = err.message;
    } finally {
        stopSlowIndicator();
    }
}

function logoutUser() {
    const currentUser = localStorage.getItem("username");
    localStorage.removeItem("access_token");
    localStorage.removeItem("username");
    clearCachedZones(currentUser);
    setLoggedOutView();
    fetchZones();
}

// Zone Operations
async function fetchZones() {
    const token = localStorage.getItem("access_token");
    const username = localStorage.getItem("username");
    const isLogged = token && username && !isTokenExpired(token);
    const container = document.getElementById("zones-container");
    if (!container) return;

    const loginTrigger = document.getElementById("login-trigger-section");
    const userInfo = document.getElementById("user-info");

    if (!isLogged) {
        if (loginTrigger) loginTrigger.style.display = "block";
        if (userInfo) userInfo.style.display = "none";

        container.replaceChildren();

const dummyZones = [
    {
        name: "Tomatoes and Pepper",
        status: "off",
        watered: "2026-11-10-10:32"
    },
    {
        name: "Cucumbers and Squash",
        status: "off",
        watered: "2026-11-10-10:33"
    },
    {
        name: "Strawberies",
        status: "off",
        watered: "2026-11-12-10:32"
    }
];


        dummyZones.forEach(zone => renderZoneCard(zone, container, true));
        return;
    }

    showLoggedInView(username);

    try {
        const response = await apiFetch("/zones", { method: "GET" });
        const zones = await response.json();
        const zonesArray = Array.isArray(zones)
            ? zones
            : Object.entries(zones).map(([id, z]) => ({ id, ...z }));

        setCachedZones(username, zonesArray);
        container.replaceChildren();
        zonesArray.forEach(zone => renderZoneCard(zone, container, false));
    } catch (error) {
        if (error.isRateLimit) {
            const cached = getCachedZones(username);
            if (cached && cached.length > 0 && container.children.length === 0) {
                container.replaceChildren();
                cached.forEach(zone => renderZoneCard(zone, container, false));
            }
            return;
        }
        console.error("Error fetching zones:", error);
        showScreenMessage(error.message || "Error fetching zones.", true);
    }
}

function setWateredLines(element, lines) {
    element.replaceChildren();
    lines.forEach((line, index) => {
        if (index > 0) {
            element.appendChild(document.createElement("br"));
        }
        element.appendChild(document.createTextNode(line));
    });
}


//function renderZoneCard(zone, container, isDummy = false) {
//    const template = document.getElementById("zone-card-template");
//    const clone = template.content.cloneNode(true);
//
//    const cardDiv = clone.querySelector(".card");
//    const nameEl = clone.querySelector(".zone-name");
//    const statusEl = clone.querySelector(".zone-status");
//    const wateredEl = clone.querySelector(".zone-watered");
//    const toggleBtn = clone.querySelector(".btn-toggle");
//    const renameBtn = clone.querySelector(".btn-rename-icon");
//    const deleteBtn = clone.querySelector(".btn-delete");
//    const imgEl = clone.querySelector(".zone-image");
//    const valveEl = clone.querySelector(".valve-image");
//    const valveStage = clone.querySelector(".valve-stage");
//    const valveText = clone.querySelector(".valve-state-text");
//
//    nameEl.textContent = zone.name;
//
//    if (isDummy) {
//        cardDiv.classList.add("sample-card");
//
//        statusEl.className = "zone-status status off";
//        statusEl.textContent = "OFF";
//
//        valveEl.classList.remove("is-on");
//        valveText.textContent = "VALVE CLOSED";
//
//        setWateredLines(wateredEl, [
//            `Last watered: ${zone.watered}`
//        ]);
//
//        toggleBtn.textContent = "Login or Register to control";
//
//        toggleBtn.onclick = () => openLoginModal();
//
//        if (renameBtn) renameBtn.style.display = "none";
//        if (deleteBtn) deleteBtn.style.display = "none";
//
//    } else {
//        cardDiv.dataset.zoneId = zone.id;
//
//        const isWorking = zone.status === "on";
//
//        // Update valve animation
//        valveEl.classList.toggle("is-on", isWorking);
//
//        valveText.textContent = isWorking
//            ? "VALVE OPEN"
//            : "VALVE CLOSED";
//
//        // Update status
//        statusEl.className = isWorking
//            ? "zone-status status on"
//            : "zone-status status off";
//
//        statusEl.textContent = isWorking
//            ? "RUNNING"
//            : "OFF";
//
//        // Update watering information
//        const lastWatered =
//            zone.last_watered && zone.last_watered !== "Never"
//                ? zone.last_watered
//                : "Never";
//
//        const duration =
//            zone.last_watered_duration &&
//            zone.last_watered_duration !== "N/A"
//                ? zone.last_watered_duration
//                : "00:00";
//
//        setWateredLines(wateredEl, [
//            `Last watered: ${lastWatered}`,
//            `Last watering duration: ${duration}`
//        ]);
//
//        // Toggle
//        toggleBtn.textContent = isWorking
//            ? "Turn Off"
//            : "Turn On";
//
//        toggleBtn.classList.toggle("active", isWorking);
//
//        toggleBtn.onclick = () => toggleZone(zone.id);
//
//        // Rename
//        if (renameBtn) {
//            renameBtn.onclick = () =>
//                openRenameZoneModal(zone.id, zone.name);
//        }
//
//        // Delete
//        if (deleteBtn) {
//            deleteBtn.onclick = () =>
//                deleteZone(zone.id, zone.name);
//        }
//    }
//
//    container.appendChild(clone);
//}

function renderZoneCard(zone, container, isDummy = false) {
    const template = document.getElementById("zone-card-template");
    const clone = template.content.cloneNode(true);

    const cardDiv = clone.querySelector(".card");
    const nameEl = clone.querySelector(".zone-name");
    const statusEl = clone.querySelector(".zone-status");
    const wateredEl = clone.querySelector(".zone-watered");

    const toggleBtn = clone.querySelector(".btn-toggle");
    const renameBtn = clone.querySelector(".btn-rename-icon");
    const deleteBtn = clone.querySelector(".btn-delete");

    // Crop image
    const imgEl = clone.querySelector(".zone-image");

    // Valve image and animation
    const valveImg = clone.querySelector(".valve-image");
    const valveStage = clone.querySelector(".valve-stage");
    const valveText = clone.querySelector(".valve-state-text");

    // Zone images
    const zoneImages = {
        "Tomatoes and Peppers": "assets/zone-tomatoes.jpg",
        "Cucumbers and Squash": "assets/zone-cucumbers.jpg",
        "Strawberies":"assets/zone-strawberries.jpg"
    };

    // Set zone information
    nameEl.textContent = zone.name;

    if (imgEl) {
        imgEl.src = zoneImages[zone.name] || "assets/meadow-bg.jpg";
        imgEl.alt = zone.name;
    }

    // DUMMY / PUBLIC VIEW
    if (isDummy) {
        cardDiv.classList.add("sample-card");

        statusEl.className = "zone-status status off";
        statusEl.textContent = "OFF";

        if (valveImg) {
            valveImg.src = "assets/valve-off.jpg";
        }

        if (valveStage) {
            valveStage.classList.remove("is-on");
        }

        if (valveText) {
            valveText.textContent = "VALVE CLOSED";
        }

        setWateredLines(wateredEl, [
            `Last watered: ${zone.watered}`
        ]);

        toggleBtn.textContent = "Login or Register to control";
        toggleBtn.onclick = () => openLoginModal();

        if (renameBtn) renameBtn.style.display = "none";
        if (deleteBtn) deleteBtn.style.display = "none";

    } else {

        // REAL USER ZONE
        cardDiv.dataset.zoneId = zone.id;

        const isWorking = zone.status === "on";

        // Valve image
        if (valveImg) {
            valveImg.src = isWorking
                ? "assets/valve-on.jpg"
                : "assets/valve-off.jpg";
        }

        // Valve animation state
        if (valveStage) {
            valveStage.classList.toggle("is-on", isWorking);
        }

        if (valveText) {
            valveText.textContent = isWorking
                ? "VALVE OPEN"
                : "VALVE CLOSED";
        }

        // Status badge
        statusEl.className = isWorking
            ? "zone-status status on"
            : "zone-status status off";

        statusEl.textContent = isWorking
            ? "RUNNING"
            : "OFF";

        // Watering information
        const lastWatered =
            zone.last_watered && zone.last_watered !== "Never"
                ? zone.last_watered
                : "Never";

        const duration =
            zone.last_watered_duration &&
            zone.last_watered_duration !== "N/A"
                ? zone.last_watered_duration
                : "00:00";

        setWateredLines(wateredEl, [
            `Last watered: ${lastWatered}`,
            `Last watering duration: ${duration}`
        ]);

        // Toggle button
        toggleBtn.textContent = isWorking
            ? "Turn Off"
            : "Turn On";

        toggleBtn.classList.toggle("active", isWorking);

        toggleBtn.onclick = () => toggleZone(zone.id);

        // Rename
        if (renameBtn) {
            renameBtn.onclick = () =>
                openRenameZoneModal(zone.id, zone.name);
        }

        // Delete
        if (deleteBtn) {
            deleteBtn.onclick = () =>
                deleteZone(zone.id, zone.name);
        }
    }

    container.appendChild(clone);
}


async function toggleZone(zoneId) {
    const btn = document.querySelector(`.card[data-zone-id="${zoneId}"] .btn-toggle`);
    if (btn) btn.disabled = true;

    try {
        const response = await apiFetch(`/zones/${zoneId}/toggle`, { method: "POST" });
        const data = await response.json().catch(() => null);
        await fetchZones();

        if (data && data.zone && data.zone.status === "off" && typeof data.zone.last_watered_duration === "string") {
            const match = data.zone.last_watered_duration.match(/^(\d+)h/);
            if (match && Number(match[1]) >= 1) {
                showScreenMessage(`Zone ${zoneId} stopped after ${data.zone.last_watered_duration}.`, false);
            }
        }
    } catch (err) {
        if (!err.isRateLimit) {
            showScreenMessage(err.message, true);
        }
    } finally {
        if (btn) btn.disabled = false;
    }
}

async function addZone() {
    const zoneNameInput = document.getElementById("newZoneName");
    const errorDiv = document.getElementById("add-zone-error");
    const name = zoneNameInput.value.trim();
    if (errorDiv) errorDiv.textContent = "";

    const validationError = validateZoneName(name);
    if (validationError) {
        if (errorDiv) errorDiv.textContent = validationError;
        return;
    }

    try {
        const response = await apiFetch("/zones", {
            method: "POST",
            body: JSON.stringify({ name })
        });

        if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.detail || "Failed to create zone.");
        }

        zoneNameInput.value = "";
        closeAddZoneModal();
        await fetchZones();
    } catch (err) {
        if (errorDiv) errorDiv.textContent = err.message;
    }
}

function deleteZone(zoneId, zoneName = "") {
    openDeleteZoneModal(zoneId, zoneName);
}

async function handleConfirmDeleteZone() {
    if (!zonePendingDeleteId) return;
    const targetId = zonePendingDeleteId;
    closeDeleteZoneModal();

    try {
        const response = await apiFetch(`/zones/${targetId}`, {
            method: "DELETE"
        });

        if (!response.ok) {
            const errorMsg = await parseErrorResponse(response);
            throw new Error(errorMsg);
        }

        await fetchZones();
    } catch (err) {
        if (!err.isRateLimit) {
            showScreenMessage(err.message, true);
        }
    }
}

async function submitRenameZone() {
    const inputEl = document.getElementById("renameZoneInput");
    const errorDiv = document.getElementById("rename-zone-error");
    const newName = inputEl ? inputEl.value.trim() : "";

    if (errorDiv) errorDiv.textContent = "";

    if (!zoneBeingRenamedId) return;

    const validationError = validateZoneName(newName);
    if (validationError) {
        if (errorDiv) errorDiv.textContent = validationError;
        return;
    }

    try {
        const response = await apiFetch(`/zones/${zoneBeingRenamedId}`, {
            method: "PATCH",
            body: JSON.stringify({ name: newName })
        });

        if (!response.ok) {
            const errorMsg = await parseErrorResponse(response);
            throw new Error(errorMsg);
        }

        closeRenameZoneModal();
        await fetchZones();
    } catch (err) {
        if (errorDiv) errorDiv.textContent = err.message;
    }
}

// Helpers
function togglePasswordVisibility(fieldId) {
    const passwordInput = document.getElementById(fieldId);
    if (!passwordInput) return;
    passwordInput.type = passwordInput.type === "password" ? "text" : "password";
}

function isTokenExpired(token) {
    try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        const expirationTime = payload.exp * 1000;
        return Date.now() >= expirationTime;
    } catch {
        return true;
    }
}

function validateZoneName(name) {
    if (!name) {
        return "Please enter a zone name!";
    }
    if (name.length > 60) {
        return "Zone name must be at most 60 characters.";
    }
    if (!ZONE_NAME_REGEX.test(name)) {
        return "Zone name cannot contain special characters.";
    }
    return null;
}
