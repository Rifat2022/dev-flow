using DevManagement.Application.Common;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Projects;

// ---- DTOs ------------------------------------------------------------------

public record ProjectListItemDto(Guid Id, string Name, string Key, string? Description, DateTime? EstimatedDeadline,
    ProjectStatus Status, string Color, ProjectRole MyRole, int MemberCount, int TotalTasks, int FinishedTasks,
    IReadOnlyList<UserBrief> TopMembers);

public record ProjectMemberDto(Guid UserId, string FullName, string? AvatarUrl, string? Designation, ProjectRole Role,
    DateTime JoinedAt);

public record ProjectDetailDto(Guid Id, string Name, string Key, string? Description, DateTime? EstimatedDeadline,
    ProjectStatus Status, string Color, Guid OwnerId, ProjectRole MyRole, DateTime CreatedAt,
    IReadOnlyList<ProjectMemberDto> Members);

public record SprintDto(Guid Id, string Name, string? Goal, DateOnly StartDate, DateOnly EndDate, int TaskCount, int FinishedCount);

// ---- Queries ---------------------------------------------------------------

public record GetMyProjectsQuery(bool IncludeArchived = false) : IRequest<IReadOnlyList<ProjectListItemDto>>;

public class GetMyProjectsHandler(IAppDbContext db, ICurrentUser current)
    : IRequestHandler<GetMyProjectsQuery, IReadOnlyList<ProjectListItemDto>>
{
    public async Task<IReadOnlyList<ProjectListItemDto>> Handle(GetMyProjectsQuery q, CancellationToken ct)
    {
        var me = current.UserId;
        return await db.Projects.AsNoTracking()
            .Where(p => p.Members.Any(m => m.UserId == me))
            .Where(p => q.IncludeArchived || p.Status != ProjectStatus.Archived)
            .OrderByDescending(p => p.UpdatedAt ?? p.CreatedAt)
            .Select(p => new ProjectListItemDto(p.Id, p.Name, p.Key, p.Description, p.EstimatedDeadline, p.Status, p.Color,
                p.Members.First(m => m.UserId == me).Role,
                p.Members.Count,
                db.Tasks.Count(t => t.ProjectId == p.Id),
                db.Tasks.Count(t => t.ProjectId == p.Id && t.Status == TaskItemStatus.Finished),
                p.Members.OrderBy(m => m.Role).Take(5)
                    .Select(m => new UserBrief(m.UserId, m.User!.FullName, m.User.AvatarUrl, m.User.Designation)).ToList()))
            .ToListAsync(ct);
    }
}

public record GetProjectQuery(Guid Id) : IRequest<ProjectDetailDto>;

public class GetProjectHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetProjectQuery, ProjectDetailDto>
{
    public async Task<ProjectDetailDto> Handle(GetProjectQuery q, CancellationToken ct)
    {
        var me = await db.RequireMemberAsync(q.Id, current.UserId, ct);
        var p = await db.Projects.AsNoTracking().Include(x => x.Members).ThenInclude(m => m.User)
            .FirstAsync(x => x.Id == q.Id, ct);
        return new ProjectDetailDto(p.Id, p.Name, p.Key, p.Description, p.EstimatedDeadline, p.Status, p.Color, p.OwnerId,
            me.Role, p.CreatedAt,
            p.Members.OrderBy(m => m.Role).ThenBy(m => m.User!.FullName)
                .Select(m => new ProjectMemberDto(m.UserId, m.User!.FullName, m.User.AvatarUrl, m.User.Designation, m.Role, m.JoinedAt))
                .ToList());
    }
}

// ---- Project commands ------------------------------------------------------

public record CreateProjectCommand(string Name, string? Description, DateTime? EstimatedDeadline, string? Color,
    List<AddMemberItem>? Members) : IRequest<Guid>;

public record AddMemberItem(Guid UserId, ProjectRole Role);

public class CreateProjectValidator : AbstractValidator<CreateProjectCommand>
{
    public CreateProjectValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Project name is required.").MaximumLength(150);
        RuleFor(x => x.Description).MaximumLength(4000);
    }
}

