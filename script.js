const STORAGE_KEY = "proary_workspace_v1";

const DB_NAME = "ProaryDatabase";
const DB_VERSION = 1;
const DB_STORE = "workspace";
const DB_RECORD_KEY = "main";

const PROARY_HISTORY_KEY = "__proaryNavigation";

let appData = {
    lists: []
};

let activeListId = null;
let modalMode = "create";
let editingListId = null;
let editingColumnId = null;
let pendingConfirmation = null;

let saveTimer;
let databasePromise = null;

const $ = (id) => document.getElementById(id);

const listsContainer = $("listsContainer");
const workspace = $("workspace");
const emptyState = $("emptyState");

// ==========================================
// BASIC HELPERS
// ==========================================

function createId() {
    return Date.now().toString(36) +
        Math.random().toString(36).slice(2, 9);
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

function getActiveList() {
    return appData.lists.find(list => list.id === activeListId);
}

function updateSaveStatus(message, isSaving = false) {
    const saveText = $("saveText");
    const saveStatus = $("saveStatus");
    const statusDot = saveStatus?.querySelector(".status-dot");

    if (saveText) {
        saveText.textContent = message;
    }

    if (statusDot) {
        statusDot.classList.toggle("saving", isSaving);
    }
}

function isValidAppData(data) {
    return Boolean(
        data &&
        typeof data === "object" &&
        Array.isArray(data.lists)
    );
}

// ==========================================
// INDEXEDDB - OPEN DATABASE
// ==========================================

function openDatabase() {
    if (databasePromise) {
        return databasePromise;
    }

    databasePromise = new Promise((resolve, reject) => {
        if (!("indexedDB" in window)) {
            reject(new Error("IndexedDB is not supported."));
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = event => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(DB_STORE)) {
                db.createObjectStore(DB_STORE, {
                    keyPath: "key"
                });
            }
        };

        request.onsuccess = event => {
            const db = event.target.result;

            db.onversionchange = () => {
                db.close();
                databasePromise = null;
            };

            resolve(db);
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error("Unable to open IndexedDB.")
            );
        };

        request.onblocked = () => {
            console.warn(
                "IndexedDB upgrade is blocked by another open tab."
            );
        };
    });

    return databasePromise;
}

// ==========================================
// INDEXEDDB - READ DATA
// ==========================================

async function readFromIndexedDB() {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            DB_STORE,
            "readonly"
        );

        const store = transaction.objectStore(DB_STORE);

        const request = store.get(DB_RECORD_KEY);

        request.onsuccess = () => {
            resolve(request.result || null);
        };

        request.onerror = () => {
            reject(
                request.error ||
                new Error("Unable to read IndexedDB data.")
            );
        };

        transaction.onabort = () => {
            reject(
                transaction.error ||
                new Error("IndexedDB read transaction failed.")
            );
        };
    });
}

// ==========================================
// INDEXEDDB - SAVE DATA
// ==========================================

async function writeToIndexedDB(data) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            DB_STORE,
            "readwrite"
        );

        const store = transaction.objectStore(DB_STORE);

        store.put({
            key: DB_RECORD_KEY,
            value: data,
            updatedAt: new Date().toISOString()
        });

        transaction.oncomplete = () => {
            resolve(true);
        };

        transaction.onerror = () => {
            reject(
                transaction.error ||
                new Error("Unable to save IndexedDB data.")
            );
        };

        transaction.onabort = () => {
            reject(
                transaction.error ||
                new Error("IndexedDB save transaction was aborted.")
            );
        };
    });
}

// ==========================================
// LOAD LEGACY LOCALSTORAGE DATA
// ==========================================

function readLegacyData() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);

        if (!saved) {
            return null;
        }

        const parsed = JSON.parse(saved);

        if (isValidAppData(parsed)) {
            return parsed;
        }

        console.warn("Legacy localStorage data is invalid.");

        return null;

    } catch (error) {
        console.error(
            "Unable to read legacy localStorage data:",
            error
        );

        return null;
    }
}

