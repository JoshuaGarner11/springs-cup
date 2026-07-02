/**
 * SPRINGS CUP — Backend (Google Apps Script)
 * =====================================================================
 *
 * WHAT THIS IS:
 *   A tiny web-app backend that stores tournament registrations in a
 *   Google Sheet and emails the captain a confirmation. Payment is
 *   $25 cash at the door — there is no online payment flow.
 *
 * HOW TO DEPLOY (first time):
 *   1. Create a new Google Sheet named "Springs Cup Registrations"
 *   2. In that Sheet: Extensions → Apps Script
 *   3. Delete the default code, paste THIS entire file in
 *   4. Edit the values under "EDIT THESE" below
 *   5. Save → Run → setupSheet → authorize when prompted
 *   6. Click "Deploy" → "New deployment"
 *        Type: Web app
 *        Execute as: Me (your Google account)
 *        Who has access: Anyone
 *   7. Copy the "Web app URL" → paste into index.html as CONFIG.BACKEND_URL
 *
 * HOW TO UPDATE AN EXISTING DEPLOYMENT (URL stays the same):
 *   1. Paste the new code, Save
 *   2. Deploy → Manage deployments → ✏️ Edit (pencil icon)
 *   3. Version: "New version" → Deploy
 *   4. If prompted, re-authorize (the email feature needs Mail permission)
 *
 * HOW IT WORKS:
 *   GET  ?action=list                          → all teams as JSON
 *   GET  ?action=ping                          → { ok, version } (deployment check)
 *   POST { action: "register", team: {...} }   → appends a LOCKED_IN row,
 *                                                emails captain + admin
 *
 * =====================================================================
 */

// =================== EDIT THESE ===================

// Your live site URL (used in the confirmation email).
const SITE_URL = 'https://springscup.com/';

// Admin address — gets a heads-up email for every new squad.
// Leave '' to disable admin notifications.
const ADMIN_EMAIL = 'joshua@springs.church';

// Sheet tab name. Only change if you want a different tab.
const SHEET_NAME = 'Registrations';

// Event details used in the confirmation email.
const EVENT_LINE = 'Saturday, August 22 · Springs Church · Doors 9 AM · First whistle 10 AM';
const ENTRY_LINE = '$25 cash per squad, paid at the door when you check in';

// =================== END EDIT ===================

// Bump when you change this file — GET ?action=ping returns it, so you can
// verify the deployed version matches the repo.
const VERSION = '2.0.0';


// Column indices (0-based) within the sheet.
const COL = {
  ID: 0,
  TEAM_NAME: 1,
  CHURCH: 2,
  CAPTAIN_NAME: 3,
  CAPTAIN_EMAIL: 4,
  CAPTAIN_PHONE: 5,
  ADULT_LEADER: 6,
  PLAYERS: 7,
  STATUS: 8,
  CREATED_AT: 9,
};

const HEADERS = [
  'id', 'teamName', 'church', 'captainName', 'captainEmail', 'captainPhone',
  'adultLeader', 'players', 'status', 'createdAt',
];


// -------------------------- HANDLERS --------------------------

function doGet(e) {
  // Tolerate being run manually from the Apps Script editor (no event object).
  const params = (e && e.parameter) || {};
  const action = params.action || 'list';

  if (action === 'list') {
    return jsonResponse({ teams: listTeams() });
  }

  if (action === 'ping') {
    return jsonResponse({ ok: true, version: VERSION });
  }

  return jsonResponse({ error: 'Unknown action' });
}

function doPost(e) {
  // Tolerate being run manually from the Apps Script editor (no event object).
  if (!e || !e.postData || !e.postData.contents) {
    return jsonResponse({ error: 'doPost must be called via HTTP, not from the editor' });
  }
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return jsonResponse({ error: 'Invalid JSON' });
  }

  if (body.action === 'register') {
    const team = body.team;
    if (!team || !team.id) return jsonResponse({ error: 'Missing team' });
    try {
      const saved = registerTeam(team);
      // Emails are best-effort: never fail a registration over email trouble.
      try { sendConfirmationEmail(saved); } catch (err) { Logger.log('Captain email failed: ' + err); }
      try { sendAdminEmail(saved); } catch (err) { Logger.log('Admin email failed: ' + err); }
      return jsonResponse({ team: saved });
    } catch (err) {
      return jsonResponse({ error: err.message || 'Registration failed' });
    }
  }

  return jsonResponse({ error: 'Unknown action' });
}


// -------------------------- SHEET OPERATIONS --------------------------

/**
 * Run this ONCE from the Apps Script editor (Run → setupSheet) to create
 * the header row. After that, the Sheet is ready to use.
 */
function setupSheet() {
  const sheet = getOrCreateSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  } else {
    // If headers exist but are stale, overwrite them
    const existing = sheet.getRange(1, 1, 1, HEADERS.length).getValues()[0];
    const matches = HEADERS.every((h, i) => existing[i] === h);
    if (!matches) {
      sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    }
  }
  Logger.log('Sheet is ready: ' + sheet.getName());
}

function getOrCreateSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function listTeams() {
  const sheet = getOrCreateSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, HEADERS.length).getValues();
  return values
    .filter(row => row[COL.ID])
    .map(row => ({
      id: row[COL.ID],
      teamName: row[COL.TEAM_NAME],
      church: row[COL.CHURCH],
      captainName: row[COL.CAPTAIN_NAME],
      captainEmail: row[COL.CAPTAIN_EMAIL],
      captainPhone: row[COL.CAPTAIN_PHONE],
      adultLeader: row[COL.ADULT_LEADER] || '',
      players: parseJSONSafe(row[COL.PLAYERS], []),
      status: row[COL.STATUS] || 'LOCKED_IN',
      createdAt: Number(row[COL.CREATED_AT]) || 0,
    }));
}

function registerTeam(team) {
  // Serialize writes so two squads registering at once can't both pass
  // the duplicate check or interleave appendRow calls.
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getOrCreateSheet();
    // Check for duplicate team name (case-insensitive)
    const existing = listTeams();
    const normalized = String(team.teamName || '').trim().toUpperCase();
    const dup = existing.some(t => String(t.teamName).trim().toUpperCase() === normalized);
    if (dup) {
      throw new Error('A squad with that name is already registered');
    }

    const row = [
      team.id,
      team.teamName,
      team.church,
      team.captainName,
      team.captainEmail,
      team.captainPhone || '',
      team.adultLeader || '',
      JSON.stringify(team.players || []),
      'LOCKED_IN', // cash at the door — every registered squad is in
      team.createdAt || Date.now(),
    ];
    sheet.appendRow(row);
    team.status = 'LOCKED_IN';
    return team;
  } finally {
    lock.releaseLock();
  }
}


// -------------------------- EMAIL --------------------------

function sendConfirmationEmail(team) {
  if (!team.captainEmail) return;
  const roster = (team.players || [])
    .map((p, i) => '  ' + (i + 1) + '. ' + p.name + (p.grade ? ' (' + p.grade + ')' : ''))
    .join('\n');

  const body =
    'YOU\'RE IN — ' + team.teamName + ' is locked in for the Springs Cup.\n' +
    '\n' +
    'GAME DAY\n' +
    '  ' + EVENT_LINE + '\n' +
    '\n' +
    'ENTRY\n' +
    '  ' + ENTRY_LINE + '.\n' +
    '  Hand it to the front table at check-in and you\'ll get wristbands.\n' +
    '\n' +
    'YOUR SQUAD\n' +
    '  Squad:   ' + team.teamName + '\n' +
    '  Church:  ' + team.church + '\n' +
    '  Captain: ' + team.captainName + '\n' +
    '  Leader:  ' + (team.adultLeader || '—') + '\n' +
    'ROSTER\n' + (roster || '  (added at check-in)') + '\n' +
    '\n' +
    'BRING\n' +
    '  • $25 cash\n' +
    '  • Athletic shoes (no boots / sandals)\n' +
    '  • Water bottle\n' +
    '  • Your adult leader\n' +
    '\n' +
    'Squads + rules: ' + SITE_URL + '\n' +
    'Questions? Reply to this email.\n' +
    '\n' +
    '— Springs Cup · Anthem Youth · Springs Church';

  const mail = {
    to: team.captainEmail,
    subject: '🏆 Springs Cup — ' + team.teamName + ' is locked in (Sat Aug 22)',
    body: body,
  };
  if (ADMIN_EMAIL) mail.replyTo = ADMIN_EMAIL;
  MailApp.sendEmail(mail);
}

function sendAdminEmail(team) {
  if (!ADMIN_EMAIL) return;
  const players = (team.players || []).map(p => p.name + (p.grade ? ' (' + p.grade + ')' : '')).join(', ');
  MailApp.sendEmail({
    to: ADMIN_EMAIL,
    subject: 'Springs Cup: new squad — ' + team.teamName + ' (' + team.church + ')',
    body:
      'New registration:\n\n' +
      'Squad:    ' + team.teamName + '\n' +
      'Church:   ' + team.church + '\n' +
      'Captain:  ' + team.captainName + ' · ' + team.captainEmail + ' · ' + (team.captainPhone || '—') + '\n' +
      'Leader:   ' + (team.adultLeader || '—') + '\n' +
      'Players:  ' + (players || '—') + '\n' +
      'When:     ' + new Date().toString() + '\n',
  });
}


// -------------------------- HELPERS --------------------------

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function parseJSONSafe(val, fallback) {
  if (Array.isArray(val)) return val;
  if (!val) return fallback;
  try { return JSON.parse(val); } catch (e) { return fallback; }
}


// -------------------------- UTILITIES (for debugging) --------------------------

function debug_listAllTeams() {
  Logger.log(JSON.stringify(listTeams(), null, 2));
}

/**
 * Clear all team rows. Use BEFORE a tournament to reset.
 * Run from the Apps Script editor: Run → debug_deleteAllTeams
 */
function debug_deleteAllTeams() {
  const sheet = getOrCreateSheet();
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
  }
  Logger.log('Cleared all team rows.');
}

/**
 * Send a test confirmation email to ADMIN_EMAIL so you can see what
 * captains receive. Run from the editor: Run → debug_testEmail
 */
function debug_testEmail() {
  sendConfirmationEmail({
    teamName: 'TEST SQUAD',
    church: 'Springs Church',
    captainName: 'Test Captain',
    captainEmail: ADMIN_EMAIL,
    adultLeader: 'Test Leader',
    players: [{ name: 'Player One', grade: '9th' }, { name: 'Player Two', grade: '10th' }],
  });
  Logger.log('Test email sent to ' + ADMIN_EMAIL);
}
