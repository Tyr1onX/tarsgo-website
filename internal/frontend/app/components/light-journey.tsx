import { useEffect, useRef, useState } from "react";
import { teamHistoryYears as years } from "../data/team-history";
import { captions } from "./light-captions";
import "./light-journey.css";
const marks = {
  play: "M7 4L20 12 7 20Z",
  pause: "M8 5V19M16 5V19",
  replay: "M4 10a8.2 8.2 0 1 1 1 7M4 4v6h6",
  light: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 4v16M15 7v10M18 10v4",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  zoom: "M17 10a7 7 0 1 0-14 0 7 7 0 1 0 14 0M15 15l6 6M7 10h6M10 7v6",
  back: "M4 4h6v6M10 4L3 11M20 20h-6v-6M14 20l7-7",
  next: "M3 12h18m-7-7 7 7-7 7",
  leaf: "M12 22Q11 14 2 11Q2 3 10 2L12 6 14 2Q22 4 22 11Q13 14 12 22ZM12 19L6 6M12 19L18 6M12 19V6",
};
function Mark({ name }: { name: keyof typeof marks }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "pause" ? 3 : 1.55}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={marks[name]} />
    </svg>
  );
}
const last = years.length + 1;
export function LightJourney({ enlarge }: { enlarge: (year: number) => void }) {
  const root = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const inspect = useRef(() => {});
  const [playing, setPlaying] = useState(false);
  const playback = useRef(() => {});
  const [paused, setPaused] = useState(false);
  const toggle = useRef(() => {});
  const [index, setIndex] = useState(0);
  const [fallback, setFallback] = useState(false);
  const [ready, setReady] = useState(false);
  const entry = years[index - 1];
  function seek(i: number) {
    const el = root.current!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({
      top:
        el.getBoundingClientRect().top +
        ((el.offsetHeight - el.firstElementChild!.clientHeight) * i) /
          (last + 0.45),
      behavior: reduced ? "instant" : "smooth",
    });
  }
  useEffect(() => {
    const el = root.current!,
      stage = el.firstElementChild as HTMLElement;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let painter: import("./light-vault").Vault | undefined,
      active = false,
      dead = false,
      pending = false,
      frame = 0;
    let close = false,
      detail = 0,
      stopped = false,
      elapsed = 0,
      previous = 0,
      timer = 0,
      progressValue = 0,
      target = 0,
      initialized = false,
      displayed = -1;
    // Drive the same native scroll position as manual navigation. No wheel capture.
    let autoFrame = 0,
      running = false,
      started = false,
      clock = 0,
      hold = 0,
      cursor = 0,
      expected = window.scrollY;
    function stop() {
      if (!running) return;
      running = false;
      cancelAnimationFrame(autoFrame);
      setPlaying(false);
    }
    function advance(now: number) {
      if (!running || dead || !active || document.hidden) return;
      if (Math.abs(window.scrollY - expected) > 1) {
        stop();
        return;
      }
      const dt = clock ? Math.min(80, now - clock) : 0;
      clock = now;
      if (hold > 0) hold -= dt;
      else {
        const next = Math.floor(cursor) + 1;
        cursor = Math.min(next, cursor + dt / 3600);
        const step = (el.offsetHeight - stage.clientHeight) / (last + 0.45);
        window.scrollBy({
          top: el.getBoundingClientRect().top + step * cursor,
          behavior: "instant",
        });
        expected = window.scrollY;
        if (cursor >= last) {
          stop();
          return;
        }
        if (cursor === next) hold = cursor === 7 ? 7200 : 5200;
      }
      autoFrame = requestAnimationFrame(advance);
    }
    function play() {
      if (!painter || motion.matches || running) return;
      const step = (el.offsetHeight - stage.clientHeight) / (last + 0.45);
      cursor = Math.max(0, -el.getBoundingClientRect().top / step);
      if (cursor >= last - 0.5) {
        cursor = 0;
        window.scrollBy({
          top: el.getBoundingClientRect().top,
          behavior: "instant",
        });
      }
      if (close) inspect.current();
      if (stopped) toggle.current();
      expected = window.scrollY;
      clock = 0;
      hold =
        cursor < 0.01
          ? 3800
          : Math.abs(cursor - Math.round(cursor)) < 0.12
            ? 2200
            : 0;
      if (hold) cursor = Math.round(cursor);
      running = true;
      setPlaying(true);
      autoFrame = requestAnimationFrame(advance);
    }
    playback.current = () => (running ? stop() : play());
    function interact(e: Event) {
      if (
        e.type === "click" &&
        e.target instanceof Element &&
        e.target.closest(".lj-play")
      )
        return;
      if (
        e instanceof KeyboardEvent &&
        ![
          "ArrowDown",
          "ArrowUp",
          "PageDown",
          "PageUp",
          "Home",
          "End",
          " ",
        ].includes(e.key)
      )
        return;
      if (
        e instanceof KeyboardEvent &&
        e.key === " " &&
        e.target instanceof HTMLButtonElement
      )
        return;
      started = true;
      stop();
    }
    const inputs = ["wheel", "touchmove", "keydown", "click"];
    for (const type of inputs)
      window.addEventListener(type, interact, { capture: true, passive: true });
    // Scroll and ambient ticks share one frame. Idle ticks never update React or measure scroll.
    function paint(now: number) {
      frame = 0;
      clearTimeout(timer);
      if (!active || document.hidden) return;
      const dt = previous ? Math.min(64, now - previous) : 16;
      if (!stopped) elapsed += dt / 1000;
      previous = now;
      const gap = target - progressValue;
      if (!initialized || motion.matches || Math.abs(gap) < 0.001)
        progressValue = target;
      else progressValue += gap * (1 - Math.exp(-dt / 64));
      initialized = true;
      const current = Math.round(progressValue);
      if (displayed !== current) {
        displayed = current;
        setIndex(current);
      }
      if (!painter) return;
      const distance = Number(close) - detail;
      detail =
        Math.abs(distance) < 0.001
          ? Number(close)
          : detail + distance * (1 - Math.exp(-dt / 148));
      painter.paint(
        progressValue,
        elapsed,
        stage.clientWidth,
        stage.clientHeight,
        detail,
      );
      if (progressValue !== target || detail !== Number(close))
        frame = requestAnimationFrame(paint);
      else if (!stopped)
        timer = window.setTimeout(
          () => {
            if (!frame) frame = requestAnimationFrame(paint);
          },
          stage.clientWidth < 760 ? 40 : 26,
        );
    }
    inspect.current = () => {
      close = !close;
      setNear(close);
      queue();
    };
    toggle.current = () => {
      stopped = !stopped;
      previous = 0;
      setPaused(stopped);
      queue();
    };
    function draw(now: number) {
      frame = 0;
      if (!active || document.hidden) return;
      const progress = Math.max(
        0,
        Math.min(
          last,
          (-el.getBoundingClientRect().top * (last + 0.45)) /
            Math.max(1, el.offsetHeight - stage.clientHeight),
        ),
      );
      // Leave a reading plateau on both sides of each leaf.
      const base = Math.floor(progress);
      const fraction = Math.max(
        0,
        Math.min(1, (progress - base - 0.12) / 0.76),
      );
      target = base + fraction * fraction * (3 - 2 * fraction);
      if (close && (target > 0.001 || motion.matches)) {
        close = false;
        setNear(false);
      }
      paint(now);
    }
    function queue() {
      if (frame) cancelAnimationFrame(frame);
      if (active && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function sync() {
      previous = 0;
      clearTimeout(timer);
      cancelAnimationFrame(autoFrame);
      clock = 0;
      if (!active || motion.matches) stop();
      else if (running && !document.hidden)
        autoFrame = requestAnimationFrame(advance);
      if (motion.matches) {
        started = true;
        painter?.dispose();
        painter = undefined;
        setReady(false);
      } else if (active && !pending && !painter && !document.hidden) {
        pending = true;
        import("./light-vault")
          .then(({ createVault }) => {
            if (!dead && !motion.matches) {
              painter = createVault(stage.querySelector("canvas")!, queue);
              setReady(true);
              if (!started && active && window.scrollY < 2 && !location.hash) {
                started = true;
                play();
              }
              queue();
            }
          })
          .catch(() => {
            if (!dead) setFallback(true);
          })
          .finally(() => {
            pending = false;
          });
      }
      queue();
    }
    const observer = new IntersectionObserver(([e]) => {
      active = e.isIntersecting;
      sync();
    });
    observer.observe(stage);
    window.addEventListener("scroll", queue, { passive: true });
    window.addEventListener("resize", queue);
    motion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      dead = true;
      cancelAnimationFrame(autoFrame);
      for (const type of inputs)
        window.removeEventListener(type, interact, true);
      clearTimeout(timer);
      observer.disconnect();
      cancelAnimationFrame(frame);
      painter?.dispose();
      window.removeEventListener("scroll", queue);
      window.removeEventListener("resize", queue);
      motion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return (
    <section className="lj" ref={root} aria-label="溯光 · 团队历程">
      <div className="lj-stage" data-bound={ready}>
        {!fallback && <canvas aria-hidden="true" />}
        <header>
          <h1>
            <Mark name="leaf" />
            溯光<span>团队历程</span>
          </h1>
          <div className="lj-controls">
            {ready && (
              <button className="lj-play" onClick={() => playback.current()}>
                <Mark
                  name={playing ? "pause" : index === last ? "replay" : "play"}
                />
                {playing
                  ? "暂停翻页"
                  : index === last
                    ? "重新播放"
                    : "自动翻页"}
              </button>
            )}
            {!fallback && (
              <button className="lj-pause" onClick={() => toggle.current()}>
                <Mark name="light" />
                {paused ? "继续光影" : "暂停光影"}
              </button>
            )}
          </div>
          <a href="#achievements">
            <Mark name="book" />
            完整档案
          </a>
        </header>
        <div className="lj-shot" data-year={entry?.year}>
          <div className={ready ? "sr-only" : "lj-summary"} aria-live="polite">
            {entry
              ? entry.year + " · " + captions[entry.year]
              : index
                ? "未完待续"
                : "溯光"}
          </div>
          {entry?.image && (
            <button
              className={ready ? "lj-zoom" : "lj-film"}
              aria-label={"放大：" + entry.image.alt}
              onClick={() => enlarge(entry.year)}
            >
              {!ready && <img src={entry.image.src} alt={entry.image.alt} />}
            </button>
          )}
          {ready && entry && (
            <p className="lj-mobile-caption">{captions[entry.year]}</p>
          )}
          <div className="lj-links">
            {entry ? (
              <>
                {entry.image && (
                  <button onClick={() => enlarge(entry.year)}>
                    <Mark name="zoom" />
                    放大照片
                  </button>
                )}
                <a href={"#team-history-" + entry.year}>
                  <Mark name="book" />
                  {entry.year} 档案与来源
                </a>
              </>
            ) : index ? (
              <>
                <a href="/robots">
                  机器人展厅
                  <Mark name="next" />
                </a>
                <a href="/join">
                  加入我们
                  <Mark name="next" />
                </a>
              </>
            ) : (
              <>
                {ready && (
                  <button aria-pressed={near} onClick={() => inspect.current()}>
                    <Mark name={near ? "back" : "zoom"} />
                    {near ? "返回全景" : "近看折金"}
                  </button>
                )}
                <button onClick={() => seek(1)}>
                  翻开档案
                  <Mark name="next" />
                </button>
              </>
            )}
          </div>
        </div>
        <nav aria-label="前往篇章">
          <span
            className="lj-thread"
            aria-hidden="true"
            style={{ width: ((index + 0.5) * 100) / (last + 1) + "%" }}
          />
          {["序", ...years.map((y) => y.year), "续"].map((n, i) => (
            <button
              key={n}
              aria-current={index === i ? "step" : undefined}
              onClick={() => seek(i)}
            >
              {n}
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}
