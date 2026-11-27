"use strict";

const $ = (id) => document.getElementById(id);

let apiList = [];
let responseChart = null;
let uptimeChart = null;
let notificationTimer = null;
let refreshing = false;
let historyRequest = 0;


// ================================
// API REQUEST HELPER
// ================================

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        cache: "no-store",
        ...options
    });

    let data;

    try {
        data = await response.json();
    } catch {
        throw new Error("Invalid response from server.");
    }

    if (!response.ok) {
        throw new Error(data.error || "Request failed.");
    }

    return data;
}


// ================================
// NOTIFICATIONS
// ================================

function notify(message, isError = false) {
    const element = $("notification");

    element.textContent = message;
    element.className = isError ? "error" : "";
    element.hidden = false;

    clearTimeout(notificationTimer);

    notificationTimer = setTimeout(() => {
        element.hidden = true;
    }, 4000);
}


// ================================
// FORMAT HELPERS
// ================================

function formatDate(value) {
    if (!value) return "Not checked";

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? "Unknown"
        : date.toLocaleString();
}

function formatLatency(value) {
    if (value === null || value === undefined) {
        return "—";
    }

    return `${Number(value).toFixed(2)} ms`;
}

function formatInterval(seconds) {
    if (seconds >= 3600 && seconds % 3600 === 0) {
        return `${seconds / 3600} hr`;
    }

    if (seconds >= 60 && seconds % 60 === 0) {
        return `${seconds / 60} min`;
    }

    return `${seconds} sec`;
}

function createCell(row, value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "—";
    row.appendChild(cell);
    return cell;
}

function createStatus(status) {
    const badge = document.createElement("span");

    const safeStatus = ["UP", "DOWN", "PENDING"]
        .includes(status) ? status : "PENDING";

    badge.className = `status ${safeStatus.toLowerCase()}`;
    badge.textContent = safeStatus;

    return badge;
}

function createButton(label, className, handler) {
    const button = document.createElement("button");

    button.type = "button";
    button.textContent = label;
    button.className = `btn small ${className}`;

    button.addEventListener("click", handler);

    return button;
}


// ================================
// DASHBOARD STATISTICS
// ================================

function updateStats(data) {
    $("totalApis").textContent = data.total_apis;

    $("uptime").textContent =
        data.uptime === null
            ? "—"
            : `${Number(data.uptime).toFixed(2)}%`;

    $("avgResponse").textContent =
        data.total_checks
            ? formatLatency(data.average_response)
            : "—";

    $("totalChecks").textContent = data.total_checks;

    $("successfulChecks").textContent =
        data.successful_checks;

    $("failedChecks").textContent =
        data.failed_checks;

    updateUptimeChart(data);
}


// ================================
// API TABLE
// ================================

function renderApiTable() {
    const tbody = $("apiTableBody");

    const search = $("searchInput")
        .value.trim().toLowerCase();

    const filter = $("statusFilter").value;

    const filtered = apiList.filter(api => {
        const matchesSearch =
            api.name.toLowerCase().includes(search) ||
            api.url.toLowerCase().includes(search);

        const matchesStatus =
            filter === "ALL" || api.status === filter;

        return matchesSearch && matchesStatus;
    });

    tbody.replaceChildren();

    $("emptyState").hidden = filtered.length > 0;

    $("emptyState").textContent =
        apiList.length === 0
            ? "No APIs registered. Add your first endpoint above."
            : "No matching APIs found.";

    filtered.forEach(api => {
        const row = document.createElement("tr");

        const nameCell = document.createElement("td");

        const name = document.createElement("div");
        name.className = "api-name";
        name.textContent = api.name;

        const url = document.createElement("span");
        url.className = "api-url";
        url.textContent = api.url;

        nameCell.append(name, url);
        row.appendChild(nameCell);

        const statusCell = document.createElement("td");
        statusCell.appendChild(createStatus(api.status));
        row.appendChild(statusCell);

        createCell(row, api.status_code);
        createCell(row, formatLatency(api.response_time));
        createCell(row, formatInterval(api.check_interval));
        createCell(row, formatDate(api.checked_at));

        const actionCell = document.createElement("td");
        const actions = document.createElement("div");

        actions.className = "actions";

        const checkButton = createButton(
            "Check",
            "primary",
            event => checkApi(api.id, event.currentTarget)
        );

        const historyButton = createButton(
            "History",
            "secondary",
            () => selectHistory(api.id)
        );

        const deleteButton = createButton(
            "Delete",
            "danger",
            event => deleteApi(api, event.currentTarget)
        );

        actions.append(
            checkButton,
            historyButton,
            deleteButton
        );

        actionCell.appendChild(actions);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });
}


