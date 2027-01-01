
document.addEventListener("DOMContentLoaded", function () {

    function isTrueFlag(value) {
        return value === true ||
            ["TRUE", "1", "ДА", "YES"].includes(
                String(value).trim().toUpperCase()
            );
    }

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

    const { byId, art, compact, paintCell, loadTile, paintTile, focusCell, hexagons, cellCenters,
        svgNS, trail, arrowHead, directionLayer, playerLayer } =
        createJourneyMap(selectCellAtPointer, () => currentCellId);

    // СОСТОЯНИЕ ИГРОКА
    // ============================================================

    let playerPath = [];
    let currentCellId = null;
    let visitedCells = new Set();

    let pathLoaded = false;
    let approved = null;
    const waiting = "Заявка на рассмотрении. Выбрать соту можно после одобрения мастером.";
    document.addEventListener("viewer-status", event => {
        if (approved === null || tasksLoading) return;
        if (event.detail.master) {
            tasksPanel.textContent = "Вы назначены мастером. Выйдите и войдите снова.";
            pathLoaded = false;
            return;
        }
        if (approved !== event.detail.approved) loadTasks(true).catch(console.error);
    });
    let starts = new Set();
    let finish = null;
    let routes = {};
    let choices = {};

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
            window.location.replace("/");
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

        if (String(currentId) === finish) return false;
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

            const eligible = currentCellId === null && starts.has(cellId);
            hexagon.classList.toggle("start-cell", eligible);
            if (currentCellId === null) {
                hexagon.style.setProperty("--start-color", currentPlayerColor || "#ffdd7d");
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
        const goal = cellCenters.get(finish);
        if (goal && currentCellId !== finish) {
            const {x, y} = goal;
            const transform = "translate(" + x + " " + y + ")";
            shape("ellipse", {cx:x-10, cy:y+18, rx:10, ry:4, fill:"#102940aa"});
            shape("path", {transform, d:"M-10 18 V-19", stroke:"#17263a", "stroke-width":6,
                "stroke-linecap":"round"});
            shape("path", {transform, d:"M-10 18 V-19", stroke:"#ffe3a2", "stroke-width":3});
            shape("path", {transform, d:"M-9 -17 C2 -24 7 -10 22 -17 L15 -6 L22 2 C7 9 2 -5 -9 2 Z",
                fill:"#cf2437", stroke:"#fff1bf", "stroke-linejoin":"round", "stroke-width":2});
            shape("circle", {cx:x-10, cy:y-20, r:3.3, fill:"#ffdc85", stroke:"#532f14"});
        }
        for (const task of playerTasks) {
            const id = String(task.cell_id);
            const center = cellCenters.get(id);
            if (!center) continue;
            const state = taskState(task);
            if (state === "in-progress" && id === currentCellId) continue;
            const x = center.x;
            const y = center.y + (id === currentCellId ? 20 : 0);
            const [fill, icon] = {completed:["#106552","✓"], pending:["#285382","◷"],
                rejected:["#903d43","!"], "in-progress":["#634818","✎"]}[state];
            shape("circle", {cx:x, cy:y, r:id === currentCellId ? 9 : 12, fill, stroke:"#ffe8ad", "stroke-width":2});
            shape("text", {x, y:y+5, fill:"white", "text-anchor":"middle", "font-size":id === currentCellId ? 14 : 17}).textContent = icon;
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
        marker.setAttribute("r", "6.5");
        marker.setAttribute("fill", currentPlayerColor || "#333333");
        marker.setAttribute("stroke", "#ffffff");
        marker.setAttribute("stroke-width", "1");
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

    function applyPlayerState(data) {
        approved = data.approved !== false;
        starts = new Set(data.starts || []);
        finish = data.finish || null;
        routes = data.routes || {};
        choices = data.choices || {};
        playerPath = data.path || [];
        currentCellId = data.current_cell_id == null ? null : String(data.current_cell_id);
        visitedCells = new Set((data.visited_cells || []).map(String));
        playerTasks = data.tasks || [];
        pathLoaded = tasksLoaded = true;
        updateCurrentTask();
        renderTasks(playerTasks);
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

            applyPlayerState(data);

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

    function taskHeading(task) {
        const name = task.task_title;
        if (name && name !== task.variant + " · Сота " + task.cell_id) return name;
        return "Задание № " + (task.variant || task.cell_id);
    }

    function renderTasks(tasks) {
        const list = document.createElement("div");
        list.className = "player-task-list";
        tasksPanel.replaceChildren(list);
        detailButton.hidden = !tasks.length;
        if (!tasks.length) {
            list.textContent = !approved ? waiting : "Выберите подсвеченную соту. От неё до вашего финиша ровно 7 сот, включая старт и финиш.";
            showDetail(false);
            return;
        }
        if (finish) {
            const goal = document.createElement("button");
            goal.className = "route-goal";
            goal.textContent = (finish === currentCellId ? "Финиш достигнут · " : "Показать финиш · ") + finish;
            goal.onclick = () => {
                if (compact.matches) panel(profileButton, profileWindow, false);
                focusCell(finish);
            };
            list.appendChild(goal);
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
            name.textContent = taskHeading(task);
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
        title.textContent = taskHeading(task);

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
        top: 0, bottom: 0, left: 0, right: 0,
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

    moveConfirmButton.className = "move-primary";
    moveCancelButton.className = "move-secondary";
    moveActions.append(moveConfirmButton, moveCancelButton);

    moveWindow.appendChild(moveTitle);
    moveWindow.appendChild(moveDescription);
    const variants = document.createElement("section");
    variants.className = "move-variants";
    moveWindow.appendChild(variants);
    moveWindow.appendChild(moveError);
    moveWindow.appendChild(moveActions);

    moveOverlay.appendChild(moveWindow);
    document.body.appendChild(moveOverlay);

    function openMoveDialog(cellId, errorMessage = "") {

        variants.replaceChildren();
        pendingCellId = errorMessage ? null : String(cellId);

        moveError.textContent = errorMessage;

        if (errorMessage) {

            moveTitle.textContent = "Переход невозможен";
            moveDescription.textContent = "";

            moveConfirmButton.style.display = "none";
            moveCancelButton.textContent = "Закрыть";

        } else {

            loadTile(cellId);
            moveTitle.textContent = "Перейти на клетку?";

            moveDescription.textContent =
                `Вы действительно хотите перейти на клетку № ${cellId}?`;

            if (cellId === finish) {
                moveTitle.textContent = "Финиш · Сота " + cellId;
                moveDescription.textContent = "После перехода на эту соту маршрут закончится. Перейти?";
            }
            if (choices[cellId]) {
                moveTitle.textContent = "Сота " + cellId + " · Выберите задание";
                moveDescription.textContent = "После перехода изменить выбор нельзя.";
                for (const [id, text] of Object.entries(choices[cellId])) {
                    const label = document.createElement("label");
                    const radio = document.createElement("input");
                    radio.type = "radio";
                    radio.name = "variant";
                    radio.value = id;
                    radio.disabled = !text;
                    const description = document.createElement("span");
                    description.textContent = id + " · " + (text || "Задание недоступно");
                    label.append(radio, description);
                    variants.appendChild(label);
                }
            }
            const plan = routes[cellId];
            if (currentCellId === null && plan) {
                if (!choices[cellId]) moveTitle.textContent = "Старт · Сота " + cellId;
                moveDescription.textContent = "Ваш финиш — сота " + plan.finish +
                    ". Кратчайший маршрут — " + plan.length + " сот, включая старт и финиш." +
                    (choices[cellId] ? " После перехода изменить задание нельзя." : "");
            }
            moveConfirmButton.style.display = "block";
            moveCancelButton.textContent = "Передумать";
        }

        moveOverlay.style.display = "flex";
        (errorMessage ? moveCancelButton : moveConfirmButton).focus();
    }

    function closeMoveDialog() {

        if (moveConfirmButton.disabled) return;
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
        if (!approved) {
            openMoveDialog("", waiting);
            moveTitle.textContent = "Ждём одобрения";
            return;
        }

        const targetCellId = String(
            target.getAttribute("data-cell-id")
        );

        if (targetCellId === currentCellId || visitedCells.has(targetCellId)) {
            const task = playerTasks.find(t => String(t.cell_id) === targetCellId);
            if (task) selectTask(task, true);
            return;
        }

        if (currentCellId === null) {

            openMoveDialog(targetCellId, starts.has(targetCellId) ? "" :
                "Здесь нельзя начать маршрут. Выберите подсвеченную соту.");
            return;
        }

        if (currentCellId === finish) {
            openMoveDialog(targetCellId, "Вы уже достигли финиша.");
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

    // Обе стороны принадлежат одной соте. Перемещение и поворот независимы.
    async function revealTask(id, task, image) {
        const cell = hexagons.get(id);
        const dialog = document.createElement("dialog");
        dialog.className = "task-reveal";
        dialog.setAttribute("aria-labelledby", "reveal-heading");
        dialog.innerHTML = `
            <div class="tile-flight">
                <div class="tile-turn">
                    <div class="tile-side tile-front" aria-hidden="true"><div></div></div>
                    <div class="tile-side tile-back">
                        <div class="tile-content">
                            <small></small>
                            <section tabindex="0">
                                <h2 id="reveal-heading"></h2>
                                <p></p>
                            </section>
                            <button type="button" class="move-primary" disabled>ОК</button>
                        </div>
                    </div>
                </div>
            </div>`;
        const flight = dialog.querySelector(".tile-flight");
        const turn = dialog.querySelector(".tile-turn");
        const front = dialog.querySelector(".tile-front div");
        if (image) {
            paintTile(front, id, image);
        } else {
            // При сбое загрузки нарезки остаётся фрагмент карты.
            paintCell(front, id);
            if (art) front.style.backgroundImage = getComputedStyle(
                byId("game-map")
            ).getPropertyValue("--landscape");
        }
        dialog.querySelector("small").textContent = "Сота " + id;
        dialog.querySelector("h2").textContent = taskHeading(task);
        dialog.querySelector("p").textContent = task.task_text || "Текст задания отсутствует.";
        const ok = dialog.querySelector("button");
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        function origin() {
            const box = cell.getBoundingClientRect();
            const tile = flight.getBoundingClientRect();
            const dx = box.left + box.width / 2 - tile.left - tile.width / 2;
            const dy = box.top + box.height / 2 - tile.top - tile.height / 2;
            return "translate(" + dx + "px," + dy + "px) scale(" + box.width / tile.width + ")";
        }
        async function animate(node, frames, duration) {
            if (reduce || !node.animate) return;
            const motion = node.animate(frames, {duration, easing:"cubic-bezier(.36,.03,.19,1)"});
            await motion.finished;
        }
        document.body.appendChild(dialog);
        try {
            dialog.addEventListener("cancel", e => e.preventDefault());
            dialog.showModal();
            cell.classList.add("lifted-cell");
            await animate(flight, [{transform:origin()}, {transform:"translate(0,0) scale(1)"}], 620);
            if (!reduce) await new Promise(resolve => setTimeout(resolve, 180));
            turn.style.transform = "rotateY(180deg)";
            await animate(turn, [{transform:"rotateY(0deg)"}, {transform:"rotateY(180deg)"}], 580);
            ok.disabled = false;
            ok.focus({preventScroll:true});
            await new Promise(resolve => ok.addEventListener("click", resolve, {once:true}));
            ok.disabled = true;
            turn.style.transform = "rotateY(0deg)";
            await animate(turn, [{transform:"rotateY(180deg)"}, {transform:"rotateY(0deg)"}], 400);
            dialog.classList.add("returning");
            await animate(flight, [{transform:"translate(0,0) scale(1)"}, {transform:origin()}], 510);
        } finally {
            cell.classList.remove("lifted-cell");
            dialog.remove();
        }
    }

    moveConfirmButton.addEventListener("click", async function () {
        if (!pendingCellId || moveConfirmButton.disabled) return;
        const id = pendingCellId;
        const variant = variants.querySelector("input:checked")?.value || "";
        if (choices[id] && !variant) {
            moveError.textContent = "Выберите один из двух вариантов.";
            return;
        }
        const inputs = variants.querySelectorAll("input:not(:disabled)");
        inputs.forEach(input => input.disabled = true);
        moveConfirmButton.disabled = moveCancelButton.disabled = true;
        moveConfirmButton.textContent = "Сохранение...";
        moveError.textContent = "";
        let state, image;
        try {
            const endpoint = currentCellId === null ? "/api/player/select-cell" : "/api/player/move";
            state = await apiRequest(endpoint, {
                method: "POST",
                body: JSON.stringify({cell_id:id, variant})
            });
            moveConfirmButton.textContent = "Открываем...";
            image = await Promise.race([
                loadTile(id),
                new Promise(resolve => setTimeout(() => resolve(null), 3000))
            ]);
        } catch (error) {
            moveError.textContent = error.message;
            return;
        } finally {
            moveConfirmButton.disabled = moveCancelButton.disabled = false;
            moveConfirmButton.textContent = "Перейти";
            inputs.forEach(input => input.disabled = false);
        }
        closeMoveDialog();
        // Ход уже сохранён. Ошибка анимации не должна приводить к повторной записи.
        const task = state.tasks.find(item => String(item.cell_id) === id);
        try {
            if (task) await revealTask(id, task, image);
        } catch (error) {
            console.error("Не удалось показать карточку задания", error);
        }
        applyPlayerState(state);
        switchProfileTab("tasks");
        if (currentTask) selectTask(currentTask, true);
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

            const name = profileName(master.name || "Мастер", master.vk);
            name.classList.add("player-list-name");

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
        setFrameColor(color);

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