// ==========================================
// DATA MIGRATION
// ==========================================

async function migrateLegacyData() {
    const legacyData = readLegacyData();

    if (!legacyData) {
        return false;
    }

    try {
        await writeToIndexedDB(legacyData);

        console.log(
            "Proary data successfully migrated to IndexedDB."
        );

        // Original localStorage data is intentionally retained
        // as a backup. It is not deleted after migration.

        return true;

    } catch (error) {
        console.error(
            "IndexedDB migration failed:",
            error
        );

        return false;
    }
}

// ==========================================
// LOAD APPLICATION DATA
// ==========================================

async function loadData() {
    updateSaveStatus("Loading data...", true);

    try {
        const record = await readFromIndexedDB();

        if (record && isValidAppData(record.value)) {
            appData = record.value;

            console.log("Data loaded from IndexedDB.");

        } else {
            const legacyData = readLegacyData();

            if (legacyData) {
                appData = legacyData;

                const migrated = await migrateLegacyData();

                if (!migrated) {
                    console.warn(
                        "Using legacy localStorage data as fallback."
                    );
                }

            } else {
                appData = {
                    lists: []
                };
            }
        }

        updateSaveStatus("All changes saved", false);

    } catch (error) {
        console.error(
            "IndexedDB loading failed:",
            error
        );

        const legacyData = readLegacyData();

        if (legacyData) {
            appData = legacyData;

            updateSaveStatus(
                "Using backup storage",
                false
            );

        } else {
            appData = {
                lists: []
            };

            updateSaveStatus(
                "Storage unavailable",
                false
            );

            alert(
                "Unable to access local storage. Please check your browser settings."
            );
        }
    }

    renderLists();
}

// ==========================================
// SAVE DATA
// ==========================================

async function persistAppData() {
    const snapshot = JSON.parse(JSON.stringify(appData));

    try {
        await writeToIndexedDB(snapshot);

        updateSaveStatus("All changes saved", false);

        return true;

    } catch (error) {
        console.error(
            "IndexedDB save failed:",
            error
        );

        try {
            localStorage.setItem(
                STORAGE_KEY,
                JSON.stringify(snapshot)
            );

            updateSaveStatus(
                "Saved using backup storage",
                false
            );

            return true;

        } catch (fallbackError) {
            console.error(
                "Backup storage save failed:",
                fallbackError
            );

            updateSaveStatus("Save failed", false);

            alert(
                "Unable to save your data. Please check available browser storage."
            );

            return false;
        }
    }
}

function saveData() {
    updateSaveStatus("Saving...", true);

    clearTimeout(saveTimer);

    saveTimer = setTimeout(() => {
        persistAppData();
    }, 300);
}

async function saveDataImmediately() {
    clearTimeout(saveTimer);

    updateSaveStatus("Saving...", true);

    return await persistAppData();
}

// ==========================================
// CREATE NEW LIST
// ==========================================

function createList(name) {
    const list = {
        id: createId(),
        name,
        columns: [
            { id: createId(), name: "Work Name" },
            { id: createId(), name: "Date" }
        ],
        rows: [],
        createdAt: new Date().toISOString()
    };

    appData.lists.unshift(list);

    saveData();
    renderLists();
    openList(list.id);
}

// ==========================================
// RENDER ALL LISTS
// ==========================================

