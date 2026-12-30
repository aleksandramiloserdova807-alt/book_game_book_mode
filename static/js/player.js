
document.addEventListener("DOMContentLoaded", function () {

    function isTrueFlag(value) {
        return value === true ||
            ["TRUE", "1", "ДА", "YES"].includes(
                String(value).trim().toUpperCase()
            );
    }

    // ============================================================
    // ПАРАМЕТРЫ КАРТЫ
    // ============================================================

    const map = document.getElementById("game-map");
    const mapFrame = document.getElementById("map-frame");

    if (!map || !mapFrame) {
        console.error("Не найдены элементы игровой карты.");
        return;
    }

    const columns = 18;
    const rows = 12;

    const radius = 33.33;
    const hexWidth = Math.sqrt(3) * radius;
    const hexHeight = radius * 2;

    const svgNS = "http://www.w3.org/2000/svg";

    const playerColors = [
        "#F44336", "#E91E63", "#9C27B0", "#673AB7",
        "#3F51B5", "#2196F3", "#03A9F4", "#00BCD4",
        "#009688", "#4CAF50", "#8BC34A", "#CDDC39",
        "#FFEB3B", "#FFC107", "#FF9800", "#FF5722",
        "#795548", "#9E9E9E", "#607D8B", "#263238",
        "#B71C1C", "#880E4F", "#4A148C", "#311B92",
        "#1A237E", "#0D47A1", "#01579B", "#006064",
        "#004D40", "#1B5E20", "#33691E", "#827717",
        "#F9A825", "#E65100", "#BF360C", "#455A64"
    ];

    // ============================================================
    // ГЕОМЕТРИЯ ШЕСТИУГОЛЬНИКОВ
    // ============================================================

    const hexOffsets = [];

    for (let i = 0; i < 6; i++) {
        const angle = (-90 + i * 60) * Math.PI / 180;

        hexOffsets.push({
            x: radius * Math.cos(angle),
            y: radius * Math.sin(angle)
        });
    }

    // ============================================================
    // РАЗМЕРЫ КАРТЫ И ОТСТУПЫ
    // ============================================================

    const contentWidth = columns * hexWidth + hexWidth / 2;
    const contentHeight = (rows - 1) * radius * 1.5 + hexHeight;

    const paddingX = Math.sqrt(3) * 20 * 6;
    const paddingY = 40 * 6;

    const mapWidth = contentWidth + paddingX * 2;
    const mapHeight = contentHeight + paddingY * 2;

    // ============================================================
    const byId = id => document.getElementById(id);
    const art = mapFrame.dataset.art;
    // CSS percentages place the preview within the image minus the visible tile.
    // Reuse the map's own SVG centers, including the offset of every second row.
    function paintCell(node, id) {
        const center = cellCenters.get(id);
        node.classList.toggle("cell-art", Boolean(center));
        if (!center) return;
        const x = (center.x - hexWidth / 2) / (mapWidth - hexWidth);
        const y = (center.y - hexHeight / 2) / (mapHeight - hexHeight);
        node.style.backgroundPosition = (100 * x) + "% " + (100 * y) + "%";
        node.style.backgroundSize = (100 * mapWidth / hexWidth) + "% " +
            (100 * mapHeight / hexHeight) + "%";
    }
    const compact = matchMedia("(max-width: 850px)");
    const grid = byId("grid");

    const svg = document.createElementNS(svgNS, "svg");

    svg.setAttribute("viewBox", `0 0 ${mapWidth} ${mapHeight}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    svg.setAttribute("class", "hex-map");

    const defs = document.createElementNS(svgNS, "defs");

    const arrowMarker = document.createElementNS(svgNS, "marker");

    arrowMarker.setAttribute("id", "player-direction-arrowhead");
    arrowMarker.setAttribute("markerWidth", "8");
    arrowMarker.setAttribute("markerHeight", "8");
    arrowMarker.setAttribute("refX", "5");
    arrowMarker.setAttribute("refY", "3");
    arrowMarker.setAttribute("orient", "auto");
    arrowMarker.setAttribute("markerUnits", "userSpaceOnUse");

    const arrowHead = document.createElementNS(svgNS, "path");

    arrowHead.setAttribute("d", "M0,0 L6,3 L0,6 Z");
    arrowHead.setAttribute("fill", "#333333");

    arrowMarker.appendChild(arrowHead);
    defs.appendChild(arrowMarker);
    svg.appendChild(defs);

    const mapLayer = document.createElementNS(svgNS, "g");
    const directionLayer = document.createElementNS(svgNS, "g");
    const playerLayer = document.createElementNS(svgNS, "g");

    if (art) {
        const image = document.createElementNS(svgNS, "image");
        image.setAttribute("href", art);
        image.setAttribute("width", mapWidth);
        image.setAttribute("height", mapHeight);
        image.setAttribute("preserveAspectRatio", "none");
        image.addEventListener("error", () => setGrid(true));
        image.addEventListener("load", () => {
            map.classList.add("map-ready");
            map.style.setProperty("--landscape", 'url("' + art + '")');
        });
        svg.appendChild(image);
    }
    function setGrid(enabled) {
        svg.classList.toggle("show-grid", enabled);
        grid.setAttribute("aria-pressed", String(enabled));
    }
    setGrid(!art);
    grid.onclick = () => setGrid(!svg.classList.contains("show-grid"));

    const trail = document.createElementNS(svgNS, "g");
    trail.style.pointerEvents = directionLayer.style.pointerEvents = playerLayer.style.pointerEvents = "none";
    svg.appendChild(mapLayer);
    svg.appendChild(trail);
    svg.appendChild(directionLayer);
    svg.appendChild(playerLayer);

    const fragment = document.createDocumentFragment();

    const hexagons = new Map();
    const cellCenters = new Map();

    // ============================================================
    // ПОСТРОЕНИЕ СОТ
    // ============================================================

    for (let row = 0; row < rows; row++) {

        for (let col = 0; col < columns; col++) {

            const centerX =
                paddingX +
                hexWidth / 2 +
                col * hexWidth +
                (row % 2) * hexWidth / 2;

            const centerY =
                paddingY +
                radius +
                row * radius * 1.5;

            const points = hexOffsets.map(function (offset) {
                return `${centerX + offset.x},${centerY + offset.y}`;
            });

            const hexagon = document.createElementNS(svgNS, "polygon");

            hexagon.setAttribute("points", points.join(" "));
            hexagon.setAttribute("class", "hex-cell");
            hexagon.setAttribute("data-column", col + 1);
            hexagon.setAttribute("data-row", row + 1);

            const cellId = row * columns + col + 1;

            hexagon.setAttribute("data-cell-id", cellId);

            hexagons.set(String(cellId), hexagon);

            cellCenters.set(String(cellId), {
                x: centerX,
                y: centerY
            });

            fragment.appendChild(hexagon);
        }
    }

    mapLayer.appendChild(fragment);
    mapFrame.appendChild(svg);

    // ============================================================
    // МАСШТАБ И ПОЛОЖЕНИЕ КАРТЫ
    // ============================================================

    const view = {
        x: 0,
        y: 0,
        width: mapWidth,
        height: mapHeight
    };

    const maxWidth = mapWidth;
    const minWidth = mapWidth / 12;

    function limitView() {

        view.x = Math.max(0, Math.min(view.x, mapWidth - view.width));
        view.y = Math.max(0, Math.min(view.y, mapHeight - view.height));
    }

    function updateViewBox() {

        limitView();
        byId("zoom-reset").textContent = Math.round(mapWidth / view.width * 100) + "%";

        svg.setAttribute(
            "viewBox",
            `${view.x} ${view.y} ${view.width} ${view.height}`
        );
    }

    // ============================================================
    // ПЕРЕВОД КООРДИНАТ МЫШИ В SVG
    // ============================================================

    function getViewScale() {

        const rect = svg.getBoundingClientRect();

        return Math.min(
            rect.width / view.width,
            rect.height / view.height
        );
    }

    function mouseToSvg(event) {

        const rect = svg.getBoundingClientRect();
        const scale = getViewScale();

        const renderedWidth = view.width * scale;
        const renderedHeight = view.height * scale;

        const offsetX = (rect.width - renderedWidth) / 2;
        const offsetY = (rect.height - renderedHeight) / 2;

        return {
            x: view.x + (event.clientX - rect.left - offsetX) / scale,
            y: view.y + (event.clientY - rect.top - offsetY) / scale
        };
    }

    // ============================================================
    // МАСШТАБИРОВАНИЕ КОЛЕСОМ МЫШИ
    // ============================================================

    svg.addEventListener("wheel", function (event) {

        event.preventDefault();

        zoomAt(mouseToSvg(event), event.deltaY < 0 ? 0.9 : 1.1);
    }, { passive: false });

    function zoomAt(anchor, zoomFactor) {
        const newWidth = Math.min(
            maxWidth,
            Math.max(minWidth, view.width * zoomFactor)
        );

        if (newWidth === maxWidth) return fitMap();
        const scale = newWidth / view.width;
        const newHeight = view.height * scale;

        const relativeX = (anchor.x - view.x) / view.width;
        const relativeY = (anchor.y - view.y) / view.height;

        view.x = anchor.x - relativeX * newWidth;
        view.y = anchor.y - relativeY * newHeight;

        view.width = newWidth;
        view.height = newHeight;

        updateViewBox();

    }

    const middle = () => ({x: view.x + view.width / 2, y: view.y + view.height / 2});
    byId("zoom-in").onclick = () => zoomAt(middle(), 0.8);
    byId("zoom-out").onclick = () => zoomAt(middle(), 1.25);
    // Crop only the outer clouds on wide screens. Keep the grid inside the viewport.
    function fitMap() {
        if (!mapFrame.clientWidth || !mapFrame.clientHeight) return;
        const height = mapWidth * mapFrame.clientHeight / mapFrame.clientWidth;
        view.width = mapWidth;
        view.height = Math.min(mapHeight, Math.max(height, contentHeight + 170));
        view.x = 0;
        view.y = (mapHeight - view.height) / 2;
        updateViewBox();
    }
    fitMap();
    window.addEventListener("resize", fitMap);
    byId("zoom-reset").onclick = fitMap;
    byId("home-cell").onclick = () => {
        const center = cellCenters.get(currentCellId);
        if (!center) return fitMap();
        zoomAt(middle(), Math.min(1, mapWidth / (view.width * 2)));
        view.x = center.x - view.width / 2;
        view.y = center.y - view.height / 2;
        updateViewBox();
    };

    // ============================================================
    // ПЕРЕМЕЩЕНИЕ КАРТЫ
    // ============================================================

    let dragging = false;
    let hasDragged = false;

    let startX = 0;
    let startY = 0;

    let startViewX = 0;
    let startViewY = 0;

    let dragScale = 1;

    svg.addEventListener("pointerdown", function (event) {

        if (event.button !== 0) return;

        if (event.target.matches(".hex-cell")) event.target.classList.add("pressed");
        dragging = true;
        hasDragged = false;

        startX = event.clientX;
        startY = event.clientY;

        startViewX = view.x;
        startViewY = view.y;

        dragScale = getViewScale();

        svg.setPointerCapture(event.pointerId);
        svg.classList.add("dragging");
    });

    svg.addEventListener("pointermove", function (event) {

        if (!dragging) return;

        const distance = Math.hypot(
            event.clientX - startX,
            event.clientY - startY
        );

        if (distance > 5 && !hasDragged) {
            hasDragged = true;
            svg.querySelector(".pressed")?.classList.remove("pressed");
        }
        if (!hasDragged) return;

        const deltaX = (event.clientX - startX) / dragScale;
        const deltaY = (event.clientY - startY) / dragScale;

        view.x = startViewX - deltaX;
        view.y = startViewY - deltaY;

        updateViewBox();
    });

    function stopDragging() {

        svg.querySelector(".pressed")?.classList.remove("pressed");
        dragging = false;
        svg.classList.remove("dragging");
    }

    svg.addEventListener("pointerup", function (event) {

        const wasDragging = hasDragged;

        stopDragging();

        if (!wasDragging) {
            selectCellAtPointer(event);
        }

        hasDragged = false;
    });

    svg.addEventListener("pointercancel", function () {

        stopDragging();
        hasDragged = false;
    });

    svg.addEventListener("lostpointercapture", function () {

        stopDragging();
        hasDragged = false;
    });

    // ============================================================
    // СОСТОЯНИЕ ИГРОКА
    // ============================================================

    let playerPath = [];
    let currentCellId = null;
    let visitedCells = new Set();

    let pathLoaded = false;
    let pathLoading = false;

    let pendingCellId = null;

    let taskSubmitted = false;
    let currentTaskCellId = null;
    let currentTask = null;

    let playerTasks = [];

    let currentPlayerColor = "";

    let tasksLoaded = false;
    let tasksLoading = false;

    // ============================================================
    // API
    // ============================================================

    async function apiRequest(url, options = {}) {

        let response;

        try {

            response = await fetch(url, {
                ...options,
                headers: {
                    "Content-Type": "application/json",
                    ...(options.headers || {})
                }
            });

        } catch (error) {

            console.error("Ошибка соединения:", error);

            throw new Error("Не удалось соединиться с сервером.");
        }

        let data;

        try {
            data = await response.json();
        } catch (error) {
            throw new Error("Сервер вернул некорректный ответ.");
        }

        if (response.status === 401) {
            window.location.href = "/login";
            throw new Error("Требуется авторизация.");
        }

        if (!response.ok || !data.success) {
            throw new Error(data.error || "Не удалось выполнить запрос.");
        }

        return data;
    }

    // ============================================================
    // СОСЕДСТВО КЛЕТОК
    // ============================================================

    function areCellsNeighborsClient(currentId, targetId) {

        const currentHexagon = hexagons.get(String(currentId));
        const targetHexagon = hexagons.get(String(targetId));

        if (!currentHexagon || !targetHexagon) return false;

        const currentColumn = Number(currentHexagon.dataset.column);
        const currentRow = Number(currentHexagon.dataset.row);

        const targetColumn = Number(targetHexagon.dataset.column);
        const targetRow = Number(targetHexagon.dataset.row);

        const rowDifference = targetRow - currentRow;
        const columnDifference = targetColumn - currentColumn;

        if (rowDifference === 0) {
            return Math.abs(columnDifference) === 1;
        }

        if (Math.abs(rowDifference) !== 1) {
            return false;
        }

        if (currentRow % 2 === 1) {
            return columnDifference === 0 || columnDifference === -1;
        }

        return columnDifference === 0 || columnDifference === 1;
    }

    // ============================================================
    // ОТРИСОВКА МАРШРУТА
    // ============================================================

    function renderPlayerPath() {

        hexagons.forEach(function (hexagon, cellId) {

            hexagon.classList.remove(
                "visited-cell",
                "current-cell",
                "inactive-cell",
                "available-cell"
            );

            if (currentCellId === null) {
                hexagon.style.fill = "#ffffff";
                return;
            }

            hexagon.style.fill = "#bdbdbd";
            hexagon.classList.add("inactive-cell");

            if (visitedCells.has(cellId)) {

                hexagon.style.fill = currentPlayerColor || "#ffffff";
                hexagon.classList.add("visited-cell");
            }

            if (cellId === String(currentCellId)) {

                hexagon.style.fill = "#ffffff";

                hexagon.classList.remove("inactive-cell");
                hexagon.classList.add("current-cell");

                return;
            }

            if (
                taskSubmitted &&
                areCellsNeighborsClient(currentCellId, cellId) &&
                !visitedCells.has(cellId)
            ) {

                hexagon.style.fill = "#ffffff";

                hexagon.classList.remove("inactive-cell");
                hexagon.classList.add("available-cell");
            }
        });

        drawTrail();
        renderAvailableDirections();
        renderPlayerMarker();
    }

    // ============================================================
    // МАРКЕР ИГРОКА
    // ============================================================

    function drawTrail() {
        trail.replaceChildren();
        const points = playerPath.map(step => cellCenters.get(String(step.cell_id))).filter(Boolean);
        function shape(tag, attrs) {
            const node = document.createElementNS(svgNS, tag);
            for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
            trail.append(node);
            return node;
        }
        if (points.length > 1) {
            const coords = points.map(p => p.x + "," + p.y).join(" ");
            for (const [stroke, width] of [["#102940", 7], ["#ffe2a0", 3]]) {
                shape("polyline", {points: coords, fill: "none", stroke, "stroke-width": width});
            }
        }
        for (const task of playerTasks) {
            const id = String(task.cell_id);
            const center = cellCenters.get(id);
            if (!center) continue;
            const state = taskState(task);
            if (state === "in-progress" && id === currentCellId) continue;
            const x = center.x + (id === currentCellId ? 15 : 0);
            const y = center.y - (id === currentCellId ? 15 : 0);
            const [fill, icon] = {completed:["#106552","✓"], pending:["#285382","◷"],
                rejected:["#903d43","!"], "in-progress":["#634818","✎"]}[state];
            shape("circle", {cx:x, cy:y, r:13, fill, stroke:"#ffe8ad", "stroke-width":2});
            shape("text", {x, y:y+6, fill:"white", "text-anchor":"middle", "font-size":18}).textContent = icon;
        }
    }

    function renderPlayerMarker() {

        playerLayer.replaceChildren();

        if (currentCellId === null) return;

        const center = cellCenters.get(String(currentCellId));

        if (!center) return;

        const marker = document.createElementNS(svgNS, "circle");

        marker.setAttribute("cx", center.x);
        marker.setAttribute("cy", center.y);
        marker.setAttribute("r", "7");
        marker.setAttribute("fill", currentPlayerColor || "#333333");
        marker.setAttribute("stroke", "#ffffff");
        marker.setAttribute("stroke-width", "2");
        marker.setAttribute("class", "player-map-marker");

        playerLayer.appendChild(marker);
    }

    // ============================================================
    // СТРЕЛКИ ДОСТУПНЫХ ПЕРЕХОДОВ
    // ============================================================

    function renderAvailableDirections() {

        directionLayer.replaceChildren();

        const arrowColor = currentPlayerColor || "#333333";

        arrowHead.setAttribute("fill", arrowColor);

        if (!taskSubmitted || currentCellId === null) return;

        const currentCenter = cellCenters.get(String(currentCellId));

        if (!currentCenter) return;

        hexagons.forEach(function (hexagon, cellId) {

            if (visitedCells.has(cellId)) return;
            if (!areCellsNeighborsClient(currentCellId, cellId)) return;

            const targetCenter = cellCenters.get(cellId);

            if (!targetCenter) return;

            const dx = targetCenter.x - currentCenter.x;
            const dy = targetCenter.y - currentCenter.y;

            const distance = Math.hypot(dx, dy);

            if (!distance) return;

            const unitX = dx / distance;
            const unitY = dy / distance;

            const startOffset = 9;
            const endOffset = 12;

            const arrow = document.createElementNS(svgNS, "line");

            arrow.setAttribute(
                "x1",
                currentCenter.x + unitX * startOffset
            );

            arrow.setAttribute(
                "y1",
                currentCenter.y + unitY * startOffset
            );

            arrow.setAttribute(
                "x2",
                targetCenter.x - unitX * endOffset
            );

            arrow.setAttribute(
                "y2",
                targetCenter.y - unitY * endOffset
            );

            arrow.setAttribute("stroke", arrowColor);
            arrow.setAttribute("stroke-width", "2.5");
            arrow.setAttribute("stroke-linecap", "round");
            arrow.setAttribute(
                "marker-end",
                "url(#player-direction-arrowhead)"
            );
            arrow.setAttribute("vector-effect", "non-scaling-stroke");

            directionLayer.appendChild(arrow);
        });
    }

    // ============================================================
    // ЗАГРУЗКА МАРШРУТА
    // ============================================================

    async function loadPlayerPath() {

        if (pathLoading) return;

        pathLoading = true;

        try {

            const data = await apiRequest("/api/player/path");

            playerPath = data.path || [];

            currentCellId =
                data.current_cell_id !== null &&
                    data.current_cell_id !== undefined
                    ? String(data.current_cell_id)
                    : null;

            visitedCells = new Set(
                (data.visited_cells || []).map(String)
            );

            pathLoaded = true;

            renderPlayerPath();

            console.log(
                "Маршрут игрока загружен:",
                playerPath.length,
                "переходов"
            );

        } finally {

            pathLoading = false;
        }
    }

    // ============================================================
    // ПРОФИЛЬ И ВКЛАДКИ
    // ============================================================

    const profileButton = document.getElementById(
        "player-profile-button"
    );

    const profileWindow = document.getElementById(
        "player-profile-window"
    );

    const mainTabs = document.querySelectorAll(
        ".player-profile-main-tab"
    );

    const mainPanels = document.querySelectorAll(
        ".player-profile-main-panel"
    );

    const mastersPanel = document.querySelector(
        '.player-profile-main-panel[data-main-panel="masters"]'
    );

    const tasksPanel = document.querySelector(
        '.player-profile-main-panel[data-main-panel="tasks"]'
    );

    let mastersLoaded = false;
    let mastersLoading = false;

    // ============================================================
    // ЗАГРУЗКА ЗАДАНИЙ
    // ============================================================

    async function loadTasks(force = false) {

        if (tasksLoading) return;
        if (tasksLoaded && !force) return;

        tasksLoading = true;

        try {

            const data = await apiRequest("/api/player/tasks");

            playerTasks = data.tasks || [];
            tasksLoaded = true;

            updateCurrentTask();
            renderTasks(playerTasks);

        } finally {

            tasksLoading = false;
        }
    }

    // ============================================================
    // ОБНОВЛЕНИЕ ТЕКУЩЕГО ЗАДАНИЯ
    // ============================================================

    function updateCurrentTask() {

        currentTask = null;
        currentTaskCellId = null;
        taskSubmitted = false;

        if (currentCellId === null) {
            renderPlayerPath();
            return;
        }

        currentTask = playerTasks.find(function (task) {
            return String(task.cell_id) === String(currentCellId);
        }) || null;

        currentTaskCellId = String(currentCellId);

        if (currentTask) {
            taskSubmitted = isTrueFlag(currentTask.submitted);
        }

        renderPlayerPath();
    }

    // ============================================================
    // ОТРИСОВКА ЛИЧНЫХ ЗАДАНИЙ
    // ============================================================

    const detail = byId("detail");
    const detailButton = byId("detail-toggle");
    const card = byId("task-card");
    const drafts = new Map();
    let selectedId = null;

    function panel(button, box, open) {
        button.setAttribute("aria-expanded", String(open));
        box.classList.toggle("visible", open);
    }
    function showDetail(open) {
        panel(detailButton, detail, open);
        if (open && compact.matches) panel(profileButton, profileWindow, false);
    }
    detailButton.onclick = () => showDetail(!detail.classList.contains("visible"));
    panel(profileButton, profileWindow, !compact.matches);
    function taskState(task) {
        if (isTrueFlag(task.rejected)) return "rejected";
        if (!isTrueFlag(task.submitted)) return "in-progress";
        return isTrueFlag(task.accepted) ? "completed" : "pending";
    }

    function renderTasks(tasks) {
        const list = document.createElement("div");
        list.className = "player-task-list";
        tasksPanel.replaceChildren(list);
        detailButton.hidden = !tasks.length;
        if (!tasks.length) {
            list.textContent = "Выберите стартовую соту на карте.";
            showDetail(false);
            return;
        }
        const firstLoad = selectedId === null;
        for (const task of tasks) {
            const id = String(task.cell_id);
            const row = document.createElement("button");
            row.className = "task-row";
            row.dataset.cell = id;
            const thumb = document.createElement("span");
            thumb.className = "thumb";
            thumb.textContent = id;
            paintCell(thumb, id);
            const name = document.createElement("strong");
            name.textContent = task.task_title || "Сота " + id;
            const status = document.createElement("small");
            status.className = taskState(task);
            status.textContent = task.status || "В работе";
            row.append(thumb, name, status);
            row.onclick = () => selectTask(task, true);
            list.append(row);
        }
        selectTask(tasks.find(t => String(t.cell_id) === selectedId) || currentTask || tasks[0],
            firstLoad && !compact.matches);
    }

    function selectTask(task, open) {
        selectedId = String(task.cell_id);
        for (const row of tasksPanel.querySelectorAll(".task-row")) {
            row.setAttribute("aria-pressed", String(row.dataset.cell === selectedId));
        }
        detailButton.textContent = "Задание · Сота " + selectedId;
        if (open) showDetail(true);
        const illustration = byId("illustration");
        illustration.hidden = !art || !hexagons.has(selectedId);
        const picture = byId("cell-picture");
        picture.setAttribute("aria-label", "Сота " + selectedId);
        paintCell(picture, selectedId);
        const item = document.createElement("div");
        item.className = "player-task-item";
        card.replaceChildren(item);
        detail.scrollTop = 0;
        const title = document.createElement("div");
        title.className = "player-task-title";
        title.textContent = task.task_title || "Сота " + selectedId;

        item.appendChild(title);

        const taskText = document.createElement("div");
        taskText.className = "player-task-text";
        taskText.textContent =
            task.task_text || "Текст задания отсутствует.";

        item.appendChild(taskText);

        if (/^https?:\/\//i.test(task.task_url)) {

            const link = document.createElement("a");

            link.className = "player-task-link";
            link.href = task.task_url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "Открыть отправленную ссылку";

            item.appendChild(link);
        }

        const dates = document.createElement("div");
        dates.className = "player-task-dates";

        if (task.accepted_date) {

            const acceptedDate = document.createElement("div");
            acceptedDate.textContent =
                `Дата принятия: ${task.accepted_date}`;

            dates.appendChild(acceptedDate);
        }

        if (task.submitted_date) {

            const submittedDate = document.createElement("div");
            submittedDate.textContent =
                `Дата сдачи: ${task.submitted_date}`;

            dates.appendChild(submittedDate);
        }

        if (dates.childElementCount > 0) {
            item.appendChild(dates);
        }

        const status = document.createElement("div");

        status.className = "player-task-status";
        status.textContent = task.status || "В работе";

        status.classList.add(taskState(task));
        title.after(status);
        // ФОРМА ОТПРАВКИ ЗАДАНИЯ

        const submitted = isTrueFlag(task.submitted);
        const accepted = isTrueFlag(task.accepted);
        const rejected = isTrueFlag(task.rejected);

        if (!submitted && !accepted && !rejected) {

            const form = document.createElement("div");
            form.className = "player-task-submit-form";

            const label = document.createElement("div");
            label.className = "player-task-submit-label";
            label.textContent = "Ссылка на выполненное задание";

            const input = document.createElement("input");
            input.type = "url";
            input.className = "player-task-url";
            input.placeholder = "Вставьте ссылку";
            input.value = drafts.get(String(task.cell_id)) ?? (task.task_url || "");
            input.setAttribute("aria-label", label.textContent);
            input.oninput = () => drafts.set(String(task.cell_id), input.value);

            const submitButton = document.createElement("button");
            submitButton.type = "button";
            submitButton.className = "player-task-submit-button";
            submitButton.textContent = "Отправить на проверку";

            const error = document.createElement("div");
            error.className = "player-task-submit-error";

            form.appendChild(label);
            form.appendChild(input);
            form.appendChild(submitButton);
            form.appendChild(error);

            submitButton.addEventListener("click", function () {

                submitCurrentTask(
                    String(task.cell_id),
                    input,
                    submitButton,
                    error
                );

            });

            item.appendChild(form);

        } else if (submitted && !rejected) {

            const form = document.createElement("div");
            form.className = "player-task-submit-form";

            const submittedMessage = document.createElement("div");
            submittedMessage.className = "player-task-submitted-message";

            submittedMessage.textContent = accepted
                ? "Задание принято."
                : "Задание отправлено и ожидает проверки.";

            form.appendChild(submittedMessage);
            item.appendChild(form);
        }

    }

    // ============================================================
    // ОТПРАВКА ТЕКУЩЕГО ЗАДАНИЯ
    // ============================================================

    async function submitCurrentTask(
        cellId,
        input,
        submitButton,
        errorElement
    ) {

        const taskUrl = input.value.trim();

        if (!taskUrl) {
            errorElement.textContent = "Укажите ссылку на задание.";
            return;
        }

        try {
            if (!["http:", "https:"].includes(new URL(taskUrl).protocol)) throw new Error();
        } catch {
            errorElement.textContent = "Введите корректную ссылку.";
            return;
        }

        submitButton.disabled = true;
        submitButton.textContent = "Отправка...";
        errorElement.textContent = "";

        try {

            await apiRequest("/api/player/submit-task", {

                method: "POST",

                body: JSON.stringify({
                    cell_id: cellId,
                    task_url: taskUrl
                })
            });

            drafts.delete(cellId);
            tasksLoaded = false;

            await loadTasks(true);

            renderPlayerPath();

        } catch (error) {

            console.error("Ошибка отправки задания:", error);

            errorElement.textContent = error.message;

            submitButton.disabled = false;
            submitButton.textContent = "Отправить на проверку";
        }
    }

    // ============================================================
    // ОКНО ПОДТВЕРЖДЕНИЯ ПЕРЕХОДА
    // ============================================================

    const moveOverlay = document.createElement("div");

    moveOverlay.id = "player-move-overlay";

    Object.assign(moveOverlay.style, {
        display: "none",
        position: "fixed",
        inset: "0",
        zIndex: "10001",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        background: "rgba(0, 0, 0, 0.35)"
    });

    const moveWindow = document.createElement("div");

    Object.assign(moveWindow.style, {
        width: "100%",
        maxWidth: "360px",
        padding: "22px",
        background: "#ffffff",
        border: "1px solid #dedede",
        borderRadius: "8px",
        boxShadow: "0 4px 24px rgba(0, 0, 0, 0.16)"
    });

    const moveTitle = document.createElement("div");

    Object.assign(moveTitle.style, {
        marginBottom: "10px",
        fontSize: "17px",
        fontWeight: "600",
        color: "#333333"
    });

    const moveDescription = document.createElement("div");

    Object.assign(moveDescription.style, {
        marginBottom: "16px",
        fontSize: "14px",
        lineHeight: "1.5",
        color: "#666666"
    });

    const moveError = document.createElement("div");

    Object.assign(moveError.style, {
        minHeight: "18px",
        marginBottom: "10px",
        fontSize: "12px",
        color: "#d32f2f"
    });

    const moveActions = document.createElement("div");

    Object.assign(moveActions.style, {
        display: "flex",
        gap: "10px"
    });

    const moveCancelButton = document.createElement("button");

    moveCancelButton.type = "button";
    moveCancelButton.textContent = "Передумать";

    const moveConfirmButton = document.createElement("button");

    moveConfirmButton.type = "button";
    moveConfirmButton.textContent = "Перейти";

    [moveCancelButton, moveConfirmButton].forEach(function (button) {

        Object.assign(button.style, {
            flex: "1",
            height: "38px",
            border: "1px solid #cccccc",
            borderRadius: "5px",
            background: "#ffffff",
            color: "#444444",
            fontFamily: "inherit",
            fontSize: "13px",
            cursor: "pointer"
        });
    });

    Object.assign(moveConfirmButton.style, {
        background: "#333333",
        borderColor: "#333333",
        color: "#ffffff"
    });

    moveActions.appendChild(moveCancelButton);
    moveActions.appendChild(moveConfirmButton);

    moveWindow.appendChild(moveTitle);
    moveWindow.appendChild(moveDescription);
    moveWindow.appendChild(moveError);
    moveWindow.appendChild(moveActions);

    moveOverlay.appendChild(moveWindow);
    document.body.appendChild(moveOverlay);

    function openMoveDialog(cellId, errorMessage = "") {

        pendingCellId = errorMessage ? null : String(cellId);

        moveError.textContent = errorMessage;

        if (errorMessage) {

            moveTitle.textContent = "Переход невозможен";
            moveDescription.textContent = "Выберите другую клетку.";

            moveConfirmButton.style.display = "none";
            moveCancelButton.textContent = "Закрыть";

        } else {

            moveTitle.textContent = "Перейти на клетку?";

            moveDescription.textContent =
                `Вы действительно хотите перейти на клетку № ${cellId}?`;

            moveConfirmButton.style.display = "block";
            moveCancelButton.textContent = "Передумать";
        }

        moveOverlay.style.display = "flex";
    }

    function closeMoveDialog() {

        moveOverlay.style.display = "none";
        pendingCellId = null;

        moveConfirmButton.disabled = false;
        moveConfirmButton.textContent = "Перейти";
    }

    moveCancelButton.addEventListener("click", closeMoveDialog);

    moveOverlay.addEventListener("click", function (event) {

        if (event.target === moveOverlay) {
            closeMoveDialog();
        }
    });

    // ============================================================
    // ВЫБОР КЛЕТКИ НА КАРТЕ
    // ============================================================

    function selectCellAtPointer(event) {

        const target = document.elementFromPoint(
            event.clientX,
            event.clientY
        );

        if (
            !target ||
            !target.classList ||
            !target.classList.contains("hex-cell")
        ) {
            return;
        }

        if (!pathLoaded) return;

        const targetCellId = String(
            target.getAttribute("data-cell-id")
        );

        if (targetCellId === currentCellId || visitedCells.has(targetCellId)) {
            const task = playerTasks.find(t => String(t.cell_id) === targetCellId);
            if (task) selectTask(task, true);
            return;
        }

        if (currentCellId === null) {

            openMoveDialog(targetCellId);
            return;
        }

        if (!taskSubmitted) {

            openMoveDialog(
                targetCellId,
                "Сначала отправьте задание текущей клетки."
            );

            return;
        }

        if (!areCellsNeighborsClient(currentCellId, targetCellId)) {

            openMoveDialog(
                targetCellId,
                "Можно перейти только на соседнюю клетку."
            );

            return;
        }

        openMoveDialog(targetCellId);
    }

    // ============================================================
    // ПОДТВЕРЖДЕНИЕ ПЕРЕХОДА
    // ============================================================

    moveConfirmButton.addEventListener("click", async function () {

        if (!pendingCellId) return;

        moveConfirmButton.disabled = true;
        moveConfirmButton.textContent = "Сохранение...";
        moveError.textContent = "";

        try {

            const isFirstCell = currentCellId === null;

            const endpoint = isFirstCell
                ? "/api/player/select-cell"
                : "/api/player/move";

            await apiRequest(endpoint, {

                method: "POST",

                body: JSON.stringify({
                    cell_id: pendingCellId
                })
            });

            closeMoveDialog();

            tasksLoaded = false;

            await loadPlayerPath();
            await loadTasks(true);

            switchProfileTab("tasks");
            if (currentTask) selectTask(currentTask, true);

        } catch (error) {

            console.error("Ошибка перехода:", error);

            moveError.textContent = error.message;

            moveConfirmButton.disabled = false;
            moveConfirmButton.textContent = "Перейти";
        }
    });

    // ============================================================
    // ЗАГРУЗКА МАСТЕРОВ
    // ============================================================

    async function loadMasters() {

        if (!mastersPanel || mastersLoading || mastersLoaded) return;

        mastersLoading = true;
        mastersPanel.replaceChildren();

        const loadingMessage = document.createElement("div");

        loadingMessage.className = "player-list-message";
        loadingMessage.textContent = "Загрузка списка мастеров...";

        mastersPanel.appendChild(loadingMessage);

        try {

            const data = await apiRequest("/api/player/masters");

            renderMasters(data.masters || []);

            mastersLoaded = true;

        } catch (error) {

            console.error("Ошибка загрузки мастеров:", error);

            mastersPanel.replaceChildren();

            const errorMessage = document.createElement("div");

            errorMessage.className = "player-list-message";
            errorMessage.textContent = error.message;

            mastersPanel.appendChild(errorMessage);

        } finally {

            mastersLoading = false;
        }
    }

    // ============================================================
    // ОТРИСОВКА МАСТЕРОВ
    // ============================================================

    function renderMasters(masters) {

        mastersPanel.replaceChildren();

        const list = document.createElement("div");
        list.className = "player-master-list";

        if (!masters.length) {

            const emptyMessage = document.createElement("div");

            emptyMessage.className = "player-list-message";
            emptyMessage.textContent = "Мастеров пока нет.";

            list.appendChild(emptyMessage);
            mastersPanel.appendChild(list);

            return;
        }

        masters.forEach(function (master) {

            const item = document.createElement("div");
            item.className = "player-list-item";

            const identity = document.createElement("div");
            identity.className = "player-list-identity";

            const avatar = document.createElement("span");
            avatar.className = "player-master-avatar";
            avatar.textContent = "М";

            if (master.color) {
                avatar.style.backgroundColor = master.color;
            }

            const name = document.createElement("span");
            name.className = "player-list-name";
            name.textContent = master.name || "Мастер";

            identity.appendChild(avatar);
            identity.appendChild(name);

            item.appendChild(identity);
            list.appendChild(item);
        });

        mastersPanel.appendChild(list);
    }

    // ============================================================
    // ПЕРЕКЛЮЧЕНИЕ ВКЛАДОК ПРОФИЛЯ
    // ============================================================

    function switchProfileTab(selectedTab) {

        mainTabs.forEach(function (tab) {

            tab.classList.toggle(
                "active",
                tab.dataset.mainTab === selectedTab
            );
        });

        mainPanels.forEach(function (panel) {

            panel.classList.toggle(
                "active",
                panel.dataset.mainPanel === selectedTab
            );
        });

        if (selectedTab === "masters") {
            loadMasters();
        }

        if (selectedTab === "tasks") {
            loadTasks();
        }
    }

    mainTabs.forEach(function (tab) {

        tab.addEventListener("click", function () {
            switchProfileTab(tab.dataset.mainTab);
        });
    });

    // ============================================================
    // ОТКРЫТИЕ И ЗАКРЫТИЕ ПРОФИЛЯ
    // ============================================================

    if (profileButton && profileWindow) {

        profileButton.addEventListener("click", function (event) {

            event.stopPropagation();

            panel(profileButton, profileWindow, !profileWindow.classList.contains("visible"));
            if (compact.matches) showDetail(false);

            if (!profileWindow.classList.contains("visible")) {
                return;
            }

            const activeTab = document.querySelector(
                ".player-profile-main-tab.active"
            );

            if (!activeTab || activeTab.dataset.mainTab === "masters") {
                loadMasters();
            } else {
                loadTasks();
            }
        });

    }

    // ============================================================
    // ВЫБОР ЦВЕТА
    // ============================================================

    const colorOverlay = document.getElementById(
        "player-color-overlay"
    );

    const colorPalette = document.getElementById(
        "player-color-palette"
    );

    const colorSaveButton = document.getElementById(
        "player-color-save"
    );

    const colorCancelButton = document.getElementById(
        "player-color-cancel"
    );

    const colorError = document.getElementById(
        "player-color-error"
    );

    const profileAvatar = document.querySelector(
        ".player-profile-avatar"
    );

    let selectedPlayerColor = "";
    let requiredColorSelection = false;

    function applyPlayerColor(color) {

        currentPlayerColor = color;
        const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16));
        document.documentElement.style.setProperty("--player-rgb", rgb.join(", "));

        if (profileAvatar) {
            profileAvatar.style.backgroundColor = color;
            profileAvatar.style.borderColor = color;
        }

        renderPlayerPath();
    }

    function renderColorPalette() {

        if (!colorPalette) return;

        colorPalette.replaceChildren();

        playerColors.forEach(function (color) {

            const button = document.createElement("button");

            button.type = "button";
            button.className = "player-color-option";
            button.style.backgroundColor = color;
            button.title = color;
            button.dataset.color = color;

            if (color === selectedPlayerColor) {
                button.classList.add("selected");
            }

            button.addEventListener("click", function () {

                selectedPlayerColor = color;

                colorPalette
                    .querySelectorAll(".player-color-option")
                    .forEach(function (item) {
                        item.classList.remove("selected");
                    });

                button.classList.add("selected");

                colorSaveButton.disabled = false;
                colorError.textContent = "";
            });

            colorPalette.appendChild(button);
        });
    }

    function openColorPicker(required) {

        if (!colorOverlay) return;

        requiredColorSelection = required;

        selectedPlayerColor = currentPlayerColor;

        colorError.textContent = "";

        renderColorPalette();

        colorCancelButton.style.display =
            required ? "none" : "block";

        colorSaveButton.disabled =
            !playerColors.includes(selectedPlayerColor);

        colorOverlay.classList.add("visible");
    }

    function closeColorPicker() {

        if (requiredColorSelection) return;

        colorOverlay.classList.remove("visible");
    }

    async function initializePlayerColor() {

        try {

            const data = await apiRequest("/api/player/color");

            const color = String(data.color || "").toUpperCase();

            if (playerColors.includes(color)) {

                applyPlayerColor(color);

            } else {

                currentPlayerColor = "";
                openColorPicker(true);
            }

        } catch (error) {

            console.error("Ошибка получения цвета игрока:", error);

            openColorPicker(true);

            if (colorError) {
                colorError.textContent =
                    "Не удалось загрузить цвет. Проверьте соединение и обновите страницу.";
            }
        }
    }

    if (colorSaveButton) {

        colorSaveButton.addEventListener("click", async function () {

            if (!playerColors.includes(selectedPlayerColor)) return;

            colorSaveButton.disabled = true;
            colorError.textContent = "";

            try {

                const data = await apiRequest(
                    "/api/player/color",
                    {
                        method: "POST",
                        body: JSON.stringify({
                            color: selectedPlayerColor
                        })
                    }
                );

                applyPlayerColor(data.color);

                requiredColorSelection = false;

                colorOverlay.classList.remove("visible");

            } catch (error) {

                console.error("Ошибка сохранения цвета:", error);

                colorError.textContent = error.message;

            } finally {

                colorSaveButton.disabled = false;
            }
        });
    }

    if (colorCancelButton) {

        colorCancelButton.addEventListener("click", function () {
            closeColorPicker();
        });
    }

    if (profileAvatar) {

        profileAvatar.addEventListener("click", function (event) {

            event.stopPropagation();

            openColorPicker(false);
        });
    }

    if (colorOverlay) {

        colorOverlay.addEventListener("click", function (event) {

            if (event.target === colorOverlay) {
                closeColorPicker();
            }
        });
    }

    // ============================================================
    // ВЫХОД
    // ============================================================

    const logoutButton = document.getElementById(
        "player-logout-button"
    );

    if (logoutButton) {

        logoutButton.addEventListener("click", function () {
            window.location.href = "/logout";
        });
    }

    // ============================================================
    // ИНИЦИАЛИЗАЦИЯ
    // ============================================================

    async function initializePlayer() {

        try {

            await initializePlayerColor();

            await loadPlayerPath();

            await loadTasks(true);

            renderPlayerPath();

        } catch (error) {

            tasksPanel.textContent = error.message;
            panel(profileButton, profileWindow, true);
            console.error("Ошибка инициализации игрока:", error);
        }
    }

    initializePlayer();

});

