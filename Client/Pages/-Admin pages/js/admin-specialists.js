
import { supabase } from "./supabase-client.js";

(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const SPECIALTIES = [
    "General surgery",
    "Orthopaedics",
    "ENT",
    "Gynaecology",
    "Paediatrics",
    "Urology",
    "Ophthalmology",
    "Neurosurgery",
    "Cardiothoracic surgery",
    "Plastic surgery",
    "Other"
  ];

  let specialists = [];
  let toastCounter = 0;

  const escapeHTML = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  const initials = name =>
    String(name ?? "")
      .split(/\s+/)
      .filter(part => !["Dr.", "Dr"].includes(part))
      .slice(0, 2)
      .map(part => part[0])
      .join("")
      .toUpperCase();

  // ==========================================================
  // TOAST NOTIFICATIONS
  // ==========================================================

  function showToast(message, type = "success") {
    let region = $("aspToastRegion");

    if (!region) {
      region = document.createElement("div");
      region.id = "aspToastRegion";
      region.className = "asp-toast-region";
      region.setAttribute("aria-live", "polite");
      region.setAttribute("aria-atomic", "false");
      document.body.appendChild(region);
    }

    const toast = document.createElement("div");
    const toastId = ++toastCounter;

    toast.className = `asp-toast asp-toast-${type}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    toast.dataset.toastId = String(toastId);

    const icon = type === "error" ? "!" : "✓";

    const iconElement = document.createElement("span");
    iconElement.className = "asp-toast-icon";
    iconElement.textContent = icon;

    const messageElement = document.createElement("span");
    messageElement.className = "asp-toast-message";
    messageElement.textContent = message;

    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "asp-toast-close";
    closeButton.setAttribute("aria-label", "Dismiss notification");
    closeButton.textContent = "×";

    closeButton.addEventListener("click", () => toast.remove());

    toast.append(iconElement, messageElement, closeButton);
    region.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add("is-leaving");

      window.setTimeout(() => toast.remove(), 250);
    }, 4500);
  }

  // ==========================================================
  // NAVIGATION
  // ==========================================================

  function setupNavigation() {
    const nav = $("dw-nav-links");
    const button = document.querySelector(".adm-doc-nav .burger");

    if (!nav || !button) return;

    button.addEventListener("click", () => {
      const open = nav.classList.toggle("open");

      button.classList.toggle("open", open);
      document.querySelector(".adm-doc-nav").classList.toggle("open", open);
      button.setAttribute("aria-expanded", String(open));
    });
  }

  // ==========================================================
  // SPECIALTY OPTIONS
  // ==========================================================

  function setupSpecialtyOptions() {
    $("newSpecialty").innerHTML = `
      <option value="">Select specialty</option>
      ${SPECIALTIES.map(specialty =>
        `<option value="${escapeHTML(specialty)}">${escapeHTML(specialty)}</option>`
      ).join("")}
    `;
  }

  // ==========================================================
  // CONDITIONAL COUNCIL AND SPECIALTY FIELDS
  // ==========================================================

  const councilSelect = $("newCouncil");
  const councilOtherWrap = $("newCouncilOtherWrap");
  const councilOtherInput = $("newCouncilOther");

  const specialtySelect = $("newSpecialty");
  const specialtyOtherWrap = $("newSpecialtyOtherWrap");
  const specialtyOtherInput = $("newSpecialtyOther");

  function toggleOtherCouncil() {
    const isOther = councilSelect.value === "Other";

    councilOtherWrap.hidden = !isOther;
    councilOtherInput.required = isOther;

    if (!isOther) councilOtherInput.value = "";
  }

  function toggleOtherSpecialty() {
    const isOther = specialtySelect.value === "Other";

    specialtyOtherWrap.hidden = !isOther;
    specialtyOtherInput.required = isOther;

    if (!isOther) specialtyOtherInput.value = "";
  }

  councilSelect.addEventListener("change", toggleOtherCouncil);
  specialtySelect.addEventListener("change", toggleOtherSpecialty);

  function getSelectedCouncil() {
    if (councilSelect.value === "Other") {
      return councilOtherInput.value.trim();
    }

    return councilSelect.value;
  }

  function getSelectedSpecialty() {
    if (specialtySelect.value === "Other") {
      return specialtyOtherInput.value.trim();
    }

    return specialtySelect.value;
  }

  // ==========================================================
  // DIRECTORY FILTERS
  // ==========================================================

  function updateSpecialtyFilter() {
    const selected = $("filterSpecialty").value;

    const specialties = [
      ...new Set(
        specialists
          .map(person => person.specialty)
          .filter(Boolean)
      )
    ].sort();

    $("filterSpecialty").innerHTML = `
      <option value="">All specialties</option>
      ${specialties.map(specialty =>
        `<option value="${escapeHTML(specialty)}">${escapeHTML(specialty)}</option>`
      ).join("")}
    `;

    $("filterSpecialty").value = specialties.includes(selected)
      ? selected
      : "";
  }

  function render() {
    const search = $("searchSpecialists").value.trim().toLowerCase();
    const specialty = $("filterSpecialty").value;

    const results = specialists.filter(person => {
      const matchesText = [
        person.full_name,
        person.specialty,
        person.id
      ].some(value =>
        String(value ?? "").toLowerCase().includes(search)
      );

      return matchesText &&
        (!specialty || person.specialty === specialty);
    });

    $("totalCount").textContent = specialists.length;
    $("onDutyCount").textContent = "—";
    $("unavailableCount").textContent = "—";

    $("resultCount").textContent = `${results.length} specialists`;
    $("emptyDirectory").hidden = results.length > 0;

    $("specialistRows").innerHTML = results.map(person => `
      <tr>
        <td>
          <div class="asp-person">
            <span class="asp-avatar">
              ${escapeHTML(initials(person.full_name))}
            </span>

            <div class="asp-person-details">
              <strong>${escapeHTML(person.full_name)}</strong>
              <small>${escapeHTML(person.id)}</small>
            </div>
          </div>
        </td>

        <td>${escapeHTML(person.specialty || "Not specified")}</td>

        <td>
          <span class="asp-status away">Not set</span>
        </td>

        <td>
          ${person.user_id ? "Linked account" : "No linked account"}
        </td>

        <td>
          <a class="asp-row-link"
             href="admin-specialist-profile.html?id=${encodeURIComponent(person.id)}">
            Open profile →
          </a>
        </td>
      </tr>
    `).join("");
  }

  // ==========================================================
  // LOAD SPECIALISTS
  // ==========================================================

  async function loadSpecialists() {
    $("specialistRows").innerHTML = `
      <tr>
        <td colspan="5">Loading specialists...</td>
      </tr>
    `;

    try {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        window.location.replace("./admin-login.html");
        return;
      }

      const response = await fetch("/api/specialists", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      if (response.status === 401 || response.status === 403) {
        window.location.replace("./admin-login.html");
        return;
      }

      if (!response.ok) {
        throw new Error("Could not retrieve specialists.");
      }

      const data = await response.json();

      if (!Array.isArray(data)) {
        throw new Error("Invalid specialists response.");
      }

      specialists = data;

      updateSpecialtyFilter();
      render();

    } catch (error) {
      console.error("Unable to load specialists:", error);

      $("specialistRows").innerHTML = `
        <tr>
          <td colspan="5">
            Unable to load specialists. Please refresh and try again.
          </td>
        </tr>
      `;

      $("totalCount").textContent = "—";
      $("onDutyCount").textContent = "—";
      $("unavailableCount").textContent = "—";
      $("resultCount").textContent = "Unavailable";
    }
  }

  // ==========================================================
  // REGISTRATION DIALOG
  // ==========================================================

  const specialistDialog = $("specialistDialog");
  const specialistForm = $("specialistForm");
  const saveButton = $("saveSpecialist");

  function resetRegistrationForm() {
    specialistForm.reset();

    $("formError").textContent = "";

    toggleOtherCouncil();
    toggleOtherSpecialty();
  }

  $("addSpecialist").addEventListener("click", () => {
    resetRegistrationForm();
    specialistDialog.showModal();
  });

  $("closeDialog").addEventListener("click", () => {
    specialistDialog.close();
  });

  $("cancelDialog").addEventListener("click", () => {
    specialistDialog.close();
  });

  // ==========================================================
  // REGISTER SPECIALIST - POST /api/specialists
  // ==========================================================

  specialistForm.addEventListener("submit", async event => {
    event.preventDefault();

    $("formError").textContent = "";

    if (!specialistForm.reportValidity()) return;

    const fullName = $("newName").value.trim();
    const specialty = getSelectedSpecialty();
    const council = getSelectedCouncil();

    if (!specialty) {
      showToast("Please enter a medical specialty.", "error");
      return;
    }

    if (councilSelect.value === "Other" && !council) {
      showToast("Please enter the professional council name.", "error");
      councilOtherInput.focus();
      return;
    }

    if (specialtySelect.value === "Other" && !specialty) {
      showToast("Please enter the medical specialty.", "error");
      specialtyOtherInput.focus();
      return;
    }

    const payload = {
      title: $("newTitle").value,
      fullName,
      email: $("newEmail").value.trim(),
      phone: $("newPhone").value.trim(),
      specialty,
      professionalCouncil: council,
      registrationNumber: $("newRegistration").value.trim(),
      qualifications: $("newQualifications").value.trim(),
      availabilityStatus: $("newStatus").value,
      consultationType: $("newConsultationType").value,
      bio: $("newBio").value.trim(),
      accountAccessRequested: $("newAccountAccess").checked
    };

    const originalButtonText = saveButton.textContent;

    saveButton.disabled = true;
    saveButton.textContent = "Registering...";

    try {
      const {
        data: { session },
        error: sessionError
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        window.location.replace("./admin-login.html");
        return;
      }

      const response = await fetch("/api/specialists", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json().catch(() => ({}));

      if (response.status === 401 || response.status === 403) {
        window.location.replace("./admin-login.html");
        return;
      }

      if (!response.ok) {
        throw new Error(
          result.message || "Unable to register specialist."
        );
      }

      specialistDialog.close();
      resetRegistrationForm();

      await loadSpecialists();

      showToast(
        result.message || "Specialist registered successfully.",
        "success"
      );

    } catch (error) {
      console.error("Specialist registration failed:", error);

      $("formError").textContent = error.message;
      showToast(error.message || "Registration failed.", "error");

    } finally {
      saveButton.disabled = false;
      saveButton.textContent = originalButtonText;
    }
  });

  // ==========================================================
  // EVENT LISTENERS AND INITIALISATION
  // ==========================================================

  $("searchSpecialists").addEventListener("input", render);
  $("filterSpecialty").addEventListener("change", render);

  setupNavigation();
  setupSpecialtyOptions();

  toggleOtherCouncil();
  toggleOtherSpecialty();

  loadSpecialists();

})();
