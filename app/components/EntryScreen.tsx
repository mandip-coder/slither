import { useEffect, useMemo, useRef, useState } from "react";
import { readProfile, storeProfile } from "../utils/profile";
import {
  readProgression,
  recordRound,
  skinRequirement,
  type ProgressionState,
} from "../utils/progression";
import Studio from "./Studio";
import SnakePreview from "./SnakePreview";
import {
  SKINS,
  skinById,
  resolveLook,
  type Outfit,
} from "../../server/src/config/cosmetics";
import type { View } from "../utils/GameClient";
import type { Result } from "../../server/src/types/network.types";
import { qualities, type Settings } from "../utils/settings";
import Icon from "./Icon";
import LobbyArt from "./LobbyArt";

type Props = {
  view: View;
  settings: Settings;
  configure: (s: Settings) => void;
  play: (name: string, skin: Outfit, roomId?: string) => void;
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
function makePartyCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 5; i++)
    code += chars[Math.floor(Math.random() * chars.length)];
  return code;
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
  const [prog, setProg] = useState<ProgressionState | null>(null);
  const [newRecord, setNewRecord] = useState(false);
  const [partyCode, setPartyCode] = useState("");
  const [copied, setCopied] = useState(false);
  const recordedResult = useRef<Result | undefined>(undefined);
  const look = useMemo(() => resolveLook(outfit), [outfit]);
  const skin = skinById(outfit.id);
  function cycle(dir: number) {
    let index = SKINS.indexOf(skin);
    for (let step = 0; step < SKINS.length; step++) {
      index = (index + dir + SKINS.length) % SKINS.length;
      const candidate = SKINS[index];
      if (!prog || !skinRequirement(candidate.id, prog.stats)) {
        save({ id: candidate.id });
        return;
      }
    }
  }
  const [help, setHelp] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const waiting = view.status !== "lobby",
    result = view.result;
  useEffect(() => {
    const saved = readProfile();
    const initialProg = readProgression();
    const params = new URLSearchParams(window.location.search);
    const roomParam = (params.get("room") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
    queueMicrotask(() => {
      setName(saved.name);
      setOutfit(saved.outfit);
      setProg(initialProg);
      if (roomParam.length >= 4) setPartyCode(roomParam);
    });
  }, []);
  useEffect(() => {
    if (result && result !== recordedResult.current) {
      recordedResult.current = result;
      const { state, newRecord: rec } = recordRound(result);
      queueMicrotask(() => {
        setProg(state);
        setNewRecord(rec);
      });
    }
  }, [result]);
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
    const cleanParty = partyCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    play(player, outfit, cleanParty.length >= 4 ? cleanParty : undefined);
  }
  function shareParty(code: string) {
    const url = `${window.location.origin}/?room=${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }
  function shareScore() {
    if (!result) return;
    const text = `I scored ${result.score} PTS (${result.kills} KOs, ${result.length} mass) in Coil Rush! Beat me: ${window.location.origin}`;
    if (navigator.share) {
      navigator.share({ title: "Coil Rush", text }).catch(() => {});
    } else {
      navigator.clipboard?.writeText(text).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  }
  return (
    <section className="lobby">
      <LobbyArt />
      {editing && (
        <Studio
          equipped={outfit}
          motion={settings.motion}
          stats={prog?.stats}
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
              <h2>
                Round over
                {newRecord && <span className="record-badge">NEW BEST!</span>}
              </h2>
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
              <button
                type="button"
                className="share-btn"
                onClick={shareScore}
              >
                {copied ? "Copied!" : "Share Score"}
              </button>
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
          <div className="party-row">
            <input
              type="text"
              placeholder="Party code (optional)"
              aria-label="Party code"
              value={partyCode}
              maxLength={8}
              disabled={waiting}
              onChange={(e) =>
                setPartyCode(
                  e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""),
                )
              }
            />
            {partyCode.length >= 4 ? (
              <button
                type="button"
                onClick={() => shareParty(partyCode)}
                disabled={waiting}
              >
                {copied ? "Copied" : "Copy Link"}
              </button>
            ) : (
              <button
                type="button"
                disabled={waiting}
                onClick={() => {
                  const code = makePartyCode();
                  setPartyCode(code);
                  shareParty(code);
                }}
              >
                Create Party
              </button>
            )}
          </div>
          {prog && (
            <div className="missions-box">
              <div className="missions-head">
                <span>Best: {prog.stats.bestScore}</span>
                <span>KOs: {prog.stats.totalKills}</span>
                <span>Streak: {prog.stats.streakDays}d</span>
              </div>
              <div className="missions-list">
                {prog.missions.map((m) => (
                  <span
                    key={m.id}
                    className={m.progress >= m.target ? "done" : ""}
                  >
                    {m.title} ({m.progress}/{m.target})
                  </span>
                ))}
              </div>
            </div>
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