public class CreateProjectHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime)
    : IRequestHandler<CreateProjectCommand, Guid>
{
    public async Task<Guid> Handle(CreateProjectCommand cmd, CancellationToken ct)
    {
        var project = Project.Create(cmd.Name, cmd.Description, cmd.EstimatedDeadline, current.UserId, cmd.Color);
        var extra = (cmd.Members ?? []).Where(m => m.UserId != current.UserId).DistinctBy(m => m.UserId).ToList();
        foreach (var m in extra) project.AddMember(m.UserId, m.Role);

        db.Projects.Add(project);
        await db.SaveChangesAsync(ct);

        await db.NotifyAsync(realtime, extra.Select(m => m.UserId), "Added to project",
            $"You were added to {project.Name}.", NotificationType.Project, $"/projects/{project.Id}");
        return project.Id;
    }
}

public record UpdateProjectCommand(Guid Id, string Name, string? Description, DateTime? EstimatedDeadline,
    ProjectStatus Status, string? Color) : IRequest;

public class UpdateProjectValidator : AbstractValidator<UpdateProjectCommand>
{
    public UpdateProjectValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Project name is required.").MaximumLength(150);
        RuleFor(x => x.Status).IsInEnum();
    }
}

public class UpdateProjectHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<UpdateProjectCommand>
{
    public async Task Handle(UpdateProjectCommand cmd, CancellationToken ct)
    {
        await db.RequireLeadAsync(cmd.Id, current.UserId, ct);
        var project = await db.Projects.FirstAsync(p => p.Id == cmd.Id, ct);
        project.Update(cmd.Name, cmd.Description, cmd.EstimatedDeadline, cmd.Status, cmd.Color);
        await db.SaveChangesAsync(ct);
    }
}

public record DeleteProjectCommand(Guid Id) : IRequest;

public class DeleteProjectHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteProjectCommand>
{
    public async Task Handle(DeleteProjectCommand cmd, CancellationToken ct)
    {
        var project = await db.Projects.FirstOrDefaultAsync(p => p.Id == cmd.Id, ct) ?? throw new NotFoundException("Project");
        if (project.OwnerId != current.UserId) throw new ForbiddenException("Only the project owner can delete the project.");
        project.MarkDeleted();
        await db.SaveChangesAsync(ct);
    }
}

// ---- Members ---------------------------------------------------------------

public record AddProjectMembersCommand(Guid ProjectId, List<AddMemberItem> Members) : IRequest;

public class AddProjectMembersHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime)
    : IRequestHandler<AddProjectMembersCommand>
{
    public async Task Handle(AddProjectMembersCommand cmd, CancellationToken ct)
    {
        await db.RequireLeadAsync(cmd.ProjectId, current.UserId, ct);
        var project = await db.Projects.Include(p => p.Members).FirstAsync(p => p.Id == cmd.ProjectId, ct);

        var ids = cmd.Members.Select(m => m.UserId).Distinct().ToList();
        var existing = await db.Users.CountAsync(u => ids.Contains(u.Id) && u.IsActive, ct);
        if (existing != ids.Count) throw new DomainException("One of the selected users does not exist or is disabled.");

        var added = new List<Guid>();
        foreach (var m in cmd.Members.DistinctBy(m => m.UserId).Where(m => project.FindMember(m.UserId) is null))
        {
            project.AddMember(m.UserId, m.Role);
            added.Add(m.UserId);
        }
        await db.SaveChangesAsync(ct);
        await db.NotifyAsync(realtime, added, "Added to project", $"You were added to {project.Name}.",
            NotificationType.Project, $"/projects/{project.Id}");
    }
}

public record ChangeMemberRoleCommand(Guid ProjectId, Guid UserId, ProjectRole Role) : IRequest;

public class ChangeMemberRoleHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<ChangeMemberRoleCommand>
{
    public async Task Handle(ChangeMemberRoleCommand cmd, CancellationToken ct)
    {
        await db.RequireLeadAsync(cmd.ProjectId, current.UserId, ct);
        var project = await db.Projects.Include(p => p.Members).FirstAsync(p => p.Id == cmd.ProjectId, ct);
        project.ChangeMemberRole(cmd.UserId, cmd.Role);
        await db.SaveChangesAsync(ct);
    }
}

