using DevManagement.Application.Common;
using DevManagement.Application.Features.Personal;
using DevManagement.Application.Features.Tasks;
using DevManagement.Domain.Enums;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Reports;

// ---- DTOs ------------------------------------------------------------------

public record StatusCount(TaskItemStatus Status, int Count);
public record WeekPoint(DateOnly WeekStart, int Created, int Finished);

public record MemberPerformanceDto(UserBrief User, ProjectRole Role,
    int DevAssigned, int DevInProgress, int DevFinished, int DevReturned, double? AvgCycleHours, int OverdueOpen,
    int TestsTaken, int TestsPassed, int TestsReturned);

public record ProjectReportDto(Guid ProjectId, string ProjectName, DateTime From, DateTime To,
    int TotalTasks, int FinishedInRange, int CreatedInRange, int OverdueOpen, double? AvgCycleHours, double ReturnRate,
    IReadOnlyList<StatusCount> ByStatus, IReadOnlyList<WeekPoint> Weekly, IReadOnlyList<MemberPerformanceDto> Members);

public record ProjectShareDto(Guid ProjectId, string ProjectName, string Color, int Developed, int Tested);

public record MyReportDto(DateTime From, DateTime To, int DevFinished, int DevReturned, int DevInProgress, double? AvgCycleHours,
    int TestsTaken, int TestsPassed, int TestsReturned, IReadOnlyList<WeekPoint> Weekly, IReadOnlyList<ProjectShareDto> ByProject);

public record ActivityDto(Guid TaskId, Guid ProjectId, string TaskTitle, string Action, TaskItemStatus? ToStatus, UserBrief Actor, DateTime CreatedAt);

public record DashboardDto(int ProjectCount, int OpenTasks, int DueThisWeek, int UnreadNotifications, int UnreadMessages,
    IReadOnlyList<StatusCount> MyTasksByStatus, IReadOnlyList<MyTaskDto> Focus, IReadOnlyList<CalendarEventDto> Today,
    IReadOnlyList<ActivityDto> RecentActivity);

internal static class ReportMath
{
    public static DateOnly WeekStart(DateTime d)
    {
        var date = DateOnly.FromDateTime(d);
        return date.AddDays(-(((int)date.DayOfWeek + 6) % 7)); // Monday
    }

    public static List<WeekPoint> Weekly(IEnumerable<DateTime> created, IEnumerable<DateTime> finished, DateTime from, DateTime to)
    {
        var weeks = new List<DateOnly>();
        for (var w = WeekStart(from); w <= DateOnly.FromDateTime(to); w = w.AddDays(7)) weeks.Add(w);
        var c = created.GroupBy(WeekStart).ToDictionary(g => g.Key, g => g.Count());
        var f = finished.GroupBy(WeekStart).ToDictionary(g => g.Key, g => g.Count());
        return weeks.Select(w => new WeekPoint(w, c.GetValueOrDefault(w), f.GetValueOrDefault(w))).ToList();
    }

    public static double? AvgHours(IEnumerable<(DateTime? Start, DateTime? End)> spans)
    {
        var hours = spans.Where(s => s.Start != null && s.End != null).Select(s => (s.End!.Value - s.Start!.Value).TotalHours).ToList();
        return hours.Count == 0 ? null : Math.Round(hours.Average(), 1);
    }

    public static (DateTime From, DateTime To) Range(DateTime? from, DateTime? to)
    {
        var end = to ?? DateTime.UtcNow;
        return (from ?? end.AddDays(-56), end);
    }
}

// ---- Project report (team lead) ---------------------------------------------

public record GetProjectReportQuery(Guid ProjectId, DateTime? From, DateTime? To) : IRequest<ProjectReportDto>;

