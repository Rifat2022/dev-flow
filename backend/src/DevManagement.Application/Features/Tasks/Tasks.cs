using DevManagement.Application.Common;
using DevManagement.Application.Features.Projects;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Tasks;

// ---- DTOs ------------------------------------------------------------------

public record TaskCardDto(Guid Id, Guid ProjectId, string Code, string Title, TaskType Type, TaskPriority Priority,
    TaskItemStatus Status, double SortOrder, Guid? SprintId, UserBrief? Developer, UserBrief? Tester, DateTime? DueDate,
    decimal? EstimatedHours, int ReDevelopmentCount, int CommentCount, int AttachmentCount, DateTime CreatedAt);

public record BoardDto(Guid ProjectId, string ProjectName, string ProjectKey, ProjectRole MyRole,
    IReadOnlyList<ProjectMemberDto> Members, IReadOnlyList<TaskCardDto> Tasks,
    IReadOnlyDictionary<TaskItemStatus, TaskItemStatus[]> Flow);

public record TaskHistoryDto(Guid Id, string Action, TaskItemStatus? FromStatus, TaskItemStatus? ToStatus, string? Note,
    UserBrief Actor, DateTime CreatedAt);

public record TaskCommentDto(Guid Id, string Content, TaskCommentType Type, UserBrief Author, DateTime CreatedAt);

public record TaskAttachmentDto(Guid Id, string FileName, string ContentType, long Size, UserBrief UploadedBy, DateTime CreatedAt);

public record TaskDetailDto(TaskCardDto Card, string? Description, string ProjectName, UserBrief CreatedBy, ProjectRole MyRole,
    DateTime? StartedAt, DateTime? DoneAt, DateTime? FinishedAt,
    IReadOnlyList<TaskHistoryDto> History, IReadOnlyList<TaskCommentDto> Comments, IReadOnlyList<TaskAttachmentDto> Attachments);

public record MyTaskDto(TaskCardDto Card, string ProjectName, string ProjectColor, string MyPart);

internal static class TaskMapping
{
    public static IQueryable<TaskCardDto> ToCards(this IQueryable<TaskItem> query, IAppDbContext db) =>
        query.Select(t => new TaskCardDto(t.Id, t.ProjectId, t.Project!.Key + "-" + t.Number, t.Title, t.Type, t.Priority,
            t.Status, t.SortOrder, t.SprintId,
            t.DeveloperId == null ? null : new UserBrief(t.Developer!.Id, t.Developer.FullName, t.Developer.AvatarUrl, t.Developer.Designation),
            t.TesterId == null ? null : new UserBrief(t.Tester!.Id, t.Tester.FullName, t.Tester.AvatarUrl, t.Tester.Designation),
            t.DueDate, t.EstimatedHours, t.ReDevelopmentCount,
            db.TaskComments.Count(c => c.TaskId == t.Id), db.TaskAttachments.Count(a => a.TaskId == t.Id), t.CreatedAt));

    public static async Task<(TaskItem Task, ProjectMember Me)> LoadForChangeAsync(this IAppDbContext db, Guid taskId,
        Guid userId, CancellationToken ct)
    {
        var task = await db.Tasks.FirstOrDefaultAsync(t => t.Id == taskId, ct) ?? throw new NotFoundException("Task");
        var me = await db.RequireMemberAsync(task.ProjectId, userId, ct);
        return (task, me);
    }

    public static async Task EnsureMemberWithRoleAsync(this IAppDbContext db, Guid projectId, Guid userId,
        ProjectRole[] roles, string label, CancellationToken ct)
    {
        var ok = await db.ProjectMembers.AnyAsync(m => m.ProjectId == projectId && m.UserId == userId && roles.Contains(m.Role), ct);
        if (!ok) throw new DomainException($"The selected {label} is not a {label} in this project.");
    }

    public static readonly ProjectRole[] DeveloperRoles = [ProjectRole.Developer, ProjectRole.TeamLead];
    public static readonly ProjectRole[] TesterRoles = [ProjectRole.Tester, ProjectRole.TeamLead];
}

