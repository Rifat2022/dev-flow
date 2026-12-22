using DevManagement.Domain.Common;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;

namespace DevManagement.Domain.Entities;

/// <summary>
/// A board ticket. All status changes go through <see cref="MoveTo"/>, which holds the workflow:
/// Assigned → Development → Done → Testing → (ReDevelopment → Development/Testing)* → Finished.
/// </summary>
public class TaskItem : BaseEntity, ISoftDelete
{
    public Guid ProjectId { get; private set; }
    public int Number { get; private set; }
    public string Title { get; private set; } = default!;
    public string? Description { get; private set; }
    public TaskType Type { get; private set; }
    public TaskPriority Priority { get; private set; }
    public TaskItemStatus Status { get; private set; } = TaskItemStatus.Assigned;
    /// <summary>Position inside its column. Fractional, so a drop needs one row update only.</summary>
    public double SortOrder { get; private set; }
    public Guid? SprintId { get; private set; }
    public Guid CreatedById { get; private set; }
    public Guid? DeveloperId { get; private set; }
    public Guid? TesterId { get; private set; }
    public DateTime? DueDate { get; private set; }
    public decimal? EstimatedHours { get; private set; }
    public int ReDevelopmentCount { get; private set; }
    public DateTime? StartedAt { get; private set; }
    public DateTime? DoneAt { get; private set; }
    public DateTime? FinishedAt { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }

    public Project? Project { get; private set; }
    public Sprint? Sprint { get; private set; }
    public User? CreatedBy { get; private set; }
    public User? Developer { get; private set; }
    public User? Tester { get; private set; }
    public List<TaskHistory> History { get; private set; } = [];
    public List<TaskComment> Comments { get; private set; } = [];
    public List<TaskAttachment> Attachments { get; private set; } = [];

    private TaskItem() { }

    public static TaskItem Create(Guid projectId, int number, string title, string? description, TaskType type,
        TaskPriority priority, Guid createdById, Guid? developerId, Guid? sprintId, DateTime? dueDate,
        decimal? estimatedHours, double sortOrder)
    {
        var task = new TaskItem
        {
            ProjectId = projectId, Number = number, CreatedById = createdById, DeveloperId = developerId,
            SortOrder = sortOrder
        };
        task.Update(title, description, type, priority, sprintId, dueDate, estimatedHours);
        task.AddHistory(createdById, "Created", null, TaskItemStatus.Assigned, null);
        return task;
    }

    public void Update(string title, string? description, TaskType type, TaskPriority priority, Guid? sprintId,
        DateTime? dueDate, decimal? estimatedHours)
    {
        if (string.IsNullOrWhiteSpace(title)) throw new DomainException("Task title is required.");
        if (estimatedHours < 0) throw new DomainException("Estimated hours cannot be negative.");
        Title = title.Trim();
        Description = description;
        Type = type;
        Priority = priority;
        SprintId = sprintId;
        DueDate = dueDate;
        EstimatedHours = estimatedHours;
        Touch();
    }

    // ---- Workflow -------------------------------------------------------

    private static readonly Dictionary<TaskItemStatus, TaskItemStatus[]> Flow = new()
    {
        [TaskItemStatus.Assigned] = [TaskItemStatus.Development],
        [TaskItemStatus.Development] = [TaskItemStatus.Assigned, TaskItemStatus.Done, TaskItemStatus.Testing],
        [TaskItemStatus.Done] = [TaskItemStatus.Development, TaskItemStatus.Testing],
        [TaskItemStatus.Testing] = [TaskItemStatus.ReDevelopment, TaskItemStatus.Finished],
        [TaskItemStatus.ReDevelopment] = [TaskItemStatus.Development, TaskItemStatus.Testing],
        [TaskItemStatus.Finished] = [TaskItemStatus.ReDevelopment],
    };

    private static ProjectRole[] WhoCanMoveTo(TaskItemStatus target) => target switch
    {
        TaskItemStatus.Testing => [ProjectRole.TeamLead, ProjectRole.Developer, ProjectRole.Tester],
        TaskItemStatus.ReDevelopment or TaskItemStatus.Finished => [ProjectRole.TeamLead, ProjectRole.Tester],
        _ => [ProjectRole.TeamLead, ProjectRole.Developer],
    };

    public static IReadOnlyDictionary<TaskItemStatus, TaskItemStatus[]> AllowedFlow => Flow;

