import { supabase } from "./supabase-client.js";


(() => {
    /*
     * This wrapper keeps our variables inside this script.
     * They will not accidentally clash with other page scripts.
     */
    "use strict";

    /* =========================================================
       1. SETTINGS AND LABELS
       ========================================================= */

    // Vite forwards requests beginning with /api to Express.
    const API_URL = "/api/appointments";

    // Maximum number of bookings displayed on one table page.
    const PAGE_SIZE = 8;

    // The keys are values stored by the API.
    // The values are readable labels shown to the user.
    const STATUS_LABELS = {
        pending: "Pending",
        confirmed: "Confirmed",
        "checked-in": "Checked in",
        completed: "Completed",
        cancelled: "Cancelled"
    };

    const TYPE_LABELS = {
        consult: "Consultation",
        followup: "Follow-up",
        procedure: "Procedure",
        results: "Results review"
    };

    /*
     * These names match the IDs of the patient-detail inputs.
     *
     * They also become the keys inside patientDetails when we
     * send a booking to the backend.
     */
    const PROFILE_FIELDS = [
        "preferredName",
        "birthDate",
        "idType",
        "identityNumber",
        "language",
        "contactOwner",
        "patientEmail",
        "alternativePhone",
        "address",
        "postalCode",
        "contactMethod",
        "emergencyName",
        "emergencyRelationship",
        "emergencyPhone",
        "kinSame",
        "kinName",
        "kinRelationship",
        "kinPhone",
        "guardianNeeded",
        "guardianName",
        "guardianRelationship",
        "guardianPhone",
        "paymentMethod",
        "payerName",
        "payerPhone",
        "scheme",
        "plan",
        "memberNumber",
        "dependantCode",
        "mainMember",
        "authorisation"
    ];

    // Shortcut: $("patientName") finds the element with that ID.
    const $ = (id) => document.getElementById(id);

    /* =========================================================
       2. PAGE STATE
       ======================================================== */

    /*
     * State describes what the page currently knows:
     * - bookings received from the API
     * - selected filters
     * - current table page
     * - booking being edited
     * - whether a request is in progress
     *
     * This is frontend state, not permanent database storage.
     */
    const state = {
        bookings: [],
        search: "",
        status: "all",
        specialist: "all",
        date: "",
        tab: "all",
        page: 1,
        specialists: [],

        // null means we are creating a new booking.
        editingId: null,

        // Prevent repeated saves while a request is running.
        saving: false,

        // Prevent repeated Edit requests while opening a booking.
        opening: false
    };

    // Used to cancel the previous toast's disappearance timer.
    let toastTimer;

    /* =========================================================
       3. SMALL HELPER FUNCTIONS
       ========================================================= */
       function today() {
        const parts = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Johannesburg",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());
    
        const year = parts.find(part => part.type === "year").value;
        const month = parts.find(part => part.type === "month").value;
        const day = parts.find(part => part.type === "day").value;
    
        return `${year}-${month}-${day}`;
    }

    function escapeHTML(value) {
        /*
         * Some table content is inserted using innerHTML.
         *
         * Escape special characters so a patient's name or other
         * value is displayed as text rather than interpreted as HTML.
         */
        return String(value ?? "").replace(
            /[&<>"']/g,
            (character) => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[character]
        );
    }

    function displayDate(value) {
        // Turn a stored date such as 2026-11-15 into a readable date.
        if (!value) return "Date not recorded";

        /*
         * Parse and display using UTC consistently.
         * This prevents a date-only value shifting to the previous day
         * because of a timezone conversion.
         */
        const date = new Date(`${value}T00:00:00Z`);

        if (Number.isNaN(date.getTime())) {
            return value;
        }

        return date.toLocaleDateString("en-ZA", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
            year: "numeric"
        });
    }
    function normalizeBooking(item) {
        /*
         * Convert API records into the shape our interface expects.
         */
        return {
            ...item,
            id: String(item.id),
            patient: item.patient || "",
            doctor: item.specialist || item.doctor || "",
            specialistId: item.specialistId || null,
            contact: item.contact || "",
            date: item.date || "",
            start: item.start || "",
            end: item.end || "",
            type: item.type || "consult",
            status: item.status || "pending",
            notes: item.notes || ""
        };
    }

    function toast(message) {
        // Show a short notification at the bottom of the page.
        const element = $("bookingToast");

        element.textContent = message;
        element.classList.add("is-visible");

        // Restart the timer whenever a new notification appears.
        clearTimeout(toastTimer);

        toastTimer = setTimeout(() => {
            element.classList.remove("is-visible");
        }, 4500);
    }

    /* =========================================================
       4. COMMUNICATION WITH THE BACKEND
       ========================================================= */


    async function apiRequest(path = "", options = {}, endpoint = API_URL) {
        /*
         * A shared request function avoids repeating fetch setup.
         *
         * Examples:
         * apiRequest()              -> GET /api/appointments
         * apiRequest("/3")          -> GET /api/appointments/3
         * apiRequest("", options)   -> POST when options.method is POST
         */

        // 1. Retrieve the currently signed-in Supabase session.
        const { data: { session }, error: sessionError } =
            await supabase.auth.getSession();

        if (sessionError) {
            throw new Error("Could not retrieve your login session.");
        }

        if (!session) {
            throw new Error("Your session has expired. Please log in again.");
        }

        // 2. Prepare request headers.
        const headers = new Headers(options.headers);

        headers.set("Accept", "application/json");

        // 3. Attach the Supabase access token.
        headers.set(
            "Authorization",
            `Bearer ${session.access_token}`
        );

        // 4. Only describe the request body as JSON when there is a body.
        if (options.body !== undefined) {
            headers.set("Content-Type", "application/json");
        }

        // 5. Send the request to the Express backend.
        const response = await fetch(`${endpoint}${path}`, {
            ...options,
            headers
        });

        const contentType =
            response.headers.get("content-type") || "";

        /*
         * A broken proxy can return an HTML page.
         * Detect that before trying to parse it as JSON.
         */
        if (!contentType.includes("application/json")) {
            throw new Error(
                "The API did not return JSON. Check that Express is running and the Vite proxy is configured."
            );
        }

        // 6. Convert JSON response text into a JavaScript value.
        const data = await response.json();

        // 7. Check for HTTP errors.
        if (!response.ok) {
            throw new Error(
                data.message || `Request failed (${response.status}).`
            );
        }

        return data;
    }


    function addSpecialist(name) {
        if (!name) return;

        const select = $("specialistFilter");

        const exists = [...select.options].some(
            (option) => option.value === name
        );

        if (!exists) {
            select.add(new Option(name, name));
        }
    }
    function populateBookingSpecialists() {
        const select = $("bookingSpecialist");

        select.innerHTML = '<option value="">Select a specialist</option>';

        state.specialists.forEach((specialist) => {
            select.add(
                new Option(
                    specialist.full_name,
                    specialist.id
                )
            );
        });
    }
    async function loadSpecialists() {
        const specialists = await apiRequest(
            "",
            {},
            "/api/specialists"
        );

        state.specialists = specialists;
    }
    async function loadAppointmentHistory(id) {
        return await apiRequest(
            `/${encodeURIComponent(id)}/history`
        );
    }
    async function loadBookings() {
        // Get the latest appointment summaries from Express.
        const data = await apiRequest();

        if (!Array.isArray(data)) {
            throw new Error(
                "The API must return an appointments array."
            );
        }

        // Normalize every record before the interface uses it.
        state.bookings = data.map(normalizeBooking);

        // Include specialist names found in the returned appointments.
        state.bookings.forEach((booking) => {
            addSpecialist(booking.doctor);
        });

        render();
    }

    /* =========================================================
       5. FILTERING AND TABLE CONTENT
       ========================================================= */

    function filteredBookings() {
        const query = state.search.toLowerCase();
        const currentDate = today();

        return state.bookings
            .filter((booking) => {
                /*
                 * Returning false removes a booking from these results.
                 * The original state.bookings array stays unchanged.
                 */
                if (
                    state.status !== "all" &&
                    booking.status !== state.status
                ) {
                    return false;
                }

                if (
                    state.specialist !== "all" &&
                    booking.doctor !== state.specialist
                ) {
                    return false;
                }

                if (
                    state.date &&
                    booking.date !== state.date
                ) {
                    return false;
                }

                if (
                    state.tab === "today" &&
                    booking.date !== currentDate
                ) {
                    return false;
                }

                if (
                    state.tab === "upcoming" &&
                    (
                        booking.date < currentDate ||
                        ["cancelled", "completed"].includes(booking.status)
                    )
                ) {
                    return false;
                }

                if (
                    state.tab === "pending" &&
                    booking.status !== "pending"
                ) {
                    return false;
                }

                // A booking matches if any searchable value contains the query.
                return [
                    booking.patient,
                    booking.doctor,
                    booking.id,
                    TYPE_LABELS[booking.type] || booking.type
                ].some((value) => {
                    return String(value)
                        .toLowerCase()
                        .includes(query);
                });
            })
            .sort((a, b) => {
                /*
                 * YYYY-MM-DD and HH:MM strings sort chronologically
                 * when they use consistent zero-padded formatting.
                 *
                 * Compare times only when both bookings have the same date.
                 */
                return (
                    a.date.localeCompare(b.date) ||
                    a.start.localeCompare(b.start)
                );
            });
    }

  
function actionButtons(booking) {
    const actions = [];

    // Show the next workflow action for the current status.
    if (booking.status === "pending") {
        actions.push(
            '<button type="button" data-action="confirm">Confirm</button>'
        );
    }

    if (booking.status === "confirmed") {
        actions.push(
            '<button type="button" data-action="checkin">Check in</button>'
        );
    }

    if (booking.status === "checked-in") {
        actions.push(
            '<button type="button" data-action="complete">Complete</button>'
        );
    }

    // Editing remains available regardless of status.
    actions.push(
        '<button type="button" data-action="edit">Edit</button>'
    );

    // History remains available for every appointment status.
    actions.push(
        '<button type="button" data-action="history">History</button>'
    );

    return `
      <div class="ab-row-actions">
        ${actions.join("")}
      </div>
    `;
}

    function render() {
        /*
         * Render means updating the visible page using current state.
         * This function does not send requests or save anything.
         */
        const currentDate = today();

        // Overview cards use all loaded bookings, before table filters.
        $("totalCount").textContent = state.bookings.length;

        $("pendingCount").textContent = state.bookings.filter(
            (booking) => booking.status === "pending"
        ).length;

        $("todayCount").textContent = state.bookings.filter(
            (booking) =>
                booking.date === currentDate &&
                booking.status !== "cancelled"
        ).length;

        $("checkedCount").textContent = state.bookings.filter(
            (booking) =>
                booking.date === currentDate &&
                booking.status === "checked-in"
        ).length;

        const bookings = filteredBookings();

        // Keep at least one page, even when there are no results.
        const pages = Math.max(
            1,
            Math.ceil(bookings.length / PAGE_SIZE)
        );

        // Keep the current page inside the available page range.
        state.page = Math.max(
            1,
            Math.min(state.page, pages)
        );

        // slice selects only the records for the current page.
        const start = (state.page - 1) * PAGE_SIZE;
        const visible = bookings.slice(
            start,
            start + PAGE_SIZE
        );

        $("bookingRows").innerHTML = visible.map((booking) => {
            const time = booking.start
                ? booking.start + (
                    booking.end ? ` – ${booking.end}` : ""
                )
                : "Time not recorded";

            // Only known status values are used to construct CSS classes.
            const knownStatus = Object.hasOwn(
                STATUS_LABELS,
                booking.status
            );

            const statusClass = knownStatus
                ? `ab-status-${booking.status}`
                : "";

            return `
        <tr data-id="${escapeHTML(booking.id)}">
          <td>
            <strong>${escapeHTML(booking.patient)}</strong>
            <small>${escapeHTML(booking.id)}</small>
          </td>

          <td>${escapeHTML(booking.doctor)}</td>

          <td>
            <strong>
              ${escapeHTML(displayDate(booking.date))}
            </strong>

            <small>${escapeHTML(time)}</small>
          </td>

          <td>
            ${escapeHTML(
                TYPE_LABELS[booking.type] || booking.type
            )}
          </td>

          <td>
            <span class="ab-status ${statusClass}">
              ${escapeHTML(
                STATUS_LABELS[booking.status] || booking.status
            )}
            </span>
          </td>

          <td>${actionButtons(booking)}</td>
        </tr>
      `;
        }).join("");

        // Update empty state and pagination information.
        $("emptyState").hidden = bookings.length > 0;

        $("resultCount").textContent =
            `(${bookings.length})`;

        $("rangeLabel").textContent = bookings.length
            ? `Showing ${start + 1}–${Math.min(
                start + PAGE_SIZE,
                bookings.length
            )} of ${bookings.length}`
            : "Showing 0 bookings";

        $("pageLabel").textContent =
            `${state.page} / ${pages}`;

        $("prevPage").disabled = state.page === 1;
        $("nextPage").disabled = state.page === pages;
    }

    function resetPageAndRender() {
        /*
         * A filter change may reduce the number of pages.
         * Return to page 1 before displaying the new results.
         */
        state.page = 1;
        render();
    }

    /* =========================================================
       6. CONDITIONAL FORM SECTIONS
       ========================================================= */

    function syncSections() {
        /*
         * Some sections only apply to certain patients:
         * - separate next-of-kin fields
         * - guardian details
         * - medical aid details
         */
        const groups = [
            {
                id: "kinFields",
                visible: $("kinSame").value === "no",
                required: []
            },
            {
                id: "guardianFields",
                visible: $("guardianNeeded").value === "yes",
                required: [
                    "guardianName",
                    "guardianRelationship",
                    "guardianPhone"
                ]
            },
            {
                id: "medicalAidFields",
                visible: $("paymentMethod").value === "medical-aid",
                required: [
                    "scheme",
                    "memberNumber",
                    "dependantCode",
                    "mainMember"
                ]
            }
        ];

        for (const group of groups) {
            const section = $(group.id);

            section.hidden = !group.visible;

            section
                .querySelectorAll("input, select, textarea")
                .forEach((input) => {
                    /*
                     * Hidden inputs are disabled so browser validation
                     * does not demand answers in invisible sections.
                     */
                    input.disabled = !group.visible;

                    input.required =
                        group.visible &&
                        group.required.includes(input.id);
                });
        }

        // Identification can be unavailable.
        const hasIdentification =
            $("idType").value !== "unavailable";

        $("identityNumber").disabled = !hasIdentification;
        $("identityNumber").required = hasIdentification;

        // An email address is necessary when email contact is selected.
        $("patientEmail").required =
            $("contactMethod").value === "email";
    }

    /* =========================================================
       7. OPENING AND CLOSING THE FORM
       ========================================================= */

       async function openDialog(id = null) {
        if (state.saving || state.opening) return;
       state.opening = true;
    
        try {
            let booking = null;
    
            if (id !== null) {
                /*
                 * The table endpoint returns summaries.
                 * Fetch the full record when someone clicks Edit.
                 */
                booking = normalizeBooking(
                    await apiRequest(`/${encodeURIComponent(id)}`)
                );
            }
    
            state.editingId = id;
    
            /*
             * Clear the previous patient's answers before filling
             * another booking. This prevents details carrying over.
             */
            $("bookingForm").reset();
            $("formError").textContent = "";
    
            $("bookingDialogTitle").textContent = booking
                ? `Edit booking · ${booking.id}`
                : "New booking";
    
            $("patientName").value =
                booking?.patient || "";
    
            $("patientContact").value =
                booking?.contact || "";
    
            $("visitType").value =
                booking?.type || "consult";
    
            // The dropdown displays the name but stores the specialist UUID.
            $("bookingSpecialist").value =
                booking?.specialistId || "";
    
            $("bookingStatus").value =
                booking?.status || "pending";
    
            $("bookingDate").value =
                booking?.date || today();
                
            $("bookingStart").value =
                booking?.start || "09:00";
    
            $("bookingEnd").value =
                booking?.end || "09:45";
    
            $("bookingNotes").value =
                booking?.notes || "";
    
            const details = booking?.patientDetails || {};
    
            // Populate the expanded registration fields.
            for (const field of PROFILE_FIELDS) {
                if (details[field] !== undefined) {
                    $(field).value = details[field];
                }
            }
    
            syncSections();
    
            /*
             * showModal opens the native dialog above the page.
             * Its ::backdrop CSS creates the background blur.
             */
            $("bookingDialog").showModal();
            $("patientName").focus();
    
        } catch (error) {
            toast(`Unable to open booking: ${error.message}`);
        } finally {
            // Always release the opening lock, including after errors.
            state.opening = false;
        }
    }
    function closeDialog() {
        // Do not close while the server is processing a save.
        if (state.saving) return;

        $("bookingDialog").close();
        state.editingId = null;
    }

    /* =========================================================
       8. BASIC FRONTEND VALIDATION
       ========================================================= */

    function validateForm() {
        /*
         * These checks give immediate feedback.
         * The backend also validates requests independently.
         */
        const birthDate = $("birthDate").value;
        const currentDate = today();

        if (
            birthDate < "1900-01-01" ||
            birthDate > currentDate
        ) {
            return "Enter a valid date of birth between 1900 and today.";
        }

        // Calculate age, adjusting if this year's birthday is still ahead.
        let age =
            Number(currentDate.slice(0, 4)) -
            Number(birthDate.slice(0, 4));

        if (currentDate.slice(5) < birthDate.slice(5)) {
            age--;
        }

        if (
            age < 18 &&
            $("guardianNeeded").value !== "yes"
        ) {
            return "Select guardian details applicable and complete the guardian details for a patient under 18.";
        }

        if (
            $("bookingEnd").value <= $("bookingStart").value
        ) {
            return "End time must be later than start time.";
        }

        // An empty string means these checks passed.
        return "";
    }

    /* =========================================================
       9. CREATING AND EDITING BOOKINGS
       ========================================================= */
    async function saveForm(event) {
        /*
         * Stop the browser's normal form submission.
         * We send JSON using fetch instead of reloading the page.
         */
        event.preventDefault();

        if (state.saving) return;

        $("formError").textContent = "";

        syncSections();

        /*
         * Run built-in HTML checks such as:
         * - required fields
         * - email format
         * - date limits
         */
        if (!$("bookingForm").reportValidity()) {
            return;
        }

        const validationError = validateForm();

        if (validationError) {
            $("formError").textContent = validationError;
            return;
        }

        const id = state.editingId;
        const patientDetails = {};

        for (const field of PROFILE_FIELDS) {
            /*
             * Do not submit old values from a section that no
             * longer applies, such as medical aid after selecting self-pay.
             */
            patientDetails[field] = $(field).disabled
                ? ""
                : $(field).value.trim();
        }

        /*
         * This object is the request body expected by Express.
         * Send "specialist", matching the backend field name.
         */
        const booking = {
            patient: $("patientName").value.trim(),
            specialistId: $("bookingSpecialist").value,
            contact: $("patientContact").value.trim(),
            type: $("visitType").value,
            status: $("bookingStatus").value,
            date: $("bookingDate").value,
            start: $("bookingStart").value,
            end: $("bookingEnd").value,
            notes: $("bookingNotes").value.trim(),
            patientDetails
        };

        const buttons = [
            $("bookingForm").querySelector('[type="submit"]'),
            $("closeDialog"),
            $("cancelDialog")
        ];

        // Lock save and close buttons until the request finishes.
        state.saving = true;

        buttons.forEach((button) => {
            button.disabled = true;
        });

        try {
            /*
             * A new booking uses POST /api/appointments.
             * An existing booking uses PATCH /api/appointments/:id.
             *
             * JSON.stringify converts our JavaScript object to JSON text.
             */
            const saved = await apiRequest(
                id !== null ? `/${encodeURIComponent(id)}` : "",
                {
                    method: id !== null ? "PATCH" : "POST",
                    body: JSON.stringify(booking)
                }
            );

            /*
             * Catch an older backend that accepts a booking but
             * ignores the newly added patientDetails fields.
             */
            if (
                !saved.patientDetails ||
                saved.patientDetails.birthDate !== patientDetails.birthDate
            ) {
                $("formError").textContent =
                    "The API did not return the patient details. Check that all backend files were updated. A booking may already have been created.";

                return;
            }

            state.saving = false;
            closeDialog();

            /*
             * The save has succeeded at this point.
             * A later refresh failure must not be reported as a failed save.
             */
            try {
                await loadBookings();

                toast(
                    id !== null
                        ? "Booking updated."
                        : "Booking saved."
                );
            } catch (error) {
                toast(
                    "Booking saved, but the table could not refresh. Reload the page."
                );
            }
        } catch (error) {
            // Includes validation and overlap messages from the backend.
            $("formError").textContent = error.message;
        } finally {
            // Restore the buttons whether the save succeeded or failed.
            state.saving = false;

            buttons.forEach((button) => {
                button.disabled = false;
            });
        }
    }

    async function updateStatus(id, status) {
        if (state.saving) return;

        state.saving = true;

        try {
            /*
             * Status buttons send only the status.
             * They do not need to resubmit the patient registration.
             */
            await apiRequest(`/${encodeURIComponent(id)}`, {
                method: "PATCH",
                body: JSON.stringify({ status })
            });

            try {
                await loadBookings();

                toast(
                    `Booking marked ${STATUS_LABELS[status].toLowerCase()}.`
                );
            } catch (error) {
                toast(
                    "Status saved, but the table could not refresh. Reload the page."
                );
            }
        } catch (error) {
            toast(`Could not update booking: ${error.message}`);
        } finally {
            state.saving = false;
        }
    }

    /* =========================================================
       10. CSV EXPORT
       ========================================================= */

    function exportCSV() {
        /*
         * Export the filtered results across all pages.
         * Identity numbers and next-of-kin details are excluded.
         */
        const headings = [
            "Reference",
            "Patient",
            "Specialist",
            "Date",
            "Start",
            "End",
            "Visit",
            "Status"
        ];

        const rows = filteredBookings().map((booking) => [
            booking.id,
            booking.patient,
            booking.doctor,
            booking.date,
            booking.start,
            booking.end,
            TYPE_LABELS[booking.type] || booking.type,
            STATUS_LABELS[booking.status] || booking.status
        ]);

        function csvCell(value) {
            let text = String(value ?? "");

            /*
             * Prefix formula-like values so spreadsheet software
             * does not interpret them as executable formulas.
             */
            if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) {
                text = "'" + text;
            }

            // CSV escapes a quotation mark by doubling it.
            return `"${text.replace(/"/g, '""')}"`;
        }

        const csv = [headings, ...rows]
            .map((row) => row.map(csvCell).join(","))
            .join("\r\n");

        /*
         * A Blob holds the generated file in browser memory.
         * The temporary URL lets an anchor download it.
         */
        const url = URL.createObjectURL(
            new Blob(["\uFEFF", csv], {
                type: "text/csv;charset=utf-8;"
            })
        );

        const anchor = document.createElement("a");

        anchor.href = url;
        anchor.download = `pweb-bookings-${today()}.csv`;

        document.body.append(anchor);
        anchor.click();
        anchor.remove();

        // Release the temporary file URL after starting the download.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    async function exportAuditCSV() {
        const bookings = filteredBookings();
    
        if (bookings.length === 0) {
            alert("There are no bookings to export.");
            return;
        }
        const appointmentIds = bookings.map((booking) => Number(booking.id));
    
        try {
            const { data: { session } } = await supabase.auth.getSession();
    
            if (!session) {
                throw new Error("Your session has expired. Please sign in again.");
            }
    
            const response = await fetch("/api/appointments/history/export", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${session.access_token}`
                },
                body: JSON.stringify({ appointmentIds })
            });
    
            const result = await response.json();
    
            if (!response.ok) {
                throw new Error(result.message || "Could not export audit history.");
            }
    
            const headings = [
                "Appointment ID",
                "Previous Status",
                "New Status",
                "Actor Name",
                "Actor Role",
                "Actor UUID",
                "Date and Time"
            ];
    
            const rows = result.map((item) => [
                item.appointment_id,
                item.old_status || "",
                item.new_status,
                item.actor_name || "Unknown user",
                item.actor_role || "Unknown role",
                item.changed_by || "",
                item.changed_at
            ]);
    
            function csvCell(value) {
                let text = String(value ?? "");
    
                if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) {
                    text = "'" + text;
                }
    
                return `"${text.replace(/"/g, '""')}"`;
            }
    
            const csv = [headings, ...rows]
                .map((row) => row.map(csvCell).join(","))
                .join("\r\n");
    
            const url = URL.createObjectURL(
                new Blob(["\uFEFF", csv], {
                    type: "text/csv;charset=utf-8;"
                })
            );
    
            const anchor = document.createElement("a");
    
            anchor.href = url;
            anchor.download = `pweb-audit-history-${today()}.csv`;
    
            document.body.append(anchor);
            anchor.click();
            anchor.remove();
    
            setTimeout(() => URL.revokeObjectURL(url), 1000);
    
        } catch (error) {
            console.error("Audit export failed:", error);
            alert(error.message || "Could not export audit history.");
        }
    }

    /* =========================================================
       11. PAGE INITIALISATION AND EVENT LISTENERS
       ========================================================= */

    async function init() {
        // Populate specialist dropdowns.
        // Load specialists from the backend.
        try {
            await loadSpecialists();

            populateBookingSpecialists();

            state.specialists.forEach((specialist) => {
                addSpecialist(specialist.full_name);
            });
        } catch (error) {
            toast(`Unable to load specialists: ${error.message}`);
        }
        // No delete endpoint exists in the current backend.
        if ($("deleteBooking")) {
            $("deleteBooking").hidden = true;
        }

        $("birthDate").min = "1900-01-01";
        $("birthDate").max = today();

        // Show/hide related sections when these selections change.
        for (const id of [
            "kinSame",
            "guardianNeeded",
            "paymentMethod",
            "idType",
            "contactMethod"
        ]) {
            $(id).addEventListener("change", syncSections);
        }

        // Filter as the user types.
        $("bookingSearch").addEventListener("input", (event) => {
            state.search = event.target.value.trim();
            resetPageAndRender();
        });

        // Connect each dropdown/date input to its state property.
        for (const [id, property] of [
            ["statusFilter", "status"],
            ["specialistFilter", "specialist"],
            ["dateFilter", "date"]
        ]) {
            $(id).addEventListener("change", (event) => {
                state[property] = event.target.value;
                resetPageAndRender();
            });
        }

        $("clearFilters").addEventListener("click", () => {
            $("bookingSearch").value = "";
            $("statusFilter").value = "all";
            $("specialistFilter").value = "all";
            $("dateFilter").value = "";

            Object.assign(state, {
                search: "",
                status: "all",
                specialist: "all",
                date: "",
                tab: "all",
                page: 1
            });

            document.querySelectorAll("[data-tab]")
                .forEach((button) => {
                    const active = button.dataset.tab === "all";

                    button.classList.toggle("is-active", active);
                    button.setAttribute("aria-pressed", String(active));
                });

            render();
        });

        // Connect the All / Today / Upcoming / Pending tabs.
        document.querySelectorAll("[data-tab]")
            .forEach((button) => {
                button.addEventListener("click", () => {
                    state.tab = button.dataset.tab;

                    document.querySelectorAll("[data-tab]")
                        .forEach((item) => {
                            const active = item === button;

                            item.classList.toggle("is-active", active);
                            item.setAttribute("aria-pressed", String(active));
                        });

                    resetPageAndRender();
                });
            });

        /*
         * Event delegation:
         * Listen on the table body instead of attaching a listener
         * separately to every row button.
         *
         * This still works after render replaces the rows.
         */
        $("bookingRows").addEventListener("click", (event) => {
            const button = event.target.closest(
                "button[data-action]"
            );

            if (!button) return;

            // Read the booking ID from its surrounding table row.
            const id = button.closest("tr")?.dataset.id;

            if (!id) return;

            const action = button.dataset.action;

            if (action === "edit") {
                openDialog(id);
                return;
            }
            
            if (action === "history") {
                openHistoryPanel(id);
                return;
            }

            const statuses = {
                confirm: "confirmed",
                checkin: "checked-in",
                complete: "completed"
            };

            if (statuses[action]) {
                updateStatus(id, statuses[action]);
            }
        });

        $("createBooking").addEventListener("click", () => {
            openDialog();
        });

        // Make the navigation's New booking link open this form.
        const navBooking = document.querySelector(
            ".bnavLinks .navBtn"
        );

        navBooking?.addEventListener("click", (event) => {
            event.preventDefault();
            openDialog();
        });

        $("closeDialog").addEventListener("click", closeDialog);
        $("cancelDialog").addEventListener("click", closeDialog);
        $("bookingForm").addEventListener("submit", saveForm);

        /*
         * Escape normally closes a native dialog.
         * Prevent that while a save is being processed.
         */
        $("bookingDialog").addEventListener("cancel", (event) => {
            if (state.saving) {
                event.preventDefault();
            }
        });

        const exportButton = $("exportBookings");
       
        const exportMenu = $("exportMenu");

     
        exportButton.addEventListener("click", () => {
            const isOpen = !exportMenu.hidden;
        
            exportMenu.hidden = isOpen;
            exportButton.setAttribute("aria-expanded", String(!isOpen));
        });
        
        $("exportBookingsOption").addEventListener("click", () => {
            exportMenu.hidden = true;
            exportButton.setAttribute("aria-expanded", "false");
        
            exportCSV();
        });
        
        $("exportAuditOption").addEventListener("click", () => {
            exportMenu.hidden = true;
            exportButton.setAttribute("aria-expanded", "false");
        
            exportAuditCSV();
        });
        
        // Close the dropdown when clicking elsewhere.
        document.addEventListener("click", (event) => {
            if (!event.target.closest(".ab-export")) {
                exportMenu.hidden = true;
                exportButton.setAttribute("aria-expanded", "false");
            }
        });
        
        // Close the dropdown with Escape.
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                exportMenu.hidden = true;
                exportButton.setAttribute("aria-expanded", "false");
            }
        });
        $("prevPage").addEventListener("click", () => {
            state.page--;
            render();
        });

        $("nextPage").addEventListener("click", () => {
            state.page++;
            render();
        });

        // Mobile navigation menu.
        const burger = document.querySelector(
            ".adm-doc-nav .burger"
        );

        const nav = $("dw-nav-links");

        if (burger && nav) {
            burger.addEventListener("click", () => {
                const open = nav.classList.toggle("open");

                burger.classList.toggle("open", open);

                document.querySelector(".adm-doc-nav")
                    .classList.toggle("open", open);

                burger.setAttribute("aria-expanded", String(open));
            });
        }

        // Prepare the initial interface, then request the bookings.
        syncSections();
        render();
        const returnButton = $("returnToPatient");

        // Read the URL parameters once for both features.
        const params = new URLSearchParams(window.location.search);
        
        // Handle returning to the patient page.
        const returnTo = params.get("returnTo");
        
        if (returnTo && returnButton) {
            returnButton.hidden = false;
        
            returnButton.addEventListener("click", () => {
                window.location.href = returnTo;
            });
        }
        
   // Check whether another page requested a specific booking.
