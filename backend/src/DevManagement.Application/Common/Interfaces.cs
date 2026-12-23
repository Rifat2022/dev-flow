using DevManagement.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Common;

/// <summary>The database, as handlers see it. Implemented by AppDbContext in Infrastructure.</summary>
public interface IAppDbContext
{
    DbSet<User> Users { get; }
    DbSet<Role> Roles { get; }
    DbSet<UserSession> UserSessions { get; }
    DbSet<Project> Projects { get; }
    DbSet<ProjectMember> ProjectMembers { get; }
    DbSet<Sprint> Sprints { get; }
    DbSet<ProjectResource> ProjectResources { get; }
    DbSet<TaskItem> Tasks { get; }
    DbSet<TaskHistory> TaskHistories { get; }
    DbSet<TaskComment> TaskComments { get; }
    DbSet<TaskAttachment> TaskAttachments { get; }
    DbSet<Conversation> Conversations { get; }
    DbSet<ConversationMember> ConversationMembers { get; }
    DbSet<Message> Messages { get; }
    DbSet<Notification> Notifications { get; }
    DbSet<CalendarEvent> CalendarEvents { get; }
    DbSet<PersonalResource> PersonalResources { get; }
    DbSet<Note> Notes { get; }

    Task<int> SaveChangesAsync(CancellationToken ct = default);

    /// <summary>Atomically increments the project's task counter (one short row lock, no deadlock risk).</summary>
    Task<int> NextTaskNumberAsync(Guid projectId, CancellationToken ct = default);

    /// <summary>Runs work inside one transaction, retried as a whole on transient errors such as deadlocks.</summary>
    Task<T> InTransactionAsync<T>(Func<CancellationToken, Task<T>> work, CancellationToken ct = default);
}

/// <summary>The signed-in user, read from the JWT. Never trust a user id sent in a request body.</summary>
public interface ICurrentUser
{
    Guid UserId { get; }
    Guid? SessionId { get; }
    bool IsAuthenticated { get; }
    string? IpAddress { get; }
    string? UserAgent { get; }
}

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string hash);
}

public record AccessToken(string Token, DateTime ExpiresAt);

public interface ITokenService
{
    AccessToken CreateAccessToken(User user, Guid sessionId);
    string CreateRefreshToken();
    string HashToken(string token);
    TimeSpan RefreshTokenLifetime { get; }
}

public record StoredFile(string Path, string FileName, string ContentType, long Size);

public interface IFileStorage
{
    Task<StoredFile> SaveAsync(Stream content, string fileName, string contentType, string folder, CancellationToken ct);
    Stream OpenRead(string path);
    void Delete(string path);
}

public interface IPermissionService
{
    Task<IReadOnlySet<string>> GetPermissionsAsync(Guid userId, CancellationToken ct = default);
    void Invalidate(Guid userId);
    void InvalidateAll();
}

/// <summary>Pushes live events (chat messages, notifications, board changes) to connected browsers.</summary>
public interface IRealtimeNotifier
{
    Task ToUsersAsync(IEnumerable<Guid> userIds, string eventName, object payload);
    Task ToProjectAsync(Guid projectId, string eventName, object payload);
}