public class GetProjectReportHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetProjectReportQuery, ProjectReportDto>
{
    public async Task<ProjectReportDto> Handle(GetProjectReportQuery q, CancellationToken ct)
    {
        await db.RequireLeadAsync(q.ProjectId, current.UserId, ct);
        var (from, to) = ReportMath.Range(q.From, q.To);
        var now = DateTime.UtcNow;

        var projectName = await db.Projects.Where(p => p.Id == q.ProjectId).Select(p => p.Name).FirstAsync(ct);
        var tasks = await db.Tasks.AsNoTracking().Where(t => t.ProjectId == q.ProjectId)
            .Select(t => new { t.Id, t.Status, t.DeveloperId, t.TesterId, t.CreatedAt, t.StartedAt, t.FinishedAt, t.DueDate, t.ReDevelopmentCount })
            .ToListAsync(ct);
        var taskIds = tasks.Select(t => t.Id).ToList();

        // Tester actions in the period, from the task history.
        var testerActions = await db.TaskHistories.AsNoTracking()
            .Where(h => taskIds.Contains(h.TaskId) && h.CreatedAt >= from && h.CreatedAt <= to
                        && (h.ToStatus == TaskItemStatus.Finished || h.ToStatus == TaskItemStatus.ReDevelopment))
            .Select(h => new { h.ActorId, h.ToStatus }).ToListAsync(ct);

        var members = await db.ProjectMembers.AsNoTracking().Where(m => m.ProjectId == q.ProjectId)
            .Select(m => new { m.Role, User = new UserBrief(m.UserId, m.User!.FullName, m.User.AvatarUrl, m.User.Designation) })
            .ToListAsync(ct);

        bool IsOpen(TaskItemStatus s) => s != TaskItemStatus.Finished;
        var finishedInRange = tasks.Where(t => t.FinishedAt >= from && t.FinishedAt <= to).ToList();

        var memberStats = members.Select(m =>
        {
            var dev = tasks.Where(t => t.DeveloperId == m.User.Id).ToList();
            var devFinished = dev.Where(t => t.FinishedAt >= from && t.FinishedAt <= to).ToList();
            return new MemberPerformanceDto(m.User, m.Role,
                dev.Count,
                dev.Count(t => t.Status is TaskItemStatus.Development or TaskItemStatus.ReDevelopment),
                devFinished.Count,
                dev.Sum(t => t.ReDevelopmentCount),
                ReportMath.AvgHours(devFinished.Select(t => (t.StartedAt, t.FinishedAt))),
                dev.Count(t => IsOpen(t.Status) && t.DueDate < now),
                tasks.Count(t => t.TesterId == m.User.Id),
                testerActions.Count(a => a.ActorId == m.User.Id && a.ToStatus == TaskItemStatus.Finished),
                testerActions.Count(a => a.ActorId == m.User.Id && a.ToStatus == TaskItemStatus.ReDevelopment));
        }).OrderByDescending(m => m.DevFinished + m.TestsPassed).ToList();

        var tested = tasks.Count(t => t.FinishedAt != null || t.ReDevelopmentCount > 0);
        return new ProjectReportDto(q.ProjectId, projectName, from, to,
            tasks.Count,
            finishedInRange.Count,
            tasks.Count(t => t.CreatedAt >= from && t.CreatedAt <= to),
            tasks.Count(t => IsOpen(t.Status) && t.DueDate < now),
            ReportMath.AvgHours(finishedInRange.Select(t => (t.StartedAt, t.FinishedAt))),
            tested == 0 ? 0 : Math.Round(tasks.Count(t => t.ReDevelopmentCount > 0) * 100.0 / tested, 1),
            Enum.GetValues<TaskItemStatus>().Select(s => new StatusCount(s, tasks.Count(t => t.Status == s))).ToList(),
            ReportMath.Weekly(tasks.Where(t => t.CreatedAt >= from).Select(t => t.CreatedAt),
                finishedInRange.Select(t => t.FinishedAt!.Value), from, to),
            memberStats);
    }
}

