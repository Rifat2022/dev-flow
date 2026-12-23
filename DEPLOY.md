# DevFlow — IIS-e deploy korar guide (Windows, local PC)

Lokkho: LAN-er onno user ra **https://192.168.66.75:4300/dev-flow/** e giye DevFlow use korbe.

## Ek nojore

Frontend (Angular) ar backend (API) **ek folder-e, ekta IIS application** hishebe cholbe.
API nijei Angular-er file gulo dey, tai alada frontend site ba URL Rewrite lagbe na.

| Ki | Kothay |
|---|---|
| App-er file (publish kora) | `D:\inetpub\dev-flow` |
| Upload kora file, recording | `D:\inetpub\dev-flow-data\storage` (deploy korle muchhe jabe na) |
| IIS site-er root (prai khali) | `D:\inetpub\devflow-site` |
| IIS site | `DevFlow`, binding **https 192.168.66.75:4300** |
| IIS application | site-er bhetore `/dev-flow` → `D:\inetpub\dev-flow` |

`D:\inetpub`-e thaka onno website-e kono haat porbe na. DevFlow-er nijer site, nijer port ar nijer app pool.

> Shob PowerShell command **Administrator** hishebe chalate hobe.

---

## Dhap 1 — Server-er ekbar-er prostuti

**1.1 IIS-er WebSocket feature chalu koro** (board ar chat live update-er jonno):

```powershell
Enable-WindowsOptionalFeature -Online -FeatureName IIS-WebSockets -All
```

**1.2 .NET 8 Hosting Bundle install koro.** https://dotnet.microsoft.com/download/dotnet/8.0 theke
*ASP.NET Core Runtime 8.0.x → Windows → **Hosting Bundle*** namao ar install koro. Tarpor IIS restart dao:

```powershell
iisreset
```

(PostgreSQL age thekei ache, notun kichu lagbe na.)

---

## Dhap 2 — Build kora (development PC-te)

Project folder-e (`D:\CHL\PROJECT\DEVELOPMENT MANAGEMENT`) chalao:

```powershell
.\publish.ps1
```

Shob kichu `publish\dev-flow` folder-e toiri hobe (API + `wwwroot`-e Angular app).
Ei folder-e `appsettings.Development.json` thake na, tai tomar dev password server-e jay na.

---

## Dhap 3 — Folder banano ar file copy

```powershell
New-Item -ItemType Directory -Force D:\inetpub\dev-flow, D:\inetpub\dev-flow-data\storage, D:\inetpub\devflow-site
Copy-Item "D:\CHL\PROJECT\DEVELOPMENT MANAGEMENT\publish\dev-flow\*" D:\inetpub\dev-flow -Recurse -Force
```

**Test data rakhte chao?** Production jodi dev-er database (`DevManagementDB`) use kore, tahole dev-e upload kora
file gulo-o copy koro, na hole purono attachment khulbe na:

```powershell
Copy-Item "D:\CHL\PROJECT\DEVELOPMENT MANAGEMENT\backend\src\DevManagement.API\storage\*" D:\inetpub\dev-flow-data\storage -Recurse -Force
```

---

## Dhap 4 — Production settings (`appsettings.Production.json`)

Prothome ekta notun JWT key banao (shudhu server-er jonno, dev-er key use korbe na):

```powershell
$b = New-Object byte[] 40; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); ($b | ForEach-Object { $_.ToString('x2') }) -join ''
```

Tarpor `D:\inetpub\dev-flow\appsettings.Production.json` file banao. `<...>` jayga gulo bodlao:

```json
{
  "ConnectionStrings": {
    "Default": "Host=localhost;Port=5432;Database=DevManagementDB;Username=postgres;Password=<tomar-postgres-password>"
  },
  "Jwt": {
    "Key": "<upore-banano-key>"
  },
  "Storage": {
    "RootPath": "D:\\inetpub\\dev-flow-data\\storage"
  }
}
```

- Shudhu production-er jonno alada database chaile `Database=DevFlowDB` dao. Prothombar chalu holei table nije nije toiri hoy.
  Notun database-e je prothome register korbe, shei **Super Admin** hobe.
- Ei file kokhono git-e jabe na (`.gitignore` kora ache) ar publish folder-eo thake na, tai porer deploy-e muchhe jabe na.

---

## Dhap 5 — HTTPS certificate

IP diye `https` chalate ekta self-signed certificate lagbe:

```powershell
$cert = New-SelfSignedCertificate -Subject "CN=192.168.66.75" -FriendlyName "DevFlow 192.168.66.75" `
  -TextExtension @("2.5.29.17={text}IPAddress=192.168.66.75&DNS=localhost") `
  -CertStoreLocation "Cert:\LocalMachine\My" -NotAfter (Get-Date).AddYears(3)
Export-Certificate -Cert $cert -FilePath D:\inetpub\dev-flow-data\devflow.cer
```

