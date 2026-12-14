# Coil Rush visual and interaction guide

Coil Rush keeps the original circular competitive arena and nine legacy skin positions within a twelve-theme catalog. The identity uses a tilted two-tone wordmark, original canvas mascots and a dark blue grid with bright collectible orbs. The lobby artwork is procedural and redraws on resize. There are no externally loaded character assets.

|Element|Treatment|
|---|---|
|Display|Locally bundled Lilita One for the title, action and high-priority numbers|
|Labels and body|Nunito Variable, generally 14–17 px with heavier labels|
|Primary action|Lime #b4fa40, dark text, raised edge, visible keyboard focus|
|Panels|Indigo #1b2652, outlined fields, 15–28 px corners, 20–30 px internal spacing|
|Arena|Navy #0d1836 rhombus lattice, dashed red boundary, dimmed exterior, translucent shield rings|
|Controls|Mouse aim, arrows or WASD, drag relative to touch origin. Hold Space, primary click or the touch bolt for boost. Escape and the exit button leave.|
|Feedback|Spawn ring, score sparks, boost trail, short death burst and synthesized tones. The last result is shown with a replay action.|

The player is centered by a time-damped camera. Rivals have names. The minimap tracks the local position only. The desktop scoreboard shows the top ten and the narrow layout shows the top three with the player's rank separately. Progress indicates length available above the boost floor, saturated at the starting reserve. Quality never changes server motion, collision or scoring.

|Quality|DPR ceiling|Particle cap|Orb effect|
|---|---:|---:|---|
|Low|1|20|Flat|
|Medium|1.25|50|Cached glow|
|High|1.75|110|Glow and pulse|
|Ultra|2.5|200|Glow and pulse|

Auto starts at High and samples roughly three seconds of frame intervals. It steps down above 21 ms and up below 17.7 ms. All tiers also have an eight-megapixel canvas budget. Reduce motion defaults to the system preference, disables decorative pulses, particles, boost zoom and shake, and retains essential movement. Sound is optional and initialized by a user gesture. Settings and profile are stored locally when storage is available. Test new colors with the shield, edge and names visible. Keep a non-color selected cue in the gallery.

## Studio and arena

The lobby preview, gallery, editor and gameplay call the same painter. The editor uses a draft until Save & equip. Body controls primary, secondary, accent, pattern, finish and tip. Face controls iris, head, expression and accessory. Effects controls light, particles, boost trail, entry, elimination and glow intensity. The current preset has an outline and the equipped preset a check. The header identifies the equipped remix when custom values are present.

The full painter follows a continuous curve. Longer snakes, Low quality and crowded views use filled strips with simplified pattern detail. Crowd mode starts at seven subscribed snakes and exits below five. Auto suppresses extra star motion and caps particle emission at 24 in that mode. Keep contrast rims, white eyes, shield indicators and gameplay radii independent of player colors. [See the tuning notes](REFINEMENT_REPORT.md#extending-and-tuning).