// ---- My report ---------------------------------------------------------------

/// <summary>The signed-in user's report, or (for a team lead) a team member's, limited to the projects the lead runs.</summary>
public record GetMyReportQuery(DateTime? From, DateTime? To, Guid? UserId = null) : IRequest<MyReportDto>;

public class GetMyReportHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetMyReportQuery, MyReportDto>
{
    public async Task<MyReportDto> Handle(GetMyReportQuery q, CancellationToken ct)
    {
        var me = q.UserId ?? current.UserId;
        var forSomeoneElse = me != current.UserId;
        if (forSomeoneElse) await db.RequireTeamMemberAsync(current.UserId, me, ct);
        var leadProjects = db.LeadProjectIds(current.UserId);
        var (from, to) = ReportMath.Range(q.From, q.To);

        var tasks = await db.Tasks.AsNoTracking()
            .Where(t => (t.DeveloperId == me || t.TesterId == me) && (!forSomeoneElse || leadProjects.Contains(t.ProjectId)))
            .Select(t => new { t.ProjectId, ProjectName = t.Project!.Name, t.Project.Color, t.Status, t.DeveloperId, t.TesterId,
                t.CreatedAt, t.StartedAt, t.FinishedAt, t.ReDevelopmentCount })
            .ToListAsync(ct);
        var testerActions = await db.TaskHistories.AsNoTracking()
            .Where(h => h.ActorId == me && h.CreatedAt >= from && h.CreatedAt <= to
                        && (h.ToStatus == TaskItemStatus.Finished || h.ToStatus == TaskItemStatus.ReDevelopment)
                        && (!forSomeoneElse || leadProjects.Contains(db.Tasks.Where(t => t.Id == h.TaskId).Select(t => t.ProjectId).FirstOrDefault())))
            .Select(h => h.ToStatus).ToListAsync(ct);

        var dev = tasks.Where(t => t.DeveloperId == me).ToList();
        var devFinished = dev.Where(t => t.FinishedAt >= from && t.FinishedAt <= to).ToList();

        return new MyReportDto(from, to,
            devFinished.Count,
            dev.Sum(t => t.ReDevelopmentCount),
            dev.Count(t => t.Status is TaskItemStatus.Development or TaskItemStatus.ReDevelopment),
            ReportMath.AvgHours(devFinished.Select(t => (t.StartedAt, t.FinishedAt))),
            tasks.Count(t => t.TesterId == me),
            testerActions.Count(s => s == TaskItemStatus.Finished),
            testerActions.Count(s => s == TaskItemStatus.ReDevelopment),
            ReportMath.Weekly(dev.Where(t => t.CreatedAt >= from).Select(t => t.CreatedAt), devFinished.Select(t => t.FinishedAt!.Value), from, to),
            tasks.GroupBy(t => new { t.ProjectId, t.ProjectName, t.Color })
                .Select(g => new ProjectShareDto(g.Key.ProjectId, g.Key.ProjectName, g.Key.Color,
                    g.Count(t => t.DeveloperId == me), g.Count(t => t.TesterId == me)))
                .OrderByDescending(p => p.Developed + p.Tested).ToList());
    }
}

// ---- Dashboard -----------------------------------------------------------------

public record GetDashboardQuery(DateTime? LocalDayStart) : IRequest<DashboardDto>;

