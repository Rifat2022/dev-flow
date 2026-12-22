using DevManagement.Domain.Common;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;

namespace DevManagement.Domain.Entities;

public class Project : BaseEntity, ISoftDelete
{
    public string Name { get; private set; } = default!;
    /// <summary>Short code used in task numbers, e.g. "DM" gives DM-12.</summary>
    public string Key { get; private set; } = default!;
    public string? Description { get; private set; }
    public DateTime? EstimatedDeadline { get; private set; }
    public ProjectStatus Status { get; private set; } = ProjectStatus.Active;
    public string Color { get; private set; } = "#6366f1";
    public Guid OwnerId { get; private set; }
    /// <summary>Last task number handed out. Increased by one atomic SQL UPDATE, so numbers never repeat.</summary>
    public int TaskCounter { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }

    public List<ProjectMember> Members { get; private set; } = [];

    private Project() { }

    public static Project Create(string name, string? description, DateTime? deadline, Guid ownerId, string? color)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Project name is required.");
        var project = new Project
        {
            Name = name.Trim(),
            Key = MakeKey(name),
            Description = description?.Trim(),
            EstimatedDeadline = deadline,
            OwnerId = ownerId,
            Color = string.IsNullOrWhiteSpace(color) ? "#6366f1" : color
        };
        // The creator is the team lead by default.
        project.Members.Add(new ProjectMember(project.Id, ownerId, ProjectRole.TeamLead));
        return project;
    }

    public void Update(string name, string? description, DateTime? deadline, ProjectStatus status, string? color)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Project name is required.");
        Name = name.Trim();
        Description = description?.Trim();
        EstimatedDeadline = deadline;
        Status = status;
        if (!string.IsNullOrWhiteSpace(color)) Color = color;
        Touch();
    }

    public ProjectMember? FindMember(Guid userId) => Members.FirstOrDefault(m => m.UserId == userId);

    public void AddMember(Guid userId, ProjectRole role)
    {
        if (FindMember(userId) is not null) throw new ConflictException("This user is already a member of the project.");
        Members.Add(new ProjectMember(Id, userId, role));
        Touch();
    }

    public void ChangeMemberRole(Guid userId, ProjectRole role)
    {
        var member = FindMember(userId) ?? throw new NotFoundException("Project member");
        if (member.Role == ProjectRole.TeamLead && role != ProjectRole.TeamLead) EnsureAnotherLead(userId);
        member.ChangeRole(role);
        Touch();
    }

    public void RemoveMember(Guid userId)
    {
        var member = FindMember(userId) ?? throw new NotFoundException("Project member");
        if (member.Role == ProjectRole.TeamLead) EnsureAnotherLead(userId);
        Members.Remove(member);
        Touch();
    }

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; }

    private void EnsureAnotherLead(Guid leavingUserId)
    {
        if (!Members.Any(m => m.Role == ProjectRole.TeamLead && m.UserId != leavingUserId))
            throw new DomainException("A project needs at least one team lead.");
    }

    private static string MakeKey(string name)
    {
        var words = name.Split(' ', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => new string(w.Where(char.IsLetterOrDigit).ToArray())).Where(w => w.Length > 0).ToList();
        var key = words.Count > 1
            ? string.Concat(words.Take(4).Select(w => w[0]))
            : (words.FirstOrDefault() ?? "PRJ")[..Math.Min(3, (words.FirstOrDefault() ?? "PRJ").Length)];
        return key.ToUpperInvariant();
    }
}

public class ProjectMember
{
    public Guid ProjectId { get; private set; }
    public Guid UserId { get; private set; }
    public ProjectRole Role { get; private set; }
    public DateTime JoinedAt { get; private set; } = DateTime.UtcNow;
    public User? User { get; private set; }

    private ProjectMember() { }
    public ProjectMember(Guid projectId, Guid userId, ProjectRole role) { ProjectId = projectId; UserId = userId; Role = role; }

    public bool IsLead => Role == ProjectRole.TeamLead;
    public void ChangeRole(ProjectRole role) => Role = role;
}

/// <summary>A week (or any period) of planned work. Team leads plan tasks per sprint.</summary>
public class Sprint : BaseEntity
{
    public Guid ProjectId { get; private set; }
    public string Name { get; private set; } = default!;
    public string? Goal { get; private set; }
    public DateOnly StartDate { get; private set; }
    public DateOnly EndDate { get; private set; }

    private Sprint() { }

    public static Sprint Create(Guid projectId, string name, string? goal, DateOnly start, DateOnly end)
    {
        var sprint = new Sprint { ProjectId = projectId };
        sprint.Update(name, goal, start, end);
        return sprint;
    }

    public void Update(string name, string? goal, DateOnly start, DateOnly end)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Sprint name is required.");
        if (end < start) throw new DomainException("Sprint end date must be on or after the start date.");
        Name = name.Trim();
        Goal = goal?.Trim();
        StartDate = start;
        EndDate = end;
        Touch();
    }
}

/// <summary>A shared project document anyone in the project can download.</summary>
public class ProjectResource : BaseEntity, ISoftDelete
{
    public Guid ProjectId { get; private set; }
    public string Title { get; private set; } = default!;
    public string? Description { get; private set; }
    public string? Folder { get; private set; }
    public string FileName { get; private set; } = default!;
    public string StoredPath { get; private set; } = default!;
    public string ContentType { get; private set; } = default!;
    public long Size { get; private set; }
    public Guid UploadedById { get; private set; }
    public User? UploadedBy { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }

    private ProjectResource() { }

    public static ProjectResource Create(Guid projectId, string? title, string? description, string? folder,
        string fileName, string storedPath, string contentType, long size, Guid uploadedById) => new()
    {
        ProjectId = projectId,
        Title = string.IsNullOrWhiteSpace(title) ? fileName : title.Trim(),
        Description = description?.Trim(),
        Folder = string.IsNullOrWhiteSpace(folder) ? null : folder.Trim(),
        FileName = fileName,
        StoredPath = storedPath,
        ContentType = contentType,
        Size = size,
        UploadedById = uploadedById
    };

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; }
}