function renderLists() {
    const query = $("searchInput").value.trim().toLowerCase();

    const filtered = appData.lists.filter(list =>
        list.name.toLowerCase().includes(query)
    );

    $("listCount").textContent =
        `${appData.lists.length} ${appData.lists.length === 1 ? "list" : "lists"}`;

    listsContainer.innerHTML = "";

    filtered.forEach(list => {
        const card = document.createElement("article");

        card.className = "list-card";

        card.innerHTML = `
            <div class="list-card-top">
                <div class="list-card-icon">☷</div>
                <span class="list-card-menu">›</span>
            </div>

            <h3>${escapeHTML(list.name)}</h3>

            <p>
                ${list.rows.length} entries ·
                ${list.columns.length} columns
            </p>
        `;

        card.addEventListener("click", () => {
            openList(list.id);
        });

        listsContainer.appendChild(card);
    });

    const hasLists = filtered.length > 0;

    emptyState.classList.toggle(
        "hidden",
        hasLists || (appData.lists.length > 0 && query !== "")
    );

    if (appData.lists.length > 0 && query !== "" && !hasLists) {
        emptyState.classList.remove("hidden");

        emptyState.querySelector("h3").textContent =
            "No matching lists";

        emptyState.querySelector("p").textContent =
            "Try another search.";

        emptyState.querySelector("button").classList.add("hidden");

    } else {
        emptyState.querySelector("h3").textContent =
            "No lists yet";

        emptyState.querySelector("p").textContent =
            "Create your first list to get started.";

        emptyState.querySelector("button").classList.remove("hidden");
    }
}

// ==========================================
// OPEN LIST
// ==========================================

function openList(id, fromHistory = false) {
    const list = appData.lists.find(item => item.id === id);

    if (!list) return;

    // Add a browser history entry when opening a list.
    if (!fromHistory) {
        history.pushState(
            {
                ...(history.state || {}),
                [PROARY_HISTORY_KEY]: {
                    view: "list",
                    listId: id
                }
            },
            "",
            location.href
        );
    }

    activeListId = id;

    $("activeListName").textContent = list.name;

    $("activeListInfo").textContent =
        "Manage your information";

    $("listsSection")?.classList.add("hidden");

    document.querySelector(".lists-section").classList.add("hidden");

    document.querySelector(".search-container").classList.add("hidden");

    document.querySelector(".welcome-section").classList.add("hidden");

    workspace.classList.remove("hidden");

    renderTable();
}

// ==========================================
// BACK TO LISTS
// ==========================================

function backToLists(fromHistory = false) {

    if (!fromHistory) {
        history.replaceState(
            {
                ...(history.state || {}),
                [PROARY_HISTORY_KEY]: {
                    view: "home"
                }
            },
            "",
            location.href
        );
    }

    activeListId = null;

    workspace.classList.add("hidden");

    document.querySelector(".lists-section").classList.remove("hidden");

    document.querySelector(".search-container").classList.remove("hidden");

    document.querySelector(".welcome-section").classList.remove("hidden");

    renderLists();
}

// ==========================================
// RENDER TABLE
// ==========================================

function renderTable() {
    const list = getActiveList();

    if (!list) return;

    $("activeListName").textContent = list.name;

    $("rowCount").textContent =
        `${list.rows.length} ${list.rows.length === 1 ? "entry" : "entries"}`;

    $("tableHead").innerHTML = "";
    $("tableBody").innerHTML = "";

    const header = document.createElement("tr");

    list.columns.forEach(column => {
        const th = document.createElement("th");

        th.innerHTML = `
            <div class="column-heading">
                <span class="column-name">
                    ${escapeHTML(column.name)}
                </span>

                <span class="column-actions">
                    <button
                        class="icon-btn"
                        title="Rename column"
                    >✎</button>

                    <button
                        class="icon-btn"
                        title="Delete column"
                    >×</button>
                </span>
            </div>
        `;

        const buttons = th.querySelectorAll("button");

        buttons[0].addEventListener("click", () => {
            renameColumn(column.id);
        });

        buttons[1].addEventListener("click", () => {
            deleteColumn(column.id);
        });

        header.appendChild(th);
    });

    const actionHeader = document.createElement("th");

    actionHeader.textContent = "Action";

    header.appendChild(actionHeader);

    $("tableHead").appendChild(header);

    list.rows.forEach(row => {
        const tr = document.createElement("tr");

        list.columns.forEach(column => {
            const td = document.createElement("td");

            const input = document.createElement("input");

            input.className = "cell-input";
            input.type = "text";

            input.value = row.values?.[column.id] ?? "";

            input.placeholder = "Enter information...";

            input.addEventListener("input", () => {
                if (!row.values) {
                    row.values = {};
                }

                row.values[column.id] = input.value;

                saveData();
            });

            td.appendChild(input);

            tr.appendChild(td);
        });

        const actionCell = document.createElement("td");

        const deleteButton = document.createElement("button");

        deleteButton.className = "row-delete";

        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", () => {
            confirmAction(
                "Delete this row?",
                "This row and its information will be deleted.",
                () => deleteRow(row.id)
            );
        });

        actionCell.appendChild(deleteButton);

        tr.appendChild(actionCell);

        $("tableBody").appendChild(tr);
    });

    const hasRows = list.rows.length > 0;

    $("tableEmpty").classList.toggle("hidden", hasRows);

    $("dataTable").classList.toggle("hidden", !hasRows);
}

