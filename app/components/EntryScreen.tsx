import { useEffect, useMemo, useRef, useState } from "react";
import { readProfile, storeProfile } from "../utils/profile";
import Studio from "./Studio";
import SnakePreview from "./SnakePreview";
import {
  SKINS,
  skinById,
  resolveLook,
  type Outfit,
} from "../../server/src/config/cosmetics";
import type { View } from "../utils/GameClient";
import { qualities, type Settings } from "../utils/settings";
import Icon from "./Icon";
import LobbyArt from "./LobbyArt";

type Props = {
  view: View;
  settings: Settings;
  configure: (s: Settings) => void;
  play: (name: string, skin: Outfit) => void;
  retry: () => void;
  cancel: () => void;
};

function nickname() {
  const names = [
    "Zippy",
    "Comet",
    "Pickle",
    "Boba",
    "Pepper",
    "Nimbus",
    "Rocket",
    "Mochi",
    "Mango",
    "Kiwi",
  ];
  return (
    names[Math.floor(Math.random() * names.length)] +
    Math.floor(Math.random() * 90 + 10)
  );
}
export default function EntryScreen({
  view,
  settings,
  configure,
  play,
  retry,
  cancel,
}: Props) {
  const [name, setName] = useState("");
  const [outfit, setOutfit] = useState<Outfit>({ id: SKINS[0].id });
  const [editing, setEditing] = useState(false);
  const look = useMemo(() => resolveLook(outfit), [outfit]);
  const skin = skinById(outfit.id);
  function cycle(dir: number) {
    const index = SKINS.indexOf(skin);
    save({ id: SKINS[(index + dir + SKINS.length) % SKINS.length].id });
  }
  const [help, setHelp] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const waiting = view.status !== "lobby",
    result = view.result;
  useEffect(() => {
    const saved = readProfile();
    queueMicrotask(() => {
      setName(saved.name);
      setOutfit(saved.outfit);
    });
  }, []);
  function save(next: Outfit) {
    setOutfit(next);
    setEditing(false);
    storeProfile(name, next);
  }
  function launch() {
    if (waiting) return;
    const player = name.trim() || nickname();
    setName(player);
    storeProfile(player, outfit);
    play(player, outfit);
  }
  return (
    <section className="lobby">
      <LobbyArt />
      {editing && (
        <Studio
          equipped={outfit}
          motion={settings.motion}
          save={save}
          cancel={() => setEditing(false)}
        />
      )}
      <nav>
        <button
          className="tool help"
          aria-label="How to play"
          onClick={() => {
            setHelp(true);
            dialog.current?.showModal();
          }}
        >
          <Icon name="help" />
          <span>How to play</span>
        </button>
        <div>
          <button
            className="tool"
            aria-label={settings.sound ? "Mute sound" : "Enable sound"}
            onClick={() => configure({ ...settings, sound: !settings.sound })}
          >
            <Icon name={settings.sound ? "sound" : "mute"} />
          </button>
          <button
            className="tool"
            aria-label="Settings"
            onClick={() => {
              setHelp(false);
              dialog.current?.showModal();
            }}
          >
            <Icon name="settings" />
          </button>
        </div>
      </nav>
      <div className="center">
        <h1 aria-label="Coil Rush">
          <span>COIL</span>
          <span>RUSH</span>
        </h1>
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            launch();
          }}
        >
          {result && (
            <div role="status" className="results">
              <h2>Round over</h2>
              <p>
                {result.killer
                  ? "Cut off by " + result.killer
                  : "You hit the arena edge"}
              </p>
              <div>
                {[
                  [result.score, "Score"],
                  [result.length, "Length"],
                  [result.kills, "KOs"],
                  [result.seconds + "s", "Time"],
                ].map(([value, label]) => (
                  <b key={label}>
                    {value}
                    <small>{label}</small>
                  </b>
                ))}
              </div>
            </div>
          )}
          <label htmlFor="player">Nickname</label>
          <div className="field">
            <Icon name="user" />
            <input
              id="player"
              autoComplete="off"
              type="text"
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              pattern="[a-zA-Z0-9 _\-]*"
              title="Use letters A–Z, numbers, spaces, underscores or hyphens"
              maxLength={20}
              disabled={waiting}
              spellCheck="false"
            />
            <button
              aria-label="Random nickname"
              type="button"
              onClick={() => setName(nickname())}
            >
              <Icon name="dice" />
            </button>
          </div>
          <div className="label">
            Your snake
            <b style={{ color: "#beedff" }}>
              {skin.name}
              {outfit.custom ? " Remix" : ""}
            </b>
          </div>
          <div className="outfit">
            <button
              type="button"
              disabled={waiting}
              className="cycle"
              aria-label="Previous skin"
              onClick={() => cycle(-1)}
            >
              <Icon name="prev" />
            </button>
            <button
              type="button"
              disabled={waiting}
              onClick={() => setEditing(true)}
              aria-label="Customize snake"
            >
              <SnakePreview
                look={look}
                mode="equipped"
                motion={settings.motion && !editing}
              />
              <span className="edit-label">
                <Icon name="pencil" />
                Customize
              </span>
            </button>
            <button
              type="button"
              disabled={waiting}
              className="cycle"
              aria-label="Next skin"
              onClick={() => cycle(1)}
            >
              <Icon name="next" />
            </button>
          </div>
          {view.error && (
            <div className="error" role="alert">
              {view.error}
            </div>
          )}
          {!view.connected && !waiting ? (
            <button type="button" className="play" onClick={retry}>
              Reconnect
            </button>
          ) : (
            <button className="play" disabled={waiting}>
              {!waiting && <Icon name="play" />}
              {waiting
                ? view.status === "joining"
                  ? "Joining…"
                  : "Reconnecting…"
                : result
                  ? "Play again"
                  : "Play"}
            </button>
          )}
          {waiting && (
            <button type="button" className="cancel" onClick={cancel}>
              Cancel
            </button>
          )}
        </form>
        <div
          className={"connection " + (view.connected ? "online" : "")}
          role="status"
        >
          <i />
          {view.connected ? "Server online" : "Connecting"}
          {view.ping !== null && (
            <>
              <span />
              <Icon name="signal" />
              {view.ping} ms
            </>
          )}
        </div>
        <div className="app-downloads">
          <a
            href="/coilrush.apk"
            download="coilrush.apk"
            className="app-btn android"
          >
            <Icon name="android" />
            <span>Download APK</span>
            <Icon name="download" />
          </a>
          <span
            className="app-btn ios"
            title="In Safari: tap Share → Add to Home Screen"
          >
            <Icon name="apple" />
            <span>iOS · Add to Home</span>
          </span>
        </div>
      </div>
      <footer>
        <div className="desktop">
          <Icon name="mouse" /> Move to steer <i />
          <kbd>Space</kbd> or Right-click to boost
        </div>
        <div className="touch">
          Drag to steer <i /> Long press to boost
        </div>
      </footer>
      <dialog ref={dialog} aria-labelledby="dialog-title" className="panel">
        <button
          aria-label="Close"
          className="tool close"
          onClick={() => dialog.current?.close()}
        >
          <Icon name="close" />
        </button>
        <h2 id="dialog-title">{help ? "How to play" : "Settings"}</h2>
        {help ? (
          <div className="instructions">
            <p>
              <strong>Grow your snake.</strong> Collect glowing orbs. Each unit
              of growth earns 2 points. Cut off a rival for 100 points.
            </p>
            <p>
              <strong>Stay in bounds.</strong> Avoid other snakes and the red
              edge. You can cross yourself. A ring protects new snakes for 3
              seconds.
            </p>
            <p>
              <strong>Steer</strong> with the mouse, arrow keys, WASD or a drag.
              Hold Space, right-click, left-click, or long press on touch to
              boost. Boost spends length.
            </p>
            <p>Press Esc or use the exit button to leave a round.</p>
          </div>
        ) : (
          <>
            <label htmlFor="quality">Graphics quality</label>
            <select
              id="quality"
              value={settings.quality}
              onChange={(e) =>
                configure({
                  ...settings,
                  quality: qualities[e.target.selectedIndex],
                })
              }
            >
              {qualities.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </select>
            <label className="toggle">
              Enable audio
              <input
                type="checkbox"
                checked={settings.sound}
                onChange={(e) =>
                  configure({ ...settings, sound: e.target.checked })
                }
              />
            </label>
            {(["master", "effects", "music"] as const).map((k) => (
              <label key={k} className="range">
                {{ master: "Master", effects: "Effects", music: "Music" }[k]}
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={settings[k]}
                  onChange={(e) =>
                    configure({ ...settings, [k]: Number(e.target.value) })
                  }
                />
                <output>{settings[k]}%</output>
              </label>
            ))}
            <label className="toggle">
              Reduce motion
              <input
                type="checkbox"
                checked={!settings.motion}
                onChange={(e) =>
                  configure({ ...settings, motion: !e.target.checked })
                }
              />
            </label>
          </>
        )}
        <button className="play" onClick={() => dialog.current?.close()}>
          {help ? "Got it" : "Done"}
        </button>
      </dialog>
    </section>
  );
}
