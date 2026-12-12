import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";
import "./home-hero.css";

const footage = 5.25;
const seal = 1.1;
const seenKey = "tarsgo-opening-seen";

function canOpen() {
  try {
    return !location.hash && !window.scrollY && sessionStorage.getItem(seenKey) !== "1";
  } catch {
    return false;
  }
}

export function HomeHero() {
  const [phase, setPhase] = useState<"initial" | "imprint" | "film" | "home">("initial");
  const heroVideoRef = useRef<HTMLVideoElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const opening = phase === "imprint" || phase === "film";

  function enter() {
    try {
      sessionStorage.setItem(seenKey, "1");
    } catch {
      /* Storage is optional. */
    }
    setPhase("home");
  }

  useLayoutEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    const video = heroVideoRef.current!;
    delete document.documentElement.dataset.homeOpening;
    const applyPreference = () => {
      if (motion.matches || saveData) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        setPhase("home");
      } else {
        video.src = "/assets/images/Video/hero-showreel-005cfe69.mp4";
        setPhase((current) => (current === "initial" && canOpen() ? "imprint" : "home"));
      }
    };
    applyPreference();
    motion.addEventListener("change", applyPreference);
    return () => {
      motion.removeEventListener("change", applyPreference);
      video.pause();
    };
  }, []);

  useEffect(() => {
    if (!opening) return;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") enter();
    }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [opening]);

  useEffect(() => {
    const video = heroVideoRef.current!;
    if (phase === "imprint") {
      const controller = new AbortController();
      const { signal } = controller;
      const fallback = () => {
        if (!signal.aborted) setPhase("home");
      };
      let deadline = window.setTimeout(fallback, 15000);
      const handoff = () => {
        deadline = window.setTimeout(fallback, 5000);
        video
          .play()
          .then(async () => {
            if (signal.aborted) return;
            // The prototype dissolves the parked seal into the same video at 6 opacity units/s.
            // Keep the final rendered frame over the playing video until the dissolve is complete.
            const fade = scroll.current!.animate(
              [{ opacity: 1 }, { opacity: 0 }],
              { duration: 1000 / 6, easing: "linear", fill: "forwards" },
            );
            signal.addEventListener("abort", () => fade.cancel(), { once: true });
            await fade.finished;
            if (!signal.aborted) setPhase("film");
          })
          .catch(fallback);
      };
      import("./home-imprint/imprint")
        .then(({ startImprint }) => {
          if (signal.aborted) return;
          clearTimeout(deadline);
          scroll.current!.focus({ preventScroll: true });
          startImprint(canvas.current!, scroll.current!, signal, handoff, fallback);
        })
        .catch(fallback);
      return () => {
        controller.abort();
        clearTimeout(deadline);
      };
    }
    if (phase === "film") {
      const deadline = window.setTimeout(() => setPhase("home"), 10000);
      return () => clearTimeout(deadline);
    }
    if (phase === "home" && video.readyState && video.currentTime < footage) {
      video.currentTime = footage;
    }
  }, [phase]);

  return (
    <section id="hero" className="public-home-hero" data-phase={phase}>
      <video
        ref={heroVideoRef}
        muted
        playsInline
        preload="metadata"
        aria-label="吉林大学吉甲大师双创基地宣传视频"
        onLoadedMetadata={(event) => {
          event.currentTarget.currentTime = phase === "imprint" ? seal : footage;
        }}
        onSeeked={(event) => {
          if (phase === "home") void event.currentTarget.play().catch(() => {});
        }}
        onPlaying={(event) => {
          event.currentTarget.dataset.playing = "true";
        }}
        onError={(event) => {
          delete event.currentTarget.dataset.playing;
          setPhase("home");
        }}
        onEmptied={(event) => {
          delete event.currentTarget.dataset.playing;
        }}
        onTimeUpdate={(event) => {
          if (phase === "film" && event.currentTarget.currentTime >= footage) enter();
        }}
        onEnded={(event) => {
          event.currentTarget.currentTime = footage;
        }}
      />
      {phase === "imprint" && (
        <div className="imprint-scroll" ref={scroll} tabIndex={0} aria-label="吉林大学吉甲大师战队 TARSGO · RoboMaster 机器人研发 · 合印·长白">
          <canvas ref={canvas} aria-hidden="true" />
          <span className="imprint-invitation">向下滚动</span>
        </div>
      )}
      {opening && (
        <button type="button" className="imprint-skip" onClick={enter}>
          跳过开场 <span aria-hidden="true">↗</span>
        </button>
      )}
      <div className="hero-caption" inert={opening}>
        <div className="public-home-container">
          <p>
            吉林大学吉甲大师战队 <span>RoboMaster</span>
          </p>
          <h1>
            从构想，到<em>赛场</em>
          </h1>
          <div className="hero-actions">
            <Link to="/about">
              了解吉甲 <span aria-hidden="true">→</span>
            </Link>
            <Link to="/join">
              加入我们 <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