// ==========================================
// ADD ROW
// ==========================================

function addRow() {
    const list = getActiveList();

    if (!list) return;

    const values = {};

    list.columns.forEach(column => {
        values[column.id] = "";
    });

    list.rows.push({
        id: createId(),
        values
    });

    saveData();

    renderTable();

    const inputs = $("tableBody").querySelectorAll("input");

    if (inputs.length) {
        inputs[inputs.length - list.columns.length].focus();
    }
}

// ==========================================
// DELETE ROW
// ==========================================

function deleteRow(id) {
    const list = getActiveList();

    if (!list) return;

    list.rows = list.rows.filter(row => row.id !== id);

    saveData();

    renderTable();
}

// ==========================================
// ADD COLUMN
// ==========================================

function addColumn(name) {
    const list = getActiveList();

    if (!list) return;

    const column = {
        id: createId(),
        name
    };

    list.columns.push(column);

    list.rows.forEach(row => {
        if (!row.values) {
            row.values = {};
        }

        row.values[column.id] = "";
    });

    saveData();

    renderTable();
}

// ==========================================
// RENAME COLUMN
// ==========================================

function renameColumn(id) {
    const list = getActiveList();

    const column = list.columns.find(item => item.id === id);

    if (!column) return;

    editingColumnId = id;

    $("columnModalTitle").textContent = "Rename Column";

    $("columnNameInput").value = column.name;

    $("columnModal").classList.remove("hidden");

    $("columnNameInput").focus();
}

// ==========================================
// DELETE COLUMN
// ==========================================

function deleteColumn(id) {
    const list = getActiveList();

    if (!list) return;

    if (list.columns.length <= 1) {
        alert("At least one column is required.");

        return;
    }

    confirmAction(
        "Delete this column?",
        "All information inside this column will also be deleted.",
        () => {
            list.columns = list.columns.filter(
                column => column.id !== id
            );

            list.rows.forEach(row => {
                if (row.values) {
                    delete row.values[id];
                }
            });

            saveData();

            renderTable();
        }
    );
}

// ==========================================
// LIST MODAL
// ==========================================

function openCreateModal() {
    modalMode = "create";

    editingListId = null;

    $("modalTitle").textContent = "Create New List";

    $("modalDescription").textContent =
        "Give your list a name.";

    $("modalSubmitBtn").textContent = "Create List";

    $("listNameInput").value = "";

    $("listModal").classList.remove("hidden");

    $("listNameInput").focus();
}

function openRenameModal() {
    const list = getActiveList();

    if (!list) return;

    modalMode = "rename";

    editingListId = list.id;

    $("modalTitle").textContent = "Rename List";

    $("modalDescription").textContent =
        "Enter your new list name.";

    $("modalSubmitBtn").textContent = "Save Changes";

    $("listNameInput").value = list.name;

    $("listModal").classList.remove("hidden");

    $("listNameInput").focus();
}

// ==========================================
// DELETE LIST
// ==========================================

function deleteActiveList() {
    const list = getActiveList();

    if (!list) return;

    confirmAction(
        "Delete this list?",
        `Are you sure you want to delete "${list.name}" and all its entries?`,
        () => {
            appData.lists = appData.lists.filter(
                item => item.id !== list.id
            );

            saveData();

            backToLists();
        }
    );
}

// ==========================================
// CONFIRMATION MODAL
// ==========================================