const appointmentId = params.get("edit");
const newBooking = params.get("new");
const requestedDate = params.get("date");

// Editing an existing booking takes priority.
if (appointmentId) {
    params.delete("edit");

    const newUrl = new URL(window.location.href);
    newUrl.search = params.toString();

    window.history.replaceState({}, "", newUrl);

    await openDialog(appointmentId);
}

// Open a new booking when requested by the calendar.
else if (newBooking === "1") {
    params.delete("new");
    params.delete("date");

    const newUrl = new URL(window.location.href);
    newUrl.search = params.toString();

    window.history.replaceState({}, "", newUrl);

    // Open the existing registration form.
    await openDialog();

    // Pre-fill the date selected on the calendar.
    if (
        requestedDate &&
        /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
    ) {
        $("bookingDate").value = requestedDate;
    }
}
        await loadBookings().catch((error) => {
            toast(`Unable to load bookings: ${error.message}`);
        });
    }
    $("closeHistory").addEventListener(
        "click",
        closeHistoryPanel
    );
    
    $("historyBackdrop").addEventListener(
        "click",
        closeHistoryPanel
    );
    /*
     * Start the page.
     * This script belongs below the HTML so its elements exist
     * before init tries to find them.
     */
    init();


async function openHistoryPanel(id) {
    const panel = $("historyPanel");

    // Reset the panel.
    $("historyPatient").textContent = "";
    $("historyTimeline").innerHTML = "";
    $("historyError").hidden = true;
    $("historyEmpty").hidden = true;
    $("historyLoading").hidden = false;

    panel.classList.add("is-open");
    panel.setAttribute("aria-hidden", "false");

    $("historyBackdrop").hidden = false;

    try {
        // Fetch the selected appointment.
        const booking = normalizeBooking(
            await apiRequest(`/${encodeURIComponent(id)}`)
        );

        $("historyPatient").textContent =
            `${booking.patient} · ${booking.id}`;

        // Fetch its activity history.
        const history = await loadAppointmentHistory(id);

        $("historyLoading").hidden = true;

        if (!Array.isArray(history) || history.length === 0) {
            $("historyEmpty").hidden = false;
            return;
        }

        // Display newest activity first.
        const sortedHistory = [...history].sort(
            (a, b) =>
                new Date(b.changed_at) - new Date(a.changed_at)
        );

        $("historyTimeline").innerHTML = sortedHistory
            .map((item) => {
                const oldStatus = escapeHTML(
                    item.old_status || "Unknown"
                );

                const newStatus = escapeHTML(
                    item.new_status || "Unknown"
                );

                const changedBy = escapeHTML(
                    item.changed_by || "Unknown"
                );
                
                const actorName = escapeHTML(
                    item.actor_name || "Unknown user"
                );
                
                const actorRole = escapeHTML(
                    item.actor_role || "Unknown role"
                );

                const timestamp = new Date(item.changed_at);

                const formattedDate = Number.isNaN(
                    timestamp.getTime()
                )
                    ? "Date unavailable"
                    : timestamp.toLocaleString("en-ZA", {
                        dateStyle: "medium",
                        timeStyle: "short"
                    });

                return `
                    <article class="ab-history-item">
                        <span class="ab-history-dot"></span>

                        <div class="ab-history-event">
                            <strong>Status changed</strong>

                            <p>
                                ${oldStatus}
                                <span aria-hidden="true">→</span>
                                ${newStatus}
                            </p>

                            <small>${formattedDate}</small>

                            <div class="ab-history-actor">
    <small>Changed by: ${actorName}</small><br>
    <small>Role: ${actorRole}</small><br>
    <small>UUID: ${changedBy}</small>
</div>
                        </div>
                    </article>
                `;
            })
            .join("");

    } catch (error) {
        $("historyLoading").hidden = true;
        $("historyError").hidden = false;

        $("historyError").textContent =
            `Unable to load appointment history: ${error.message}`;
    }
}

function closeHistoryPanel() {
    const panel = $("historyPanel");

    panel.classList.remove("is-open");
    panel.setAttribute("aria-hidden", "true");

    $("historyBackdrop").hidden = true;
}

})();