    public void MoveTo(TaskItemStatus target, Guid actorId, ProjectRole actorRole, string? note, double sortOrder)
    {
        SortOrder = sortOrder;
        if (target == Status) { Touch(); return; } // reorder inside the same column

        if (!Flow[Status].Contains(target))
            throw new DomainException($"A task cannot move from {Status} to {target}.", "invalid_transition");
        if (!WhoCanMoveTo(target).Contains(actorRole))
            throw new ForbiddenException($"A {actorRole} cannot move a task to {target}.");

        var isLead = actorRole == ProjectRole.TeamLead;
        switch (target)
        {
            case TaskItemStatus.Development:
                if (DeveloperId is null) DeveloperId = actorId; // the developer picks the task up
                else if (!isLead && DeveloperId != actorId)
                    throw new ForbiddenException("This task belongs to another developer.");
                StartedAt ??= DateTime.UtcNow;
                break;
            case TaskItemStatus.Done:
                if (!isLead && DeveloperId != actorId) throw new ForbiddenException("Only the task's developer can mark it done.");
                DoneAt ??= DateTime.UtcNow;
                break;
            case TaskItemStatus.Testing:
                if (actorRole == ProjectRole.Tester)
                {
                    if (TesterId is null) TesterId = actorId; // the tester picks the task up
                    else if (TesterId != actorId) throw new ForbiddenException("Another tester is testing this task.");
                }
                break;
            case TaskItemStatus.ReDevelopment:
                if (string.IsNullOrWhiteSpace(note))
                    throw new DomainException("Please write what needs to be fixed before sending the task back.");
                ReDevelopmentCount++;
                FinishedAt = null;
                break;
            case TaskItemStatus.Finished:
                FinishedAt = DateTime.UtcNow;
                break;
            case TaskItemStatus.Assigned:
                if (!isLead && DeveloperId != actorId) throw new ForbiddenException("Only the task's developer can release it.");
                if (!isLead) DeveloperId = null;
                break;
        }

        AddHistory(actorId, "Status changed", Status, target, note);
        if (!string.IsNullOrWhiteSpace(note))
        {
            var type = actorRole == ProjectRole.Tester ? TaskCommentType.TestReview : TaskCommentType.Comment;
            Comments.Add(new TaskComment(Id, actorId, note.Trim(), type));
        }
        Status = target;
        Touch();
    }

    public void AssignDeveloper(Guid? developerId, Guid actorId)
    {
        DeveloperId = developerId;
        AddHistory(actorId, developerId is null ? "Developer removed" : "Developer assigned", null, null, null);
        Touch();
    }

    public void AssignTester(Guid? testerId, Guid actorId)
    {
        TesterId = testerId;
        AddHistory(actorId, testerId is null ? "Tester removed" : "Tester assigned", null, null, null);
        Touch();
    }

    public TaskComment AddComment(Guid authorId, string content, TaskCommentType type)
    {
        if (string.IsNullOrWhiteSpace(content)) throw new DomainException("Comment cannot be empty.");
        var comment = new TaskComment(Id, authorId, content.Trim(), type);
        Comments.Add(comment);
        if (type == TaskCommentType.TestReview) AddHistory(authorId, "Test review added", null, null, null);
        return comment;
    }

    public TaskAttachment AddAttachment(Guid uploadedById, string fileName, string storedPath, string contentType, long size)
    {
        var attachment = new TaskAttachment(Id, uploadedById, fileName, storedPath, contentType, size);
        Attachments.Add(attachment);
        AddHistory(uploadedById, $"Attached {fileName}", null, null, null);
        return attachment;
    }

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; }

    private void AddHistory(Guid actorId, string action, TaskItemStatus? from, TaskItemStatus? to, string? note) =>
        History.Add(new TaskHistory(Id, actorId, action, from, to, note));
}

public class TaskHistory : BaseEntity
{
    public Guid TaskId { get; private set; }
    public Guid ActorId { get; private set; }
    public string Action { get; private set; } = default!;
    public TaskItemStatus? FromStatus { get; private set; }
    public TaskItemStatus? ToStatus { get; private set; }
    public string? Note { get; private set; }
    public User? Actor { get; private set; }

    private TaskHistory() { }
    public TaskHistory(Guid taskId, Guid actorId, string action, TaskItemStatus? from, TaskItemStatus? to, string? note)
    {
        TaskId = taskId; ActorId = actorId; Action = action; FromStatus = from; ToStatus = to; Note = note;
    }
}

public class TaskComment : BaseEntity
{
    public Guid TaskId { get; private set; }
    public Guid AuthorId { get; private set; }
    public string Content { get; private set; } = default!;
    public TaskCommentType Type { get; private set; }
    public User? Author { get; private set; }

    private TaskComment() { }
    public TaskComment(Guid taskId, Guid authorId, string content, TaskCommentType type)
    {
        TaskId = taskId; AuthorId = authorId; Content = content; Type = type;
    }
}

public class TaskAttachment : BaseEntity
{
    public Guid TaskId { get; private set; }
    public Guid UploadedById { get; private set; }
    public string FileName { get; private set; } = default!;
    public string StoredPath { get; private set; } = default!;
    public string ContentType { get; private set; } = default!;
    public long Size { get; private set; }
    public User? UploadedBy { get; private set; }

    private TaskAttachment() { }
    public TaskAttachment(Guid taskId, Guid uploadedById, string fileName, string storedPath, string contentType, long size)
    {
        TaskId = taskId; UploadedById = uploadedById; FileName = fileName; StoredPath = storedPath;
        ContentType = contentType; Size = size;
    }
}