function confirmAction(title, message, callback) {
    $("confirmTitle").textContent = title;

    $("confirmMessage").textContent = message;

    pendingConfirmation = callback;

    $("confirmModal").classList.remove("hidden");
}

// ==========================================
// PDF EXPORT - COLUMN GROUPS
// ==========================================

// Each page contains up to 4 new columns.
// First column does not repeat on later pages.

function createPdfColumnGroups(columns) {
    const groups = [];

    if (!columns.length) {
        return groups;
    }

    let nextColumn = 0;

    while (nextColumn < columns.length) {
        const group = [];

        for (let i = 0; i < 4 && nextColumn < columns.length; i++) {
            group.push(nextColumn);
            nextColumn++;
        }

        groups.push(group);
    }

    return groups;
}

// ==========================================
// CREATE PRINT TABLE
// ==========================================

function createPrintTable(list, columnIndexes, groupNumber, totalGroups) {
    const section = document.createElement("section");

    section.className = "proary-print-sheet";

    const heading = document.createElement("div");

    heading.className = "proary-print-heading";

    const title = document.createElement("h1");

    title.textContent = list.name;

    const details = document.createElement("p");

    details.textContent =
        `${list.rows.length} entries · ${list.columns.length} total columns`;

    const groupInfo = document.createElement("p");

    groupInfo.className = "proary-print-group";

    groupInfo.textContent =
        `Column group ${groupNumber} of ${totalGroups}`;

    heading.appendChild(title);

    heading.appendChild(details);

    heading.appendChild(groupInfo);

    section.appendChild(heading);

    const table = document.createElement("table");

    table.className = "proary-print-table";

    const thead = document.createElement("thead");

    const headerRow = document.createElement("tr");

    columnIndexes.forEach(columnIndex => {
        const column = list.columns[columnIndex];

        const th = document.createElement("th");

        th.textContent = column.name;

        headerRow.appendChild(th);
    });

    thead.appendChild(headerRow);

    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    if (!list.rows.length) {
        const emptyRow = document.createElement("tr");

        const emptyCell = document.createElement("td");

        emptyCell.colSpan = columnIndexes.length || 1;

        emptyCell.textContent = "No entries in this list.";

        emptyCell.className = "proary-print-empty";

        emptyRow.appendChild(emptyCell);

        tbody.appendChild(emptyRow);

    } else {
        list.rows.forEach(row => {
            const tr = document.createElement("tr");

            columnIndexes.forEach(columnIndex => {
                const column = list.columns[columnIndex];

                const td = document.createElement("td");

                const content = document.createElement("div");

                content.className = "proary-print-cell-content";

                const value = row.values?.[column.id] ?? "";

                content.textContent = String(value);

                td.appendChild(content);

                tr.appendChild(td);
            });

            tbody.appendChild(tr);
        });
    }

    table.appendChild(tbody);

    section.appendChild(table);

    return section;
}

// ==========================================
// BUILD PRINT VIEW
// ==========================================

