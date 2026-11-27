// Scénarios des tests : `scenarios/exemple.json` (deux crimes, le second à deux variantes) et sa forme à un crime
// (`verite` d'avant les crimes multiples), pour couvrir les deux formats.
import { readFileSync } from "node:fs";

export const exemple = () => JSON.parse(readFileSync(new URL("../../scenarios/exemple.json", import.meta.url), "utf8"));

/** L'exemple réduit au crime du gâteau, écrit avec `verite` à un crime. */
export function exempleUnCrime() {
  const s = exemple();
  const [gateau] = s.verite.crimes;
  const { coupable, mobile, modeOperatoire, chronologie } = gateau.variantes[0];
  s.verite = { coupable, mobile, modeOperatoire, chronologie };
  s.indices = s.indices.filter((i) => !i.crime);
  s.garde.interdits = s.garde.interdits.slice(0, 2);
  for (const p of s.personnages) {
    for (const id of ["lacet-tom", "fil-echarpe"]) delete p.secours.indices?.[id];
    if (p.secours.indices && !Object.keys(p.secours.indices).length) delete p.secours.indices;
  }
  return s;
}
