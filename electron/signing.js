// Turns on code signing for the build when its GitHub secrets are set (see SIGNING.md); without them the
// build stays unsigned, as before. Run from electron/ before electron-builder: node signing.js
const fs = require('fs'), e = process.env, p = require('./package.json'), b = p.build, out = [];
if (process.platform === 'darwin' && e.CSC_LINK) {
  delete b.mac.identity;            // "-" means ad-hoc; without it electron-builder uses the Developer ID certificate in CSC_LINK
  b.mac.hardenedRuntime = true;     // needed for notarization
  b.mac.notarize = !!(e.APPLE_ID && e.APPLE_APP_SPECIFIC_PASSWORD && e.APPLE_TEAM_ID);
  out.push('Mac: signing with Developer ID' + (b.mac.notarize ? ' and notarizing' : ' (no notarization: APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD or APPLE_TEAM_ID missing)'));
}
if (process.platform === 'win32' && e.AZURE_CLIENT_ID && e.AZURE_SIGN_ENDPOINT) {
  b.win.azureSignOptions = { publisherName: e.WIN_PUBLISHER_NAME, endpoint: e.AZURE_SIGN_ENDPOINT, codeSigningAccountName: e.AZURE_SIGN_ACCOUNT, certificateProfileName: e.AZURE_SIGN_PROFILE };
  const miss = Object.entries(b.win.azureSignOptions).filter(([, v]) => !v).map(([k]) => k);
  if (miss.length) { console.error('Windows signing is half set up. Missing: ' + miss.join(', ')); process.exit(1); }
  out.push('Windows: signing with Azure Artifact Signing as ' + e.WIN_PUBLISHER_NAME);
}
// Pass the secrets on to electron-builder only when set: an empty CSC_LINK makes it fail ("not a file").
const pass = keys => { if (!e.GITHUB_ENV) return; for (const k of keys) if (e[k]) fs.appendFileSync(e.GITHUB_ENV, `${k}<<SIGNING_EOF\n${e[k]}\nSIGNING_EOF\n`); };
if (process.platform === 'darwin' && e.CSC_LINK) pass(['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_ID', 'APPLE_APP_SPECIFIC_PASSWORD', 'APPLE_TEAM_ID']);
if (process.platform === 'win32' && b.win.azureSignOptions) pass(['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_CLIENT_SECRET']);
fs.writeFileSync('package.json', JSON.stringify(p, null, 2) + '\n');
console.log(out.length ? out.join('\n') : 'No signing secrets for this platform: building unsigned.');
