using DevManagement.Domain.Common;
using DevManagement.Domain.Exceptions;

namespace DevManagement.Domain.Entities;

/// <summary>An hour-by-hour plan entry in a user's own calendar.</summary>
public class CalendarEvent : BaseEntity
{
    public Guid UserId { get; private set; }
    public string Title { get; private set; } = default!;
    public string? Description { get; private set; }
    public DateTime StartAt { get; private set; }
    public DateTime EndAt { get; private set; }
    public bool AllDay { get; private set; }
    public string Color { get; private set; } = "#6366f1";
    public Guid? TaskId { get; private set; }
    public bool IsCompleted { get; private set; }

    private CalendarEvent() { }

    public static CalendarEvent Create(Guid userId, string title, string? description, DateTime start, DateTime end,
        bool allDay, string? color, Guid? taskId)
    {
        var e = new CalendarEvent { UserId = userId };
        e.Update(title, description, start, end, allDay, color, taskId, false);
        return e;
    }

    public void Update(string title, string? description, DateTime start, DateTime end, bool allDay, string? color,
        Guid? taskId, bool isCompleted)
    {
        if (string.IsNullOrWhiteSpace(title)) throw new DomainException("Title is required.");
        if (end <= start) throw new DomainException("End time must be after start time.");
        Title = title.Trim();
        Description = description?.Trim();
        StartAt = start;
        EndAt = end;
        AllDay = allDay;
        Color = string.IsNullOrWhiteSpace(color) ? "#6366f1" : color;
        TaskId = taskId;
        IsCompleted = isCompleted;
        Touch();
    }

    public void EnsureOwner(Guid userId)
    {
        if (UserId != userId) throw new NotFoundException("Calendar event");
    }
}

/// <summary>A private note. Can carry a voice recording.</summary>
public class Note : BaseEntity, ISoftDelete
{
    public Guid UserId { get; private set; }
    public string? Title { get; private set; }
    public string? Content { get; private set; }
    public string Color { get; private set; } = "default";
    public bool IsPinned { get; private set; }
    public string? AudioPath { get; private set; }
    public string? AudioContentType { get; private set; }
    public int? AudioDurationSeconds { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }

    private Note() { }

    public static Note Create(Guid userId, string? title, string? content, string? color, bool isPinned)
    {
        var n = new Note { UserId = userId };
        n.Update(title, content, color, isPinned);
        return n;
    }

    public void Update(string? title, string? content, string? color, bool isPinned)
    {
        Title = title?.Trim();
        Content = content;
        Color = string.IsNullOrWhiteSpace(color) ? "default" : color;
        IsPinned = isPinned;
        Touch();
    }

    public void SetAudio(string path, string contentType, int? durationSeconds)
    {
        AudioPath = path;
        AudioContentType = contentType;
        AudioDurationSeconds = durationSeconds;
        Touch();
    }

    public void RemoveAudio() { AudioPath = null; AudioContentType = null; AudioDurationSeconds = null; Touch(); }

    public void EnsureOwner(Guid userId)
    {
        if (UserId != userId) throw new NotFoundException("Note");
    }

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; }
}

/// <summary>A file only its owner can see ("My resources"), unlike project resources that the whole team shares.</summary>
public class PersonalResource : BaseEntity, ISoftDelete
{
    public Guid UserId { get; private set; }
    public string Title { get; private set; } = default!;
    public string? Description { get; private set; }
    public string? Folder { get; private set; }
    public string FileName { get; private set; } = default!;
    public string StoredPath { get; private set; } = default!;
    public string ContentType { get; private set; } = default!;
    public long Size { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }

    private PersonalResource() { }

    public static PersonalResource Create(Guid userId, string? title, string? description, string? folder,
        string fileName, string storedPath, string contentType, long size) => new()
    {
        UserId = userId,
        Title = string.IsNullOrWhiteSpace(title) ? fileName : title.Trim(),
        Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim(),
        Folder = string.IsNullOrWhiteSpace(folder) ? null : folder.Trim(),
        FileName = fileName,
        StoredPath = storedPath,
        ContentType = contentType,
        Size = size
    };

    public void EnsureOwner(Guid userId)
    {
        if (UserId != userId) throw new NotFoundException("Resource");
    }

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; Touch(); }
}