public class GetDashboardHandler(IAppDbContext db, ICurrentUser current, IMediator mediator) : IRequestHandler<GetDashboardQuery, DashboardDto>
{
    public async Task<DashboardDto> Handle(GetDashboardQuery q, CancellationToken ct)
    {
        var me = current.UserId;
        var now = DateTime.UtcNow;
        var dayStart = q.LocalDayStart ?? now.Date;

        var myTasks = await mediator.Send(new GetMyTasksQuery(), ct);
        var projectIds = db.ProjectMembers.Where(m => m.UserId == me).Select(m => m.ProjectId);
        var projectCount = await projectIds.CountAsync(ct);
        var unreadNotifications = await db.Notifications.CountAsync(n => n.UserId == me && !n.IsRead, ct);
        var unreadMessages = await db.ConversationMembers.Where(cm => cm.UserId == me)
            .SumAsync(cm => db.Messages.Count(m => m.ConversationId == cm.ConversationId && m.SenderId != me
                                                   && (cm.LastReadAt == null || m.CreatedAt > cm.LastReadAt)), ct);
        var today = await mediator.Send(new GetCalendarEventsQuery(dayStart, dayStart.AddDays(1)), ct);

        // A team lead sees everyone's activity in the projects they lead; elsewhere a user sees only their own actions.
        var leadProjectIds = db.ProjectMembers.Where(m => m.UserId == me && m.Role == ProjectRole.TeamLead).Select(m => m.ProjectId);
        var activity = await db.TaskHistories.AsNoTracking()
            .Where(h => h.ActorId == me
                ? projectIds.Contains(db.Tasks.Where(t => t.Id == h.TaskId).Select(t => t.ProjectId).FirstOrDefault())
                : leadProjectIds.Contains(db.Tasks.Where(t => t.Id == h.TaskId).Select(t => t.ProjectId).FirstOrDefault()))
            .OrderByDescending(h => h.CreatedAt).Take(12)
            .Select(h => new ActivityDto(h.TaskId, db.Tasks.Where(t => t.Id == h.TaskId).Select(t => t.ProjectId).FirstOrDefault(),
                db.Tasks.Where(t => t.Id == h.TaskId).Select(t => t.Title).FirstOrDefault() ?? "",
                h.Action, h.ToStatus, new UserBrief(h.Actor!.Id, h.Actor.FullName, h.Actor.AvatarUrl, h.Actor.Designation), h.CreatedAt))
            .ToListAsync(ct);

        var focus = myTasks.Where(t => t.Card.Status != TaskItemStatus.Finished)
            .OrderBy(t => t.Card.DueDate ?? DateTime.MaxValue).ThenByDescending(t => t.Card.Priority).Take(6).ToList();

        return new DashboardDto(projectCount, myTasks.Count,
            myTasks.Count(t => t.Card.DueDate >= now && t.Card.DueDate <= now.AddDays(7)),
            unreadNotifications, unreadMessages,
            Enum.GetValues<TaskItemStatus>().Select(s => new StatusCount(s, myTasks.Count(t => t.Card.Status == s))).ToList(),
            focus, today, activity);
    }
}

// ---- Team members (for team leads) -------------------------------------------

public record TeamMemberDto(Guid Id, string FullName, string? AvatarUrl, string? Designation, IReadOnlyList<string> Projects);

/// <summary>Everyone in the projects the signed-in user leads (not the lead themself).</summary>
public record GetMyTeamQuery : IRequest<IReadOnlyList<TeamMemberDto>>;

public class GetMyTeamHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetMyTeamQuery, IReadOnlyList<TeamMemberDto>>
{
    public async Task<IReadOnlyList<TeamMemberDto>> Handle(GetMyTeamQuery q, CancellationToken ct)
    {
        var leads = db.LeadProjectIds(current.UserId);
        var rows = await db.ProjectMembers.AsNoTracking()
            .Where(m => leads.Contains(m.ProjectId) && m.UserId != current.UserId)
            .Select(m => new { m.UserId, m.User!.FullName, m.User.AvatarUrl, m.User.Designation, Project = db.Projects.Where(p => p.Id == m.ProjectId).Select(p => p.Name).First() })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.UserId)
            .Select(g => new TeamMemberDto(g.Key, g.First().FullName, g.First().AvatarUrl, g.First().Designation,
                g.Select(r => r.Project).Distinct().OrderBy(n => n).ToList()))
            .OrderBy(m => m.FullName).ToList();
    }
}
