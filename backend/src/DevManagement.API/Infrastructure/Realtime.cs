using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using DevManagement.Application.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.API.Infrastructure;

/// <summary>
/// One live connection per browser tab. Each user is in group "user:{id}" and in "project:{id}" for each project,
/// so the server can push chat messages, notifications and board changes.
/// </summary>
[Authorize]
public class AppHub(IAppDbContext db, PresenceTracker presence) : Hub
{
    public static string UserGroup(Guid id) => $"user:{id}";
    public static string ProjectGroup(Guid id) => $"project:{id}";

    public override async Task OnConnectedAsync()
    {
        if (Guid.TryParse(Context.User?.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId))
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));
            var projects = await db.ProjectMembers.AsNoTracking().Where(m => m.UserId == userId).Select(m => m.ProjectId).ToListAsync();
            foreach (var p in projects) await Groups.AddToGroupAsync(Context.ConnectionId, ProjectGroup(p));
            if (presence.Connected(userId)) await Clients.Others.SendAsync("presence", new { userId, online = true });
        }
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (Guid.TryParse(Context.User?.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId) && presence.Disconnected(userId))
            await Clients.Others.SendAsync("presence", new { userId, online = false });
        await base.OnDisconnectedAsync(exception);
    }

    /// <summary>Who has the app open right now. The client asks once after connecting, then follows "presence" events.</summary>
    public IReadOnlyCollection<Guid> OnlineUsers() => presence.OnlineUsers();

    /// <summary>Called by the client after it joins a new project, so it gets board events without reconnecting.</summary>
    public async Task JoinProject(Guid projectId)
    {
        if (!Guid.TryParse(Context.User?.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId)) return;
        var isMember = await db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId);
        if (isMember) await Groups.AddToGroupAsync(Context.ConnectionId, ProjectGroup(projectId));
    }

    /// <summary>"Someone is typing..." in a chat.</summary>
    public async Task Typing(Guid conversationId)
    {
        if (!Guid.TryParse(Context.User?.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId)) return;
        var members = await db.ConversationMembers.AsNoTracking()
            .Where(m => m.ConversationId == conversationId).Select(m => m.UserId).ToListAsync();
        if (!members.Contains(userId)) return;
        var name = Context.User?.FindFirstValue(JwtRegisteredClaimNames.Name);
        await Clients.Groups(members.Where(m => m != userId).Select(UserGroup).ToList())
            .SendAsync("typing", new { conversationId, userId, name });
    }
}

public class SignalRNotifier(IHubContext<AppHub> hub) : IRealtimeNotifier
{
    public Task ToUsersAsync(IEnumerable<Guid> userIds, string eventName, object payload) =>
        hub.Clients.Groups(userIds.Distinct().Select(AppHub.UserGroup).ToList()).SendAsync(eventName, payload);

    public Task ToProjectAsync(Guid projectId, string eventName, object payload) =>
        hub.Clients.Group(AppHub.ProjectGroup(projectId)).SendAsync(eventName, payload);
}

/// <summary>
/// Counts open connections (browser tabs) per user in memory. A user is online while at least one is open.
/// Fine for a single server; several servers would need a shared store such as Redis.
/// </summary>
public class PresenceTracker
{
    private readonly ConcurrentDictionary<Guid, int> _connections = new();

    /// <summary>Returns true when this is the user's first open connection (they just came online).</summary>
    public bool Connected(Guid userId) => _connections.AddOrUpdate(userId, 1, (_, n) => n + 1) == 1;

    /// <summary>Returns true when the user's last connection closed (they just went offline).</summary>
    public bool Disconnected(Guid userId)
    {
        while (_connections.TryGetValue(userId, out var n))
        {
            if (n <= 1)
            {
                if (_connections.TryRemove(new KeyValuePair<Guid, int>(userId, n))) return true;
            }
            else if (_connections.TryUpdate(userId, n - 1, n)) return false;
        }
        return false;
    }

    public IReadOnlyCollection<Guid> OnlineUsers() => _connections.Keys.ToList();
}