function buildPrintView(list) {
    cleanupPrintView();

    const printRoot = document.createElement("main");

    printRoot.id = "proaryPrintRoot";

    const groups = createPdfColumnGroups(list.columns);

    groups.forEach((columnIndexes, index) => {
        const sheet = createPrintTable(
            list,
            columnIndexes,
            index + 1,
            groups.length
        );

        printRoot.appendChild(sheet);
    });

    document.body.appendChild(printRoot);

    const printStyle = document.createElement("style");

    printStyle.id = "proaryPrintStyle";

    printStyle.textContent = `
        #proaryPrintRoot {
            display: none;
        }

        @page {
            size: A4 landscape;
            margin: 10mm;
        }

        @media print {
            body * {
                visibility: hidden !important;
            }

            #proaryPrintRoot,
            #proaryPrintRoot * {
                visibility: visible !important;
            }

            #proaryPrintRoot {
                display: block !important;
                position: absolute !important;
                top: 0 !important;
                left: 0 !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                color: #172033 !important;
                font-family: Arial, Helvetica, sans-serif !important;
            }

            .proary-print-sheet {
                display: block !important;
                width: 100% !important;
                margin: 0 !important;
                padding: 0 !important;
                break-after: page !important;
                page-break-after: always !important;
            }

            .proary-print-sheet:last-child {
                break-after: auto !important;
                page-break-after: auto !important;
            }

            .proary-print-heading {
                margin-bottom: 12px !important;
            }

            .proary-print-heading h1 {
                font-size: 19pt !important;
                color: #172033 !important;
                margin: 0 0 5px !important;
            }

            .proary-print-heading p {
                font-size: 9pt !important;
                color: #667085 !important;
                margin: 3px 0 !important;
            }

            .proary-print-table {
                display: table !important;
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                font-size: 9pt !important;
            }

            .proary-print-table thead {
                display: table-header-group !important;
            }

            .proary-print-table th,
            .proary-print-table td {
                border: 1px solid #cbd3df !important;
                padding: 7px !important;
                text-align: left !important;
                vertical-align: top !important;
                white-space: normal !important;
                overflow: visible !important;
                overflow-wrap: anywhere !important;
                word-break: normal !important;
                color: #172033 !important;
                background: #ffffff !important;
            }

            .proary-print-table th {
                background: #eef2f7 !important;
                font-weight: 700 !important;
            }

            .proary-print-cell-content {
                display: block !important;
                width: 100% !important;
                white-space: pre-wrap !important;
                overflow-wrap: anywhere !important;
                word-break: normal !important;
                line-height: 1.4 !important;
                font-size: 9pt !important;
            }

            .proary-print-empty {
                text-align: center !important;
                padding: 18px !important;
            }
        }
    `;

    document.head.appendChild(printStyle);

    return printRoot;
}

// ==========================================
// CLEAN PRINT VIEW
// ==========================================

function cleanupPrintView() {
    document.getElementById("proaryPrintRoot")?.remove();

    document.getElementById("proaryPrintStyle")?.remove();
}

// This is the single content-preparation path for both Export PDF and Share PDF.
// Delivery is intentionally handled by the caller after this preparation is
// complete: export prints, while share/download consumes the generated blob.
function preparePdfExport(list) {
    const printRoot = buildPrintView(list);

    return {
        printRoot,
        printStyle: document.getElementById("proaryPrintStyle")?.textContent || "",
        filename: getPdfFilename(list)
    };
}

function createPdfDocumentHtml(printRoot, printStyle) {
    return `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="UTF-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <title>Proary PDF</title>
            <style>
                ${printStyle}
            </style>
        </head>
        <body>
            ${printRoot.outerHTML}
        </body>
        </html>
    `;
}

function getPdfFilename(list) {
    const safeName = String(list.name || "list")
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 80) || "list";

    return `Proary - ${safeName}.pdf`;
}

function downloadPdfBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function isShareCancellation(error) {
    return error?.name === "AbortError" ||
        error?.code === "CANCELED" ||
        /cancel/i.test(String(error?.message || ""));
}

async function sharePdfBlob(blob, filename, list) {
    if (window.proaryIsNative === true) {
        if (typeof window.proarySharePdf !== "function") {
            throw new Error("Android sharing module did not load.");
        }

        const shared = await window.proarySharePdf(filename, blob);

        if (shared === false) {
            downloadPdfBlob(blob, filename);
        }

        return;
    }

    const pdfFile = new File([blob], filename, { type: "application/pdf" });

    if (typeof navigator.share !== "function" ||
        typeof navigator.canShare !== "function") {
        downloadPdfBlob(blob, filename);
        return;
    }

    let canShareFile = false;

    try {
        canShareFile = navigator.canShare({ files: [pdfFile] });
    } catch {
        canShareFile = false;
    }

    if (!canShareFile) {
        downloadPdfBlob(blob, filename);
        return;
    }

    try {
        await navigator.share({
            title: `Proary - ${list.name}`,
            files: [pdfFile]
        });
    } catch (error) {
        if (isShareCancellation(error)) {
            throw error;
        }

        if (error?.name === "NotSupportedError" ||
            error?.name === "TypeError") {
            downloadPdfBlob(blob, filename);
            return;
        }

        throw error;
    }
}

