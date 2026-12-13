import { useEffect, useRef, useState } from "react";
import { teamHistoryYears as years } from "../data/team-history";
import { honorAwards } from "../lib/events-and-honors-data";
import "./light-journey.css";

const chapters: Record<number, string[]> = {
  2018: [
    "起源",
    "名字来自星际之间",
    "年末，吉林大学 TARS-Go 战队成立。队名取自《星际穿越》中的机器人 TARS。",
  ],
  2019: [
    "起源",
    "队旗抵达蒙特利尔",
    "五月，吉林大学代表队登上 ICRA RoboMaster 人工智能挑战赛的赛场。那面早期队旗，留在了机器人的身后。",
    "蒙特利尔 · AI 挑战赛",
  ],
  2020: [
    "生长",
    "隔着屏幕，调试同一台车",
    "日报、周会、远程调试。疫情期间，TARS-Go 首次参加 RoboMaster 全国线上评审赛，获得一等奖。",
    "吉甲大师梦工场与战队合影",
  ],
  2021: [
    "生长",
    "把夏天留在九节课里",
    "吉甲大师梦工场是跨学科创新创业实践平台，TARS-Go 是其中的赛事战队。这一年，吉甲大师公开了九节电控夏令营课程。",
  ],
  2022: [
    "生长",
    "三个校区的练习场",
    "吉甲大师的 S1 模拟对抗活动迎来三个校区近百名学生。同年，TARS-Go 公开 AI 挑战赛算法资料。",
    "TARS-Go · 赛季合影",
  ],
  2023: [
    "生长",
    "一台车的另一种形态",
    "二维图纸、三维模型、说明文档和测试视频。TARS-Go 把这一季英雄机器人的设计过程，留给下一位打开文件的人。",
  ],
  2024: [
    "突破",
    "首次闯入全国总决赛",
    "TARS-Go 从 RoboMaster 东部赛区晋级，第一次站上全国总决赛的赛场。",
    "RoboMaster · 赛场合影",
  ],
  2025: [
    "传承",
    "赛季之后，方案公开",
    "TARS-Go 开源步兵机器人方案。赛季文化建设规划也提出，让新人从队史和老队员的分享中学习。",
    "高校联盟赛 · 辽宁站 3V3",
  ],
  2026: [
    "传承",
    "从实验室到研学现场",
    "TARS-Go 公开步兵算法与工程机器人机械结构。在吉甲大师双创实践基地，大学生指导青少年亲手操作机器人。",
    "赛季档案 · 1 号英雄机器人",
  ],
};
const breakthrough = ["rm-2024-east-team", "rm-2024-national-team"]
  .map((id) => honorAwards.find((a) => a.id === id)?.result)
  .join("　·　");
const last = years.length + 1;
export function LightJourney({ enlarge }: { enlarge: (year: number) => void }) {
  const root = useRef<HTMLElement>(null);
  const [paused, setPaused] = useState(false);
  const toggle = useRef(() => {});
  const [index, setIndex] = useState(0);
  const [fallback, setFallback] = useState(false);
  const entry = years[index - 1];
  const [act, title, copy, label] = entry
    ? (chapters[entry.year] ?? [
        "档案",
        entry.stories[0]?.title,
        entry.stories[0]?.summary,
        entry.year + " 赛季",
      ])
    : index
      ? ["终章", "未完待续", "下一页，留给走进实验室的你。"]
      : ["序章", "溯光", "吉林大学 · 吉甲大师与 TARS-Go 战队历程"];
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
    let stopped = false,
      elapsed = 0,
      previous = 0,
      timer = 0,
      progressValue = 0;
    // Scroll and ambient ticks share one frame. Idle ticks never update React or measure scroll.
    function paint(now: number) {
      frame = 0;
      clearTimeout(timer);
      if (!active || document.hidden || !painter) return;
      if (previous && !stopped) elapsed += Math.min(100, now - previous) / 1000;
      previous = now;
      painter.paint(
        progressValue,
        elapsed,
        stage.clientWidth,
        stage.clientHeight,
      );
      if (!stopped)
        timer = window.setTimeout(
          () => {
            if (!frame) frame = requestAnimationFrame(paint);
          },
          stage.clientWidth < 760 ? 40 : 26,
        );
    }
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
      const i = Math.round(progress),
        p = motion.matches ? i : progress;
      setIndex(i);
      const delta = p - i;
      const fly = Math.max(0, (Math.abs(delta) - 0.27) / 0.23);
      stage.style.setProperty("--opacity", String(1 - 0.85 * fly * fly));
      stage.style.setProperty("--depth", String(Math.sign(delta) * fly * fly));
      progressValue = p;
      paint(now);
    }
    function queue() {
      if (frame) cancelAnimationFrame(frame);
      if (active && !document.hidden) frame = requestAnimationFrame(draw);
    }
    function sync() {
      previous = 0;
      clearTimeout(timer);
      if (motion.matches) {
        painter?.dispose();
        painter = undefined;
      } else if (active && !pending && !painter && !document.hidden) {
        pending = true;
        import("./light-vault")
          .then(({ createVault }) => {
            if (!dead && !motion.matches) {
              painter = createVault(stage.querySelector("canvas")!, queue);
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
      <div className="lj-stage">
        {!fallback && <canvas aria-hidden="true" />}
        <header>
          <h1>溯光　/　团队历程</h1>
          {!fallback && (
            <button className="lj-pause" onClick={() => toggle.current()}>
              {paused ? "继续光影" : "暂停光影"}
            </button>
          )}
          <a href="#achievements">跳过动画 · 完整档案 ↓</a>
        </header>
        <div className="lj-shot" data-year={entry?.year}>
          <div className="lj-text" aria-live="polite">
            <small>
              {act}　 /　 {String(index).padStart(2, "0")}　 ───　 TARS-GO
            </small>
            <strong>{entry?.year ?? title}</strong>
            {entry && <h2>{title}</h2>}
            <p>{copy}</p>
            {entry?.year === 2024 && <b>东部赛区{breakthrough}</b>}
            {entry ? (
              <a href={"#team-history-" + entry.year}>查阅本年档案与来源 ↗</a>
            ) : index ? (
              <div>
                <a href="/robots">机器人展厅 ↗</a>　
                <a href="/join">加入我们 ↗</a>
              </div>
            ) : (
              <button onClick={() => seek(1)}>
                向下滚动　 /　 进入 2018 ↓
              </button>
            )}
          </div>
          {entry?.image && (
            <button className="lj-film" onClick={() => enlarge(entry.year)}>
              <img src={entry.image.src} alt={entry.image.alt} />
              <span>{label}　 ⤢ 放大</span>
            </button>
          )}
        </div>
        <nav aria-label="前往篇章">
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
