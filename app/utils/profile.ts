import {
  SKINS,
  validCustom,
  type Outfit,
} from "../../server/src/config/cosmetics";
const key = "coil.profile";
let memory: { name: string; outfit: Outfit } = {
  name: "",
  outfit: { id: SKINS[0].id },
};
export function readProfile() {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? "null");
    const outfit = data?.outfit;
    const id =
      SKINS.find((s) => s.id === outfit?.id)?.id ??
      (Number.isInteger(data?.skin) ? SKINS[data.skin]?.id : undefined);
    memory = {
      name: typeof data?.name === "string" ? data.name.slice(0, 20) : "",
      outfit: id
        ? {
            id,
            custom: validCustom(outfit?.custom) ? outfit.custom : undefined,
          }
        : { id: SKINS[0].id },
    };
  } catch {}
  return memory;
}
export function storeProfile(name: string, outfit: Outfit) {
  memory = { name, outfit };
  try {
    localStorage.setItem(key, JSON.stringify(memory));
  } catch {}
}
