function isVKLink(vk) {
    return /^https:\/\/vk\.com\/[a-z0-9_.-]+$/i.test(vk || "");
}

function profileName(name, vk) {
    const linked = isVKLink(vk);
    const node = document.createElement(linked ? "a" : "span");
    node.textContent = name;
    if (linked) {
        node.href = vk;
        node.target = "_blank";
        node.rel = "noopener noreferrer";
        node.className = "vk-link";
        node.title = "Открыть страницу ВК";
    }
    return node;
}

// Shared geometry, preview crops and camera for both game roles.
function createJourneyMap(selectCellAtPointer, homeCell) {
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
    // Atlas_216/Hexagons: шесть последовательных сот в каждом файле, без уменьшения.
    const stripWidth = 6;
    let lastStrip;
    function loadTile(id) {
        if (!art || !cellCenters.has(String(id))) return Promise.resolve(null);
        const index = Number(id) - 1;
        const url = new URL("tiles/" + Math.floor(index / stripWidth) + ".webp?v=atlas920",
                            new URL(art, document.baseURI)).href;
        if (lastStrip?.url !== url) {
            const image = new Image();
            image.src = url;
            const ready = image.decode().then(() => image).catch(() => {
                if (lastStrip?.url === url) lastStrip = null;
                return null;
            });
            lastStrip = {url, ready};
        }
        return lastStrip.ready;
    }

    function paintTile(node, id, image) {
        const offset = (Number(id) - 1) % stripWidth;
        node.style.backgroundImage = 'url("' + image.src + '")';
        node.style.backgroundSize = (stripWidth * 100) + "% 100%";
        node.style.backgroundPosition = (100 * offset / (stripWidth - 1)) + "% 50%";
        node.style.backgroundRepeat = "no-repeat";
    }

    // CSS percentages place the preview within the image minus the visible tile.
    // Reuse the map's own SVG centers, including the offset of every second row.
    function paintCell(node, id) {
        const center = cellCenters.get(id);
        node.classList.toggle("cell-art", Boolean(center));
        if (node.id === "cell-picture") {
            node.dataset.tile = String(id);
            node.style.backgroundImage = "";
            loadTile(id).then(image => {
                if (image && node.dataset.tile === String(id)) paintTile(node, id, image);
            });
        }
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
        // Promise.all keeps byte order even when later requests finish first.
        async function readPart(url) {
            for (let attempt = 0; ; attempt++) {
                try {
                    const response = await fetch(url);
                    if (!response.ok) throw new Error("HTTP " + response.status);
                    return await response.arrayBuffer();
                } catch (error) {
                    if (attempt) throw error;
                    await new Promise(resolve => setTimeout(resolve, 600));
                }
            }
        }
        image.setAttribute("width", mapWidth);
        image.setAttribute("height", mapHeight);
        image.setAttribute("preserveAspectRatio", "none");
        image.addEventListener("error", () => setGrid(true));
        image.addEventListener("load", () => {
            map.classList.add("map-ready");
            map.style.setProperty("--landscape", 'url("' + image.getAttribute("href") + '")');
        });
        svg.appendChild(image);
        const parts = mapFrame.dataset.parts.split(" ");
        Promise.all(parts.map(readPart)).then(buffers => {
            // The same URL backs the SVG and CSS previews for this document.
            const blob = new Blob(buffers, {type: "image/webp"});
            image.setAttribute("href", URL.createObjectURL(blob));
        }).catch(error => {
            console.error("Не удалось загрузить карту", error);
            setGrid(true);
        });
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
    watchMapPlayers(svg, cellCenters);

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
    const minWidth = mapWidth / 3.5;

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
    function focusCell(id) {
        const center = cellCenters.get(String(id));
        if (!center) return fitMap();
        zoomAt(middle(), Math.min(1, mapWidth / (view.width * 2)));
        view.x = center.x - view.width / 2;
        view.y = center.y - view.height / 2;
        updateViewBox();
    }
    byId("home-cell").onclick = () => focusCell(homeCell());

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

        if (!dragging || event.button !== 0) return;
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


    return { byId, art, compact, paintCell, loadTile, paintTile, focusCell, hexagons, cellCenters,
        svgNS, trail, arrowHead, directionLayer, playerLayer };
}

function setFrameColor(color) {
    if (!/^#[a-f0-9]{6}$/i.test(color)) return;
    const rgb = color.slice(1).match(/../g).map(pair => parseInt(pair, 16));
    document.documentElement.style.setProperty("--player-rgb", rgb.join(", "));
}

// Both roles receive only other players, ordered by arrival at their current cell.
function watchMapPlayers(svg, centers) {
    const make = tag => document.createElementNS(svg.namespaceURI, tag);
    const layer = make("g");
    layer.classList.add("map-visitors");
    svg.append(layer);
    const tooltip = document.createElement("div");
    tooltip.className = "visitor-info";
    tooltip.hidden = true;
    tooltip.setAttribute("role", "group");
    tooltip.onfocusin = () => clearTimeout(hideTimer);
    document.body.append(tooltip);
    let active = null;
    let hideTimer;
    function hide() {
        clearTimeout(hideTimer);
        tooltip.hidden = true;
        active = null;
    }
    function later() {
        clearTimeout(hideTimer);
        hideTimer = setTimeout(hide, 180);
    }
    tooltip.onpointerenter = () => clearTimeout(hideTimer);
    tooltip.onpointerleave = later;
    document.addEventListener("pointerdown", e => {
        if (!tooltip.contains(e.target) && !e.target.closest(".visitor-dot")) hide();
    });
    document.addEventListener("keydown", e => { if (e.key === "Escape") hide(); });
    window.addEventListener("resize", hide);
    svg.addEventListener("wheel", hide);
    function show(dot, id, people) {
        clearTimeout(hideTimer);
        active = dot;
        const heading = document.createElement("strong");
        heading.textContent = "Сота №" + id;
        tooltip.replaceChildren(heading);
        for (const person of people) {
            const row = document.createElement("div");
            const swatch = document.createElement("i");
            swatch.style.backgroundColor = person.color;
            row.append(swatch, profileName(person.name, person.vk), " · Ход " + person.order);
            tooltip.append(row);
        }
        tooltip.hidden = false;
        tooltip.scrollTop = 0;
        const rect = dot.getBoundingClientRect();
        const left = rect.left - tooltip.offsetWidth - 5;
        const right = rect.right + 5;
        const above = rect.top - tooltip.offsetHeight - 4;
        const fitsRight = right + tooltip.offsetWidth < innerWidth - 6;
        const side = fitsRight || left > 6;
        const x = fitsRight && (!dot.nextElementSibling || left < 6) ? right : left;
        const y = side ? rect.top + rect.height / 2 - tooltip.offsetHeight / 2
            : (above > 6 ? above : rect.bottom + 4);
        tooltip.style.left = (side ? x : (innerWidth - tooltip.offsetWidth) / 2) + "px";
        tooltip.style.top = Math.max(6, Math.min(y, innerHeight - tooltip.offsetHeight - 6)) + "px";
    }
    function marker(id, people, x, y) {
        const grouped = people.length > 1;
        const direct = !grouped && isVKLink(people[0].vk) && people[0].vk;
        const dot = make(direct ? "a" : "g");
        if (direct) {
            dot.setAttribute("href", direct);
            dot.setAttribute("target", "_blank");
            dot.setAttribute("rel", "noopener noreferrer");
        }
        dot.classList.add("visitor-dot");
        dot.setAttribute("transform", "translate(" + x + " " + y + ")");
        dot.setAttribute("tabindex", "0");
        dot.setAttribute("role", direct ? "link" : "button");
        dot.setAttribute("aria-label", "Сота " + id + ". " + people.map(p => p.name + ", ход " + p.order).join(". "));
        const circle = make("circle");
        circle.setAttribute("r", grouped ? 6.5 : 5);
        circle.setAttribute("fill", grouped ? "#fff" : people[0].color);
        dot.append(circle);
        if (grouped) {
            const label = make("text");
            label.setAttribute("text-anchor", "middle");
            label.setAttribute("y", "2.4");
            label.setAttribute("font-size", Math.min(8, 19 / (1 + String(people.length).length)));
            label.textContent = "+" + people.length;
            dot.append(label);
        }
        const reveal = () => show(dot, id, people);
        dot.onpointerenter = e => { if (e.pointerType === "mouse" && !e.buttons) reveal(); };
        dot.onpointerleave = e => { if (e.pointerType === "mouse" && active === dot) later(); };
        dot.onfocus = reveal;
        dot.onblur = e => { if (active === dot && !tooltip.contains(e.relatedTarget)) later(); };
        dot.onpointerdown = e => { e.stopPropagation(); reveal(); };
        dot.onkeydown = e => {
            if (direct && e.key === "Enter") return;
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                reveal();
                tooltip.querySelector("a")?.focus();
            }
        };
        return dot;
    }

    const drawn = new Map();
    function draw(players) {
        const groups = new Map();
        for (const player of players) {
            const id = String(player.cell_id);
            if (!centers.has(id)) continue;
            if (!/^#[a-f0-9]{6}$/i.test(player.color)) player.color = "#ffffff";
            if (!groups.has(id)) groups.set(id, []);
            groups.get(id).push(player);
        }
        for (const [id, group] of drawn) {
            if (group.dataset.state === JSON.stringify(groups.get(id))) continue;
            if (active && group.contains(active)) hide();
            group.remove();
            drawn.delete(id);
        }
        for (const [id, people] of groups) {
            if (drawn.has(id)) continue;
            const {x, y} = centers.get(id);
            const group = make("g");
            group.dataset.state = JSON.stringify(people);
            group.dataset.cellId = id;
            const offset = people.length > 1 ? 8.5 : 0;
            group.append(marker(id, people.slice(0, 1), x - offset, y - 20));
            if (people.length > 1) group.append(marker(id, people.slice(1), x + offset, y - 20));
            layer.append(group);
            drawn.set(id, group);
        }
    }

    let timer, loading = false;
    async function refresh() {
        clearTimeout(timer);
        if (document.hidden || loading) return;
        loading = true;
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 12000);
        let delay = 2000;
        try {
            const response = await fetch("/api/map/players", {cache:"no-store", signal:controller.signal});
            if (response.status === 401) {
                draw([]);
                delay = 0;
                return;
            }
            if (!response.ok) throw new Error();
            const data = await response.json();
            draw(data.players);
            if (data.viewer) document.dispatchEvent(new CustomEvent("viewer-status", {detail:data.viewer}));
        } catch {
            // Keep the last known positions while the connection recovers.
            delay = 6000;
        } finally {
            clearTimeout(timeout);
            loading = false;
            if (delay && !document.hidden) timer = setTimeout(refresh, delay);
        }
    }
    document.addEventListener("visibilitychange", refresh);
    refresh();
}