async function sharePDF() {
    if (window.proaryPdfShareInProgress === true) {
        return;
    }

    const list = getActiveList();

    if (!list) {
        alert("Please open a list before sharing it.");
        return;
    }

    if (!list.columns.length) {
        alert("There are no columns available to share.");
        return;
    }

    const saved = await saveDataImmediately();

    if (!saved) {
        alert("Please resolve the storage problem before sharing.");
        return;
    }

    const previousTitle = document.title;
    window.proaryPdfShareInProgress = true;

    try {
        const { printRoot, printStyle, filename } = preparePdfExport(list);
        if (window.proaryIsNative !== true) {
    printRoot.style.display = "block";
    printRoot.style.position = "relative";
    printRoot.style.width = "1120px";
}

        document.title = `Proary - ${list.name}`;

        let blob;

if (window.proaryIsNative === true) {
    if (typeof window.proaryGeneratePdfBlob !== "function") {
        throw new Error("Android PDF generator did not load.");
    }

    blob = await window.proaryGeneratePdfBlob(printRoot, printStyle);

} else {
    await window.proaryWebsitePdfReady;

    if (typeof window.proaryGenerateWebsitePdfBlob !== "function") {
        throw new Error("Website PDF generator did not load.");
    }

    blob = await window.proaryGenerateWebsitePdfBlob(printRoot);
}
        await sharePdfBlob(blob, filename, list);
    } catch (error) {
        if (!isShareCancellation(error)) {
            console.error("PDF share failed:", error);
            alert("PDF Share Error: " + (error.message || "Unable to share the PDF."));
        }
    } finally {
        cleanupPrintView();
        document.title = previousTitle;
        window.proaryPdfShareInProgress = false;
    }
}

// ==========================================
// PDF EXPORT
// ==========================================

async function exportPDF() {
    const list = getActiveList();

    if (!list) {
        alert("Please open a list before exporting it.");
        return;
    }

    if (!list.columns.length) {
        alert("There are no columns available to export.");
        return;
    }

    const saved = await saveDataImmediately();

    if (!saved) {
        alert("Please resolve the storage problem before exporting.");
        return;
    }

    const previousTitle = document.title;

    try {
        const { printRoot, printStyle } = preparePdfExport(list);

        document.title = `Proary - ${list.name}`;

        // Android app PDF export. The printer module is loaded before this file.
        if (window.proaryIsNative === true) {
            if (typeof window.proaryPrintAndroid !== "function") {
                throw new Error("Android printing module did not load.");
            }
            const html = createPdfDocumentHtml(printRoot, printStyle);

            await window.proaryPrintAndroid(`Proary - ${list.name}`, html);
            cleanupPrintView();
            document.title = previousTitle;
            return;
        }

        // EXISTING WEBSITE PDF EXPORT
        const cleanup = () => {
            cleanupPrintView();
            document.title = previousTitle;

            window.removeEventListener("afterprint", cleanup);
        };

        window.addEventListener("afterprint", cleanup);

        window.print();

        setTimeout(cleanup, 60000);

    } catch (error) {
        console.error("PDF export failed:", error);

        cleanupPrintView();

        document.title = previousTitle;

        alert("PDF Error: " + error.message);
    }
}


// ==========================================
// BROWSER BACK / FORWARD NAVIGATION
// ==========================================

function handleProaryBack() {
    const navigation = history.state?.[PROARY_HISTORY_KEY];

    if (navigation?.view === "list") {
        history.back();
    } else {
        backToLists();
    }
}
window.handleProaryBack = handleProaryBack;

window.addEventListener("popstate", event => {
    const navigation = event.state?.[PROARY_HISTORY_KEY];

    if (
        navigation?.view === "list" &&
        appData.lists.some(list => list.id === navigation.listId)
    ) {
        openList(navigation.listId, true);

    } else {
        backToLists(true);
    }
});

