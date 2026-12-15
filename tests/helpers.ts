import { execSync } from "node:child_process";
import { pool, tx, one, q, type Db } from "../src/server/db";
import { createUser } from "../src/server/domain/users";
import type { Actor } from "../src/server/domain/common";

export async function resetTestDb() {
  const base = process.env.DATABASE_URL!;
  if (!/test/.test(base)) throw new Error("Refusing to reset a database whose name does not contain 'test'.");
  await pool().query("drop schema if exists vc cascade");
  execSync("npx tsx scripts/migrate.ts", { stdio: "inherit", env: process.env });
}

export async function makeActors() {
  return tx(async (db) => {
    const branches = (await q<{ id: number }>("select id from vc.branches order by id", [], db)).map((b) => b.id);
    const mk = async (email: string, name: string, role: any): Promise<Actor> => {
      const id = await createUser(db, null, { email, name, role, password: "Passw0rd!", branchIds: branches, mustChange: false });
      return { id, name, role, branchIds: branches };
    };
    return {
      branches,
      admin: await mk("admin@test.in", "Admin", "admin"),
      reception: await mk("rec@test.in", "Reception", "reception"),
      doctor: await mk("bhavya@test.in", "Dr Bhavya", "doctor"),
      inventory: await mk("inv@test.in", "Inventory", "inventory"),
    };
  });
}

export { pool, tx, one, q, type Db };
