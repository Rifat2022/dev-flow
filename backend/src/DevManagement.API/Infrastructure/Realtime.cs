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
public class AppHub(IAppDbContext db) : Hub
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
        }
        await base.OnConnectedAsync();
    }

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
