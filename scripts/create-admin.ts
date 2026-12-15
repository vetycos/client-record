// Usage: npm run db:create-admin -- email@example.com "Full Name" 'Password123'
import { tx, q, pool } from "../src/server/db";
import { createUser } from "../src/server/domain/users";

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error('Usage: npm run db:create-admin -- email "Full Name" password');
    process.exit(1);
  }
  const branches = (await q<{ id: number }>("select id from vc.branches")).map((b) => b.id);
  const id = await tx((db) => createUser(db, null, { email, name, role: "admin", password, branchIds: branches, mustChange: false }));
  console.log("Admin created:", id);
  await pool().end();
}
main().catch(async (e) => { console.error(e.message); await pool().end(); process.exit(1); });