// ---- Queries ---------------------------------------------------------------

public record GetBoardQuery(Guid ProjectId, Guid? SprintId, Guid? AssigneeId, string? Search) : IRequest<BoardDto>;

public class GetBoardHandler(IAppDbContext db, ICurrentUser current, IMediator mediator) : IRequestHandler<GetBoardQuery, BoardDto>
{
    public async Task<BoardDto> Handle(GetBoardQuery q, CancellationToken ct)
    {
        var project = await mediator.Send(new GetProjectQuery(q.ProjectId), ct); // also checks membership

        var query = db.Tasks.AsNoTracking().Where(t => t.ProjectId == q.ProjectId);
        if (q.SprintId is not null) query = query.Where(t => t.SprintId == q.SprintId);
        if (q.AssigneeId is not null) query = query.Where(t => t.DeveloperId == q.AssigneeId || t.TesterId == q.AssigneeId);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = $"%{q.Search.Trim()}%".ToLowerInvariant();
            query = query.Where(t => EF.Functions.Like((t.Title).ToLower(), s));
        }

        var tasks = await query.OrderBy(t => t.SortOrder).ToCards(db).ToListAsync(ct);
        return new BoardDto(project.Id, project.Name, project.Key, project.MyRole, project.Members, tasks, TaskItem.AllowedFlow);
    }
}

public record GetTaskQuery(Guid Id) : IRequest<TaskDetailDto>;

public class GetTaskHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetTaskQuery, TaskDetailDto>
{
    public async Task<TaskDetailDto> Handle(GetTaskQuery q, CancellationToken ct)
    {
        var head = await db.Tasks.AsNoTracking().Where(t => t.Id == q.Id)
            .Select(t => new
            {
                t.ProjectId, t.Description, ProjectName = t.Project!.Name, t.StartedAt, t.DoneAt, t.FinishedAt,
                CreatedBy = new UserBrief(t.CreatedBy!.Id, t.CreatedBy.FullName, t.CreatedBy.AvatarUrl, t.CreatedBy.Designation)
            })
            .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Task");
        var me = await db.RequireMemberAsync(head.ProjectId, current.UserId, ct);

        var card = await db.Tasks.AsNoTracking().Where(t => t.Id == q.Id).ToCards(db).FirstAsync(ct);
        var history = await db.TaskHistories.AsNoTracking().Where(h => h.TaskId == q.Id).OrderByDescending(h => h.CreatedAt)
            .Select(h => new TaskHistoryDto(h.Id, h.Action, h.FromStatus, h.ToStatus, h.Note,
                new UserBrief(h.Actor!.Id, h.Actor.FullName, h.Actor.AvatarUrl, h.Actor.Designation), h.CreatedAt))
            .ToListAsync(ct);
        var comments = await db.TaskComments.AsNoTracking().Where(c => c.TaskId == q.Id).OrderBy(c => c.CreatedAt)
            .Select(c => new TaskCommentDto(c.Id, c.Content, c.Type,
                new UserBrief(c.Author!.Id, c.Author.FullName, c.Author.AvatarUrl, c.Author.Designation), c.CreatedAt))
            .ToListAsync(ct);
        var attachments = await db.TaskAttachments.AsNoTracking().Where(a => a.TaskId == q.Id).OrderBy(a => a.CreatedAt)
            .Select(a => new TaskAttachmentDto(a.Id, a.FileName, a.ContentType, a.Size,
                new UserBrief(a.UploadedBy!.Id, a.UploadedBy.FullName, a.UploadedBy.AvatarUrl, a.UploadedBy.Designation), a.CreatedAt))
            .ToListAsync(ct);

        return new TaskDetailDto(card, head.Description, head.ProjectName, head.CreatedBy, me.Role, head.StartedAt, head.DoneAt,
            head.FinishedAt, history, comments, attachments);
    }
}

/// <summary>Open tasks where I am the developer or the tester, across all my projects.</summary>
public record GetMyTasksQuery(bool IncludeFinished = false) : IRequest<IReadOnlyList<MyTaskDto>>;