// ================================
// HISTORY SELECTOR
// ================================

function updateHistoryOptions() {
    const select = $("historySelect");
    const previous = select.value;

    select.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Select an API";

    select.appendChild(placeholder);

    apiList.forEach(api => {
        const option = document.createElement("option");

        option.value = String(api.id);
        option.textContent = api.name;

        select.appendChild(option);
    });

    if (apiList.some(api => String(api.id) === previous)) {
        select.value = previous;
    } else if (apiList.length > 0) {
        select.value = String(apiList[0].id);
    }
}


// ================================
// REFRESH DASHBOARD
// ================================

async function refreshDashboard(showError = false) {
    if (refreshing) return;

    refreshing = true;

    try {
        const [apis, stats] = await Promise.all([
            apiRequest("/api/list"),
            apiRequest("/api/stats")
        ]);

        apiList = apis;

        renderApiTable();
        updateStats(stats);
        updateHistoryOptions();

        $("connectionDot").className = "dot online";
        $("connectionText").textContent = "System Online";

        $("lastRefresh").textContent =
            `Last updated: ${new Date().toLocaleTimeString()}`;

        await loadHistory($("historySelect").value);

    } catch (error) {
        $("connectionDot").className = "dot offline";
        $("connectionText").textContent = "Connection Error";

        if (showError) {
            notify(error.message, true);
        }

        console.error(error);

    } finally {
        refreshing = false;
    }
}


// ================================
// REGISTER API
// ================================

async function addApi(event) {
    event.preventDefault();

    const button = $("addButton");

    const data = {
        name: $("apiName").value.trim(),
        url: $("apiUrl").value.trim(),
        check_interval: Number($("checkInterval").value)
    };

    button.disabled = true;
    button.textContent = "Adding...";

    try {
        const result = await apiRequest("/api/add", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(data)
        });

        notify(result.message);

        $("addApiForm").reset();

        await refreshDashboard(true);

    } catch (error) {
        notify(error.message, true);

    } finally {
        button.disabled = false;
        button.textContent = "+ Add API";
    }
}


// ================================
// MANUAL API CHECK
// ================================

async function checkApi(id, button) {
    button.disabled = true;
    button.textContent = "Checking...";

    try {
        const result = await apiRequest(
            `/api/check/${id}`,
            { method: "POST" }
        );

        notify(
            `Check complete: ${result.status} | ` +
            formatLatency(result.response_time),
            result.status === "DOWN"
        );

        await refreshDashboard(true);

    } catch (error) {
        notify(error.message, true);

    } finally {
        button.disabled = false;
        button.textContent = "Check";
    }
}


// ================================
// DELETE API
// ================================

async function deleteApi(api, button) {
    const confirmed = window.confirm(
        `Delete "${api.name}" and all its monitoring history?`
    );

    if (!confirmed) return;

    button.disabled = true;

    try {
        const result = await apiRequest(
            `/api/delete/${api.id}`,
            { method: "DELETE" }
        );

        notify(result.message);

        await refreshDashboard(true);

    } catch (error) {
        notify(error.message, true);

    } finally {
        button.disabled = false;
    }
}


// ================================
// MONITORING HISTORY
// ================================

async function selectHistory(id) {
    $("historySelect").value = String(id);

    await loadHistory(id);

    $("historyPanel").scrollIntoView({
        behavior: "smooth"
    });
}

