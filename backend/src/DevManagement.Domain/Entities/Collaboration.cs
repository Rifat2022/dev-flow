using DevManagement.Domain.Common;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;

namespace DevManagement.Domain.Entities;

public class Conversation : BaseEntity
{
    public ConversationType Type { get; private set; }
    public string? Name { get; private set; }
    /// <summary>For direct chats only: "smallerId_largerId". A unique index stops duplicate direct chats.</summary>
    public string? DirectKey { get; private set; }
    public Guid CreatedById { get; private set; }
    public DateTime LastMessageAt { get; private set; } = DateTime.UtcNow;
    public List<ConversationMember> Members { get; private set; } = [];

    private Conversation() { }

    public static string MakeDirectKey(Guid a, Guid b) =>
        a.CompareTo(b) < 0 ? $"{a}_{b}" : $"{b}_{a}";

    public static Conversation CreateDirect(Guid me, Guid other)
    {
        if (me == other) throw new DomainException("You cannot start a chat with yourself.");
        var c = new Conversation { Type = ConversationType.Direct, DirectKey = MakeDirectKey(me, other), CreatedById = me };
        c.Members.Add(new ConversationMember(c.Id, me, false));
        c.Members.Add(new ConversationMember(c.Id, other, false));
        return c;
    }

    public static Conversation CreateGroup(string name, Guid creatorId, IEnumerable<Guid> memberIds)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Group name is required.");
        var c = new Conversation { Type = ConversationType.Group, Name = name.Trim(), CreatedById = creatorId };
        c.Members.Add(new ConversationMember(c.Id, creatorId, true));
        foreach (var id in memberIds.Distinct().Where(id => id != creatorId))
            c.Members.Add(new ConversationMember(c.Id, id, false));
        return c;
    }

    public void Rename(string name, Guid actorId)
    {
        EnsureGroupAdmin(actorId);
        if (string.IsNullOrWhiteSpace(name)) throw new DomainException("Group name is required.");
        Name = name.Trim();
        Touch();
    }

    public void AddMembers(IEnumerable<Guid> userIds, Guid actorId)
    {
        EnsureGroupAdmin(actorId);
        foreach (var id in userIds.Distinct().Where(id => Members.All(m => m.UserId != id)))
            Members.Add(new ConversationMember(Id, id, false));
        Touch();
    }

    public void RemoveMember(Guid userId, Guid actorId)
    {
        if (userId != actorId) EnsureGroupAdmin(actorId); // anyone can leave, only admins remove others
        if (Type != ConversationType.Group) throw new DomainException("You cannot leave a direct chat.");
        var member = Members.FirstOrDefault(m => m.UserId == userId) ?? throw new NotFoundException("Chat member");
        Members.Remove(member);
        if (Members.Count > 0 && Members.All(m => !m.IsAdmin)) Members[0].MakeAdmin();
        Touch();
    }

    public bool HasMember(Guid userId) => Members.Any(m => m.UserId == userId);

    public void MessageSent() => LastMessageAt = DateTime.UtcNow;

    private void EnsureGroupAdmin(Guid actorId)
    {
        if (Type != ConversationType.Group) throw new DomainException("This works for group chats only.");
        if (!Members.Any(m => m.UserId == actorId && m.IsAdmin))
            throw new ForbiddenException("Only a group admin can do this.");
    }
}

public class ConversationMember
{
    public Guid ConversationId { get; private set; }
    public Guid UserId { get; private set; }
    public bool IsAdmin { get; private set; }
    public DateTime JoinedAt { get; private set; } = DateTime.UtcNow;
    public DateTime? LastReadAt { get; private set; }
    public User? User { get; private set; }

    private ConversationMember() { }
    public ConversationMember(Guid conversationId, Guid userId, bool isAdmin)
    {
        ConversationId = conversationId; UserId = userId; IsAdmin = isAdmin;
    }

    public void MakeAdmin() => IsAdmin = true;
    public void MarkRead() => LastReadAt = DateTime.UtcNow;
}

public class Message : BaseEntity, ISoftDelete
{
    public Guid ConversationId { get; private set; }
    public Guid SenderId { get; private set; }
    public string? Content { get; private set; }
    public string? AttachmentName { get; private set; }
    public string? AttachmentPath { get; private set; }
    public string? AttachmentContentType { get; private set; }
    public long? AttachmentSize { get; private set; }
    public bool IsDeleted { get; private set; }
    public DateTime? DeletedAt { get; private set; }
    public User? Sender { get; private set; }

    private Message() { }

    public static Message Create(Guid conversationId, Guid senderId, string? content,
        string? fileName = null, string? path = null, string? contentType = null, long? size = null)
    {
        if (string.IsNullOrWhiteSpace(content) && path is null)
            throw new DomainException("A message needs text or a file.");
        return new Message
        {
            ConversationId = conversationId, SenderId = senderId, Content = content?.Trim(),
            AttachmentName = fileName, AttachmentPath = path, AttachmentContentType = contentType, AttachmentSize = size
        };
    }

    public void Delete(Guid actorId)
    {
        if (actorId != SenderId) throw new ForbiddenException("You can delete only your own messages.");
        MarkDeleted();
    }

    public void MarkDeleted() { IsDeleted = true; DeletedAt = DateTime.UtcNow; }
}

public class Notification : BaseEntity
{
    public Guid UserId { get; private set; }
    public string Title { get; private set; } = default!;
    public string Message { get; private set; } = default!;
    public NotificationType Type { get; private set; }
    public string? Link { get; private set; }
    public bool IsRead { get; private set; }

    private Notification() { }
    public Notification(Guid userId, string title, string message, NotificationType type, string? link)
    {
        UserId = userId; Title = title; Message = message; Type = type; Link = link;
    }

    public void MarkRead() => IsRead = true;
}