public class GetMyTasksHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetMyTasksQuery, IReadOnlyList<MyTaskDto>>
{
    public async Task<IReadOnlyList<MyTaskDto>> Handle(GetMyTasksQuery q, CancellationToken ct)
    {
        var me = current.UserId;
        var tasks = db.Tasks.AsNoTracking()
            .Where(t => t.DeveloperId == me || t.TesterId == me)
            .Where(t => q.IncludeFinished || t.Status != TaskItemStatus.Finished);

        var cards = await tasks.OrderBy(t => t.DueDate ?? DateTime.MaxValue).ThenByDescending(t => t.Priority).Take(200)
            .ToCards(db).ToListAsync(ct);
        var projectIds = cards.Select(c => c.ProjectId).Distinct().ToList();
        var projects = await db.Projects.AsNoTracking().Where(p => projectIds.Contains(p.Id))
            .ToDictionaryAsync(p => p.Id, p => new { p.Name, p.Color }, ct);

        return cards.Select(c => new MyTaskDto(c, projects[c.ProjectId].Name, projects[c.ProjectId].Color,
            c.Developer?.Id == me ? "Developer" : "Tester")).ToList();
    }
}

// ---- Create / update / delete ---------------------------------------------

public record CreateTaskCommand(Guid ProjectId, string Title, string? Description, TaskType Type, TaskPriority Priority,
    Guid? DeveloperId, Guid? TesterId, Guid? SprintId, DateTime? DueDate, decimal? EstimatedHours) : IRequest<Guid>;

public class CreateTaskValidator : AbstractValidator<CreateTaskCommand>
{
    public CreateTaskValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("Task title is required.").MaximumLength(250);
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Priority).IsInEnum();
        RuleFor(x => x.EstimatedHours).GreaterThanOrEqualTo(0).When(x => x.EstimatedHours is not null);
    }
}

public class CreateTaskHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime)
    : IRequestHandler<CreateTaskCommand, Guid>
{
    public async Task<Guid> Handle(CreateTaskCommand cmd, CancellationToken ct)
    {
        var me = await db.RequireMemberAsync(cmd.ProjectId, current.UserId, ct);
        if (me.Role != ProjectRole.TeamLead && cmd.DeveloperId is not null && cmd.DeveloperId != current.UserId)
            throw new ForbiddenException("Only the team lead can assign a task to someone else.");
        if (cmd.DeveloperId is not null)
            await db.EnsureMemberWithRoleAsync(cmd.ProjectId, cmd.DeveloperId.Value, TaskMapping.DeveloperRoles, "developer", ct);
        if (cmd.TesterId is not null)
            await db.EnsureMemberWithRoleAsync(cmd.ProjectId, cmd.TesterId.Value, TaskMapping.TesterRoles, "tester", ct);
        if (cmd.SprintId is not null && !await db.Sprints.AnyAsync(s => s.Id == cmd.SprintId && s.ProjectId == cmd.ProjectId, ct))
            throw new NotFoundException("Sprint");

        var number = await db.NextTaskNumberAsync(cmd.ProjectId, ct);
        var lastOrder = await db.Tasks.Where(t => t.ProjectId == cmd.ProjectId && t.Status == TaskItemStatus.Assigned)
            .MaxAsync(t => (double?)t.SortOrder, ct) ?? 0;

        var task = TaskItem.Create(cmd.ProjectId, number, cmd.Title, cmd.Description, cmd.Type, cmd.Priority, current.UserId,
            cmd.DeveloperId, cmd.SprintId, cmd.DueDate, cmd.EstimatedHours, lastOrder + 1000);
        if (cmd.TesterId is not null) task.AssignTester(cmd.TesterId, current.UserId);
        db.Tasks.Add(task);
        await db.SaveChangesAsync(ct);

        await realtime.ToProjectAsync(cmd.ProjectId, "boardChanged", new { taskId = task.Id });
        var assignees = new[] { cmd.DeveloperId, cmd.TesterId }.Where(id => id is not null && id != current.UserId).Select(id => id!.Value);
        await db.NotifyAsync(realtime, assignees, "New task assigned", task.Title, NotificationType.Task,
            $"/board/{cmd.ProjectId}?task={task.Id}");
        return task.Id;
    }
}

