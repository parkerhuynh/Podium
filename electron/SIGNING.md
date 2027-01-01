# Signing the Mac and Windows apps

Unsigned apps make macOS say it "can't check" Podium and make Windows SmartScreen warn. The build signs by
itself as soon as these GitHub secrets exist (Settings → Secrets and variables → Actions → New repository secret).
Until then it keeps building unsigned. `electron/signing.js` turns signing on; nothing else needs changing.

## Mac: Apple Developer Program ($99 a year)

1. Join at https://developer.apple.com/programs/enroll/ as an Individual (needs an Apple ID with two-factor on).
   Approval can take a day or two.
2. On a Mac, in Xcode → Settings → Accounts, add your Apple ID, then Manage Certificates → + → **Developer ID
   Application**. (Or make it at https://developer.apple.com/account/resources/certificates.)
3. Open Keychain Access → My Certificates, right-click "Developer ID Application: Your Name (TEAMID)" → Export →
   save as `podium.p12` with a password.
4. In Terminal: `base64 -i podium.p12 | pbcopy` copies it.
5. Make an app-specific password at https://account.apple.com → Sign-In and Security → App-Specific Passwords.
6. Add these secrets:

| Secret | Value |
| --- | --- |
| `MAC_CERT_P12` | the base64 text from step 4 |
| `MAC_CERT_PASSWORD` | the password from step 3 |
| `APPLE_ID` | your Apple ID email |
| `APPLE_APP_SPECIFIC_PASSWORD` | the password from step 5 |
| `APPLE_TEAM_ID` | the 10-character Team ID (developer.apple.com/account → Membership details) |

The next release is signed and notarized, so it opens with no warning.

## Windows: Azure Artifact Signing (about $9.99 a month)

Microsoft's own signing service (it used to be called Trusted Signing). Individuals must live in the US or Canada.
SmartScreen trust builds up over a few releases signed with the same name; warnings fade as more people install.

1. Make an Azure account with a pay-as-you-go subscription (free and trial subscriptions can't use it). The billing
   account's legal name and address must match your government ID.
2. In the Azure portal: Subscriptions → your subscription → Resource providers → register **Microsoft.CodeSigning**.
3. Create an **Artifact Signing account** (Basic tier). Note its name and region; the region gives the endpoint,
   for example `https://eus.codesigning.azure.net/` for East US.
4. In the account: Access control (IAM) → give yourself **Artifact Signing Identity Verifier**, then Identity
   validations → Individual → New identity → Public. Microsoft checks your ID (a few business days).
5. When it's approved: Certificate profiles → Create → **Public Trust**, pick the validation. Note the profile name
   and the certificate's subject name (CN), usually your legal name.
6. Microsoft Entra ID → App registrations → New registration (name it "Podium signing"). Note the Application
   (client) ID and Directory (tenant) ID. Certificates & secrets → New client secret; copy its value.
7. Back in the signing account: Access control (IAM) → give that app the **Artifact Signing Certificate Profile
   Signer** role.
8. Add these secrets:

| Secret | Value |
| --- | --- |
| `AZURE_TENANT_ID` | Directory (tenant) ID from step 6 |
| `AZURE_CLIENT_ID` | Application (client) ID from step 6 |
| `AZURE_CLIENT_SECRET` | the client secret value from step 6 |
| `AZURE_SIGN_ENDPOINT` | the endpoint from step 3 |
| `AZURE_SIGN_ACCOUNT` | the signing account name from step 3 |
| `AZURE_SIGN_PROFILE` | the certificate profile name from step 5 |
| `WIN_PUBLISHER_NAME` | the certificate's CN from step 5, exactly |

To test without waiting for a release: Actions → Desktop app → Run workflow.