async function loadHistory(id) {
    const requestId = ++historyRequest;
    const tbody = $("historyTableBody");

    if (!id) {
        tbody.replaceChildren();

        $("historyTitle").textContent =
            "Select an API to view logs.";

        $("historyEmpty").textContent =
            "No monitoring history selected.";

        $("historyEmpty").hidden = false;

        updateResponseChart([]);

        return;
    }

    try {
        const logs = await apiRequest(`/api/history/${id}`);

        if (requestId !== historyRequest) return;

        const api = apiList.find(
            item => String(item.id) === String(id)
        );

        $("historyTitle").textContent =
            api ? `Monitoring logs for ${api.name}` : "API logs";

        tbody.replaceChildren();

        $("historyEmpty").hidden = logs.length > 0;

        $("historyEmpty").textContent =
            "No checks recorded yet.";

        logs.forEach(log => {
            const row = document.createElement("tr");

            createCell(row, formatDate(log.checked_at));

            const statusCell = document.createElement("td");
            statusCell.appendChild(createStatus(log.status));
            row.appendChild(statusCell);

            createCell(row, log.status_code);
            createCell(row, formatLatency(log.response_time));
            createCell(row, log.error_message || "—");

            tbody.appendChild(row);
        });

        updateResponseChart(logs);

    } catch (error) {
        if (requestId === historyRequest) {
            tbody.replaceChildren();

            $("historyEmpty").hidden = false;
            $("historyEmpty").textContent =
                "Unable to load monitoring history.";

            updateResponseChart([]);
            console.error(error);
        }
    }
}


// ================================
// RESPONSE TIME CHART
// ================================

function updateResponseChart(logs) {
    if (typeof Chart === "undefined") return;

    const ordered = [...logs].reverse();

    const labels = ordered.map(log =>
        formatDate(log.checked_at)
    );

    const values = ordered.map(log =>
        log.response_time === null
            ? null
            : Number(log.response_time)
    );

    if (responseChart) {
        responseChart.data.labels = labels;
        responseChart.data.datasets[0].data = values;
        responseChart.update("none");
        return;
    }

    responseChart = new Chart($("responseChart"), {
        type: "line",

        data: {
            labels: labels,

            datasets: [{
                label: "Response Time (ms)",
                data: values,
                borderColor: "#60a5fa",
                backgroundColor: "rgba(96,165,250,0.12)",
                fill: true,
                tension: 0.3,
                borderWidth: 2,
                pointRadius: 3
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,

            plugins: {
                legend: {
                    labels: {
                        color: "#94a3b8"
                    }
                }
            },

            scales: {
                x: {
                    ticks: {
                        color: "#94a3b8",
                        maxTicksLimit: 5
                    },

                    grid: {
                        color: "#243149"
                    }
                },

                y: {
                    beginAtZero: true,

                    ticks: {
                        color: "#94a3b8"
                    },

                    grid: {
                        color: "#243149"
                    }
                }
            }
        }
    });
}


// ================================
// UPTIME CHART
// ================================

function updateUptimeChart(stats) {
    if (typeof Chart === "undefined") return;

    const hasChecks = stats.total_checks > 0;

    const labels = hasChecks
        ? ["Successful", "Failed"]
        : ["No checks yet"];

    const values = hasChecks
        ? [stats.successful_checks, stats.failed_checks]
        : [1];

    const colors = hasChecks
        ? ["#34d399", "#f87171"]
        : ["#334155"];

    if (uptimeChart) {
        uptimeChart.data.labels = labels;
        uptimeChart.data.datasets[0].data = values;
        uptimeChart.data.datasets[0].backgroundColor = colors;
        uptimeChart.update("none");
        return;
    }

    uptimeChart = new Chart($("uptimeChart"), {
        type: "doughnut",

        data: {
            labels: labels,

            datasets: [{
                data: values,
                backgroundColor: colors,
                borderWidth: 0,
                hoverOffset: 5
            }]
        },

        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: "75%",

            plugins: {
                legend: {
                    position: "bottom",

                    labels: {
                        color: "#94a3b8",
                        padding: 20
                    }
                },

                tooltip: {
                    filter: item =>
                        item.label !== "No checks yet"
                }
            }
        }
    });
}


// ================================
// INITIALIZE APPLICATION
// ================================

document.addEventListener("DOMContentLoaded", () => {

    $("addApiForm").addEventListener(
        "submit", addApi
    );

    $("searchInput").addEventListener(
        "input", renderApiTable
    );

    $("statusFilter").addEventListener(
        "change", renderApiTable
    );

    $("refreshButton").addEventListener(
        "click", () => refreshDashboard(true)
    );

    $("historySelect").addEventListener(
        "change", event => loadHistory(event.target.value)
    );

    if (typeof Chart === "undefined") {
        notify(
            "Chart library unavailable. Check internet connection.",
            true
        );
    }

    refreshDashboard(true);

    // Refresh dashboard every 10 seconds
    setInterval(() => {
        refreshDashboard();
    }, 10000);
});