public record UpdateTaskCommand(Guid Id, string Title, string? Description, TaskType Type, TaskPriority Priority,
    Guid? SprintId, DateTime? DueDate, decimal? EstimatedHours) : IRequest;

public class UpdateTaskValidator : AbstractValidator<UpdateTaskCommand>
{
    public UpdateTaskValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("Task title is required.").MaximumLength(250);
        RuleFor(x => x.Type).IsInEnum();
        RuleFor(x => x.Priority).IsInEnum();
    }
}

public class UpdateTaskHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<UpdateTaskCommand>
{
    public async Task Handle(UpdateTaskCommand cmd, CancellationToken ct)
    {
        var (task, me) = await db.LoadForChangeAsync(cmd.Id, current.UserId, ct);
        var canEdit = me.Role == ProjectRole.TeamLead || task.CreatedById == current.UserId || task.DeveloperId == current.UserId;
        if (!canEdit) throw new ForbiddenException("Only the team lead, the creator or the developer can edit this task.");
        if (cmd.SprintId is not null && !await db.Sprints.AnyAsync(s => s.Id == cmd.SprintId && s.ProjectId == task.ProjectId, ct))
            throw new NotFoundException("Sprint");

        task.Update(cmd.Title, cmd.Description, cmd.Type, cmd.Priority, cmd.SprintId, cmd.DueDate, cmd.EstimatedHours);
        await db.SaveChangesAsync(ct);
        await realtime.ToProjectAsync(task.ProjectId, "boardChanged", new { taskId = task.Id });
    }
}

public record DeleteTaskCommand(Guid Id) : IRequest;

public class DeleteTaskHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<DeleteTaskCommand>
{
    public async Task Handle(DeleteTaskCommand cmd, CancellationToken ct)
    {
        var (task, me) = await db.LoadForChangeAsync(cmd.Id, current.UserId, ct);
        var creatorBeforeStart = task.CreatedById == current.UserId && task.Status == TaskItemStatus.Assigned;
        if (me.Role != ProjectRole.TeamLead && !creatorBeforeStart)
            throw new ForbiddenException("Only the team lead can delete a task after work has started.");
        task.MarkDeleted();
        await db.SaveChangesAsync(ct);
        await realtime.ToProjectAsync(task.ProjectId, "boardChanged", new { taskId = task.Id });
    }
}

// ---- Workflow --------------------------------------------------------------

/// <summary>Drag and drop on the board: change column and/or position.</summary>
public record MoveTaskCommand(Guid Id, TaskItemStatus Status, double SortOrder, string? Note) : IRequest<TaskCardDto>;

public class MoveTaskValidator : AbstractValidator<MoveTaskCommand>
{
    public MoveTaskValidator()
    {
        RuleFor(x => x.Status).IsInEnum();
        RuleFor(x => x.Note).MaximumLength(4000);
    }
}

