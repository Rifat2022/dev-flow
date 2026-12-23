using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Common;

/// <summary>Project-level checks: is the user a member, and with which project role.</summary>
public static class ProjectAccess
{
    public static async Task<ProjectMember> RequireMemberAsync(this IAppDbContext db, Guid projectId, Guid userId,
        CancellationToken ct)
    {
        var member = await db.ProjectMembers.AsNoTracking()
            .FirstOrDefaultAsync(m => m.ProjectId == projectId && m.UserId == userId, ct);
        if (member is null)
        {
            var exists = await db.Projects.AnyAsync(p => p.Id == projectId, ct);
            if (!exists) throw new NotFoundException("Project");
            throw new ForbiddenException("You are not a member of this project.");
        }
        return member;
    }

    public static async Task<ProjectMember> RequireLeadAsync(this IAppDbContext db, Guid projectId, Guid userId,
        CancellationToken ct)
    {
        var member = await db.RequireMemberAsync(projectId, userId, ct);
        if (member.Role != ProjectRole.TeamLead) throw new ForbiddenException("Only the team lead can do this.");
        return member;
    }

    /// <summary>Projects where the user is team lead.</summary>
    public static IQueryable<Guid> LeadProjectIds(this IAppDbContext db, Guid userId) =>
        db.ProjectMembers.Where(m => m.UserId == userId && m.Role == ProjectRole.TeamLead).Select(m => m.ProjectId);

    /// <summary>A team lead may look at the report and calendar of anyone in a project they lead.</summary>
    public static async Task RequireTeamMemberAsync(this IAppDbContext db, Guid leadId, Guid userId, CancellationToken ct)
    {
        if (userId == leadId) return;
        var leads = db.LeadProjectIds(leadId);
        if (!await db.ProjectMembers.AnyAsync(m => m.UserId == userId && leads.Contains(m.ProjectId), ct))
            throw new ForbiddenException("You can only see people in a project you lead.");
    }

    public static async Task NotifyAsync(this IAppDbContext db, IRealtimeNotifier realtime, IEnumerable<Guid> userIds,
        string title, string message, NotificationType type, string? link)
    {
        var ids = userIds.Distinct().ToList();
        if (ids.Count == 0) return;
        foreach (var id in ids) db.Notifications.Add(new Notification(id, title, message, type, link));
        await db.SaveChangesAsync();
        await realtime.ToUsersAsync(ids, "notification", new { title, message, link, type });
    }
}