public record RemoveMemberCommand(Guid ProjectId, Guid UserId) : IRequest;

public class RemoveMemberHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<RemoveMemberCommand>
{
    public async Task Handle(RemoveMemberCommand cmd, CancellationToken ct)
    {
        // A lead can remove anyone; a member can leave on their own.
        if (cmd.UserId != current.UserId) await db.RequireLeadAsync(cmd.ProjectId, current.UserId, ct);
        var project = await db.Projects.Include(p => p.Members).FirstOrDefaultAsync(p => p.Id == cmd.ProjectId, ct)
            ?? throw new NotFoundException("Project");
        project.RemoveMember(cmd.UserId);
        await db.SaveChangesAsync(ct);
    }
}

// ---- Sprints ---------------------------------------------------------------

public record GetSprintsQuery(Guid ProjectId) : IRequest<IReadOnlyList<SprintDto>>;

public class GetSprintsHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetSprintsQuery, IReadOnlyList<SprintDto>>
{
    public async Task<IReadOnlyList<SprintDto>> Handle(GetSprintsQuery q, CancellationToken ct)
    {
        await db.RequireMemberAsync(q.ProjectId, current.UserId, ct);
        return await db.Sprints.AsNoTracking().Where(s => s.ProjectId == q.ProjectId).OrderByDescending(s => s.StartDate)
            .Select(s => new SprintDto(s.Id, s.Name, s.Goal, s.StartDate, s.EndDate,
                db.Tasks.Count(t => t.SprintId == s.Id),
                db.Tasks.Count(t => t.SprintId == s.Id && t.Status == TaskItemStatus.Finished)))
            .ToListAsync(ct);
    }
}

public record SaveSprintCommand(Guid ProjectId, Guid? Id, string Name, string? Goal, DateOnly StartDate, DateOnly EndDate)
    : IRequest<Guid>;

public class SaveSprintValidator : AbstractValidator<SaveSprintCommand>
{
    public SaveSprintValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Sprint name is required.").MaximumLength(100);
        RuleFor(x => x.EndDate).GreaterThanOrEqualTo(x => x.StartDate).WithMessage("End date must be on or after the start date.");
    }
}

public class SaveSprintHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<SaveSprintCommand, Guid>
{
    public async Task<Guid> Handle(SaveSprintCommand cmd, CancellationToken ct)
    {
        await db.RequireLeadAsync(cmd.ProjectId, current.UserId, ct);
        Sprint sprint;
        if (cmd.Id is null)
        {
            sprint = Sprint.Create(cmd.ProjectId, cmd.Name, cmd.Goal, cmd.StartDate, cmd.EndDate);
            db.Sprints.Add(sprint);
        }
        else
        {
            sprint = await db.Sprints.FirstOrDefaultAsync(s => s.Id == cmd.Id && s.ProjectId == cmd.ProjectId, ct)
                ?? throw new NotFoundException("Sprint");
            sprint.Update(cmd.Name, cmd.Goal, cmd.StartDate, cmd.EndDate);
        }
        await db.SaveChangesAsync(ct);
        return sprint.Id;
    }
}

public record DeleteSprintCommand(Guid ProjectId, Guid Id) : IRequest;

public class DeleteSprintHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteSprintCommand>
{
    public async Task Handle(DeleteSprintCommand cmd, CancellationToken ct)
    {
        await db.RequireLeadAsync(cmd.ProjectId, current.UserId, ct);
        var sprint = await db.Sprints.FirstOrDefaultAsync(s => s.Id == cmd.Id && s.ProjectId == cmd.ProjectId, ct)
            ?? throw new NotFoundException("Sprint");
        // Tasks keep living on the board without a sprint (FK is SET NULL).
        db.Sprints.Remove(sprint);
        await db.SaveChangesAsync(ct);
    }
}