public class MoveTaskHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime)
    : IRequestHandler<MoveTaskCommand, TaskCardDto>
{
    public async Task<TaskCardDto> Handle(MoveTaskCommand cmd, CancellationToken ct)
    {
        var (task, me) = await db.LoadForChangeAsync(cmd.Id, current.UserId, ct);
        var from = task.Status;
        task.MoveTo(cmd.Status, current.UserId, me.Role, cmd.Note, cmd.SortOrder);
        await db.SaveChangesAsync(ct); // xmin check: if someone else moved it a moment ago, this returns 409

        await realtime.ToProjectAsync(task.ProjectId, "boardChanged", new { taskId = task.Id });
        if (from != task.Status) await NotifyAsync(task, from);
        return await db.Tasks.AsNoTracking().Where(t => t.Id == task.Id).ToCards(db).FirstAsync(ct);
    }

    private async Task NotifyAsync(TaskItem task, TaskItemStatus from)
    {
        var link = $"/board/{task.ProjectId}?task={task.Id}";
        var others = (IEnumerable<Guid?> ids) => ids.Where(id => id is not null && id != current.UserId).Select(id => id!.Value);

        switch (task.Status)
        {
            case TaskItemStatus.Done:
                var testers = await db.ProjectMembers.Where(m => m.ProjectId == task.ProjectId && m.Role == ProjectRole.Tester)
                    .Select(m => (Guid?)m.UserId).ToListAsync();
                await db.NotifyAsync(realtime, others(testers), "Ready for testing", task.Title, NotificationType.Task, link);
                break;
            case TaskItemStatus.ReDevelopment:
                await db.NotifyAsync(realtime, others([task.DeveloperId]), "Task sent back for fixes", task.Title, NotificationType.Task, link);
                break;
            case TaskItemStatus.Finished:
                await db.NotifyAsync(realtime, others([task.DeveloperId, task.CreatedById]), "Task finished", task.Title, NotificationType.Task, link);
                break;
            case TaskItemStatus.Testing when from == TaskItemStatus.ReDevelopment || from == TaskItemStatus.Development:
                await db.NotifyAsync(realtime, others([task.TesterId]), "Fixed, ready for re-test", task.Title, NotificationType.Task, link);
                break;
        }
    }
}

/// <summary>Set or clear the developer or tester. A lead can pick anyone; others can only take or release it themselves.</summary>
public record AssignTaskCommand(Guid Id, string Part, Guid? UserId) : IRequest;

public class AssignTaskValidator : AbstractValidator<AssignTaskCommand>
{
    public AssignTaskValidator()
    {
        RuleFor(x => x.Part).Must(p => p is "developer" or "tester").WithMessage("Part must be 'developer' or 'tester'.");
    }
}

public class AssignTaskHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<AssignTaskCommand>
{
    public async Task Handle(AssignTaskCommand cmd, CancellationToken ct)
    {
        var (task, me) = await db.LoadForChangeAsync(cmd.Id, current.UserId, ct);
        var isLead = me.Role == ProjectRole.TeamLead;
        var currentHolder = cmd.Part == "developer" ? task.DeveloperId : task.TesterId;
        var selfTake = cmd.UserId == current.UserId && currentHolder is null;
        var selfRelease = cmd.UserId is null && currentHolder == current.UserId;
        if (!isLead && !selfTake && !selfRelease)
            throw new ForbiddenException("Only the team lead can assign this task to someone else.");

        if (cmd.Part == "developer")
        {
            if (cmd.UserId is not null) await db.EnsureMemberWithRoleAsync(task.ProjectId, cmd.UserId.Value, TaskMapping.DeveloperRoles, "developer", ct);
            task.AssignDeveloper(cmd.UserId, current.UserId);
        }
        else
        {
            if (cmd.UserId is not null) await db.EnsureMemberWithRoleAsync(task.ProjectId, cmd.UserId.Value, TaskMapping.TesterRoles, "tester", ct);
            task.AssignTester(cmd.UserId, current.UserId);
        }
        await db.SaveChangesAsync(ct);

        await realtime.ToProjectAsync(task.ProjectId, "boardChanged", new { taskId = task.Id });
        if (cmd.UserId is not null && cmd.UserId != current.UserId)
            await db.NotifyAsync(realtime, [cmd.UserId.Value], "Task assigned to you", task.Title, NotificationType.Task,
                $"/board/{task.ProjectId}?task={task.Id}");
    }
}

// ---- Comments & attachments -------------------------------------------------

public record AddTaskCommentCommand(Guid TaskId, string Content, TaskCommentType Type) : IRequest<Guid>;

public class AddTaskCommentValidator : AbstractValidator<AddTaskCommentCommand>
{
    public AddTaskCommentValidator()
    {
        RuleFor(x => x.Content).NotEmpty().WithMessage("Comment cannot be empty.").MaximumLength(4000);
        RuleFor(x => x.Type).IsInEnum();
    }
}

