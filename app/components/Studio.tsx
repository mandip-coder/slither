import { useEffect, useRef, useState } from "react";
import {
  choices,
  SKINS,
  resolveLook,
  equip,
  skinById,
  type Appearance,
  type Outfit,
} from "../../server/src/config/cosmetics";
import SnakePreview from "./SnakePreview";
import Icon from "./Icon";
const tabs = ["Skins", "Body", "Face", "Effects"] as const;
type Tab = (typeof tabs)[number];
const groups = {
  Body: ["pattern", "material", "tail"],
  Face: ["head", "eyes", "accessory"],
  Effects: ["trail", "spawn", "burst"],
} as const;
const palette = {
  Body: ["primary", "secondary", "accent"],
  Face: ["iris"],
  Effects: ["light", "particle"],
} as const;
const labels = {
  primary: "Primary",
  secondary: "Secondary",
  accent: "Accent",
  iris: "Eye color",
  light: "Glow",
  particle: "Particles",
  pattern: "Pattern",
  material: "Finish",
  tail: "Tail",
  head: "Head",
  eyes: "Eyes",
  accessory: "Accessory",
  trail: "Boost trail",
  spawn: "Spawn",
  burst: "Elimination",
};
const pick = <T,>(list: readonly T[]) =>
  list[Math.floor(Math.random() * list.length)];
export default function Studio({
  equipped,
  motion,
  save,
  cancel,
}: {
  equipped: Outfit;
  motion: boolean;
  save: (o: Outfit) => void;
  cancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<Tab>("Skins");
  const [id, setId] = useState(equipped.id);
  const [draft, setDraft] = useState<Appearance>(() => resolveLook(equipped));
  const [boost, setBoost] = useState(false);
  const selection = equip(id, draft);
  const same =
    equipped.id === id &&
    JSON.stringify(resolveLook(equipped)) === JSON.stringify(draft);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  function select(next: string) {
    setId(next);
    setDraft(skinById(next).look);
  }
  function shuffle() {
    const theme = pick(SKINS);
    setId(theme.id);
    setDraft({
      ...theme.look,
      pattern: pick(choices.pattern),
      head: pick(choices.head),
      eyes: pick(choices.eyes),
      material: pick(choices.material),
      tail: pick(choices.tail),
      accent: pick(SKINS).look.primary,
    });
  }
  return (
    <dialog
      ref={dialog}
      className="studio"
      aria-labelledby="studio-title"
      onCancel={cancel}
    >
      <header className="studio-top">
        <div>
          <h2 id="studio-title">Snake Studio</h2>
          <p>
            Equipped · {skinById(equipped.id).name}
            {equipped.custom ? " Remix" : ""}
          </p>
        </div>
        <button className="tool" aria-label="Close studio" onClick={cancel}>
          <Icon name="close" />
        </button>
      </header>
      <div className="workshop">
        <section className="stage">
          <div
            className="stage-art"
            style={{
              backgroundImage:
                "radial-gradient(ellipse at center," +
                draft.light +
                "28, transparent 68%)",
            }}
          >
            <strong>
              {skinById(id).name}
              {selection.custom ? " Remix" : ""}
            </strong>
            <span>{same ? "Equipped" : "Preview"}</span>
            <SnakePreview
              look={draft}
              mode="editor"
              motion={motion}
              boost={boost}
            />
            <button
              className="preview-boost"
              aria-pressed={boost}
              onClick={() => setBoost(!boost)}
            >
              <Icon name="boost" />
              Boost preview
            </button>
          </div>
          <div className="utilities">
            <button onClick={shuffle}>
              <Icon name="dice" /> Randomize
            </button>
            <button
              onClick={() => {
                select(SKINS[0].id);
                setBoost(false);
              }}
            >
              <Icon name="reset" /> Reset
            </button>
          </div>
        </section>
        <section className="studio-editor">
          <div className="tabs">
            {tabs.map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Skins" ? (
            <div className="collection">
              {SKINS.map((s) => (
                <button
                  key={s.id}
                  aria-label={s.name}
                  aria-pressed={s.id === id}
                  onClick={() => select(s.id)}
                >
                  <SnakePreview look={s.look} mode="gallery" />
                  <span>{s.name}</span>
                  {equipped.id === s.id && !equipped.custom && (
                    <b aria-label="Equipped">
                      <Icon name="check" />
                    </b>
                  )}
                </button>
              ))}
            </div>
          ) : (
            <div className="tuning" key={tab}>
              <div className="swatches">
                {palette[tab].map((k) => (
                  <label key={k}>
                    {labels[k]}
                    <span style={{ background: draft[k] }}>
                      <input
                        type="color"
                        value={draft[k]}
                        onChange={(e) =>
                          setDraft({ ...draft, [k]: e.target.value })
                        }
                      />
                    </span>
                  </label>
                ))}
              </div>
              {groups[tab].map((k) => (
                <fieldset key={k}>
                  <legend>{labels[k]}</legend>
                  {choices[k].map((option) => (
                    <button
                      key={option}
                      aria-pressed={draft[k] === option}
                      onClick={() => setDraft({ ...draft, [k]: option })}
                    >
                      {option}
                    </button>
                  ))}
                </fieldset>
              ))}
              {tab === "Effects" && (
                <label className="range">
                  Glow strength
                  <input
                    type="range"
                    min="0"
                    max="3"
                    value={draft.glow}
                    onChange={(e) =>
                      setDraft({ ...draft, glow: +e.target.value })
                    }
                  />
                  <output>{draft.glow}</output>
                </label>
              )}
            </div>
          )}
        </section>
      </div>
      <div className="studio-bottom">
        <button onClick={cancel}>Cancel</button>
        <button className="play" onClick={() => save(selection)}>
          <Icon name="check" />
          Save &amp; equip
        </button>
      </div>
    </dialog>
  );
}
