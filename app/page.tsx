"use client";
import { useEffect, useRef, useState } from "react";
import EntryScreen from "./components/EntryScreen";
import Icon from "./components/Icon";
import { GameClient, initial } from "./utils/GameClient";
import { defaults, qualities, type Settings } from "./utils/settings";

export default function GamePage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<GameClient | null>(null);
  const [view, setView] = useState(initial);
  const [settings, setSettings] = useState(defaults);
  useEffect(() => {
    const client = new GameClient(canvas.current!, setView);
    game.current = client;
    const value = {
      ...defaults,
      motion: !matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
    try {
      const saved = JSON.parse(localStorage.getItem("coil.settings") ?? "null");
      if (
        qualities.includes(saved?.quality) &&
        typeof saved.sound === "boolean" &&
        typeof saved.motion === "boolean"
      ) {
        Object.assign(value, {
          quality: saved.quality,
          sound: saved.sound,
          motion: saved.motion,
        });
        for (const key of ["master", "effects", "music"] as const)
          if (
            Number.isInteger(saved[key]) &&
            saved[key] >= 0 &&
            saved[key] <= 100
          )
            value[key] = saved[key];
      }
    } catch {}
    client.configure(value);
    queueMicrotask(() => setSettings(value));
    return () => {
      client.close();
      game.current = null;
    };
  }, []);
  function configure(s: Settings) {
    setSettings(s);
    game.current?.configure(s);
    if (s.sound) game.current?.audio.unlock();
    try {
      localStorage.setItem("coil.settings", JSON.stringify(s));
    } catch {}
  }
  const live = view.status === "playing" || view.status === "dead";
  return (
    <main
      onClickCapture={(e) => {
        if ((e.target as Element).closest("button"))
          game.current?.audio.click();
      }}
      className={settings.motion ? "" : "reduced"}
    >
      <canvas
        ref={canvas}
        className="arena"
        aria-label="Multiplayer snake arena"
        hidden={!live}
      />
      {!live ? (
        <EntryScreen
          view={view}
          settings={settings}
          configure={configure}
          play={(name, skin) => game.current?.play(name, skin)}
          retry={() => game.current?.retry()}
          cancel={() => game.current?.leave()}
        />
      ) : (
        <section className="hud">
          <div className="score">
            <strong>
              {view.score} <small>PTS</small>
            </strong>
            <div>
              Length {view.length} · {view.kills} KO
            </div>
            <span>
              <Icon name="signal" />
              {view.ping} ms · {view.count} playing
            </span>
          </div>
          <div className="board">
            <header>
              <Icon name="trophy" /> Leaders
            </header>
            {view.board.map((p) => (
              <div
                key={p.playerId}
                className={p.playerId === view.playerId ? "you" : ""}
              >
                <b>{p.rank}</b>
                <span>{p.name}</span>
                <strong>{p.score}</strong>
              </div>
            ))}
          </div>
          <div className="map" aria-label="Your position in the arena">
            {Array.from(
              { length: Math.floor(view.radar.length / 2) },
              (_, idx) => (
                <em
                  key={idx}
                  style={{
                    left: view.radar[idx * 2] + "%",
                    top: view.radar[idx * 2 + 1] + "%",
                  }}
                />
              ),
            )}
            <i style={{ left: view.x + "%", top: view.y + "%" }} />
          </div>
          <div className={view.boost ? "boost-status active" : "boost-status"}>
            {view.shield
              ? "Spawn shield"
              : view.length <= 10
                ? "Grow to boost"
                : view.boost
                  ? "Boosting"
                  : "Boost ready"}
            <progress
              aria-label="Boost reserve"
              value={Math.max(0, view.length - 10)}
              max={Math.max(40, view.length - 10)}
            />
          </div>
          <div className="actions">
            <button
              className="tool"
              aria-label="Leave arena"
              onClick={() => game.current?.leave()}
            >
              <Icon name="exit" />
            </button>
            <button
              className="tool"
              aria-label={settings.sound ? "Mute sound" : "Enable sound"}
              onClick={(e) => {
                configure({ ...settings, sound: !settings.sound });
                game.current?.audio.unlock();
                e.currentTarget.blur();
              }}
            >
              <Icon name={settings.sound ? "sound" : "mute"} />
            </button>
          </div>
          <button
            aria-label="Boost"
            className="touch turbo"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              game.current?.controls.setBoost("touch", true);
            }}
            onLostPointerCapture={() =>
              game.current?.controls.setBoost("touch", false)
            }
          >
            <Icon name="boost" />
          </button>
          {view.rank > 0 && <div className="rank">Rank #{view.rank}</div>}
          {view.debug && <pre>{view.debug}</pre>}
        </section>
      )}
    </main>
  );
}
