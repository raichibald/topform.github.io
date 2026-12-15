(() => {
    "use strict";

    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Header border once the page scrolls.
    const header = document.querySelector(".site-header");
    const onScroll = () => header.classList.toggle("scrolled", window.scrollY > 8);
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });

    // Privacy and terms pages: start the table of contents collapsed on phones.
    const toc = document.querySelector("details.toc");
    if (toc && matchMedia("(max-width: 719px)").matches) toc.open = false;

    // Reveal on scroll.
    const reveals = document.querySelectorAll(".reveal");
    if ("IntersectionObserver" in window && !reduceMotion) {
        const io = new IntersectionObserver(
            (entries) => {
                for (const e of entries) {
                    if (e.isIntersecting) {
                        e.target.classList.add("in");
                        io.unobserve(e.target);
                    }
                }
            },
            { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
        );
        reveals.forEach((el, i) => {
            el.style.transitionDelay = `${(i % 3) * 70}ms`;
            io.observe(el);
        });
    } else {
        reveals.forEach((el) => el.classList.add("in"));
    }

    // Hero: crossfade through the real screens.
    const heroImgs = [...document.querySelectorAll("#hero-screens img")];
    if (heroImgs.length > 1 && !reduceMotion) {
        let i = 0;
        setInterval(() => {
            if (document.hidden) return;
            heroImgs[i].classList.remove("on");
            i = (i + 1) % heroImgs.length;
            heroImgs[i].classList.add("on");
        }, 3600);
    }

    // Support button: the address is only assembled on click, so it isn't sitting in the page source.
    document.querySelectorAll("[data-mail]").forEach((a) => {
        a.addEventListener("click", (e) => {
            e.preventDefault();
            location.href = `mailto:${["saripo.raitis", "gmail.com"].join("@")}?subject=Topform%20support`;
        });
    });

    // Gallery arrows.
    const track = document.querySelector(".gallery-track");
    if (track) {
        const step = () => Math.max(track.clientWidth * 0.7, 280);
        const go = (dir) => track.scrollBy({ left: dir * step(), behavior: reduceMotion ? "auto" : "smooth" });
        document.getElementById("g-prev").addEventListener("click", () => go(-1));
        document.getElementById("g-next").addEventListener("click", () => go(1));
    }

    // How it works: a morning's score, built row by row on the app's contour hill.
    const canvas = document.getElementById("demo-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const scoreEl = document.getElementById("demo-score");
    const captionEl = document.getElementById("demo-caption");
    const rowsEl = document.getElementById("demo-rows");

    const MORNINGS = [
        { normal: 68, band: "Push", advice: "a good day for a hard session", rows: [["HRV", 16], ["Resting HR", 3], ["Load", 2], ["Sleep", 1]] },
        { normal: 71, band: "Easy", advice: "keep it light today", rows: [["Sleep", -9], ["HRV", -6], ["Resting HR", -4], ["Load", 2]] },
        { normal: 66, band: "Steady", advice: "a normal training day", rows: [["HRV", 5], ["Sleep", 3], ["Breathing", 1], ["Load", -2]] },
        { normal: 70, band: "Rest", advice: "make today a rest day", rows: [["HRV", -14], ["Resting HR", -9], ["Sleep", -8], ["Temperature", -4]] },
    ];
    const FIRST_ROW = 1100; // ms before the first row
    const ROW_GAP = 1050; // ms between rows
    const SETTLE = 650; // ms for the number to reach each new total
    const HOLD = 3400; // ms the finished morning stays on screen

    // Band colours from the app's design system, as stops along the score.
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const LIGHT = [[0, hex("#FF5C8A")], [30, hex("#FF5C8A")], [50, hex("#FFB443")], [70, hex("#3FE0D0")], [88, hex("#C6FF3D")], [100, hex("#C6FF3D")]];
    const DEEP = [[0, hex("#B44BFF")], [30, hex("#B44BFF")], [50, hex("#FF6A3D")], [70, hex("#3B8CFF")], [88, hex("#2BF0A0")], [100, hex("#2BF0A0")]];
    const BAND = { Push: "#C6FF3D", Steady: "#3FE0D0", Easy: "#FFB443", Rest: "#FF5C8A" };
    const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const along = (stops, s) => {
        for (let i = 1; i < stops.length; i++) {
            if (s <= stops[i][0]) {
                const [s0, c0] = stops[i - 1];
                const [s1, c1] = stops[i];
                return mix(c0, c1, (s - s0) / (s1 - s0 || 1));
            }
        }
        return stops[stops.length - 1][1];
    };
    const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

    // A fixed set of low harmonics gives every ring the same hill shape, drifting slowly.
    const RINGS = 15;
    const POINTS = 72;
    const TAU = Math.PI * 2;
    const HARM = [
        [2, 0.055, 0.6, 0.00011],
        [3, 0.04, 2.1, -0.00008],
        [4, 0.025, 4.0, 0.00013],
        [5, 0.014, 1.2, -0.00017],
    ];

    let size = 0;
    let shown = 68;
    let from = 68;
    let target = 68;
    let movedAt = 0;
    let pulse = 0;
    let morning = 0;
    let rowIndex = 0;
    let nextAt = 0;
    let phase = "rows";
    let lastT = 0;
    let raf = 0;

    function resize() {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        size = rect.width;
        canvas.width = canvas.height = Math.round(size * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function draw(t) {
        const s = Math.max(0, Math.min(100, shown));
        const light = along(LIGHT, s);
        const deep = along(DEEP, s);
        const cx = size * 0.5;
        const cy = size * 0.41;
        const outer = size * (0.3 + 0.16 * (s / 100)) * (1 + pulse * 0.02);
        const inner = size * 0.035;
        ctx.clearRect(0, 0, size, size);

        const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, outer * 1.35);
        glow.addColorStop(0, rgba(light, 0.2 + pulse * 0.1));
        glow.addColorStop(1, rgba(deep, 0));
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, size, size);

        for (let k = RINGS - 1; k >= 0; k--) {
            const f = k / (RINGS - 1); // 0 summit .. 1 foot of the hill
            const r = inner + (outer - inner) * Math.pow(f, 1.05);
            const amp = 0.35 + 0.95 * f;
            const ox = size * 0.025 * (1 - f);
            const oy = -size * 0.02 * (1 - f);
            ctx.beginPath();
            for (let i = 0; i <= POINTS; i++) {
                const a = (i / POINTS) * TAU;
                let w = 0;
                for (const [j, A, ph, sp] of HARM) w += A * amp * Math.sin(j * a + ph + k * 0.17 * j + t * sp * j);
                const rr = r * (1 + w);
                const x = cx + ox + rr * Math.cos(a);
                const y = cy + oy + rr * Math.sin(a);
                i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
            }
            const c = mix(light, deep, Math.pow(f, 0.8));
            const alpha = Math.min(1, 0.95 - 0.55 * f + pulse * 0.15);
            ctx.strokeStyle = rgba(c, alpha * 0.18);
            ctx.lineWidth = 6;
            ctx.stroke();
            ctx.strokeStyle = rgba(c, alpha);
            ctx.lineWidth = 1.6 - 0.6 * f;
            ctx.stroke();
        }
    }

    function setScore(v) {
        shown = v;
        scoreEl.textContent = String(Math.round(v));
    }

    function startMorning(t) {
        const m = MORNINGS[morning];
        rowsEl.textContent = "";
        captionEl.innerHTML = `<strong>${m.normal}</strong> · your normal`;
        from = target = m.normal;
        setScore(m.normal);
        rowIndex = 0;
        phase = "rows";
        nextAt = t + FIRST_ROW;
    }

    function addRow(t) {
        const m = MORNINGS[morning];
        const [label, delta] = m.rows[rowIndex++];
        const li = document.createElement("li");
        li.className = delta >= 0 ? "up" : "down";
        li.innerHTML = `<span>${label}</span><b>${delta >= 0 ? "+" : "−"}${Math.abs(delta)}</b>`;
        rowsEl.appendChild(li);
        from = shown;
        target += delta;
        movedAt = t;
        pulse = 1;
    }

    function finish() {
        const m = MORNINGS[morning];
        captionEl.innerHTML = `<strong style="color:${BAND[m.band]}">${m.band}</strong> · ${m.advice}`;
    }

    function frame(t) {
        const dt = Math.min(t - lastT, 64);
        lastT = t;
        pulse = Math.max(0, pulse - dt / 700);

        const k = Math.min(1, (t - movedAt) / SETTLE);
        const eased = 1 - Math.pow(1 - k, 3);
        setScore(from + (target - from) * eased);

        if (t >= nextAt) {
            const m = MORNINGS[morning];
            if (phase === "rows" && rowIndex < m.rows.length) {
                addRow(t);
                nextAt = t + ROW_GAP;
            } else if (phase === "rows") {
                finish();
                phase = "hold";
                nextAt = t + HOLD;
            } else {
                morning = (morning + 1) % MORNINGS.length;
                startMorning(t);
            }
        }

        draw(t);
        raf = requestAnimationFrame(frame);
    }

    function start() {
        if (raf) return;
        lastT = performance.now();
        if (!nextAt) startMorning(lastT);
        raf = requestAnimationFrame(frame);
    }

    function stop() {
        cancelAnimationFrame(raf);
        raf = 0;
    }

    resize();
    addEventListener("resize", () => {
        resize();
        if (!raf) draw(performance.now());
    });

    if (reduceMotion) {
        // A finished Push morning, standing still.
        const m = MORNINGS[0];
        for (const [label, delta] of m.rows) {
            const li = document.createElement("li");
            li.className = "up";
            li.innerHTML = `<span>${label}</span><b>+${delta}</b>`;
            rowsEl.appendChild(li);
        }
        setScore(m.normal + m.rows.reduce((sum, r) => sum + r[1], 0));
        finish();
        draw(0);
        return;
    }

    draw(0);
    new IntersectionObserver((entries) => (entries[0].isIntersecting ? start() : stop()), { threshold: 0.2 }).observe(
        canvas
    );
})();
