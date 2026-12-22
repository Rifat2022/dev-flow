namespace DevManagement.Domain.Authorization;

public record PermissionInfo(string Key, string Group, string Name, string? Route);

/// <summary>
/// Every permission in the app. A permission with a Route is also a menu entry:
/// the frontend hides the route when the user does not have it.
/// </summary>
public static class Permissions
{
    public const string DashboardView = "dashboard.view";
    public const string ProjectsView = "projects.view";
    public const string ProjectsCreate = "projects.create";
    public const string TasksView = "tasks.view";
    public const string ChatUse = "chat.use";
    public const string ResourcesView = "resources.view";
    public const string ResourcesUpload = "resources.upload";
    public const string CalendarUse = "calendar.use";
    public const string NotesUse = "notes.use";
    public const string ReportsView = "reports.view";
    public const string UsersView = "users.view";
    public const string UsersManage = "users.manage";
    public const string RolesManage = "roles.manage";

    public static readonly IReadOnlyList<PermissionInfo> All =
    [
        new(DashboardView, "Dashboard", "View dashboard", "/dashboard"),
        new(ProjectsView, "Projects", "View projects", "/projects"),
        new(ProjectsCreate, "Projects", "Create projects", null),
        new(TasksView, "Tasks", "Task board", "/board"),
        new(ChatUse, "Chat", "Use chat", "/chat"),
        new(ResourcesView, "Resources", "View & download resources", "/resources"),
        new(ResourcesUpload, "Resources", "Upload resources", null),
        new(CalendarUse, "Calendar", "Personal calendar", "/calendar"),
        new(NotesUse, "Notes", "Personal notes", null),
        new(ReportsView, "Reports", "View reports", "/reports"),
        new(UsersView, "Administration", "View users", "/admin/users"),
        new(UsersManage, "Administration", "Manage users & user permissions", null),
        new(RolesManage, "Administration", "Manage roles & role permissions", "/admin/roles"),
    ];

    /// <summary>What a newly registered user gets through the default "User" role.</summary>
    public static readonly IReadOnlyList<string> DefaultUser =
    [
        DashboardView, ProjectsView, ProjectsCreate, TasksView, ChatUse, ResourcesView, ResourcesUpload,
        CalendarUse, NotesUse, ReportsView
    ];

    public static bool Exists(string key) => All.Any(p => p.Key == key);
}

public static class SystemRoles
{
    public const string SuperAdmin = "Super Admin";
    public const string User = "User";
}