public class AddTaskCommentHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime)
    : IRequestHandler<AddTaskCommentCommand, Guid>
{
    public async Task<Guid> Handle(AddTaskCommentCommand cmd, CancellationToken ct)
    {
        var (task, me) = await db.LoadForChangeAsync(cmd.TaskId, current.UserId, ct);
        if (cmd.Type == TaskCommentType.TestReview && me.Role is not (ProjectRole.Tester or ProjectRole.TeamLead))
            throw new ForbiddenException("Only testers can add a test review.");

        var comment = task.AddComment(current.UserId, cmd.Content, cmd.Type);
        await db.SaveChangesAsync(ct);

        await realtime.ToProjectAsync(task.ProjectId, "taskCommented", new { taskId = task.Id });
        var watchers = new[] { task.DeveloperId, task.TesterId, task.CreatedById }
            .Where(id => id is not null && id != current.UserId).Select(id => id!.Value);
        await db.NotifyAsync(realtime, watchers, cmd.Type == TaskCommentType.TestReview ? "New test review" : "New comment",
            task.Title, NotificationType.Task, $"/board/{task.ProjectId}?task={task.Id}");
        return comment.Id;
    }
}

public record AddTaskAttachmentCommand(Guid TaskId, Stream Content, string FileName, string ContentType) : IRequest<Guid>;

public class AddTaskAttachmentHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage)
    : IRequestHandler<AddTaskAttachmentCommand, Guid>
{
    public async Task<Guid> Handle(AddTaskAttachmentCommand cmd, CancellationToken ct)
    {
        var (task, _) = await db.LoadForChangeAsync(cmd.TaskId, current.UserId, ct);
        var file = await storage.SaveAsync(cmd.Content, cmd.FileName, cmd.ContentType, $"tasks/{task.Id}", ct);
        var attachment = task.AddAttachment(current.UserId, file.FileName, file.Path, file.ContentType, file.Size);
        await db.SaveChangesAsync(ct);
        return attachment.Id;
    }
}

public record DownloadTaskAttachmentQuery(Guid AttachmentId) : IRequest<FileDownload>;

public class DownloadTaskAttachmentHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage)
    : IRequestHandler<DownloadTaskAttachmentQuery, FileDownload>
{
    public async Task<FileDownload> Handle(DownloadTaskAttachmentQuery q, CancellationToken ct)
    {
        var a = await db.TaskAttachments.AsNoTracking().Where(x => x.Id == q.AttachmentId)
            .Select(x => new { x.StoredPath, x.FileName, x.ContentType, ProjectId = db.Tasks.Where(t => t.Id == x.TaskId).Select(t => t.ProjectId).First() })
            .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Attachment");
        await db.RequireMemberAsync(a.ProjectId, current.UserId, ct);
        return new FileDownload(storage.OpenRead(a.StoredPath), a.FileName, a.ContentType);
    }
}

public record DeleteTaskAttachmentCommand(Guid AttachmentId) : IRequest;

public class DeleteTaskAttachmentHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage)
    : IRequestHandler<DeleteTaskAttachmentCommand>
{
    public async Task Handle(DeleteTaskAttachmentCommand cmd, CancellationToken ct)
    {
        var a = await db.TaskAttachments.FirstOrDefaultAsync(x => x.Id == cmd.AttachmentId, ct) ?? throw new NotFoundException("Attachment");
        var projectId = await db.Tasks.Where(t => t.Id == a.TaskId).Select(t => t.ProjectId).FirstAsync(ct);
        var me = await db.RequireMemberAsync(projectId, current.UserId, ct);
        if (a.UploadedById != current.UserId && me.Role != ProjectRole.TeamLead)
            throw new ForbiddenException("Only the uploader or the team lead can delete this file.");
        db.TaskAttachments.Remove(a);
        await db.SaveChangesAsync(ct);
        storage.Delete(a.StoredPath);
    }
}
