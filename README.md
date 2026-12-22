# DevFlow — Development Management

One place for a development team: projects, a drag & drop task board with a dev → test workflow, sprints,
chat, shared resources, a personal calendar, quick notes with voice recording, and reports for team leads.

```
DEVELOPMENT MANAGEMENT/
├── backend/    .NET 8 Web API · Clean Architecture · DDD · CQRS (MediatR) · EF Core code-first · PostgreSQL
└── frontend/   Angular 20 · PrimeNG 20 · Tailwind CSS 4 · SignalR
```

## Run it locally

**1. Database** — PostgreSQL must be running. Put your local password in
`backend/src/DevManagement.API/appsettings.Development.json` (`ConnectionStrings:Default`).
The database `DevManagementDB` is created and migrated automatically on first start.

**2. API** (http://localhost:5080, Swagger at `/swagger`)
```powershell
cd backend
dotnet run --project src/DevManagement.API
```

**3. Frontend** (http://localhost:4310, `/api` and `/hubs` are proxied to the API)
```powershell
cd frontend
npm install
npm start
```

**Deploying to IIS** (e.g. `https://<server>:4300/dev-flow/`): run `.\publish.ps1`, then follow [DEPLOY.md](DEPLOY.md).

**The first account you register becomes Super Admin.** Everyone after that gets the default `User` role.

## How it works

### Backend layers
| Project | Holds |
|---|---|
| `DevManagement.Domain` | Entities with their rules (e.g. `TaskItem.MoveTo` is the whole board workflow), enums, exceptions, the permission catalog |
| `DevManagement.Application` | One file per feature (`Features/<Area>/*.cs`): commands, queries, validators and handlers side by side. `IAppDbContext`, `ICurrentUser` and other ports |
| `DevManagement.Infrastructure` | `AppDbContext`, Fluent configurations + indexes, migrations, JWT, BCrypt, file storage, permission cache, seeding |
| `DevManagement.API` | Thin controllers, cookie auth, permission policies, global error handler, SignalR hub |

- **Auth**: JWT access token (15 min) + rotating refresh token (14 days), both in **HttpOnly, SameSite=Strict cookies**.
  Each sign-in is a `UserSession` row (device name, IP, last active), listed and revocable on the Profile page.
  The user id always comes from the token, never from the request body.
- **Authorization**: `[HasPermission("tasks.view")]` on endpoints. Effective permissions = the user's roles + extra
  per-user permissions (cached 10 min, cleared on change). Roles are created at runtime on *Roles & permissions*.
  Project-level rules (team lead, developer, tester...) are checked in the handlers.
- **Concurrency**: every table uses PostgreSQL `xmin` as an optimistic concurrency token → a clear 409 message
  instead of lost updates. Task numbers come from one atomic `UPDATE ... RETURNING`. No long transactions,
  no explicit locks; Npgsql retries transient errors (deadlocks included).
- **Errors**: every failure returns `{ status, code, message, errors }`; the frontend shows it in one popup.

### Task workflow
`Assigned → Development → Done → Testing → Finished`, with `Testing → Re-Development → Development/Testing` loops.
Developers pick up tasks by dragging them to Development; testers pick them up by dragging to Testing.
Sending a task back needs a review note. Every move is stored in the task history.

### Adding a migration
```powershell
cd backend
dotnet ef migrations add <Name> -p src/DevManagement.Infrastructure -s src/DevManagement.API -o Persistence/Migrations
```

### Adding a permission / menu page
1. Add it to `Domain/Authorization/Permissions.cs` (Super Admin gets it automatically on next start).
2. Put `[HasPermission(...)]` on the endpoint.
3. Add the route with `data: { permission }` in `app.routes.ts` and an entry in `layout/menu.ts`.
