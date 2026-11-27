#!/usr/bin/env node
// Donne le rôle administrateur à une adresse (crée le compte au besoin). Sert au premier administrateur : ensuite, les
// hôtes se désignent depuis l'API (POST /api/admin/hotes). L'adresse est passée en argument, jamais écrite dans le dépôt.
// Usage : node jeu/outils/designer-admin.mjs <email> [--local] [--essai]
import { randomBytes } from "node:crypto";
import { sql, executer, options } from "./d1-commun.mjs";

try {
  const o = options(process.argv.slice(2), ["local", "essai"]);
  const email = String(o._[0] || "").trim().toLowerCase();
  if (o._.length !== 1 || !/^[^\s@]+@[^\s@]+\.[a-z0-9-]{2,}$/.test(email)) throw new Error("usage : node jeu/outils/designer-admin.mjs <email> [--local] [--essai]");
  const requete = `INSERT INTO comptes (id, email, role, cree_le) VALUES (${sql(`c_${randomBytes(12).toString("hex")}`)}, ${sql(email)}, 'admin', ${Date.now()}) ON CONFLICT (email) DO UPDATE SET role = 'admin';`;
  if (o.essai) console.log(requete);
  else { executer(requete, { local: !!o.local }); console.log("rôle administrateur attribué."); }
} catch (e) { console.error(e.message); process.exit(1); }