**Browser-er warning bondho korte** `devflow.cer` file-ta shob user-er PC-te (ei PC-o) install koro:
file-e double-click → *Install Certificate* → **Local Machine** → *Place all certificates in the following store* →
**Trusted Root Certification Authorities** → Finish. Tarpor browser bondho kore abar kholo.

> Certificate trust na korle browser "Not secure" warning dekhabe, ar voice recording (microphone) kaj na-o korte pare.

---

## Dhap 6 — IIS Manager-e site banano

`inetmgr` diye IIS Manager kholo.

**6.1 Application Pool:** *Application Pools* → *Add Application Pool…*
- Name: `DevFlow`
- .NET CLR version: **No Managed Code**
- Managed pipeline mode: Integrated

Tarpor `DevFlow` pool → *Advanced Settings…* → **Idle Time-out (minutes) = 0** (live chat ar board-er jonno, ar prothom load jeno dhir na hoy).

**6.2 Website:** *Sites* → *Add Website…*
- Site name: `DevFlow`
- Application pool: `DevFlow`
- Physical path: `D:\inetpub\devflow-site`
- Binding: Type **https**, IP address **192.168.66.75**, Port **4300**
- SSL certificate: **DevFlow 192.168.66.75**

**6.3 `/dev-flow` application:** `DevFlow` site-e right-click → *Add Application…*
- Alias: `dev-flow`
- Application pool: `DevFlow`
- Physical path: `D:\inetpub\dev-flow`

**6.4 Storage folder-e lekhar permission dao:**

```powershell
icacls D:\inetpub\dev-flow-data\storage /grant "IIS AppPool\DevFlow:(OI)(CI)M"
```

**6.5 (Optional) Shudhu `https://192.168.66.75:4300` dile `/dev-flow/`-e niye jabe.**
`D:\inetpub\devflow-site\index.html` file banao ei lekha diye:

```html
<!DOCTYPE html><meta http-equiv="refresh" content="0; url=/dev-flow/">
```

---

## Dhap 7 — Firewall-e port 4300 kholo

```powershell
New-NetFirewallRule -DisplayName "DevFlow (HTTPS 4300)" -Direction Inbound -Protocol TCP -LocalPort 4300 -Action Allow
```

---

## Dhap 8 — Test

1. Ei PC-r browser-e kholo: `https://192.168.66.75:4300/dev-flow/api/health` → `{"status":"ok",...}` dekhabe.
2. Tarpor `https://192.168.66.75:4300/dev-flow/` → login page ashbe.
3. Onno ekta PC theke same URL kholo.

---

## Porer bar update (notun version deploy)

```powershell
# 1. Development PC-te build
.\publish.ps1

# 2. App bondho koro (app_offline.htm thakle IIS app-take thamiye file unlock kore)
Set-Content D:\inetpub\dev-flow\app_offline.htm "DevFlow update hocche, ek minute por abar try korun."

# 3. Notun file copy (appsettings.Production.json thik theke jay)
robocopy "D:\CHL\PROJECT\DEVELOPMENT MANAGEMENT\publish\dev-flow" D:\inetpub\dev-flow /E /XF appsettings.Production.json app_offline.htm

# 4. App abar chalu
Remove-Item D:\inetpub\dev-flow\app_offline.htm
```

Database-e notun migration thakle app chalu howar shomoy nije nije apply hoy.

---

## Shomossha hole

| Ki dekhacche | Karon / ki korbe |
|---|---|
| **HTTP 500.19** | Hosting Bundle install hoyni (Dhap 1.2), install kore `iisreset` dao. |
| **HTTP 500.19**, Error Code **0x80070021**, line-e `<webSocket ...>` | Purono build-er `web.config`. `D:\inetpub\dev-flow\web.config` theke `<webSocket enabled="true" />` line-ta muchhe dao (ba notun `publish.ps1` diye abar deploy koro). |
| **HTTP 500.30 / 500.31** (app start hocche na) | Prai shob shomoy `appsettings.Production.json`-e bhul: DB password, ba Jwt Key 32 character-er kom. Log dekhte: `D:\inetpub\dev-flow\web.config`-e `stdoutLogEnabled="true"` koro, `D:\inetpub\dev-flow\logs` folder banao, app-e ekbar dhuko, log file poro. Kaj shesh hole abar `false` kore dao. |
| Login hoy, kintu shathe shathe abar login page-e ferot ashe | `https` chara kholcho. Cookie shudhu https-e kaj kore. `https://` diye kholo. |
| File upload-e error | `D:\inetpub\dev-flow-data\storage`-e permission nai (Dhap 6.4), ba file 200 MB-er beshi. |
| Board / chat live update hoy na (refresh korle dekha jay) | WebSocket feature chalu nai (Dhap 1.1). |
| Onno PC theke khole na, ei PC theke khole | Firewall (Dhap 7), ba IIS binding-e IP thik nai (192.168.66.75 kina). |
| Site start hoy na, "port in use" | 4300 port onno keu use korche. Development-er `ng serve` ekhon **4310**-e chole, tai shetar shathe jhamela nai. |
