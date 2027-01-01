document.addEventListener("DOMContentLoaded", function () {
    let selectedId = null;
    const { byId, hexagons, compact, focusCell, paintCell } = createJourneyMap(event => {
        const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest(".hex-cell");
        if (cell) showCell(cell.dataset.cellId);
        else toggleDetail(false);
    }, () => selectedId);
    setFrameColor(byId("game-map").dataset.color);
    const detail = byId("detail");
    const detailButton = byId("detail-toggle");
    const card = byId("task-card");
    const cache = new Map();

    const profileButton = document.getElementById(
        "master-profile-button"
    );

    const profileWindow = document.getElementById(
        "master-profile-window"
    );

    const mainTabs = document.querySelectorAll(
        ".master-profile-main-tab"
    );

    const mainPanels = document.querySelectorAll(
        ".master-profile-main-panel"
    );

    const subTabs = document.querySelectorAll(
        ".master-profile-subtab"
    );

    const subPanels = document.querySelectorAll(
        ".master-profile-subpanel"
    );

    const playersPanel = document.querySelector(
        '.master-profile-main-panel[data-main-panel="players"]'
    );

    const tasksPanel = document.querySelector(
        '.master-profile-subpanel[data-subpanel="list"]'
    );

    let tasksLoaded = false;
    let tasksLoading = false;

    let playersLoaded = false;
    let playersLoading = false;

    function toggleProfile(open) {
        profileWindow.classList.toggle("visible", open);
        profileButton.setAttribute("aria-expanded", String(open));
        if (open && compact.matches) toggleDetail(false);
        if (open && !playersLoaded) loadPlayers();
    }

    function toggleDetail(open) {
        detail.classList.toggle("visible", open);
        detailButton.setAttribute("aria-expanded", String(open));
        if (open && compact.matches) toggleProfile(false);
    }

    async function showCell(id, center = false) {
        id = String(id);
        const cell = hexagons.get(id);
        if (!cell) return;
        hexagons.get(selectedId)?.classList.remove("selected");
        selectedId = id;
        cell.classList.add("selected");
        if (center) focusCell(id);
        detailButton.hidden = byId("home-cell").hidden = false;
        detailButton.textContent = "Сота " + id;
        paintCell(byId("cell-picture"), id);
        byId("cell-picture").setAttribute("aria-label", detailButton.textContent);
        const {column, row} = cell.dataset;
        const title = document.createElement("h2");
        title.className = "player-task-title";
        title.textContent = "Сота " + id;
        const position = document.createElement("small");
        position.textContent = "Столбец " + column + " · Строка " + row;
        const text = document.createElement("div");
        text.className = "player-task-text";
        text.textContent = "Загружаем задание…";
        card.replaceChildren(title, position, text);
        detail.scrollTop = 0;
        toggleDetail(true);
        try {
            if (!cache.has(id)) {
                const response = await fetch('/api/cells/' + column + '/' + row);
                const result = await response.json();
                if (!response.ok || !result.success) throw new Error(result.error || "Ошибка загрузки");
                cache.set(id, result.cell);
            }
            const data = cache.get(id);
            title.textContent = data.task_title || "Сота " + id;
            text.textContent = data.task || "Задание отсутствует.";
        } catch (error) {
            text.textContent = error.message + " Выберите соту ещё раз.";
        }
    }

    function cellLink(task) {
        const id = String(task.cell_id);
        const link = document.createElement("button");
        link.className = "task-row";
        link.disabled = !hexagons.has(id);
        const thumb = document.createElement("span");
        thumb.className = "thumb";
        thumb.textContent = id;
        paintCell(thumb, id);
        const label = document.createElement("strong");
        label.textContent = task.task_title || "Сота " + id;
        const info = document.createElement("small");
        info.textContent = link.disabled ? "Вне текущей карты" : "Показать на карте";
        link.append(thumb, label, info);
        link.onclick = () => showCell(id, true);
        return link;
    }

    // Review cards retain their own accept, reject and return handlers.
    document.addEventListener("master-card", event => {
        const {card, task} = event.detail;
        card.prepend(cellLink(task));
    });
    document.addEventListener("review-changed", () => { playersLoaded = false; });
    detailButton.onclick = () => toggleDetail(!detail.classList.contains("visible"));
    profileButton.onclick = () => toggleProfile(!profileWindow.classList.contains("visible"));
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") toggleDetail(false);
    });


    // --------------------------------
    // ОТРИСОВКА СПИСКА ИГРОКОВ
    // --------------------------------

    function renderPlayers(players) {

        playersPanel.replaceChildren();

        const list = document.createElement("div");
        list.className = "player-list";

        if (!players.length) {

            const emptyMessage = document.createElement("div");

            emptyMessage.className = "player-list-empty";
            emptyMessage.textContent = "Других игроков пока нет.";

            list.appendChild(emptyMessage);
            playersPanel.appendChild(list);

            return;
        }

        players.forEach(function (player) {

            const item = document.createElement("div");
            item.className = "player-list-item";

            const identity = document.createElement("div");
            identity.className = "player-list-identity";

            if (player.is_master) {

                const masterBadge = document.createElement("span");

                masterBadge.className = "player-master-badge";
                masterBadge.textContent = "М";
                masterBadge.title = "Мастер";

                identity.appendChild(masterBadge);

            } else {

                const colorDot = document.createElement("span");

                colorDot.className = "player-color-dot";

                const playerColor = String(
                    player.color || "#ffffff"
                ).trim();

                if (
                    window.CSS &&
                    CSS.supports("color", playerColor)
                ) {
                    colorDot.style.backgroundColor = playerColor;
                } else {
                    colorDot.style.backgroundColor = "#ffffff";
                }

                colorDot.title = "Цвет игрока";

                identity.appendChild(colorDot);
            }

            const name = document.createElement("span");

            name.className = "player-list-name";
            name.textContent = player.name;

            identity.appendChild(name);

            item.appendChild(identity);

            // У мастеров счётчики не отображаются.

            if (!player.is_master) {

                const counts = document.createElement("div");
                counts.className = "player-task-counts";

                // Сданные и принятые задания.

                const acceptedCount = document.createElement("span");

                acceptedCount.className = "player-accepted-count";
                acceptedCount.textContent = player.accepted_count ?? 0;
                acceptedCount.title = "Все сданные задания";

                // Сданные, но ещё не принятые задания.

                const pendingCount = document.createElement("span");

                pendingCount.className = "player-pending-count";
                pendingCount.textContent = player.pending_count ?? 0;
                pendingCount.title = "Отклонённые задания";

                counts.appendChild(acceptedCount);
                counts.appendChild(pendingCount);

                item.appendChild(counts);
            }

            list.appendChild(item);
        });

        playersPanel.appendChild(list);
    }


    // --------------------------------
    // ЗАГРУЗКА СПИСКА ИГРОКОВ
    // --------------------------------

    async function loadPlayers() {

        if (playersLoading) return;

        playersLoading = true;

        playersPanel.replaceChildren();

        const loadingMessage = document.createElement("div");

        loadingMessage.className = "player-list-message";
        loadingMessage.textContent = "Загрузка игроков...";

        playersPanel.appendChild(loadingMessage);

        try {

            const response = await fetch("/api/players");

            const data = await response.json();

            if (!response.ok || !data.success) {

                throw new Error(
                    data.error || `Ошибка сервера: ${response.status}`
                );
            }

            renderPlayers(data.players);

            playersLoaded = true;

        } catch (error) {

            console.error("Ошибка загрузки игроков:", error);

            playersPanel.replaceChildren();

            const errorMessage = document.createElement("div");

            errorMessage.className = "player-list-message";
            errorMessage.textContent =
                "Не удалось загрузить список игроков.";

            playersPanel.appendChild(errorMessage);

        } finally {

            playersLoading = false;
        }
    }

    // --------------------------------
    // ОТРИСОВКА СПИСКА ЗАДАНИЙ
    // --------------------------------

    function renderTasks(tasks) {

        tasksPanel.replaceChildren();

        const list = document.createElement("div");
        list.className = "task-list";

        if (!tasks.length) {

            const emptyMessage = document.createElement("div");

            emptyMessage.className = "task-list-message";
            emptyMessage.textContent = "Список заданий пока пуст.";

            list.appendChild(emptyMessage);
            tasksPanel.appendChild(list);

            return;
        }


        tasks.forEach(task => {
            const item = cellLink(task);
            cache.set(String(task.cell_id), task);
            item.querySelector("small").textContent = task.task;
            list.appendChild(item);
        });
        tasksPanel.appendChild(list);
    }

    async function loadTasks() {

        if (tasksLoading || tasksLoaded) return;

        tasksLoading = true;

        tasksPanel.replaceChildren();

        const loadingMessage = document.createElement("div");
        loadingMessage.className = "task-list-message";
        loadingMessage.textContent = "Загружаем список заданий...";

        tasksPanel.appendChild(loadingMessage);



        try {
            const response = await fetch("/api/tasks");

            const data = await response.json();

            if (!response.ok || !data.success) {

                throw new Error(
                    data.error || `Ошибка сервера: ${response.status}`
                );
            }

            renderTasks(data.tasks);

            tasksLoaded = true;

        } catch (error) {

            console.error("Ошибка загрузки списка заданий:", error);

            tasksPanel.replaceChildren();

            const errorMessage = document.createElement("div");

            errorMessage.className = "task-list-message";
            errorMessage.textContent =
                "Не удалось загрузить список заданий.";

            tasksPanel.appendChild(errorMessage);

        } finally {

            tasksLoading = false;
        }
    }

    // --------------------------------
    mainTabs.forEach(function (tab) {

        tab.addEventListener("click", function () {

            const selectedTab = tab.dataset.mainTab;

            mainTabs.forEach(item => {
                item.classList.remove("active");
            });

            mainPanels.forEach(panel => {
                panel.classList.remove("active");
            });

            tab.classList.add("active");

            const selectedPanel = document.querySelector(
                `.master-profile-main-panel[data-main-panel="${selectedTab}"]`
            );

            if (selectedPanel) {
                selectedPanel.classList.add("active");
            }

            if (selectedTab === "players" && !playersLoaded) {
                loadPlayers();
            }

            if (selectedTab === "tasks" && !tasksLoaded) {

                const activeSubTab = document.querySelector(
                    ".master-profile-subtab.active"
                );

                if (
                    activeSubTab &&
                    activeSubTab.dataset.subtab === "list"
                ) {
                    loadTasks();
                }
            }



        });

    });


    // --------------------------------
    // ПЕРЕКЛЮЧЕНИЕ ПОДВКЛАДОК ЗАДАНИЙ
    // --------------------------------

    subTabs.forEach(function (tab) {

        tab.addEventListener("click", function () {

            const selectedTab = tab.dataset.subtab;

            subTabs.forEach(item => {
                item.classList.remove("active");
            });

            subPanels.forEach(panel => {
                panel.classList.remove("active");
            });

            tab.classList.add("active");

            const selectedPanel = document.querySelector(
                `.master-profile-subpanel[data-subpanel="${selectedTab}"]`
            );

            if (selectedPanel) {
                selectedPanel.classList.add("active");
            }

            if (selectedTab === "list" && !tasksLoaded) {
                loadTasks();
            }

        });

    });

    toggleProfile(!compact.matches);
    byId("master-logout-button").onclick = () => { window.location.href = "/logout"; };
});
