import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const db = new DatabaseSync(process.env.DB || 'dotis.sqlite');
const manifest = JSON.parse(readFileSync(new URL('./seeded-identifiers.json', import.meta.url), 'utf8'));
const seedUsers = [...new Set(manifest.userIds)];
const seedNames = [...new Set([...manifest.recordNames, ...manifest.qaRecordNames])];
const seedRefs = [...new Set(manifest.recordRefs)];
const placeholders = values => values.length ? values.map(() => '?').join(',') : "''";
const allItems = db.prepare('select id,name,application_ref from items').all();
const matchedSeedUsers = seedUsers.length
  ? db.prepare(`select uid from users where uid in (${placeholders(seedUsers)})`).all(...seedUsers).map(row => row.uid)
  : [];
const seedNameSet = new Set(seedNames);
const seedRefSet = new Set(seedRefs);
const seedItems = allItems.filter(item => seedNameSet.has(item.name) || seedRefSet.has(item.id) || seedRefSet.has(item.application_ref));
const itemIds = [...new Set(seedItems.flatMap(item => [item.id, item.application_ref]).filter(Boolean))];
const devices = seedUsers.length ? db.prepare(`select device from devices where uid in (${placeholders(seedUsers)})`).all(...seedUsers).map(row => row.device) : [];
const userIn = `uid in (${placeholders(seedUsers)})`;
const itemIn = `id in (${placeholders(itemIds)})`;
const auditSubjectMatches = itemIds.length
  ? `subject in (${placeholders(itemIds)}) or ${itemIds.map(() => 'subject like ?').join(' or ')}`
  : '0';
const itemExpr = `item in (${placeholders(itemIds)})`;
const charityExpr = `charity in (${placeholders(itemIds)})`;
const deviceIn = `device in (${placeholders(devices)})`;
const statements = [
  ['notification_mail', `delete from notification_mail where notice in (select n from notices where ${userIn})`, seedUsers],
  ['notices', `delete from notices where ${userIn}`, seedUsers],
  ['weekly_reports', `delete from weekly_reports where ${userIn}`, seedUsers],
  ['google_links', `delete from google_links where ${userIn}`, seedUsers],
  ['verified_mail', `delete from verified_mail where ${userIn}`, seedUsers],
  ['mail_codes', `delete from mail_codes where ${userIn}`, seedUsers],
  ['recovery_mail_codes', `delete from recovery_mail_codes where ${userIn}`, seedUsers],
  ['sessions', `delete from sessions where ${userIn}`, seedUsers],
  ['identifiers', `delete from identifiers where ${userIn}`, seedUsers],
  ['invites', `delete from invites where ${userIn}`, seedUsers],
  ['exceptions', `delete from exceptions where ${userIn}`, seedUsers],
  ['allocations', `delete from allocations where ${userIn} or ${itemExpr} or ${charityExpr}`, [...seedUsers, ...itemIds, ...itemIds]],
  ['priorrefs', `delete from priorrefs where ${userIn} or ${itemExpr}`, [...seedUsers, ...itemIds]],
  ['requests', `delete from requests where ${userIn} or ${charityExpr}`, [...seedUsers, ...itemIds]],
  ['choices', `delete from choices where ${userIn} or ${itemExpr}`, [...seedUsers, ...itemIds]],
  ['proofs', `delete from proofs where ${charityExpr}`, itemIds],
  ['evidence_history', `delete from evidence_history where ${charityExpr}`, itemIds],
  ['audit', `delete from audit where ${userIn} or (${auditSubjectMatches})`, [...seedUsers, ...itemIds, ...itemIds.map(itemId => `${itemId} %`)]],
  ['covers', `delete from covers where ${itemIn}`, itemIds],
  ['info', `delete from info where ${itemIn}`, itemIds],
  ['baseline', `delete from baseline where ${itemIn}`, itemIds],
  ['items', `delete from items where ${itemIn}`, itemIds],
  ['usage', `delete from usage where ${deviceIn}`, devices],
  ['prior', `delete from prior where ${deviceIn}`, devices],
  ['samples', `delete from samples where ${deviceIn}`, devices],
  ['permission', `delete from permission where ${deviceIn}`, devices],
  ['deviceinfo', `delete from deviceinfo where ${deviceIn}`, devices],
  ['revoked', `delete from revoked where ${deviceIn}`, devices],
  ['devices', `delete from devices where ${userIn}`, seedUsers],
  ['personal', `delete from personal where ${userIn}`, seedUsers],
  ['profiles', `delete from profiles where ${userIn}`, seedUsers],
  ['users', `delete from users where ${userIn}`, seedUsers],
];
const apply = process.argv.includes('--apply');
const countFor = (sql, args) => {
  const select = sql.replace(/^delete from (\w+) where /, 'select count(*) n from $1 where ');
  return db.prepare(select).get(...args).n;
};
const report = statements.map(([table, sql, args]) => ({ table, rows: countFor(sql, args) }));
const seededSnapshot = db.prepare("select count(*) n from snapshot where stats like '%dotis-consistent-preview-v2%'").get().n;
report.push({ table: 'seed preview snapshot', rows: seededSnapshot });

console.log(apply ? 'Applying exact seeded-data cleanup.' : 'DRY RUN only. No database changes were made.');
console.log(`Seed users matched in database: ${matchedSeedUsers.length}/${seedUsers.length}.`);
console.log(`Seeded charity/campaign records matched: ${seedItems.length}.`);
for (const uid of matchedSeedUsers) console.log(`  user ${uid}`);
for (const item of seedItems) console.log(`  ${item.id} · ${item.name}`);
for (const row of report) console.log(`${String(row.rows).padStart(4)} ${row.table}`);
if (apply) {
  db.exec('begin immediate');
  try {
    for (const [, sql, args] of statements) db.prepare(sql).run(...args);
    db.exec("delete from snapshot where stats like '%dotis-consistent-preview-v2%'");
    db.exec('commit');
  } catch (error) {
    db.exec('rollback');
    throw error;
  }
  console.log('Seeded records removed. Other users and records were not targeted.');
} else {
  console.log('Review this exact match list, then rerun with --apply to delete these records.');
}
db.close();