// ==========================================
// EVENT LISTENERS
// ==========================================

$("createListBtn").addEventListener("click", openCreateModal);

$("emptyCreateBtn").addEventListener("click", openCreateModal);

// List form
$("listForm").addEventListener("submit", event => {
    event.preventDefault();

    const name = $("listNameInput").value.trim();

    if (!name) return;

    if (modalMode === "create") {
        createList(name);

    } else {
        const list = appData.lists.find(
            item => item.id === editingListId
        );

        if (list) {
            list.name = name;

            saveData();

            renderLists();

            $("activeListName").textContent = name;
        }
    }

    $("listModal").classList.add("hidden");
});

// Close list modal
document.querySelectorAll("[data-close-modal]").forEach(button => {
    button.addEventListener("click", () => {
        $("listModal").classList.add("hidden");
    });
});

// Workspace buttons
$("backBtn").addEventListener("click", handleProaryBack);

$("renameListBtn").addEventListener("click", openRenameModal);

$("deleteListBtn").addEventListener("click", deleteActiveList);

// Row buttons
$("addRowBtn").addEventListener("click", addRow);

$("firstRowBtn").addEventListener("click", addRow);

// Add column
$("addColumnBtn").addEventListener("click", () => {
    editingColumnId = null;

    $("columnModalTitle").textContent = "Add Column";

    $("columnNameInput").value = "";

    $("columnModal").classList.remove("hidden");

    $("columnNameInput").focus();
});

// Column form
$("columnForm").addEventListener("submit", event => {
    event.preventDefault();

    const name = $("columnNameInput").value.trim();

    if (!name) return;

    if (editingColumnId) {
        const list = getActiveList();

        const column = list?.columns.find(
            item => item.id === editingColumnId
        );

        if (column) {
            column.name = name;

            saveData();

            renderTable();
        }

    } else {
        addColumn(name);
    }

    editingColumnId = null;

    $("columnModal").classList.add("hidden");
});

// Close column modal
document.querySelectorAll("[data-close-column]").forEach(button => {
    button.addEventListener("click", () => {
        $("columnModal").classList.add("hidden");

        editingColumnId = null;
    });
});

// Confirm action
$("confirmActionBtn").addEventListener("click", () => {
    if (pendingConfirmation) {
        const action = pendingConfirmation;

        pendingConfirmation = null;

        action();
    }

    $("confirmModal").classList.add("hidden");
});

// Close confirmation modal
document.querySelectorAll("[data-close-confirm]").forEach(button => {
    button.addEventListener("click", () => {
        pendingConfirmation = null;

        $("confirmModal").classList.add("hidden");
    });
});

// Search lists
$("searchInput").addEventListener("input", renderLists);

// PDF export button
const exportPdfBtn = $("exportPdfBtn");

if (exportPdfBtn) {
    exportPdfBtn.addEventListener("click", exportPDF);
}

const sharePdfBtn = $("sharePdfBtn");

if (sharePdfBtn) {
    sharePdfBtn.addEventListener("click", sharePDF);
}

// ==========================================
// SAVE WHEN PAGE BECOMES HIDDEN
// ==========================================

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
        clearTimeout(saveTimer);

        persistAppData();
    }
});

window.addEventListener("pagehide", () => {
    clearTimeout(saveTimer);

    persistAppData();
});

// ==========================================
// START APPLICATION
// ==========================================

const currentHistoryState =
    history.state && typeof history.state === "object"
        ? history.state
        : {};

if (!currentHistoryState[PROARY_HISTORY_KEY]) {
    history.replaceState(
        {
            ...currentHistoryState,
            [PROARY_HISTORY_KEY]: {
                view: "home"
            }
        },
        "",
        location.href
    );
}

async function startProary() {
    await loadData();

    const navigation = history.state?.[PROARY_HISTORY_KEY];

    if (
        navigation?.view === "list" &&
        appData.lists.some(list => list.id === navigation.listId)
    ) {
        openList(navigation.listId, true);
    }
}

startProary();
