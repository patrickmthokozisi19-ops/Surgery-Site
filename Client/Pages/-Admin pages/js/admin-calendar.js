import { supabase } from "./supabase-client.js";

(() => {
    "use strict";

    /* =========================================================
       1. CONFIGURATION
       ========================================================= */

    const APPOINTMENTS_API = "/api/appointments";
    const SPECIALISTS_API = "/api/specialists";

    const $ = (id) => document.getElementById(id);

    const TYPE_LABELS = {
        consult: "Consultation",
        followup: "Follow-up",
        procedure: "Procedure",
        results: "Results review"
    };

    const STATUS_LABELS = {
        pending: "Pending",
        confirmed: "Confirmed",
        "checked-in": "Checked in",
        completed: "Completed",
        cancelled: "Cancelled"
    };

    /* =========================================================
       2. PAGE STATE
       ========================================================= */

    const state = {
        appointments: [],
        specialists: [],
        selectedDate: parseDate(today()),
        view: "month",
        specialistFilter: "all",
        loading: false
    };

    /* =========================================================
       3. DATE HELPERS
       ========================================================= */

    function today() {
        const parts = new Intl.DateTimeFormat("en-GB", {
            timeZone: "Africa/Johannesburg",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).formatToParts(new Date());

        const get = (type) =>
            parts.find((part) => part.type === type).value;

        return `${get("year")}-${get("month")}-${get("day")}`;
    }

    function pad(number) {
        return String(number).padStart(2, "0");
    }

    function toISO(date) {
        return [
            date.getFullYear(),
            pad(date.getMonth() + 1),
            pad(date.getDate())
        ].join("-");
    }

    function parseDate(value) {
        const [year, month, day] = value.split("-").map(Number);

        return new Date(year, month - 1, day);
    }

    function addDays(date, amount) {
        return new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate() + amount
        );
    }

    function startOfWeek(date) {
        return addDays(date, -((date.getDay() + 6) % 7));
    }

    function formatDate(date, options) {
        return date.toLocaleDateString("en-ZA", options);
    }

    function escapeHTML(value) {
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

    /* =========================================================
       4. API COMMUNICATION
       ========================================================= */

    async function apiRequest(endpoint) {
        const {
            data: { session },
            error
        } = await supabase.auth.getSession();

        if (error) {
            throw new Error("Could not retrieve your login session.");
        }

        if (!session) {
            throw new Error("Your session has expired. Please sign in again.");
        }

        const response = await fetch(endpoint, {
            method: "GET",
            headers: {
                Accept: "application/json",
                Authorization: `Bearer ${session.access_token}`
            }
        });

        const contentType =
            response.headers.get("content-type") || "";

        if (!contentType.includes("application/json")) {
            throw new Error(
                "The API did not return JSON. Check that Express is running."
            );
        }

        const data = await response.json();

        if (!response.ok) {
            throw new Error(
                data.message || `Request failed (${response.status}).`
            );
        }

        return data;
    }

    /* =========================================================
       5. LOAD APPOINTMENTS AND SPECIALISTS
       ========================================================= */

    async function loadAppointments() {
        const data = await apiRequest(APPOINTMENTS_API);

        if (!Array.isArray(data)) {
            throw new Error("The appointments API returned an invalid response.");
        }

        state.appointments = data.map((item) => ({
            id: String(item.id),
            patient: item.patient || "",
            specialist: item.specialist || "",
            specialistId: item.specialistId || null,
            contact: item.contact || "",
            type: item.type || "consult",
            status: item.status || "pending",
            date: item.date || "",
            start: item.start || "",
            end: item.end || "",
            notes: item.notes || ""
        }));
    }

    async function loadSpecialists() {
        const data = await apiRequest(SPECIALISTS_API);

        const specialists = Array.isArray(data)
            ? data
            : data.specialists;

        if (!Array.isArray(specialists)) {
            throw new Error("The specialists API returned an invalid response.");
        }

        state.specialists = specialists;
    }

    function populateSpecialistFilter() {
        const select = $("doctorFilter");

        select.innerHTML = "";

        select.add(
            new Option("All specialists", "all")
        );

        state.specialists.forEach((specialist) => {
            select.add(
                new Option(
                    specialist.full_name,
                    specialist.id
                )
            );
        });

        select.value = state.specialistFilter;
    }

    /* =========================================================
       6. APPOINTMENT FILTERING
       ========================================================= */

    function filteredAppointments() {
        return state.appointments
            .filter((appointment) => {
                if (
                    state.specialistFilter !== "all" &&
                    appointment.specialistId !== state.specialistFilter
                ) {
                    return false;
                }

                return true;
            })
            .sort((a, b) => {
                return (
                    a.date.localeCompare(b.date) ||
                    a.start.localeCompare(b.start)
                );
            });
    }

    function appointmentsForDate(date) {
        const dateKey = typeof date === "string"
            ? date
            : toISO(date);

        return filteredAppointments().filter(
            (appointment) => appointment.date === dateKey
        );
    }

    /* =========================================================
       7. APPOINTMENT DISPLAY
       ========================================================= */

    function appointmentTypeClass(type) {
        return Object.hasOwn(TYPE_LABELS, type)
            ? type
            : "consult";
    }

    function appointmentChip(appointment) {
        const typeClass = appointmentTypeClass(appointment.type);

        return `
            <button
                type="button"
                class="ac-event ${typeClass}"
                data-id="${escapeHTML(appointment.id)}"
                title="${escapeHTML(
                    `${appointment.start}–${appointment.end} · ${appointment.patient} · ${appointment.specialist}`
                )}"
            >
                <b>${escapeHTML(appointment.start)}</b>
                ${escapeHTML(appointment.patient)}
            </button>
        `;
    }

    /* =========================================================
       8. MONTH VIEW
       ========================================================= */

    function renderMonth() {
        const firstDay = new Date(
            state.selectedDate.getFullYear(),
            state.selectedDate.getMonth(),
            1
        );

        const firstVisibleDay = startOfWeek(firstDay);

        const lastDay = new Date(
            state.selectedDate.getFullYear(),
            state.selectedDate.getMonth() + 1,
            0
        );

        const totalDays =
            Math.ceil(
                (
                    Math.round(
                        (lastDay - firstVisibleDay) / 86400000
                    ) + 1
                ) / 7
            ) * 7;

        const weekdays = [
            "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"
        ];

        let html = `
            <div class="ac-dow">
                ${weekdays.map((day) => `<span>${day}</span>`).join("")}
            </div>

            <div class="ac-month">
        `;

        for (let index = 0; index < totalDays; index++) {
            const date = addDays(firstVisibleDay, index);
            const dateKey = toISO(date);
            const appointments = appointmentsForDate(dateKey);

            const classes = [
                "ac-day",
                date.getMonth() !== state.selectedDate.getMonth()
                    ? "outside"
                    : "",
                dateKey === today() ? "today" : "",
                dateKey === toISO(state.selectedDate)
                    ? "selected"
                    : ""
            ].filter(Boolean).join(" ");

            html += `
                <div class="${classes}">
                    <button
                        type="button"
                        class="ac-day-number"
                        data-date="${dateKey}"
                        aria-label="${escapeHTML(
                            formatDate(date, {
                                day: "numeric",
                                month: "long",
                                year: "numeric"
                            })
                        )}"
                    >
                        ${date.getDate()}
                    </button>

                    <div class="ac-event-stack">
                        ${appointments
                            .slice(0, 3)
                            .map(appointmentChip)
                            .join("")}

                        ${
                            appointments.length > 3
                                ? `
                                    <button
                                        type="button"
                                        class="ac-more"
                                        data-date="${dateKey}"
                                    >
                                        +${appointments.length - 3} more
                                    </button>
                                `
                                : ""
                        }
                    </div>

                    <span class="ac-mobile-dots">
                        ${appointments
                            .slice(0, 4)
                            .map((appointment) => `
                                <i class="${appointmentTypeClass(appointment.type)}"></i>
                            `)
                            .join("")}
                    </span>
                </div>
            `;
        }

        return html + "</div>";
    }

    /* =========================================================
       9. WEEK VIEW
       ========================================================= */

    function renderWeek() {
        const firstDay = startOfWeek(state.selectedDate);

        return `
            <div class="ac-week">
                ${Array.from({ length: 7 }, (_, index) => {
                    const date = addDays(firstDay, index);
                    const dateKey = toISO(date);
                    const appointments = appointmentsForDate(dateKey);

                    return `
                        <section class="ac-week-day ${
                            dateKey === toISO(state.selectedDate)
                                ? "selected"
                                : ""
                        }">
                            <button
                                type="button"
                                class="ac-week-title"
                                data-date="${dateKey}"
                            >
                                ${formatDate(date, { weekday: "short" })}
                                <strong>${date.getDate()}</strong>
                            </button>

                            ${
                                appointments.length
                                    ? appointments.map(appointmentChip).join("")
                                    : '<p class="ac-empty">No appointments</p>'
                            }
                        </section>
                    `;
                }).join("")}
            </div>
        `;
    }

    /* =========================================================
       10. DAY VIEW
       ========================================================= */

    function renderDay() {
        const appointments = appointmentsForDate(state.selectedDate);

        if (!appointments.length) {
            return `
                <div class="ac-day-view">
                    <p class="ac-empty">No appointments scheduled.</p>
                </div>
            `;
        }

        return `
            <div class="ac-day-view">
                ${appointments.map((appointment) => `
                    <button
                        type="button"
                        class="ac-day-event"
                        data-id="${escapeHTML(appointment.id)}"
                    >
                        <time>
                            ${escapeHTML(appointment.start)}
                            –
                            ${escapeHTML(appointment.end)}
                        </time>

                        <span>
                            <strong>${escapeHTML(appointment.patient)}</strong>

                            <small>
                                ${escapeHTML(appointment.specialist)}
                                ·
                                ${escapeHTML(
                                    TYPE_LABELS[appointment.type] || appointment.type
                                )}
                            </small>
                        </span>

                        <span class="ac-status">
                            ${escapeHTML(
                                STATUS_LABELS[appointment.status] ||
                                appointment.status
                            )}
                        </span>
                    </button>
                `).join("")}
            </div>
        `;
    }

    /* =========================================================
       11. SELECTED-DAY AGENDA
       ========================================================= */

    function renderAgenda() {
        const date = state.selectedDate;
        const appointments = appointmentsForDate(date);

        $("agendaTitle").textContent = formatDate(date, {
            weekday: "long",
            day: "numeric",
            month: "long"
        });

        $("agendaCount").textContent =
            `${appointments.length} ${
                appointments.length === 1 ? "appointment" : "appointments"
            }`;

        if (!appointments.length) {
            $("agendaItems").innerHTML = `
                <p class="ac-empty">
                    Nothing scheduled for this day.
                </p>
            `;

            return;
        }

        $("agendaItems").innerHTML = appointments.map((appointment) => `
            <button
                type="button"
                class="ac-agenda-row"
                data-id="${escapeHTML(appointment.id)}"
            >
                <span class="ac-time">
                    ${escapeHTML(appointment.start)}
                    <small>${escapeHTML(appointment.end)}</small>
                </span>

                <span class="ac-agenda-details">
                    <strong>${escapeHTML(appointment.patient)}</strong>

                    <small>${escapeHTML(appointment.specialist)}</small>

                    <em class="ac-tag ${appointmentTypeClass(appointment.type)}">
                        ${escapeHTML(
                            TYPE_LABELS[appointment.type] || appointment.type
                        )}
                    </em>
                </span>

                <span class="ac-edit">Edit ↗</span>
            </button>
        `).join("");
    }

    /* =========================================================
       12. MAIN RENDER FUNCTION
       ========================================================= */

    function render() {
        const date = state.selectedDate;

        if (state.view === "month") {
            $("periodTitle").textContent = formatDate(date, {
                month: "long",
                year: "numeric"
            });

            $("calendarGrid").innerHTML = renderMonth();
        }

        if (state.view === "week") {
            const start = startOfWeek(date);
            const end = addDays(start, 6);

            $("periodTitle").textContent =
                `${formatDate(start, {
                    day: "numeric",
                    month: "short"
                })} – ${formatDate(end, {
                    day: "numeric",
                    month: "short",
                    year: "numeric"
                })}`;

            $("calendarGrid").innerHTML = renderWeek();
        }

        if (state.view === "day") {
            $("periodTitle").textContent = formatDate(date, {
                weekday: "long",
                day: "numeric",
                month: "long",
                year: "numeric"
            });

            $("calendarGrid").innerHTML = renderDay();
        }

        renderAgenda();
    }

    /* =========================================================
       13. OPEN BOOKINGS PAGE
       ========================================================= */

       function openNewBooking() {
        const url = new URL(
            "admin-bookings.html",
            window.location.href
        );
    
        url.searchParams.set("new", "1");
        url.searchParams.set("date", toISO(state.selectedDate));
    
        window.location.href = url.toString();
    }

    function openExistingBooking(id) {
        /*
         * admin-bookings.js already supports the ?edit= parameter.
         */
        const url = new URL("admin-bookings.html", window.location.href);

        url.searchParams.set("edit", id);

        window.location.href = url.toString();
    }

    /* =========================================================
       14. NAVIGATION
       ========================================================= */

    function movePeriod(direction) {
        if (state.view === "month") {
            state.selectedDate = new Date(
                state.selectedDate.getFullYear(),
                state.selectedDate.getMonth() + direction,
                1
            );
        } else {
            state.selectedDate = addDays(
                state.selectedDate,
                state.view === "week" ? direction * 7 : direction
            );
        }

        render();
    }

    /* =========================================================
       15. EVENT LISTENERS
       ========================================================= */

    function attachEvents() {
        $("prev").addEventListener("click", () => {
            movePeriod(-1);
        });

        $("next").addEventListener("click", () => {
            movePeriod(1);
        });

        $("todayBtn").addEventListener("click", () => {
            state.selectedDate = parseDate(today());
            render();
        });

        $("viewSelect").addEventListener("change", (event) => {
            state.view = event.target.value;
            render();
        });

        $("doctorFilter").addEventListener("change", (event) => {
            state.specialistFilter = event.target.value;
            render();
        });

        $("newBtn").addEventListener("click", openNewBooking);

        $("addForDay").addEventListener("click", openNewBooking);

        $("calendarGrid").addEventListener("click", (event) => {
            const appointment = event.target.closest("[data-id]");

            if (appointment) {
                openExistingBooking(appointment.dataset.id);
                return;
            }

            const day = event.target.closest("[data-date]");

            if (day) {
                state.selectedDate = parseDate(day.dataset.date);
                render();
            }
        });

        $("agendaItems").addEventListener("click", (event) => {
            const appointment = event.target.closest("[data-id]");

            if (appointment) {
                openExistingBooking(appointment.dataset.id);
            }
        });

        // Mobile navigation.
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

                burger.setAttribute(
                    "aria-expanded",
                    String(open)
                );
            });
        }
    }

    /* =========================================================
       16. INITIALISE
       ========================================================= */

    async function init() {
        attachEvents();

        $("calendarGrid").innerHTML = `
            <p class="ac-empty">Loading calendar...</p>
        `;

        try {
            state.loading = true;

            await Promise.all([
                loadAppointments(),
                loadSpecialists()
            ]);

            populateSpecialistFilter();
            render();

        } catch (error) {
            console.error("Calendar loading failed:", error);

            $("calendarGrid").innerHTML = `
                <p class="ac-empty" role="alert">
                    Unable to load the calendar: ${escapeHTML(error.message)}
                </p>
            `;

            $("agendaTitle").textContent = "Calendar unavailable";
            $("agendaCount").textContent = "";
            $("agendaItems").innerHTML = "";
        } finally {
            state.loading = false;
        }
    }

    init();

})();