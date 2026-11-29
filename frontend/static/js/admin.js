
document.addEventListener("DOMContentLoaded", () => {

    // =====================================
    // DOM ELEMENTS
    // =====================================

    const tableBody = document.getElementById("complaintsTableBody");
    const dashboardMessage = document.getElementById("dashboardMessage");

    const searchInput = document.getElementById("searchInput");
    const categoryFilter = document.getElementById("categoryFilter");
    const statusFilter = document.getElementById("statusFilter");

    const clearFiltersButton = document.getElementById("clearFiltersButton");
    const complaintCount = document.getElementById("complaintCount");
    const refreshButton = document.getElementById("refreshButton");

    // Complaint Details Modal

    const complaintModal = document.getElementById("complaintModal");
    const closeModal = document.getElementById("closeModal");

    const modalComplaintId = document.getElementById("modalComplaintId");
    const modalCategory = document.getElementById("modalCategory");
    const modalDescription = document.getElementById("modalDescription");
    const modalStatus = document.getElementById("modalStatus");

    const modalImage = document.getElementById("modalImage");
    const modalNoImage = document.getElementById("modalNoImage");

    const modalCoordinates = document.getElementById("modalCoordinates");
    const modalMapLink = document.getElementById("modalMapLink");

    // Notification History

    const notificationsTableBody = document.getElementById(
        "notificationsTableBody"
    );

    const notificationMessage = document.getElementById(
        "notificationMessage"
    );

    const refreshNotificationsButton = document.getElementById(
        "refreshNotificationsButton"
    );

    let complaints = [];

    // =====================================
    // CSRF TOKEN
    // =====================================

    function getCSRFToken() {
        return document.querySelector(
            'meta[name="csrf-token"]'
        )?.getAttribute("content") || "";
    }

    // =====================================
    // COMMON API REQUEST HANDLER
    // =====================================

    async function apiRequest(url, options = {}) {

        let response;

        try {

            const headers = new Headers(options.headers || {});

            // Attach CSRF token to requests that modify data.
            const method = (options.method || "GET").toUpperCase();

            if (!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method)) {

                const csrfToken = getCSRFToken();

                if (!csrfToken) {
                    throw new Error(
                        "Security token is missing. Refresh the dashboard and try again."
                    );
                }

                headers.set("X-CSRFToken", csrfToken);
            }

            response = await fetch(url, {
                ...options,
                headers,
                credentials: "same-origin",
                cache: "no-store"
            });

        } catch (error) {

            console.error("API request error:", url, error);
            throw error;

        }

        if (response.status === 401) {

            window.location.href = "/admin/login";

            throw new Error("Admin authentication required.");

        }

        const responseText = await response.text();

        let result;

        try {

            result = JSON.parse(responseText);

        } catch (error) {

            console.error("Invalid API response:", responseText);

            throw new Error(
                "The server returned an invalid response."
            );

        }

        if (!response.ok) {

            throw new Error(
                result.message ||
                result.error ||
                `Server error: ${response.status}`
            );

        }

        return result;
    }

    // =====================================
    // LOAD DASHBOARD STATISTICS
    // =====================================

    async function loadStatistics() {

        try {

            const result = await apiRequest(
                "/api/admin/statistics"
            );

            if (!result.success || !result.statistics) {
                throw new Error("Unable to load statistics.");
            }

            const stats = result.statistics;

            document.getElementById("totalCount").textContent =
                stats.total ?? 0;

            document.getElementById("submittedCount").textContent =
                stats.submitted ?? 0;

            document.getElementById("progressCount").textContent =
                stats.in_progress ?? 0;

            document.getElementById("resolvedCount").textContent =
                stats.resolved ?? 0;

        } catch (error) {

            if (dashboardMessage) {
                dashboardMessage.textContent = error.message;
            }

            console.error("Statistics loading error:", error);
        }
    }

    // =====================================
    // LOAD ALL COMPLAINTS
    // =====================================

    async function loadComplaints() {

        if (!tableBody) return;

        tableBody.replaceChildren();

        const loadingRow = document.createElement("tr");
        const loadingCell = document.createElement("td");

        loadingCell.colSpan = 6;
        loadingCell.textContent = "Loading complaints...";

        loadingRow.appendChild(loadingCell);
        tableBody.appendChild(loadingRow);

        try {

            const result = await apiRequest(
                "/api/admin/complaints"
            );

            if (!result.success || !Array.isArray(result.complaints)) {
                throw new Error("Unable to retrieve complaints.");
            }

            complaints = result.complaints;

            renderComplaints();

            if (dashboardMessage) {
                dashboardMessage.textContent =
                    complaints.length + " complaint(s) loaded.";
            }

        } catch (error) {

            tableBody.replaceChildren();

            if (complaintCount) {
                complaintCount.textContent =
                    "Unable to calculate complaint count.";
            }

            if (dashboardMessage) {
                dashboardMessage.textContent = error.message;
            }

            console.error("Complaint loading error:", error);
        }
    }

    // =====================================
    // RENDER COMPLAINT TABLE
    // =====================================

    function renderComplaints() {

        if (!tableBody) return;

        tableBody.replaceChildren();

        const searchValue = searchInput
            ? searchInput.value.trim().toLowerCase()
            : "";

        const selectedCategory = categoryFilter
            ? categoryFilter.value
            : "";

        const selectedStatus = statusFilter
            ? statusFilter.value
            : "";

        const filteredComplaints = complaints.filter((complaint) => {

            const matchesSearch =
                (complaint.complaint_id || "")
                    .toLowerCase()
                    .includes(searchValue) ||

                (complaint.description || "")
                    .toLowerCase()
                    .includes(searchValue);

            const matchesCategory =
                !selectedCategory ||
                complaint.category === selectedCategory;

            const matchesStatus =
                !selectedStatus ||
                complaint.status === selectedStatus;

            return matchesSearch && matchesCategory && matchesStatus;
        });

        // UPDATE COMPLAINT COUNT

        if (complaintCount) {
            complaintCount.textContent =
                `Showing ${filteredComplaints.length} of ${complaints.length} complaints`;
        }

        // NO MATCHING COMPLAINTS

        if (filteredComplaints.length === 0) {

            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 6;
            cell.textContent = "No complaints found.";

            row.appendChild(cell);
            tableBody.appendChild(row);

            return;
        }

        // DISPLAY COMPLAINTS

        filteredComplaints.forEach((complaint) => {

            const row = document.createElement("tr");

            // Complaint ID

            const idCell = document.createElement("td");
            idCell.textContent = complaint.complaint_id || "N/A";

            // Category

            const categoryCell = document.createElement("td");
            categoryCell.textContent = complaint.category || "N/A";

            // Description and View Details

            const descriptionCell = document.createElement("td");

            const descriptionText = document.createElement("p");
            descriptionText.textContent =
                complaint.description || "No description";

            const detailsButton = document.createElement("button");

            detailsButton.type = "button";
            detailsButton.textContent = "View Details";
            detailsButton.className = "details-button";

            detailsButton.addEventListener("click", () => {
                openComplaintDetails(complaint);
            });

            descriptionCell.appendChild(descriptionText);
            descriptionCell.appendChild(detailsButton);

            // Image

            const imageCell = document.createElement("td");

            if (complaint.image) {

                const image = document.createElement("img");

                image.src = complaint.image;
                image.alt = "Complaint photograph";
                image.loading = "lazy";

                imageCell.appendChild(image);

            } else {

                imageCell.textContent = "No image";
            }

            // Location

            const locationCell = document.createElement("td");

            if (
                complaint.latitude !== null &&
                complaint.latitude !== undefined &&
                complaint.longitude !== null &&
                complaint.longitude !== undefined
            ) {

                const mapLink = document.createElement("a");

                mapLink.href =
                    "https://www.google.com/maps?q=" +
                    encodeURIComponent(
                        complaint.latitude + "," + complaint.longitude
                    );

                mapLink.target = "_blank";
                mapLink.rel = "noopener noreferrer";
                mapLink.textContent = "View Location";
                mapLink.className = "location-link";

                locationCell.appendChild(mapLink);

            } else {

                locationCell.textContent = "Not available";
            }

            // Status Dropdown

            const statusCell = document.createElement("td");
            const statusSelect = document.createElement("select");

            statusSelect.className = "status-select";

            const statuses = [
                "Submitted",
                "In Progress",
                "Resolved"
            ];

            statuses.forEach((status) => {

                const option = document.createElement("option");

                option.value = status;
                option.textContent = status;

                if (complaint.status === status) {
                    option.selected = true;
                }

                statusSelect.appendChild(option);
            });

            statusSelect.addEventListener("change", async () => {

                await updateComplaintStatus(
                    complaint.complaint_id,
                    statusSelect.value,
                    statusSelect
                );
            });

            statusCell.appendChild(statusSelect);

            // APPEND CELLS

            row.appendChild(idCell);
            row.appendChild(categoryCell);
            row.appendChild(descriptionCell);
            row.appendChild(imageCell);
            row.appendChild(locationCell);
            row.appendChild(statusCell);

            tableBody.appendChild(row);
        });
    }

    // =====================================
    // COMPLAINT DETAILS MODAL
    // =====================================

    function openComplaintDetails(complaint) {

        if (!complaintModal) return;

        modalComplaintId.textContent = complaint.complaint_id || "N/A";
        modalCategory.textContent = complaint.category || "N/A";
        modalDescription.textContent = complaint.description || "N/A";
        modalStatus.textContent = complaint.status || "N/A";

        // Image Preview

        if (complaint.image) {

            modalImage.src = complaint.image;
            modalImage.hidden = false;
            modalNoImage.hidden = true;

        } else {

            modalImage.removeAttribute("src");
            modalImage.hidden = true;
            modalNoImage.hidden = false;
        }

        // Location

        if (
            complaint.latitude !== null &&
            complaint.latitude !== undefined &&
            complaint.longitude !== null &&
            complaint.longitude !== undefined
        ) {

            modalCoordinates.textContent =
                complaint.latitude + ", " + complaint.longitude;

            modalMapLink.href =
                "https://www.google.com/maps?q=" +
                encodeURIComponent(
                    complaint.latitude + "," + complaint.longitude
                );

            modalMapLink.hidden = false;

        } else {

            modalCoordinates.textContent =
                "Location not available";

            modalMapLink.hidden = true;
        }

        complaintModal.hidden = false;
        document.body.style.overflow = "hidden";
    }

    // =====================================
    // CLOSE COMPLAINT MODAL
    // =====================================

    function closeComplaintModal() {

        if (!complaintModal) return;

        complaintModal.hidden = true;
        document.body.style.overflow = "";
    }

    if (closeModal) {
        closeModal.addEventListener("click", closeComplaintModal);
    }

    if (complaintModal) {

        complaintModal.addEventListener("click", (event) => {

            if (event.target === complaintModal) {
                closeComplaintModal();
            }
        });
    }

    document.addEventListener("keydown", (event) => {

        if (
            event.key === "Escape" &&
            complaintModal &&
            !complaintModal.hidden
        ) {
            closeComplaintModal();
        }
    });

    // =====================================
    // UPDATE COMPLAINT STATUS
    // =====================================

    async function updateComplaintStatus(
        complaintId,
        newStatus,
        statusSelect
    ) {

        const previousStatus = complaints.find(
            item => item.complaint_id === complaintId
        )?.status;

        statusSelect.disabled = true;

        if (dashboardMessage) {
            dashboardMessage.textContent =
                "Updating complaint status...";
        }

        try {

            const result = await apiRequest(
                `/api/admin/complaints/${encodeURIComponent(complaintId)}/status`,
                {
                    method: "PUT",

                    headers: {
                        "Content-Type": "application/json"
                    },

                    body: JSON.stringify({
                        status: newStatus
                    })
                }
            );

            if (!result.success) {
                throw new Error(
                    result.message || "Unable to update status."
                );
            }

            // UPDATE LOCAL COMPLAINT DATA

            const complaint = complaints.find(
                item => item.complaint_id === complaintId
            );

            if (complaint) {
                complaint.status = newStatus;
            }

            if (dashboardMessage) {
                dashboardMessage.textContent =
                    "Complaint status updated successfully!";
            }

            // REFRESH STATISTICS AND NOTIFICATIONS

            await Promise.all([
                loadStatistics(),
                loadNotifications()
            ]);

            renderComplaints();

        } catch (error) {

            statusSelect.value = previousStatus;

            if (dashboardMessage) {
                dashboardMessage.textContent = error.message;
            }

            console.error("Status update error:", error);

        } finally {

            statusSelect.disabled = false;
        }
    }

    // =====================================
    // LOAD NOTIFICATION HISTORY
    // =====================================

    async function loadNotifications() {

        if (!notificationsTableBody) {

            console.error(
                "Notification table body not found. Check notificationsTableBody ID."
            );

            return;
        }

        notificationsTableBody.replaceChildren();

        const loadingRow = document.createElement("tr");
        const loadingCell = document.createElement("td");

        loadingCell.colSpan = 6;
        loadingCell.textContent = "Loading notifications...";

        loadingRow.appendChild(loadingCell);
        notificationsTableBody.appendChild(loadingRow);

        if (notificationMessage) {
            notificationMessage.textContent =
                "Fetching notification history...";
        }

        try {

            const result = await apiRequest(
                "/api/admin/notifications"
            );

            if (
                !result.success ||
                !Array.isArray(result.notifications)
            ) {
                throw new Error(
                    result.message ||
                    "Invalid notification history response."
                );
            }

            const notifications = result.notifications;

            notificationsTableBody.replaceChildren();

            // NO NOTIFICATIONS

            if (notifications.length === 0) {

                const row = document.createElement("tr");
                const cell = document.createElement("td");

                cell.colSpan = 6;
                cell.textContent = "No notifications available.";

                row.appendChild(cell);
                notificationsTableBody.appendChild(row);

                if (notificationMessage) {
                    notificationMessage.textContent =
                        "0 notifications found.";
                }

                return;
            }

            // DISPLAY NOTIFICATIONS

            notifications.forEach((notification) => {

                const row = document.createElement("tr");

                const values = [
                    notification.complaint_id,
                    notification.mobile_number,
                    notification.message,
                    notification.notification_type,
                    notification.delivery_status,
                    notification.created_at
                ];

                values.forEach((value) => {

                    const cell = document.createElement("td");

                    cell.textContent =
                        value !== null && value !== undefined
                            ? value
                            : "N/A";

                    row.appendChild(cell);
                });

                notificationsTableBody.appendChild(row);
            });

            const totalNotifications =
                result.total_notifications ?? notifications.length;

            if (notificationMessage) {
                notificationMessage.textContent =
                    `${totalNotifications} notification(s) found.`;
            }

            console.log(
                "Notification history loaded successfully:",
                notifications
            );

        } catch (error) {

            notificationsTableBody.replaceChildren();

            const row = document.createElement("tr");
            const cell = document.createElement("td");

            cell.colSpan = 6;
            cell.textContent =
                "Unable to load notification history.";

            row.appendChild(cell);
            notificationsTableBody.appendChild(row);

            if (notificationMessage) {
                notificationMessage.textContent = error.message;
            }

            console.error(
                "Notification loading error:",
                error
            );
        }
    }

    // =====================================
    // SEARCH AND FILTER EVENTS
    // =====================================

    if (searchInput) {
        searchInput.addEventListener("input", renderComplaints);
    }

    if (categoryFilter) {
        categoryFilter.addEventListener("change", renderComplaints);
    }

    if (statusFilter) {
        statusFilter.addEventListener("change", renderComplaints);
    }

    // =====================================
    // CLEAR ALL FILTERS
    // =====================================

    if (clearFiltersButton) {

        clearFiltersButton.addEventListener("click", () => {

            if (searchInput) searchInput.value = "";
            if (categoryFilter) categoryFilter.value = "";
            if (statusFilter) statusFilter.value = "";

            renderComplaints();

            if (dashboardMessage) {
                dashboardMessage.textContent = "All filters cleared.";
            }
        });
    }

    // =====================================
    // REFRESH DASHBOARD
    // =====================================

    if (refreshButton) {

        refreshButton.addEventListener("click", async () => {

            if (dashboardMessage) {
                dashboardMessage.textContent =
                    "Refreshing dashboard...";
            }

            await Promise.all([
                loadStatistics(),
                loadComplaints()
            ]);
        });
    }

    // =====================================
    // REFRESH NOTIFICATION HISTORY
    // =====================================

    if (refreshNotificationsButton) {

        refreshNotificationsButton.addEventListener(
            "click",
            async () => {

                refreshNotificationsButton.disabled = true;

                if (notificationMessage) {
                    notificationMessage.textContent =
                        "Refreshing notifications...";
                }

                try {
                    await loadNotifications();
                } finally {
                    refreshNotificationsButton.disabled = false;
                }
            }
        );
    }

    // =====================================
    // INITIALIZE DASHBOARD
    // =====================================

    async function initializeDashboard() {

        console.log("Initializing VAANI Admin Dashboard...");

        await Promise.all([
            loadStatistics(),
            loadComplaints(),
            loadNotifications()
        ]);

        console.log("VAANI Admin Dashboard initialized.");
    }

    initializeDashboard();

});
