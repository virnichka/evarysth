// Validation d'un objet par un JSON Schema (sous-ensemble utilisé par jeu/schema/*.json, sans dépendance).
// Mots-clés pris en charge : type, const, enum, required, properties, additionalProperties, propertyNames,
// minProperties, items, minItems, uniqueItems, minLength, maxLength, pattern, minimum, maximum, exclusiveMinimum, $ref
// (#/$defs/…). Un mot-clé inconnu fait échouer la validation : le schéma et ce validateur restent alignés.

const CONNUS = new Set(["$schema", "$id", "title", "description", "$defs", "type", "const", "enum", "required", "properties",
  "additionalProperties", "propertyNames", "minProperties", "items", "minItems", "uniqueItems", "minLength", "maxLength",
  "pattern", "minimum", "maximum", "exclusiveMinimum", "$ref"]);

function typeDe(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function accepteType(attendu, v) {
  const t = typeDe(v);
  return attendu === t || (attendu === "number" && t === "integer");
}

/** @returns {{ ok: boolean, erreurs: string[] }} erreurs au format « chemin : message » */
export function valider(schema, valeur) {
  const erreurs = [];
  const racine = schema;
  const resoudre = (ref) => {
    if (!ref.startsWith("#/$defs/")) throw new Error(`$ref non géré : ${ref}`);
    const s = racine.$defs?.[ref.slice(8)];
    if (!s) throw new Error(`$ref introuvable : ${ref}`);
    return s;
  };
  const err = (chemin, msg) => erreurs.push(`${chemin || "/"} : ${msg}`);

  function v(s, x, chemin) {
    for (const k of Object.keys(s)) if (!CONNUS.has(k)) throw new Error(`mot-clé de schéma non géré : ${k}`);
    if (s.$ref) return v(resoudre(s.$ref), x, chemin);
    if (s.type && !accepteType(s.type, x)) return err(chemin, `type ${typeDe(x)}, attendu ${s.type}`);
    if ("const" in s && x !== s.const) err(chemin, `doit valoir ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(x)) err(chemin, `valeur ${JSON.stringify(x)} hors de ${s.enum.join(", ")}`);
    if (typeof x === "string") {
      if (s.minLength != null && x.length < s.minLength) err(chemin, `trop court (min ${s.minLength})`);
      if (s.maxLength != null && x.length > s.maxLength) err(chemin, `trop long (max ${s.maxLength})`);
      if (s.pattern && !new RegExp(s.pattern, "u").test(x)) err(chemin, `ne suit pas ${s.pattern}`);
    }
    if (typeof x === "number") {
      if (s.minimum != null && x < s.minimum) err(chemin, `< ${s.minimum}`);
      if (s.maximum != null && x > s.maximum) err(chemin, `> ${s.maximum}`);
      if (s.exclusiveMinimum != null && x <= s.exclusiveMinimum) err(chemin, `≤ ${s.exclusiveMinimum}`);
    }
    if (Array.isArray(x)) {
      if (s.minItems != null && x.length < s.minItems) err(chemin, `au moins ${s.minItems} élément(s)`);
      if (s.uniqueItems && new Set(x.map((e) => JSON.stringify(e))).size !== x.length) err(chemin, "éléments en double");
      if (s.items) x.forEach((e, i) => v(s.items, e, `${chemin}/${i}`));
    }
    if (typeDe(x) === "object") {
      const cles = Object.keys(x);
      for (const r of s.required || []) if (!Object.hasOwn(x, r)) err(chemin, `champ requis manquant : ${r}`);
      if (s.minProperties != null && cles.length < s.minProperties) err(chemin, `au moins ${s.minProperties} clé(s)`);
      for (const c of cles) {
        if (s.propertyNames) v(s.propertyNames, c, `${chemin}/${c} (clé)`);
        if (s.properties && Object.hasOwn(s.properties, c)) v(s.properties[c], x[c], `${chemin}/${c}`);
        else if (s.additionalProperties === false) err(chemin, `champ inconnu : ${c}`);
        else if (typeof s.additionalProperties === "object") v(s.additionalProperties, x[c], `${chemin}/${c}`);
      }
    }
  }

  v(schema, valeur, "");
  return { ok: erreurs.length === 0, erreurs };
}
