# Stabilization walkthrough · 2026-12-21

The live site serves the stabilization release. Sign in privately as Super Admin, refresh and open Organizations to confirm the new dashboard session. Use the isolated build for the five-role demonstration and state-changing examples. [Live sign-in](https://accountio-lms-presentation.vercel.app/auth/signin)

1. In the local owner workspace create an institution and confirm the saved row appears immediately. Edit, archive and restore it. Leave hosted records read-only.
2. Open the local Admin dashboard. Follow Active Organizations to the scoped directory. Show the restored institution in the registration selector.
3. Browse local teacher and student accounts in Action Center. Explain suspension, restoration and email recovery. Hosted mail acceptance remains open.
4. Show the site under a dark device preference, switch theme explicitly, and refresh. Continue the [academic walkthrough](PRESENTATION_SCRIPT.md) with the five local roles, coursework and export.
5. Explain that production certificate creation, collaboration, research and provider-backed AI remain separate acceptance items.

To verify the stabilization build with the existing isolated Docker stack, use the prepared `-Stabilization` copy. Start the local web server in one PowerShell 7 terminal and run the checks in a second terminal.

```powershell
Set-Location D:\NEW_LMS
pwsh -NoProfile -File scripts/rehearse-local.ps1 Start -Stabilization
```

```powershell
Set-Location D:\NEW_LMS
pwsh -NoProfile -File scripts/rehearse-local.ps1 Check -Stabilization
```

The checks change synthetic local organization records and credentials. They use the isolated mail catcher. The presentation build instructions below also remain available.

# Presentation readiness · 2026-12-21

Open [the live app](https://accountio-lms-presentation.vercel.app) in a private window. Use the confirmed owner credentials privately. Refresh the dashboard and open Organizations. Keep the hosted portion read-only. Show the landing page and the actual owner screens that load. Follow the [script](PRESENTATION_SCRIPT.md).

The five-role workflow is available on this laptop with real local Supabase services and synthetic accounts. Announce the switch before showing it. Do not claim hosted attendance, hosted submissions, delivered invitations or a physical phone test. Skip official certificate issuance, research, AI assistant, PDF and ZIP exports, advanced role templates, portfolio, group projects and discussions as live features. [Detailed evidence](LIVE_ACCEPTANCE_RESULTS.md).

## Local five-role rehearsal on the prepared Windows computer

Use PowerShell 7 in D:\NEW_LMS. Start Docker Desktop. Use a trusted network since Docker may publish local service ports on all interfaces. The separate .data/presentation-rehearsal project uses PostgreSQL 17, migrations 001–024 and local mail capture. The launcher rejects a linked workdir and requires the rehearsal container on 54321. Keep the existing containers and volumes.

If the Docker services are stopped, start only this workdir. Keep status output private. Startup can print credentials.

```powershell
Set-Location D:\NEW_LMS
npx.cmd --offline supabase start --workdir .data/presentation-rehearsal --exclude realtime,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor | Out-Null
```

The separate production copy has already been built at .data/local-presentation-app. Start the loopback server in one terminal.

```powershell
Set-Location D:\NEW_LMS
pwsh -NoProfile -File scripts/rehearse-local.ps1 Start
```

Wait for Ready. In a second terminal run the interactive walkthrough.

```powershell
Set-Location D:\NEW_LMS
pwsh -NoProfile -File scripts/rehearse-local.ps1 Present
```

The program uses Edge with five independent contexts. It signs in and runs the workflow first. Wait for the batch label in the second terminal before interacting. Use the open windows to review the resulting records. Press Enter in the second terminal to sign out, then Ctrl+C in the first terminal to stop Next.js. Use Check instead of Present for unattended verification. Each run rotates only local synthetic passwords, adds an instructor and creates fresh coursework with a unique batch. Do not run Check and Present simultaneously.

Build creates a separate copy from the current application only if the destination is absent. Preserve the old copy before rebuilding. Initial setup and rebuilds may need internet for Docker images, dependencies and fonts. The prepared copy uses local data and local services. Full network-disconnection and visible-window operation still need a manual check. Never copy this launcher or its fixtures into a hosted environment.

## Normal local app using hosted Supabase

The regular D:\NEW_LMS checkout uses the existing .env.local and requires internet. In a separate terminal use the following settings. For development run pnpm dev. For a normal production build stop development, then run pnpm build followed by pnpm start. Use http://localhost:3000 and only one root server at a time.

```powershell
Set-Location D:\NEW_LMS
$env:ACCOUNTIO_BACKEND_MODE='supabase'
$env:ENABLE_MOCK_DATA='false'
$env:ENABLE_DEMO_ACCOUNTS='false'
pnpm dev
```

## Hosted presentation accounts

Keep the protected owner. Plus-address delivery was not confirmed. Obtain four distinct accessible mailbox destinations, check delivery with permission, then request approval for specific temporary identities and teaching records in the dedicated project. Limit each identity to its role and institution. Use protected invitations for Admin and Coordinator, verified registration and approval for Teacher and Student. Let each user set a unique password through the verified link. Use an approved password manager if a supervised handover is needed. Never commit credentials or bypass confirmation. Test sign-out, expiry and revocation before relying on hosted sessions. Do not use the local rehearsal as an importer.
