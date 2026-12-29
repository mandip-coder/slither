const paths = {
  reset: "M4 10a8 8 0 1 1 1 7M4 4v6h6",
  pencil: "M4 16 16 4l4 4L8 20l-5 1z M13 7l4 4",
  prev: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  sound: "M11 4 5.5 9H2v6h3.5L11 20z M15 8q4 4 0 8 M18 5q7 7 0 14",
  mute: "M11 4 5.5 9H2v6h3.5L11 20z M16 9l6 6m0-6-6 6",
  settings:
    "M9 4l1-2h4l1 2 2 1 2-.3 2.3 3.7-1.5 2v3l1.5 2-2.3 4-2-.6-2 1-1 2.2h-4l-1-2.2-2-1-2 .6-2.3-4 1.5-2v-3l-1.5-2L5 4.7 7 5z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  play: "M6 4Q6 2 8 3L21 11Q22.5 12 21 13L8 21Q6 22 6 20Z",
  user: "M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  dice: "M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3M8 8h.01M16 16h.01M12 12h.01M16 8h.01M8 16h.01",
  close: "M6 6l12 12M6 18 18 6",
  check: "M5 12l5 5L20 7",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0zM12 6v4",
  boost: "M13 2 4 14h7l-1 8 10-12h-8z",
  trophy:
    "M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v6m-5 0h10",
  exit: "M10 4H4v16h6M9 12h13m-5-5 5 5-5 5",
  signal: "M4 20v-3m5 3v-7m5 7V9m5 11V5",
  help: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M9 9a3 3 0 1 1 5 2q-2 1-2 3M12 17h.01",
  download: "M12 3v12m-5-5 5 5 5-5M5 20h14",
  android:
    "M5 10h14v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7zM7 10a5 5 0 0 1 10 0M8 5l-1.5-2M16 5l1.5-2M9.5 8h.01M14.5 8h.01",
  apple:
    "M12 7c-2.5 0-5 2-5 5.5 0 3.5 2 6.5 3.8 6.5.8 0 1.2-.5 2.2-.5s1.4.5 2.2.5c1.8 0 3.8-3 3.8-6.5 0-3.5-2.5-5.5-5-5.5-1 0-1.5.4-2 .4s-1-.4-2-.4zM12 7c0-2 1.5-3.5 3.5-3.5",
};
export default function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill={name === "play" || name === "boost" ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={name === "dice" ? 2.6 : 2.1}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
