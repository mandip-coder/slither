"use client";
import { useEffect, useRef, useState } from "react";
import EntryScreen from "./components/EntryScreen";
import Icon from "./components/Icon";
import { GameClient, initial } from "./utils/GameClient";
import { defaults, qualities, type Settings } from "./utils/settings";

export default function GamePage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const minimap = useRef<HTMLCanvasElement>(null);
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
  useEffect(() => {
    game.current?.setMinimap(live ? minimap.current : null);
  }, [live]);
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
          play={(name, skin, roomId) => game.current?.play(name, skin, roomId)}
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
              Mass {view.length} · {view.kills} KO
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
          <canvas
            className="map"
            aria-label="Arena radar minimap"
            ref={minimap}
          />
          {view.streak && (
            <div className="streak-banner" role="status">
              {view.streak}
            </div>
          )}
          {view.killFeed.length > 0 && (
            <div className="kill-feed" aria-live="polite">
              {view.killFeed.map((k, i) => (
                <div key={i} className={k.bounty ? "bounty" : ""}>
                  {k.bounty ? "👑 " : ""}
                  <b>{k.killer}</b> eliminated <b>{k.victim}</b>
                </div>
              ))}
            </div>
          )}
          {view.powerup && (
            <div className={`powerup-pill p-${view.powerup.kind}`}>
              {view.powerup.kind === 0
                ? "Magnet"
                : view.powerup.kind === 1
                  ? "2x Score"
                  : "Shield"}{" "}
              · {view.powerup.seconds}s
            </div>
          )}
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
          {view.rank > 0 && <div className="rank">Rank #{view.rank}</div>}
          {view.debug && <pre>{view.debug}</pre>}
        </section>
      )}
    </main>
  );
}
