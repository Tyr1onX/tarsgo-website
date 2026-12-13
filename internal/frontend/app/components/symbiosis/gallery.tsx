import { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import "./gallery.css";
type Props = { groups: { name: string; aboutSummary: string }[] };
export function Symbiosis({ groups }: Props) {
  const [open, set] = useState(false);
  return (
    <>
      <button className="sym-entry" onClick={() => set(true)}>
        共生　 /　进入机械剧场　↗
      </button>
      {open &&
        createPortal(
          <Gallery groups={groups} close={() => set(false)} />,
          document.body,
        )}
    </>
  );
}
function Gallery({ groups, close }: Props & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const [index, select] = useState(-1),
    [paused, pause] = useState(false),
    [error, fail] = useState(false);
  const state = useRef({ index, paused, reset: 0 });
  useEffect(() => {
    Object.assign(state.current, { index, paused });
  }, [index, paused]);
  useEffect(() => {
    const el = dialog.current!,
      body = document.body,
      overflow = body.style.overflow;
    el.showModal();
    body.style.overflow = "hidden";
    let dead = false,
      dispose: (() => void) | undefined;
    const lost = () => fail(true);
    const target = canvas.current!;
    target.addEventListener("webglcontextlost", lost);
    import("./flight")
      .then(({ flight }) => {
        if (!dead) dispose = flight(target, state.current, select);
      })
      .catch(lost);
    return () => {
      dead = true;
      target.removeEventListener("webglcontextlost", lost);
      dispose?.();
      el.close();
      body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className="sym-theatre"
      aria-label="共生"
      onCancel={close}
    >
      <canvas
        ref={canvas}
        aria-label="机械双翼，可点选部件或使用下方组别按钮"
      />
      <header>
        <span>
          共 生 <small>TARS-GO　 /　 III</small>
        </span>
        <button onClick={close}>退出　×</button>
      </header>
      {error ? (
        <p role="alert">三维视图不可用，请退出查看组别介绍。</p>
      ) : (
        <footer>
          <p aria-live="polite">{groups[index]?.aboutSummary}</p>
          <nav aria-label="选择机械部件">
            {["全景", ...groups.map((g) => g.name)].map((g, i) => (
              <button
                key={g}
                aria-pressed={index === i - 1}
                onClick={() => select(i - 1)}
              >
                {g}
              </button>
            ))}
          </nav>
          <div>
            <button onClick={() => pause(!paused)}>
              {paused ? "▷　继续" : "Ⅱ　暂停"}
            </button>
            <button
              onClick={() => {
                select(-1);
                pause(false);
                state.current.reset++;
              }}
            >
              ↺　重演
            </button>
          </div>
        </footer>
      )}
    </dialog>
  );
}
