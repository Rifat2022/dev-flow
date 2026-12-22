namespace DevManagement.Domain.Common;

/// <summary>Base class for every table. Version maps to PostgreSQL xmin and gives optimistic concurrency.</summary>
public abstract class BaseEntity
{
    public Guid Id { get; protected set; } = Guid.NewGuid();
    public DateTime CreatedAt { get; protected set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; protected set; }
    public uint Version { get; protected set; }

    protected void Touch() => UpdatedAt = DateTime.UtcNow;
}

/// <summary>Rows that are hidden instead of removed. A global query filter skips them.</summary>
public interface ISoftDelete
{
    bool IsDeleted { get; }
    DateTime? DeletedAt { get; }
    void MarkDeleted();
}
